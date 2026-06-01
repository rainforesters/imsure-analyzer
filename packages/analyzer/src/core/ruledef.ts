/**
 * 规则定义分析器
 * 用于分析源码中的 ruledef 定义，提取观察字段、赋值逻辑、依赖关系等
 */

import { AstParser } from '@/parser/ast-parser'
import { FunctionCallVisitor } from '@/parser/visitor'
import type {
  AnalysisContext,
  AnalysisError,
  AssignedField,
  AstNodeInfo,
  FieldDependency,
  FieldPathNode,
  Location,
  MetaSymbol,
  ObservedFieldNode,
  RuleDefinition,
  RuleExtractionResult,
} from '@/types'
import { CONSTANTS, ErrorCodes } from '@/types'
import { createLogger, Logger } from '@/utils/logger'
import { KindToNodeMappings, Node, SyntaxKind } from 'ts-morph'
import { TypeSymbolResolver } from './typedef'

/**
 * 规则提取选项
 */
export interface RuleExtractionOptions {}

/**
 * 观察字段解析结果
 */
export interface ObservedFieldResult {
  /** 观察字段树根节点 */
  rootNode?: ObservedFieldNode
  /** 解析错误 */
  errors: AnalysisError[]
}

/**
 * 赋值分析结果
 */
export interface AssignmentAnalysisResult {
  /** 赋值字段列表 */
  assignedFields?: AssignedField[]
  // /** 赋值方式统计 */
  // assignmentTypes: {
  //   direct: number
  //   methodCall: number
  //   asyncCall: number
  // }
  /** 解析错误 */
  errors: AnalysisError[]
}

/**
 * 规则解析上下文
 */
export interface RuleResolutionContext {
  /** 当前文件路径 */
  filePath: string
  /** 规则位置 */
  ruleLocation: Location
  /** 目标类型ID */
  targetTypeId: string
  /** 目标类型名称 */
  targetTypeName: string
  /** 导入映射 [导入名 -> 模块路径] */
  imports: Map<string, string>
  /** 本地类型映射 [类型名 -> 类型ID] */
  localTypes: Map<string, string>
}

/**
 * 字段路径解析器
 */
export class FieldPathParser {
  /**
   * 解析字段路径字符串为节点数组
   */
  static parse(fullPath: string, targetTypeId: string): FieldPathNode[] {
    if (!fullPath) {
      return []
    }

    const parts = fullPath.split('.')
    const nodes: FieldPathNode[] = []

    // 对于简单字段，我们无法知道中间字段的类型，所以只设置最后一级的类型
    // 在实际实现中，需要从类型定义中查找字段类型
    for (let i = 0; i < parts.length; i++) {
      const name = parts[i]
      // 简化处理：假设除了最后一级，其他都是 object 类型
      const typeId =
        i === parts.length - 1 ? targetTypeId : `${targetTypeId}.${parts.slice(0, i + 1).join('.')}`

      nodes.push({
        name,
        typeId,
      })
    }

    return nodes
  }

  /**
   * 构建完整字段路径
   */
  static build(fieldPathNodes: FieldPathNode[]): string {
    return fieldPathNodes.map((node) => node.name).join('.')
  }

  /**
   * 获取父路径
   */
  static getParentPath(fullPath: string): string {
    const parts = fullPath.split('.')
    if (parts.length <= 1) {
      return ''
    }
    return parts.slice(0, -1).join('.')
  }

  /**
   * 获取字段名称
   */
  static getFieldName(fullPath: string): string {
    const parts = fullPath.split('.')
    return parts[parts.length - 1] || ''
  }
}

/**
 * 分析赋值逻辑的上下文
 */
interface AssignmentAnalysisContext {
  /** 目标类型ID */
  targetTypeId: string
  /** 目标类型名称 */
  targetTypeName: string
  /** 文件路径 */
  filePath: string
  /** 参数名称（可能是 self 或其他） */
  paramName?: string
  /** 参数是否是解构的 */
  paramIsDestructured: boolean
  /** 解构参数映射 {解构变量名: 原始字段路径} */
  destructuredParams: Map<string, string>
  /** 解构变量映射 {解构变量名: 原始字段路径} */
  destructuredVars: Map<string, string>
  /** 收集到的赋值字段 */
  assignedFields: AssignedField[]
  /** 错误列表 */
  errors: AnalysisError[]
  /** 赋值方式统计 */
  assignmentTypes: {
    direct: number
    methodCall: number
    asyncCall: number
  }
}

/**
 * 规则定义分析器
 */
export class RuledefAnalyzer {
  private logger: Logger
  private fieldDependencies: FieldDependency[] = []
  private typeToRules = new Map<string, string[]>()
  private fileToRules = new Map<string, string[]>()
  private typeSymbolResolver: TypeSymbolResolver

  constructor(
    private astParser: AstParser,
    private context: AnalysisContext,
  ) {
    this.logger = createLogger('RuledefAnalyzer', context)
    this.typeSymbolResolver = new TypeSymbolResolver(astParser, context)
  }

  /**
   * 分析所有文件中的规则定义
   */
  async analyzeAll(options: RuleExtractionOptions = {}): Promise<{
    ruleDefinitions: Map<string, RuleDefinition>
    fieldDependencies: FieldDependency[]
    typeToRules: Map<string, string[]>
    fileToRules: Map<string, string[]>
    errors: AnalysisError[]
  }> {
    const defaultOptions: RuleExtractionOptions = {}

    const finalOptions = { ...defaultOptions, ...options }
    const errors: AnalysisError[] = []
    const ruleDefinitions = new Map<string, RuleDefinition>()

    // 获取所有源文件
    const sourceFiles = this.astParser.getAllSourceFiles()

    // 第一遍：收集所有 ruledef 调用
    const allRuledefCalls: Array<{
      filePath: string
      node: KindToNodeMappings[SyntaxKind.CallExpression]
      location: Location
    }> = []

    for (const sourceFile of sourceFiles) {
      const filePath = sourceFile.getFilePath()

      // 查找所有 ruledef 调用
      const visitor = new FunctionCallVisitor(this.astParser, sourceFile, this.context)
      const ruledefCalls = visitor.findRuledefCalls()

      for (const call of ruledefCalls) {
        allRuledefCalls.push({
          filePath,
          node: call.node,
          location: call.location,
        })
      }
    }

    // 第二遍：提取规则定义
    for (const ruledefCall of allRuledefCalls) {
      try {
        const extractionResult = await this.extractRuleDefinition(
          ruledefCall.node,
          ruledefCall.filePath,
          finalOptions,
        )

        if (extractionResult.ruleDefinition) {
          const ruleDef = extractionResult.ruleDefinition
          ruleDefinitions.set(ruleDef.id, ruleDef)

          // 添加类型到规则的映射
          this.addTypeToRuleMapping(ruleDef.targetTypeId, ruleDef.id)

          // 添加文件到规则的映射
          this.addFileToRuleMapping(
            this.astParser.getLocationHelper().normalizeFilePath(ruledefCall.filePath),
            ruleDef.id,
          )

          // 提取字段依赖
          const dependencies = this.extractFieldDependencies(ruleDef)
          this.fieldDependencies.push(...dependencies)
        }

        // 收集错误
        errors.push(...extractionResult.errors)
      } catch (error) {
        errors.push(
          this.createError(
            ErrorCodes.RULE_EXTRACTION_ERROR,
            `Failed to extract rule definition: ${error instanceof Error ? error.message : String(error)}`,
            ruledefCall.location,
            ruledefCall.node,
          ),
        )
      }
    }

    return {
      ruleDefinitions,
      fieldDependencies: this.fieldDependencies,
      typeToRules: this.typeToRules,
      fileToRules: this.fileToRules,
      errors,
    }
  }

  /**
   * 从 ruledef 调用中提取规则定义
   */
  private async extractRuleDefinition(
    callNode: KindToNodeMappings[SyntaxKind.CallExpression],
    filePath: string,
    options: RuleExtractionOptions,
  ): Promise<RuleExtractionResult> {
    const errors: AnalysisError[] = []

    // 获取调用位置
    const location = this.astParser.getLocationHelper().fromNode(callNode)

    // 获取参数
    const args = callNode.getArguments()

    if (args.length < 4) {
      errors.push(
        this.createError(
          ErrorCodes.RULE_EXTRACTION_ERROR,
          'ruledef call requires at least 4 arguments',
          location,
          callNode,
        ),
      )

      return { errors }
    }

    // 解析参数
    const [targetTypeArg, ruleNameArg, observedFieldsArg, callbackArg] = args

    // 1. 解析目标类型
    const targetTypeResult = this.parseTargetType(targetTypeArg, filePath)
    if (!targetTypeResult.success) {
      errors.push(...targetTypeResult.errors)

      return { errors }
    }

    // 2. 解析规则名称
    const ruleName = this.parseRuleName(ruleNameArg)
    if (!ruleName) {
      errors.push(
        this.createError(
          ErrorCodes.RULE_EXTRACTION_ERROR,
          'Rule name must be a string literal',
          this.astParser.getLocationHelper().fromNode(ruleNameArg),
          ruleNameArg,
        ),
      )
    }

    // 3. 解析观察字段
    const observedFieldResult = await this.parseObservedFields(observedFieldsArg, filePath, {
      targetTypeId: targetTypeResult.targetTypeId!,
      targetTypeName: targetTypeResult.targetTypeName!,
    })
    errors.push(...observedFieldResult.errors)

    if (!observedFieldResult.rootNode) {
      return { errors }
    }

    // 4. 分析赋值逻辑
    const assignmentResult = this.analyzeAssignments(callbackArg, filePath, {
      targetTypeId: targetTypeResult.targetTypeId!,
      targetTypeName: targetTypeResult.targetTypeName!,
    })
    errors.push(...assignmentResult.errors)

    if (!assignmentResult.assignedFields) {
      return { errors }
    }

    // 创建规则定义
    const ruleDefinition: RuleDefinition = {
      id: this.astParser
        .getIdGenerator()
        .generateRuleId(filePath, location, ruleName || '@unnamed'),
      name: ruleName,
      targetTypeId: targetTypeResult.targetTypeId!,
      targetTypeName: targetTypeResult.targetTypeName!,
      observedFieldTree: observedFieldResult.rootNode,
      assignedFields: assignmentResult.assignedFields,
      location,
    }

    return {
      ruleDefinition,
      errors,
    }
  }

  /**
   * 解析目标类型
   */
  private parseTargetType(
    targetTypeArg: Node,
    filePath: string,
  ): {
    success: boolean
    targetTypeId?: string
    targetTypeName?: string
    errors: AnalysisError[]
  } {
    const errors: AnalysisError[] = []

    try {
      let typeId = ''
      let typeName = ''

      // 根据参数类型使用不同的解析策略
      if (Node.isIdentifier(targetTypeArg)) {
        // 标识符 - 使用符号系统
        const referenceInfo = this.typeSymbolResolver.resolveTypeByIdentifier(
          targetTypeArg,
          filePath,
        )
        if (referenceInfo) {
          typeId = this.resolveExternalTypeReference(referenceInfo.typeRef.id)
          if (typeId !== referenceInfo.typeRef.id) {
            referenceInfo.typeRef.id = typeId
          }
          typeName = referenceInfo.typeRef.name
        }
      }

      if (!typeId) {
        errors.push(
          this.createError(
            ErrorCodes.RULE_TARGET_NOT_FOUND,
            `Target type not found: ${typeName}`,
            this.astParser.getLocationHelper().fromNode(targetTypeArg),
            targetTypeArg,
          ),
        )

        return { success: false, errors }
      }

      // 从类型注册表中获取类型
      // const typeRef = this.context.typeRegistry.get(typeId)
      // if (!typeRef) {
      //   errors.push(
      //     this.createError(
      //       ErrorCodes.RULE_TARGET_NOT_FOUND,
      //       `Type reference not found for ID: ${typeId}`,
      //       this.astParser.getLocationHelper().fromNode(targetTypeArg),
      //       targetTypeArg
      //     )
      //   )

      //   return { success: false, errors }
      // }

      return {
        success: true,
        targetTypeId: typeId,
        targetTypeName: typeName,
        errors,
      }
    } catch (error) {
      errors.push(
        this.createError(
          ErrorCodes.RULE_EXTRACTION_ERROR,
          `Failed to parse target type: ${error instanceof Error ? error.message : String(error)}`,
          this.astParser.getLocationHelper().fromNode(targetTypeArg),
          targetTypeArg,
        ),
      )

      return { success: false, errors }
    }
  }

  /**
   * 解析规则名称
   */
  private parseRuleName(ruleNameArg: Node): string {
    if (ruleNameArg.getKind() === SyntaxKind.StringLiteral) {
      return ruleNameArg.getText().replace(/^['"]|['"]$/g, '')
    }
    return ruleNameArg.getText()
  }

  /**
   * 解析观察字段
   */
  private async parseObservedFields(
    observedFieldsArg: Node,
    filePath: string,
    context: {
      targetTypeId: string
      targetTypeName: string
    },
  ): Promise<ObservedFieldResult> {
    const errors: AnalysisError[] = []

    // 检查参数类型
    if (observedFieldsArg.getKind() !== SyntaxKind.ObjectLiteralExpression) {
      errors.push(
        this.createError(
          ErrorCodes.RULE_EXTRACTION_ERROR,
          'Observed fields must be an object literal',
          this.astParser.getLocationHelper().fromNode(observedFieldsArg),
          observedFieldsArg,
        ),
      )

      return {
        errors,
      }
    }

    // 解析观察字段树
    const rootNode = await this.parseObjectLiteralAsObservedFieldNode(
      observedFieldsArg.asKind(SyntaxKind.ObjectLiteralExpression)!,
      filePath,
      {
        currentPath: '',
        currentName: '',
        targetTypeId: context.targetTypeId,
        errors,
      },
    )

    if (!rootNode.children) {
      errors.push(
        this.createError(
          ErrorCodes.RULE_EXTRACTION_ERROR,
          'Observed fields cannot be empty',
          this.astParser.getLocationHelper().fromNode(observedFieldsArg),
          observedFieldsArg,
        ),
      )

      return {
        errors,
      }
    }

    return {
      rootNode,
      errors,
    }
  }

  /**
   * 将对象字面量解析为观察字段节点
   */
  private async parseObjectLiteralAsObservedFieldNode(
    objectNode: KindToNodeMappings[SyntaxKind.ObjectLiteralExpression],
    filePath: string,
    context: {
      currentPath: string
      currentName: string
      targetTypeId: string
      errors: AnalysisError[]
    },
  ): Promise<ObservedFieldNode> {
    const location = this.astParser.getLocationHelper().fromNode(objectNode)

    const children: ObservedFieldNode[] = []
    const metaSymbols: MetaSymbol[] = []

    // 获取对象属性
    const propertyAssignments = objectNode
      .getProperties()
      .filter(
        (child) =>
          child.getKind() === SyntaxKind.PropertyAssignment ||
          child.getKind() === SyntaxKind.ShorthandPropertyAssignment,
      )

    for (const property of propertyAssignments) {
      const propertyName = this.getPropertyName(property)
      const propertyLocation = this.astParser.getLocationHelper().fromNode(property)

      // 检查是否是元符号
      if (propertyName.startsWith('@')) {
        const metaSymbol = await this.parseMetaSymbol(property, propertyName, propertyLocation)

        if (metaSymbol) {
          metaSymbols.push(metaSymbol)
        }
        continue
      }

      // 构建字段路径
      const fieldPath = context.currentPath
        ? `${context.currentPath}.${propertyName}`
        : propertyName

      // 获取属性值
      const valueNode =
        property.getKind() === SyntaxKind.PropertyAssignment ? property.getLastChild() : property

      if (!valueNode) {
        context.errors.push(
          this.createError(
            ErrorCodes.RULE_EXTRACTION_ERROR,
            `Property ${propertyName} has no value`,
            propertyLocation,
            property,
          ),
        )
        continue
      }

      if (valueNode.getKind() === SyntaxKind.ObjectLiteralExpression) {
        // 递归解析子节点
        const childNode = await this.parseObjectLiteralAsObservedFieldNode(
          valueNode.asKind(SyntaxKind.ObjectLiteralExpression)!,
          filePath,
          {
            currentPath: fieldPath,
            currentName: propertyName,
            targetTypeId: this.resolveFieldType(propertyName, context.targetTypeId),
            errors: context.errors,
          },
        )

        children.push(childNode)
      } else {
        // 表示观察该字段
        const childNode = {
          fullPath: fieldPath,
          name: propertyName,
          typeId: this.resolveFieldType(propertyName, context.targetTypeId),
          location: this.astParser.getLocationHelper().fromNode(valueNode),
        }

        children.push(childNode)
      }
    }

    return {
      fullPath: context.currentPath,
      name: context.currentName,
      typeId: context.targetTypeId,
      children: children.length > 0 ? children : undefined,
      metaSymbols: metaSymbols.length > 0 ? metaSymbols : undefined,
      location,
    }
  }

  /**
   * 分析赋值逻辑 - 完整修正版本
   * 正确处理：
   * 1. 参数解构（如 ({ total, items }) => {}）
   * 2. 变量解构（如 const { order, user } = self）
   * 3. 重命名解构（如 const { orderInfo: order } = self）
   * 4. 多层嵌套解构
   * 5. 在嵌套函数中保持解构变量映射
   * 6. 动态属性访问（特别是静态字符串索引）
   */
  private analyzeAssignments(
    callbackArg: Node,
    filePath: string,
    context: {
      targetTypeId: string
      targetTypeName: string
    },
  ): AssignmentAnalysisResult {
    const errors: AnalysisError[] = []
    const assignedFields: AssignedField[] = []
    const assignmentTypes = {
      direct: 0,
      methodCall: 0,
      asyncCall: 0,
    }

    try {
      // 检查回调函数类型
      if (!Node.isArrowFunction(callbackArg) && !Node.isFunctionExpression(callbackArg)) {
        errors.push(
          this.createError(
            ErrorCodes.RULE_EXTRACTION_ERROR,
            'Callback must be a function expression or arrow function',
            this.astParser.getLocationHelper().fromNode(callbackArg),
            callbackArg,
          ),
        )

        return { errors }
      }

      // 解析函数参数，获取参数名和解构映射
      const parameterAnalysis = this.analyzeFunctionParameters(callbackArg)

      // 创建分析上下文
      const analysisContext: AssignmentAnalysisContext = {
        targetTypeId: context.targetTypeId,
        targetTypeName: context.targetTypeName,
        filePath,
        paramName: parameterAnalysis.paramName,
        paramIsDestructured: parameterAnalysis.isDestructured,
        destructuredParams: parameterAnalysis.destructuredParams,
        destructuredVars: new Map<string, string>(),
        assignedFields,
        errors,
        assignmentTypes,
      }

      // 获取函数体
      const body = callbackArg.getLastChild()
      if (!body) {
        return {
          assignedFields,
          errors,
        }
      }

      // 递归分析函数体
      this.analyzeNode(body, analysisContext, {
        currentScope: new Map<string, string>(), // 当前作用域变量映射
        visitedNodes: new Set<Node>(), // 防止循环
        depth: 0,
      })
    } catch (error) {
      errors.push(
        this.createError(
          ErrorCodes.RULE_EXTRACTION_ERROR,
          `Failed to analyze assignments: ${error instanceof Error ? error.message : String(error)}`,
          this.astParser.getLocationHelper().fromNode(callbackArg),
          callbackArg,
        ),
      )

      return { errors }
    }

    return {
      assignedFields,
      errors,
    }
  }

  /**
   * 分析函数参数
   */
  private analyzeFunctionParameters(
    callbackArg:
      | KindToNodeMappings[SyntaxKind.ArrowFunction]
      | KindToNodeMappings[SyntaxKind.FunctionExpression],
  ): {
    paramName?: string
    isDestructured: boolean
    destructuredParams: Map<string, string>
  } {
    const destructuredParams = new Map<string, string>()
    let paramName: string | undefined
    let isDestructured = false

    const parameters = callbackArg.getParameters()
    if (parameters.length === 0) {
      return { paramName, isDestructured, destructuredParams }
    }

    const firstParam = parameters[0]
    if (firstParam.getKind() === SyntaxKind.Parameter) {
      const paramChild = firstParam.getFirstChild()
      if (!paramChild) {
        return { paramName, isDestructured, destructuredParams }
      }

      if (paramChild.getKind() === SyntaxKind.Identifier) {
        // 简单参数，如 (self) => {}
        paramName = paramChild.getText()
        isDestructured = false
      } else if (Node.isObjectBindingPattern(paramChild)) {
        // 解构参数，如 ({ total, items }) => {}
        paramName = 'destructured_param' // 特殊标记，表示参数是解构的
        isDestructured = true

        // 提取解构绑定
        this.extractDestructuredBindings(
          paramChild,
          '', // 根路径
          destructuredParams,
          false, // 不是重命名
        )
      } else if (Node.isArrayBindingPattern(paramChild)) {
        // 数组解构参数，暂不处理
        isDestructured = true
      }
    }

    return { paramName, isDestructured, destructuredParams }
  }

  /**
   * 提取解构绑定（支持嵌套和重命名）
   */
  private extractDestructuredBindings(
    bindingPattern: KindToNodeMappings[SyntaxKind.ObjectBindingPattern],
    basePath: string,
    result: Map<string, string>,
    isRenaming: boolean,
  ): void {
    for (const element of bindingPattern.getElements()) {
      if (element.getKind() === SyntaxKind.BindingElement) {
        // 获取属性名和绑定名
        const propertyNameNode = element.getFirstChild()
        const bindingNameNode = element.getLastChild()

        if (!propertyNameNode || !bindingNameNode) continue

        const propertyName = propertyNameNode.getText()
        const bindingName = bindingNameNode.getText()

        // 检查是否是重命名（属性名和绑定名不同）
        const isRename = propertyName !== bindingName

        if (isRename) {
          // 重命名解构，如 { orderInfo: order }
          const fullPath = basePath ? `${basePath}.${propertyName}` : propertyName
          result.set(bindingName, fullPath)
        } else if (Node.isObjectBindingPattern(bindingNameNode)) {
          // 嵌套解构，如 { order: { id, total } }
          const newBasePath = basePath ? `${basePath}.${propertyName}` : propertyName
          this.extractDestructuredBindings(bindingNameNode, newBasePath, result, false)
        } else {
          // 普通解构，如 { total }
          const fullPath = basePath ? `${basePath}.${propertyName}` : propertyName
          result.set(bindingName, fullPath)
        }
      }
    }
  }

  /**
   * 分析节点（递归遍历AST）
   */
  private analyzeNode(
    node: Node,
    context: AssignmentAnalysisContext,
    state: {
      currentScope: Map<string, string> // 当前作用域的变量映射
      visitedNodes: Set<Node> // 防止无限递归
      depth: number
    },
  ): void {
    // 防止无限递归和过深嵌套
    if (state.depth > 1000 || state.visitedNodes.has(node)) {
      return
    }

    state.visitedNodes.add(node)

    // 根据节点类型进行不同处理
    switch (node.getKind()) {
      case SyntaxKind.BinaryExpression:
        this.analyzeBinaryExpression(node, context, state)
        break

      case SyntaxKind.VariableStatement:
      case SyntaxKind.VariableDeclarationList:
        // 变量声明列表
        for (const child of node.getChildren()) {
          this.analyzeNode(child, context, {
            ...state,
            depth: state.depth + 1,
          })
        }
        break

      case SyntaxKind.VariableDeclaration:
        this.analyzeVariableDeclaration(node, context, state)
        break

      case SyntaxKind.CallExpression:
        this.analyzeCallExpression(node, context, state)
        break

      case SyntaxKind.ArrowFunction:
      case SyntaxKind.FunctionExpression:
        // 嵌套函数 - 创建新的作用域，继承父作用域的变量映射
        this.analyzeNestedFunction(node, context, state)
        break

      case SyntaxKind.Block:
      case SyntaxKind.ExpressionStatement:
      case SyntaxKind.ReturnStatement:
      case SyntaxKind.IfStatement:
      case SyntaxKind.ForStatement:
      case SyntaxKind.ForOfStatement:
      case SyntaxKind.ForInStatement:
      case SyntaxKind.WhileStatement:
      case SyntaxKind.DoStatement:
      case SyntaxKind.TryStatement:
      case SyntaxKind.SwitchStatement:
      case SyntaxKind.ConditionalExpression:
        // 递归分析子节点
        for (const child of node.getChildren()) {
          this.analyzeNode(child, context, {
            ...state,
            depth: state.depth + 1,
          })
        }
        break

      default:
        // 对于其他节点，只分析其子节点
        for (const child of node.getChildren()) {
          this.analyzeNode(child, context, {
            ...state,
            depth: state.depth + 1,
          })
        }
        break
    }
  }

  /**
   * 分析嵌套函数
   */
  private analyzeNestedFunction(
    node: Node,
    context: AssignmentAnalysisContext,
    state: {
      currentScope: Map<string, string>
      visitedNodes: Set<Node>
      depth: number
    },
  ): void {
    // 嵌套函数创建新的作用域，但继承父作用域的变量映射
    const nestedScope = new Map(state.currentScope)
    const nestedState = {
      currentScope: nestedScope,
      visitedNodes: new Set<Node>(),
      depth: state.depth + 1,
    }

    // 分析函数体
    const body = node.getLastChild()
    if (body) {
      this.analyzeNode(body, context, nestedState)
    }
  }

  /**
   * 分析二元表达式（赋值操作）
   */
  private analyzeBinaryExpression(
    node: Node,
    context: AssignmentAnalysisContext,
    state: {
      currentScope: Map<string, string>
      visitedNodes: Set<Node>
      depth: number
    },
  ): void {
    const operator = node.getChildAtIndex(1)?.getText()

    // 检查是否赋值操作
    if (
      operator === '=' ||
      operator === '+=' ||
      operator === '-=' ||
      operator === '*=' ||
      operator === '/=' ||
      operator === '%=' ||
      operator === '**=' ||
      operator === '<<=' ||
      operator === '>>=' ||
      operator === '>>>=' ||
      operator === '&=' ||
      operator === '|=' ||
      operator === '^=' ||
      operator === '&&=' ||
      operator === '||=' ||
      operator === '??='
    ) {
      const leftSide = node.getFirstChild()
      const rightSide = node.getLastChild()

      if (!leftSide || !rightSide) return

      // 分析赋值目标，获取字段路径
      const fieldPath = this.resolveAssignmentTarget(leftSide, context, state.currentScope)

      if (fieldPath) {
        // 分析赋值类型
        const assignmentType = this.determineAssignmentType(node, rightSide)

        // 更新统计
        if (assignmentType === 'asyncCall') {
          context.assignmentTypes.asyncCall++
        } else if (assignmentType === 'methodCall') {
          context.assignmentTypes.methodCall++
        } else {
          context.assignmentTypes.direct++
        }

        // 构建字段路径节点
        const fieldPathNodes = this.parseFieldPathNodes(fieldPath, context.targetTypeId)

        const assignedField: AssignedField = {
          fullPath: fieldPath,
          fieldPathNodes,
          typeId: fieldPathNodes.at(-1)!.typeId,
          location: this.astParser.getLocationHelper().fromNode(node),
          assignmentType,
        }

        context.assignedFields.push(assignedField)
      }
    }

    // 递归分析子节点
    for (const child of node.getChildren()) {
      this.analyzeNode(child, context, {
        ...state,
        depth: state.depth + 1,
      })
    }
  }

  /**
   * 分析变量声明
   */
  private analyzeVariableDeclaration(
    node: Node,
    context: AssignmentAnalysisContext,
    state: {
      currentScope: Map<string, string>
      visitedNodes: Set<Node>
      depth: number
    },
  ): void {
    const nameNode = node.getFirstChild()
    const initializer = node.getLastChild()

    if (!nameNode) return

    // 处理不同类型的变量声明
    if (nameNode.getKind() === SyntaxKind.Identifier) {
      // 简单变量声明，如 const x = self;
      const varName = nameNode.getText()

      if (initializer) {
        const initPath = this.resolveInitializerPath(initializer, context, state.currentScope)

        if (initPath !== null) {
          state.currentScope.set(varName, initPath)
        }
      }
    } else if (Node.isObjectBindingPattern(nameNode)) {
      // 对象解构，如 const { order, user } = self;
      this.analyzeObjectDestructuring(nameNode, initializer, context, state.currentScope)
    } else if (Node.isArrayBindingPattern(nameNode)) {
      // 数组解构，暂不处理
      // 但为了完整性，递归分析子节点
      for (const child of node.getChildren()) {
        this.analyzeNode(child, context, {
          ...state,
          depth: state.depth + 1,
        })
      }
    }

    // 递归分析子节点
    for (const child of node.getChildren()) {
      this.analyzeNode(child, context, {
        ...state,
        depth: state.depth + 1,
      })
    }
  }

  /**
   * 分析调用表达式
   */
  private analyzeCallExpression(
    node: Node,
    context: AssignmentAnalysisContext,
    state: {
      currentScope: Map<string, string>
      visitedNodes: Set<Node>
      depth: number
    },
  ): void {
    // 检查是否是 Object.assign 调用
    if (Node.isCallExpression(node)) {
      const expression = node.getExpression()

      // 检查是否是 Object.assign 调用
      if (Node.isPropertyAccessExpression(expression)) {
        const propertyName = expression.getName()
        const objectNode = expression.getExpression()

        if (objectNode.getText() === 'Object' && propertyName === 'assign') {
          // 分析 Object.assign 调用，只处理与第一个参数相关的调用
          this.analyzeObjectAssignCall(node, context, state)
          return
        }
      }
    }

    // 检查调用表达式内部是否有赋值
    for (const child of node.getChildren()) {
      this.analyzeNode(child, context, {
        ...state,
        depth: state.depth + 1,
      })
    }
  }

  /**
   * 分析 Object.assign 调用
   */
  private analyzeObjectAssignCall(
    callNode: KindToNodeMappings[SyntaxKind.CallExpression],
    context: AssignmentAnalysisContext,
    state: {
      currentScope: Map<string, string>
      visitedNodes: Set<Node>
      depth: number
    },
  ): void {
    const args = callNode.getArguments()
    if (args.length < 2) {
      return
    }

    // 第一个参数是目标对象
    const targetArg = args[0]

    // 检查目标对象是否与第一个参数相关
    const targetPath = this.resolveObjectAssignTarget(targetArg, context, state.currentScope)

    // 如果目标路径为空或者不是来自第一个参数或其解构变量，则不处理
    if (targetPath === null || !this.isFromFirstParameter(targetPath, context)) {
      return
    }

    // 分析所有源对象（从第二个参数开始）
    const assignedFields: AssignedField[] = []

    for (let i = 1; i < args.length; i++) {
      const sourceArg = args[i]
      const fieldsFromSource = this.analyzeObjectAssignSource(sourceArg, targetPath, context, state)

      assignedFields.push(...fieldsFromSource)
    }

    if (assignedFields.length > 0) {
      // 更新赋值类型统计
      context.assignmentTypes.methodCall++

      // 添加赋值字段，去重
      const uniqueFields = this.getUniqueAssignedFields(assignedFields)
      for (const field of uniqueFields) {
        context.assignedFields.push(field)
      }
    }
  }

  /**
   * 解析 Object.assign 的目标对象并检查是否与第一个参数相关
   */
  private resolveObjectAssignTarget(
    node: Node,
    context: AssignmentAnalysisContext,
    currentScope: Map<string, string>,
  ): string | null {
    // 处理标识符 - 如 self
    if (node.getKind() === SyntaxKind.Identifier) {
      const identifier = node.getText()

      // 检查是否是第一个参数（self）
      if (identifier === context.paramName && !context.paramIsDestructured) {
        return '' // 根路径
      }

      // 检查是否是解构参数（来自第一个参数）
      if (context.destructuredParams.has(identifier)) {
        return context.destructuredParams.get(identifier)!
      }

      // 检查是否在当前作用域中（来自第一个参数的解构变量）
      if (currentScope.has(identifier)) {
        const path = currentScope.get(identifier)!
        // 检查这个变量是否来自第一个参数
        if (this.isPathFromFirstParameter(path, context)) {
          return path
        }
      }

      // 检查是否在上下文的作用域中（来自第一个参数的解构变量）
      if (context.destructuredVars.has(identifier)) {
        const path = context.destructuredVars.get(identifier)!
        if (this.isPathFromFirstParameter(path, context)) {
          return path
        }
      }

      // 其他标识符，不处理
      return null
    }

    // 处理属性访问表达式 - 如 self.order
    if (node.getKind() === SyntaxKind.PropertyAccessExpression) {
      const path = this.resolvePropertyAccessPath(node, context, currentScope)
      if (path && this.isPathFromFirstParameter(path, context)) {
        return path
      }
      return null
    }

    // 处理元素访问表达式 - 如 self['order']
    if (Node.isElementAccessExpression(node)) {
      const path = this.resolveElementAccessPath(node, context, currentScope)
      if (path && this.isPathFromFirstParameter(path, context)) {
        return path
      }
      return null
    }

    return null
  }

  /**
   * 检查路径是否来自第一个参数
   */
  private isPathFromFirstParameter(path: string, context: AssignmentAnalysisContext): boolean {
    // 空路径表示根对象（第一个参数本身）
    if (path === '') {
      return true
    }

    // 检查是否是第一个参数的直接属性
    if (!path.includes('.')) {
      // 简单属性，如 self.order
      return true
    }

    // 检查路径是否以第一个参数或其解构变量开头
    // 对于解构变量，我们需要检查映射关系
    const firstPart = path.split('.')[0]

    // 如果是解构变量名，检查它是否来自第一个参数
    if (context.destructuredParams.has(firstPart)) {
      return true
    }

    // 如果是解构变量，检查它是否来自第一个参数
    if (context.destructuredVars.has(firstPart)) {
      return true
    }

    // 如果是第一个参数本身
    if (firstPart === context.paramName) {
      return true
    }

    // 其他情况，返回 false
    return false
  }

  /**
   * 检查目标路径是否来自第一个参数或其解构变量
   */
  private isFromFirstParameter(targetPath: string, context: AssignmentAnalysisContext): boolean {
    return this.isPathFromFirstParameter(targetPath, context)
  }

  /**
   * 分析 Object.assign 的源对象
   */
  private analyzeObjectAssignSource(
    sourceNode: Node,
    targetPath: string,
    context: AssignmentAnalysisContext,
    state: {
      currentScope: Map<string, string>
      visitedNodes: Set<Node>
      depth: number
    },
  ): AssignedField[] {
    const assignedFields: AssignedField[] = []

    // 处理对象字面量
    if (sourceNode.getKind() === SyntaxKind.ObjectLiteralExpression) {
      // 分析对象字面量的属性
      const properties = sourceNode.asKind(SyntaxKind.ObjectLiteralExpression)!.getProperties()

      for (const property of properties) {
        let propertyName = ''
        let location: Location

        if (property.getKind() === SyntaxKind.PropertyAssignment) {
          const propertyNameNode = property.getFirstChild()
          if (!propertyNameNode) continue

          propertyName = propertyNameNode.getText().replace(/^['"]|['"]$/g, '')
          location = this.astParser.getLocationHelper().fromNode(property)
        } else if (property.getKind() === SyntaxKind.ShorthandPropertyAssignment) {
          // 处理简写属性，如 { total, items }
          propertyName = property.getText()
          location = this.astParser.getLocationHelper().fromNode(property)
        } else if (property.getKind() === SyntaxKind.SpreadAssignment) {
          // 处理展开运算符，如 { ...otherObj }
          // 这里我们标记为所有字段，因为不知道具体有哪些字段

          const fullPath = targetPath === '' ? '*' : `${targetPath}.*`

          // 构建字段路径节点
          const fieldPathNodes = this.parseFieldPathNodes(fullPath, context.targetTypeId)

          const assignedField: AssignedField = {
            fullPath,
            fieldPathNodes,
            typeId: fieldPathNodes.at(-1)?.typeId || context.targetTypeId,
            location: this.astParser.getLocationHelper().fromNode(property),
            assignmentType: 'methodCall',
            isAllFields: true,
          }
          assignedFields.push(assignedField)
          continue
        } else {
          continue
        }

        // 构建完整路径
        let fullPath: string
        if (targetPath === '') {
          // 目标路径为空，表示是根对象，如 Object.assign(self, ...)
          fullPath = propertyName
        } else {
          // 目标路径不为空，如 Object.assign(self.order, ...)
          fullPath = `${targetPath}.${propertyName}`
        }

        // 构建字段路径节点
        const fieldPathNodes = this.parseFieldPathNodes(fullPath, context.targetTypeId)

        const assignedField: AssignedField = {
          fullPath,
          fieldPathNodes,
          typeId: fieldPathNodes.at(-1)!.typeId,
          location,
          assignmentType: 'methodCall',
        }

        assignedFields.push(assignedField)
      }
    }
    // 处理标识符或其他表达式（认为是赋值所有字段）
    else {
      // 对于非字面量，认为会赋值所有字段

      const fullPath = targetPath === '' ? '*' : `${targetPath}.*`

      // 构建字段路径节点
      const fieldPathNodes = this.parseFieldPathNodes(fullPath, context.targetTypeId)

      const assignedField: AssignedField = {
        fullPath,
        fieldPathNodes,
        typeId: fieldPathNodes.at(-1)?.typeId || context.targetTypeId,
        location: this.astParser.getLocationHelper().fromNode(sourceNode),
        assignmentType: 'methodCall',
        isAllFields: true, // 添加标记表示所有字段
      }

      assignedFields.push(assignedField)
    }

    return assignedFields
  }

  /**
   * 获取唯一的赋值字段（去重）
   */
  private getUniqueAssignedFields(fields: AssignedField[]): AssignedField[] {
    const uniqueMap = new Map<string, AssignedField>()

    for (const field of fields) {
      // 对于标记为所有字段的情况，如果有具体的字段，优先保留具体字段
      if (field.isAllFields) {
        // 如果已经有具体字段，跳过这个"所有字段"的标记
        const hasSpecificFields = Array.from(uniqueMap.values()).some(
          (f) => !f.isAllFields && f.fullPath.startsWith(field.fullPath.replace('.*', '')),
        )
        if (hasSpecificFields) {
          continue
        }
      }

      // 如果已经有"所有字段"标记，跳过具体字段
      if (!field.isAllFields) {
        const allFieldsKey = field.fullPath.split('.')[0] + '.*'
        if (uniqueMap.has(allFieldsKey)) {
          continue
        }
      }

      uniqueMap.set(field.fullPath, field)
    }

    return Array.from(uniqueMap.values())
  }

  /**
   * 解析初始化器路径
   */
  private resolveInitializerPath(
    initializer: Node,
    context: AssignmentAnalysisContext,
    currentScope: Map<string, string>,
  ): string | null {
    if (initializer.getKind() === SyntaxKind.Identifier) {
      const identifier = initializer.getText()

      // 检查是否是参数
      if (identifier === context.paramName && !context.paramIsDestructured) {
        return '' // 根路径
      }

      // 检查是否是解构参数
      if (context.destructuredParams.has(identifier)) {
        return context.destructuredParams.get(identifier)!
      }

      // 检查是否在当前作用域中
      if (currentScope.has(identifier)) {
        return currentScope.get(identifier)!
      }

      // 检查是否在上下文的作用域中
      if (context.destructuredVars.has(identifier)) {
        return context.destructuredVars.get(identifier)!
      }
    } else if (initializer.getKind() === SyntaxKind.PropertyAccessExpression) {
      // 属性访问，如 const x = self.order;
      return this.resolvePropertyAccessPath(initializer, context, currentScope)
    }

    return null
  }

  /**
   * 分析对象解构
   */
  private analyzeObjectDestructuring(
    bindingPattern: KindToNodeMappings[SyntaxKind.ObjectBindingPattern],
    initializer: Node | undefined,
    context: AssignmentAnalysisContext,
    currentScope: Map<string, string>,
  ): void {
    if (!initializer) return

    // 解析初始化器的根路径
    const basePath = this.resolveInitializerPath(initializer, context, currentScope)
    if (basePath === null) return

    // 提取解构绑定
    this.extractDestructuredBindingsFromPattern(bindingPattern, basePath, currentScope, context)
  }

  /**
   * 从解构模式提取绑定
   */
  private extractDestructuredBindingsFromPattern(
    bindingPattern: KindToNodeMappings[SyntaxKind.ObjectBindingPattern],
    basePath: string,
    currentScope: Map<string, string>,
    context: AssignmentAnalysisContext,
  ): void {
    for (const element of bindingPattern.getElements()) {
      if (element.getKind() === SyntaxKind.BindingElement) {
        const propertyNameNode = element.getFirstChild()
        const bindingNameNode = element.getLastChild()

        if (!propertyNameNode || !bindingNameNode) continue

        const propertyName = propertyNameNode.getText()
        const bindingName = bindingNameNode.getText()

        // 构建完整路径
        const fullPath = basePath === '' ? propertyName : `${basePath}.${propertyName}`

        if (Node.isObjectBindingPattern(bindingNameNode)) {
          // 嵌套解构，如 const { order: { id, total } } = self;
          this.extractDestructuredBindingsFromPattern(
            bindingNameNode,
            fullPath,
            currentScope,
            context,
          )
        } else if (Node.isArrayBindingPattern(bindingNameNode)) {
          // 数组解构，暂不处理
          continue
        } else {
          // 普通绑定或重命名绑定
          currentScope.set(bindingName, fullPath)
          // 同时记录到上下文，用于嵌套函数
          context.destructuredVars.set(bindingName, fullPath)
        }
      }
    }
  }

  /**
   * 解析赋值目标，获取字段路径 - 核心方法
   */
  private resolveAssignmentTarget(
    node: Node,
    context: AssignmentAnalysisContext,
    currentScope: Map<string, string>,
  ): string {
    // 处理属性访问表达式，如 self.total, order.total, user.info.name
    if (node.getKind() === SyntaxKind.PropertyAccessExpression) {
      return this.resolvePropertyAccessPath(node, context, currentScope)
    }

    // 处理元素访问表达式（数组），如 items[0].price 或 user['name']
    if (Node.isElementAccessExpression(node)) {
      return this.resolveElementAccessPath(node, context, currentScope)
    }

    // 标识符，可能是对解构变量的直接赋值，应该排除
    if (node.getKind() === SyntaxKind.Identifier) {
      const identifier = node.getText()

      // 检查是否是解构变量或参数
      if (this.isDestructuredVariable(identifier, context, currentScope)) {
        return '' // 空字符串表示应该排除
      }

      // 其他标识符，不分析
      return ''
    }

    return ''
  }

  /**
   * 解析属性访问路径
   */
  private resolvePropertyAccessPath(
    node: Node,
    context: AssignmentAnalysisContext,
    currentScope: Map<string, string>,
  ): string {
    const parts: string[] = []
    let current: Node | undefined = node
    let objectNode: Node | undefined

    // 遍历属性链，收集所有属性名
    while (current) {
      if (current.getKind() === SyntaxKind.PropertyAccessExpression) {
        const propertyName = current.getLastChild()?.getText()
        if (propertyName) {
          parts.unshift(propertyName)
        }
        current = current.getFirstChild()
      } else if (current.getKind() === SyntaxKind.Identifier) {
        objectNode = current
        break
      } else if (current.getKind() === SyntaxKind.ThisKeyword) {
        // this 关键字，暂不处理
        return ''
      } else {
        // 其他节点类型，暂不处理
        return ''
      }
    }

    if (!objectNode || objectNode.getKind() !== SyntaxKind.Identifier) {
      return ''
    }

    const objectName = objectNode.getText()

    // 解析对象的基础路径
    const basePath = this.resolveIdentifierPath(objectName, context, currentScope)
    if (basePath === null) {
      return '' // 无法解析基础路径
    }

    // 如果基础路径是空字符串且没有属性部分，表示对参数的直接赋值，应该排除
    if (basePath === '' && parts.length === 0) {
      return ''
    }

    // 组合完整路径
    if (basePath === '') {
      return parts.join('.')
    } else if (parts.length > 0) {
      return `${basePath}.${parts.join('.')}`
    } else {
      return basePath
    }
  }

  /**
   * 解析元素访问路径（数组访问）
   */
  private resolveElementAccessPath(
    node: KindToNodeMappings[SyntaxKind.ElementAccessExpression],
    context: AssignmentAnalysisContext,
    currentScope: Map<string, string>,
  ): string {
    // 获取数组表达式和索引
    const expression = node.getExpression()
    const argument = node.getArgumentExpression()

    if (!expression || !argument) return ''

    // 处理字符串字面量索引
    if (argument.getKind() === SyntaxKind.StringLiteral) {
      const index = argument.getText().replace(/^['"]|['"]$/g, '')

      // 递归解析表达式部分
      if (expression.getKind() === SyntaxKind.PropertyAccessExpression) {
        const basePath = this.resolvePropertyAccessPath(expression, context, currentScope)
        if (basePath) {
          return `${basePath}.${index}`
        }
      } else if (expression.getKind() === SyntaxKind.Identifier) {
        const basePath = this.resolveIdentifierPath(expression.getText(), context, currentScope)
        if (basePath) {
          return `${basePath}.${index}` // 将 ['name'] 转换为 .name
        }
      }
    }

    // 处理数字索引
    else if (argument.getKind() === SyntaxKind.NumericLiteral) {
      const index = argument.getText()

      // 递归解析表达式部分
      if (expression.getKind() === SyntaxKind.PropertyAccessExpression) {
        const basePath = this.resolvePropertyAccessPath(expression, context, currentScope)
        if (basePath) {
          return `${basePath}[${index}]`
        }
      } else if (expression.getKind() === SyntaxKind.Identifier) {
        const basePath = this.resolveIdentifierPath(expression.getText(), context, currentScope)
        if (basePath) {
          return `${basePath}[${index}]`
        }
      }
    }

    // 动态索引或其他复杂情况，暂不处理
    return ''
  }

  /**
   * 解析标识符路径
   */
  private resolveIdentifierPath(
    identifier: string,
    context: AssignmentAnalysisContext,
    currentScope: Map<string, string>,
  ): string | null {
    // 检查是否是参数
    if (identifier === context.paramName && !context.paramIsDestructured) {
      return '' // 根路径
    }

    // 检查是否是解构参数
    if (context.destructuredParams.has(identifier)) {
      return context.destructuredParams.get(identifier)!
    }

    // 检查是否在当前作用域中
    if (currentScope.has(identifier)) {
      return currentScope.get(identifier)!
    }

    // 检查是否在上下文的作用域中（用于嵌套函数）
    if (context.destructuredVars.has(identifier)) {
      return context.destructuredVars.get(identifier)!
    }

    // 未找到，返回 null
    return null
  }

  /**
   * 检查是否是解构变量
   */
  private isDestructuredVariable(
    identifier: string,
    context: AssignmentAnalysisContext,
    currentScope: Map<string, string>,
  ): boolean {
    // 检查是否是参数
    if (identifier === context.paramName) {
      return true
    }

    // 检查是否是解构参数
    if (context.destructuredParams.has(identifier)) {
      return true
    }

    // 检查是否在当前作用域中
    if (currentScope.has(identifier)) {
      return true
    }

    // 检查是否在上下文的作用域中
    if (context.destructuredVars.has(identifier)) {
      return true
    }

    return false
  }

  /**
   * 确定赋值类型 - 修改版本，考虑 Object.assign
   */
  private determineAssignmentType(
    assignmentNode: Node,
    rightSide: Node,
  ): AssignedField['assignmentType'] {
    // 检查是否是 Object.assign 调用
    if (rightSide.getKind() === SyntaxKind.CallExpression) {
      const callExpr = rightSide.asKind(SyntaxKind.CallExpression)!
      const expression = callExpr.getExpression()

      // 检查是否是 Object.assign 调用
      if (Node.isPropertyAccessExpression(expression)) {
        const propertyName = expression.getName()
        const objectNode = expression.getExpression()

        if (objectNode.getText() === 'Object' && propertyName === 'assign') {
          return 'methodCall'
        }
      }
    }

    // 检查赋值语句是否在 await 表达式中
    let currentNode: Node | undefined = assignmentNode
    while (currentNode) {
      if (currentNode.getKind() === SyntaxKind.AwaitExpression) {
        return 'asyncCall'
      }
      currentNode = currentNode.getParent()
    }

    // 检查右边是否包含 await 表达式
    const hasAwait = this.containsAwaitExpression(rightSide)
    if (hasAwait) {
      return 'asyncCall'
    }

    // 检查是否是方法调用
    if (rightSide.getKind() === SyntaxKind.CallExpression) {
      return 'methodCall'
    }

    // 检查右边是否包含方法调用
    const hasMethodCall = this.containsMethodCall(rightSide)
    if (hasMethodCall) {
      return 'methodCall'
    }

    return 'direct'
  }

  /**
   * 检查是否包含 await 表达式
   */
  private containsAwaitExpression(node: Node): boolean {
    let found = false

    const traverse = (currentNode: Node) => {
      if (found) return

      if (currentNode.getKind() === SyntaxKind.AwaitExpression) {
        found = true
        return
      }

      for (const child of currentNode.getChildren()) {
        traverse(child)
        if (found) break
      }
    }

    traverse(node)
    return found
  }

  /**
   * 检查是否包含方法调用
   */
  private containsMethodCall(node: Node): boolean {
    let found = false

    const traverse = (currentNode: Node) => {
      if (found) return

      if (currentNode.getKind() === SyntaxKind.CallExpression) {
        found = true
        return
      }

      for (const child of currentNode.getChildren()) {
        traverse(child)
        if (found) break
      }
    }

    traverse(node)
    return found
  }

  /**
   * 解析字段路径字符串为节点数组
   */
  private parseFieldPathNodes(fullPath: string, targetTypeId: string): FieldPathNode[] {
    const nodes: FieldPathNode[] = []

    if (fullPath) {
      const parts = fullPath.split('.')
      // 从类型定义中查找字段类型
      for (const name of parts) {
        if (name !== '*') {
          targetTypeId = this.resolveFieldType(name, targetTypeId)
        }

        nodes.push({
          name,
          typeId: targetTypeId,
        })
      }
    }

    return nodes
  }

  /**
   * 解析字段类型
   */
  private resolveFieldType(fieldName: string, targetTypeId: string): string {
    const typeDef = this.context.typeDefinitions.get(targetTypeId)
    if (typeDef) {
      const fieldDef = typeDef.fields?.find((fieldDef) => fieldDef.name === fieldName)
      if (fieldDef) {
        return fieldDef.typeId
      }
    }
    // 这里使用目标类型ID加上字段路径作为临时类型ID
    return `${targetTypeId}.${fieldName}`
  }

  /**
   * 提取字段依赖关系
   */
  private extractFieldDependencies(ruleDef: RuleDefinition): FieldDependency[] {
    const dependencies: FieldDependency[] = []

    // 收集所有观察字段并标记是否为叶子节点
    const observedFields = this.collectObservedFields(ruleDef.observedFieldTree)

    // 为每个赋值字段创建依赖关系
    for (const assignedField of ruleDef.assignedFields) {
      for (const observedField of observedFields) {
        dependencies.push({
          observedField: observedField.fullPath,
          affectedField: assignedField.fullPath,
          ruleId: ruleDef.id,
          ruleName: ruleDef.name,
          targetTypeId: ruleDef.targetTypeId,
          targetTypeName: ruleDef.targetTypeName,
          metaSymbols: observedField.metaSymbols,
          observedFieldIsLeaf: observedField.isLeaf || undefined,
        })
      }
    }

    return dependencies
  }

  /**
   * 收集所有观察字段并标记是否为叶子节点
   */
  private collectObservedFields(node: ObservedFieldNode): Array<{
    fullPath: string
    metaSymbols?: MetaSymbol[]
    isLeaf: boolean
  }> {
    const fields: Array<{
      fullPath: string
      metaSymbols?: MetaSymbol[]
      isLeaf: boolean
    }> = []

    // 如果不是根节点，添加到列表中
    if (node.fullPath) {
      // 判断是否为叶子节点：没有子节点
      const isLeaf = !node.children || node.children.length === 0

      fields.push({
        fullPath: node.fullPath,
        metaSymbols: node.metaSymbols,
        isLeaf,
      })
    }

    // 递归收集子节点
    if (node.children) {
      for (const child of node.children) {
        fields.push(...this.collectObservedFields(child))
      }
    }

    return fields
  }

  /**
   * 解析元符号
   */
  private async parseMetaSymbol(
    propertyNode: Node,
    symbolName: string,
    location: Location,
  ): Promise<MetaSymbol | null> {
    try {
      // 验证元符号名称
      if (!CONSTANTS.META_SYMBOLS.includes(symbolName as any)) {
        this.logger.warn(`Unrecognized meta symbol in ruledef: ${symbolName}`, undefined, location)
      }

      return {
        name: symbolName as `@${string}`,
        location,
      }
    } catch (error) {
      this.logger.error(`Failed to parse meta symbol ${symbolName}: ${error}`, undefined, location)
      return null
    }
  }

  /**
   * 获取属性名称
   */
  private getPropertyName(propertyNode: Node): string {
    if (propertyNode.getKind() === SyntaxKind.PropertyAssignment) {
      const nameNode = propertyNode.getFirstChild()
      if (nameNode) {
        return nameNode.getText().replace(/^['"]|['"]$/g, '')
      }
    } else if (propertyNode.getKind() === SyntaxKind.ShorthandPropertyAssignment) {
      return propertyNode.getText()
    }

    return ''
  }

  /**
   * 解析外部类型引用
   */
  private resolveExternalTypeReference(externalTypeId: string): string {
    const [modulePath, startLine, , typeName] = externalTypeId.split(':')

    if (startLine !== '0') {
      return externalTypeId
    }

    const types = this.context.fileToTypes.get(modulePath)
    const typeId = types?.find((typeId) => {
      const typeParts = typeId.split(':')
      if (typeParts.length === 4 && typeParts[0] === modulePath && typeParts[3] === typeName) {
        const typeDef = this.context.typeDefinitions.get(typeId)
        if (typeDef?.isExported) {
          return true
        }
      }
      return false
    })

    return typeId || externalTypeId
  }

  /**
   * 创建错误对象
   */
  private createError(
    code: string,
    message: string,
    location: Location,
    node?: Node,
  ): AnalysisError {
    const nodeInfo: AstNodeInfo | undefined = node
      ? {
          kind: SyntaxKind[node.getKind()],
          text: node.getText().substring(0, 100),
          location,
        }
      : undefined

    return {
      code,
      message,
      location,
      severity: 'error',
      node: nodeInfo,
    }
  }

  /**
   * 添加类型到规则的映射
   */
  private addTypeToRuleMapping(typeId: string, ruleId: string): void {
    if (!this.typeToRules.has(typeId)) {
      this.typeToRules.set(typeId, [])
    }

    const rules = this.typeToRules.get(typeId)!
    if (!rules.includes(ruleId)) {
      rules.push(ruleId)
    }
  }

  /**
   * 添加文件到规则的映射
   */
  private addFileToRuleMapping(filePath: string, ruleId: string): void {
    if (!this.fileToRules.has(filePath)) {
      this.fileToRules.set(filePath, [])
    }

    const rules = this.fileToRules.get(filePath)!
    if (!rules.includes(ruleId)) {
      rules.push(ruleId)
    }
  }
}

/**
 * 规则分析器工厂
 */
export class RuledefAnalyzerFactory {
  /**
   * 创建规则分析器
   */
  static create(astParser: AstParser, context: AnalysisContext): RuledefAnalyzer {
    return new RuledefAnalyzer(astParser, context)
  }
}
