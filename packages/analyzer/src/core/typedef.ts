/**
 * 类型定义分析器
 * 用于分析源码中的 typedef 定义，提取类型信息、元符号、依赖关系等
 */

import { AstParser } from '@/parser/ast-parser'
import { FunctionCallVisitor } from '@/parser/visitor'
import type {
  AnalysisContext,
  AnalysisError,
  AstNodeInfo,
  FieldDefinition,
  Location,
  MetaSymbol,
  SymbolReferenceInfo,
  TypeDefinition,
  TypeExtractionResult,
  TypeReferenceInfo,
} from '@/types'
import { CONSTANTS, ErrorCodes } from '@/types'
import { createLogger, Logger } from '@/utils/logger'
import path from 'path'
import { KindToNodeMappings, Node, SyntaxKind } from 'ts-morph'

/**
 * 类型提取选项
 */
export interface TypeExtractionOptions {}

/**
 * 类型依赖解析器
 */
export interface TypeDependencyResolver {
  /** 解析类型引用 */
  resolveTypeReference(typeName: string, context: TypeResolutionContext): TypeReferenceInfo
  /** 检查类型是否已定义 */
  isTypeDefined(typeId: string): boolean
  /** 获取类型定义 */
  getTypeDefinition(typeId: string): TypeDefinition | undefined
}

/**
 * 类型解析上下文
 */
export interface TypeResolutionContext {
  /** 当前文件路径 */
  filePath: string
  /** 当前解析位置 */
  location: Location
  /** 父类型ID（如果是嵌套类型） */
  parentTypeId?: string
  /** 导入映射 [导入名 -> 模块路径] */
  imports: Map<string, string>
}

const CONTAINER_KINDS = new Set([
  // 函数类
  SyntaxKind.FunctionDeclaration,
  SyntaxKind.FunctionExpression,
  SyntaxKind.ArrowFunction,
  SyntaxKind.MethodDeclaration,

  // 类
  SyntaxKind.ClassDeclaration,

  // 对象字面量
  SyntaxKind.ObjectLiteralExpression,

  // 块级作用域
  SyntaxKind.Block,
  SyntaxKind.IfStatement,
  SyntaxKind.SwitchStatement,
  SyntaxKind.ForStatement,
  SyntaxKind.ForInStatement,
  SyntaxKind.ForOfStatement,
  SyntaxKind.WhileStatement,
  SyntaxKind.DoStatement,
  SyntaxKind.TryStatement,
  SyntaxKind.CatchClause,
])

/**
 * 基于 TypeScript 符号系统的类型解析器
 * 用于跟踪和解析代码中的类型定义和引用关系
 */
export class TypeSymbolResolver {
  /** 日志记录器实例 */
  private logger: Logger

  constructor(
    /** AST解析器实例，用于解析源代码 */
    private astParser: AstParser,
    /** 分析上下文，包含当前分析的环境信息 */
    private context: AnalysisContext,
  ) {
    this.logger = createLogger('TypeSymbolResolver', context)
  }

  /**
   * 通过标识符节点查找类型定义
   * @param identifierNode 标识符AST节点
   * @param filePath 当前文件路径
   * @returns 符号引用信息或null（如果找不到）
   */
  resolveTypeByIdentifier(
    identifierNode: KindToNodeMappings[SyntaxKind.Identifier],
    filePath: string,
  ): SymbolReferenceInfo | null {
    // 获取符号的引用栈（所有引用位置）
    const stack = this.resolveReferenceStack(identifierNode, filePath)
    if (stack) {
      const start = identifierNode.getStart()
      // 从后向前遍历引用栈，找到包含当前节点的引用
      for (let i = stack.length; i > 0; ) {
        const referenceInfo = stack[--i]
        if (start < referenceInfo.left.getStart()) {
          continue
        }
        return referenceInfo
      }
    }
    return null
  }

  /**
   * 解析标识符的引用栈
   * 查找该符号在代码中的所有引用位置
   * @private
   */
  private resolveReferenceStack(
    identifierNode: KindToNodeMappings[SyntaxKind.Identifier],
    filePath: string,
  ): SymbolReferenceInfo[] | null {
    const symbol = identifierNode.getSymbol()
    if (!symbol) {
      return null
    }
    // 检查缓存，避免重复计算
    if (this.context.symbolReferenceRegistry.has(symbol)) {
      return this.context.symbolReferenceRegistry.get(symbol)!
    }

    // 存储未解析的标识符（用于递归解析）
    const unresolvedIdentifier: KindToNodeMappings[SyntaxKind.Identifier][] = []
    // 引用栈，存储所有找到的引用信息
    const referenceStack: SymbolReferenceInfo[] = []
    // 查找所有引用位置
    const references = identifierNode.findReferences()

    for (const reference of references) {
      for (const referenceEntry of reference.getReferences()) {
        // 只处理当前文件的引用
        if (referenceEntry.getSourceFile().getFilePath() !== filePath) {
          continue
        }

        const node = referenceEntry.getNode()
        let parent = node.getParent()
        if (Node.isAsExpression(parent) || Node.isTypeAssertion(parent)) {
          parent = parent.getParent()
        }

        // 处理变量声明
        if (Node.isVariableDeclaration(parent)) {
          const left = parent.getNameNode()
          const right = parent.getInitializer()
          if (right) {
            const referenceInfo = this.analyzeExpression(node, left, right, filePath)
            if (referenceInfo) {
              // 检查是否是导出声明
              const variableStatement = parent.getFirstAncestorByKind(SyntaxKind.VariableStatement)
              if (variableStatement?.hasModifier(SyntaxKind.ExportKeyword)) {
                referenceInfo.isExported = true
              }
              referenceStack.push(referenceInfo)
            }
          }
        }
        // 处理赋值表达式
        else if (Node.isBinaryExpression(parent)) {
          if (parent.getOperatorToken().getKind() === SyntaxKind.EqualsToken) {
            const left = parent.getLeft()
            const right = parent.getRight()
            const referenceInfo = this.analyzeExpression(node, left, right, filePath)
            if (referenceInfo) {
              referenceStack.push(referenceInfo)
            }
          }
        }
        // 处理导入语句中的具名导入
        else if (Node.isImportSpecifier(parent)) {
          const imp = parent.getFirstAncestorByKind(SyntaxKind.ImportDeclaration)!
          let modulePath =
            (!imp.getModuleSpecifierSourceFile()?.isFromExternalLibrary() &&
              imp.getModuleSpecifierSourceFile()?.getFilePath()) ||
            imp.getModuleSpecifierValue()
          modulePath = this.astParser.getPathResolver().resolve(modulePath, filePath) || modulePath
          const isUnresolved = !!imp.getModuleSpecifierSourceFile() || path.isAbsolute(modulePath)
          const name = parent.getName()
          const typeRef: TypeReferenceInfo = {
            id: this.astParser.getIdGenerator().generateExternalTypeId(modulePath, name),
            name,
            source: isUnresolved ? 'local' : 'external',
            externalInfo: {
              module: modulePath,
              originalName: name,
            },
          }
          referenceStack.push({
            typeRef,
            left: node,
            right: parent.getNameNode(),
            isExported: true,
            isUnresolved,
          })
        }
        // 处理默认导入
        else if (Node.isImportClause(parent)) {
          const imp = parent.getFirstAncestorByKind(SyntaxKind.ImportDeclaration)!
          let modulePath =
            (!imp.getModuleSpecifierSourceFile()?.isFromExternalLibrary() &&
              imp.getModuleSpecifierSourceFile()?.getFilePath()) ||
            imp.getModuleSpecifierValue()
          modulePath = this.astParser.getPathResolver().resolve(modulePath, filePath) || modulePath
          const isUnresolved = !!imp.getModuleSpecifierSourceFile() || path.isAbsolute(modulePath)
          const name = 'default'
          const typeRef: TypeReferenceInfo = {
            id: this.astParser.getIdGenerator().generateExternalTypeId(modulePath, name),
            name,
            source: isUnresolved ? 'local' : 'external',
            externalInfo: {
              module: modulePath,
              originalName: name,
            },
          }
          referenceStack.push({
            typeRef,
            left: node,
            right: parent,
            isExported: true,
            isUnresolved,
          })
        } else if (Node.isNamedImports(parent)) {
          const imp = parent.getFirstAncestorByKind(SyntaxKind.ImportDeclaration)!
          let modulePath =
            (!imp.getModuleSpecifierSourceFile()?.isFromExternalLibrary() &&
              imp.getModuleSpecifierSourceFile()?.getFilePath()) ||
            imp.getModuleSpecifierValue()
          modulePath = this.astParser.getPathResolver().resolve(modulePath, filePath) || modulePath
          const isUnresolved = !!imp.getModuleSpecifierSourceFile() || path.isAbsolute(modulePath)
          const name = identifierNode.getText()
          const typeRef: TypeReferenceInfo = {
            id: this.astParser.getIdGenerator().generateExternalTypeId(modulePath, name),
            name,
            source: isUnresolved ? 'local' : 'external',
            externalInfo: {
              module: modulePath,
              originalName: name,
            },
          }
          referenceStack.push({
            typeRef,
            left: node,
            right: parent,
            isExported: true,
            isUnresolved,
          })
        }
        // 处理typedef调用（可能是自定义类型定义）
        else if (Node.isCallExpression(parent)) {
          if (
            parent.getExpression().getText() === 'typedef' &&
            parent.getArguments()[1] === node &&
            Node.isVariableDeclaration(parent.getParent())
          ) {
            unresolvedIdentifier.push(parent.getParent()!.getFirstChild()!)
          }
        }
      }
    }

    // 如果找到了引用信息
    if (referenceStack.length) {
      // 缓存结果
      this.context.symbolReferenceRegistry.set(symbol, referenceStack)

      // 第一遍遍历：处理外部引用和位置信息
      let lastReferenceInfo: SymbolReferenceInfo | null = null
      for (const referenceInfo of referenceStack) {
        if (referenceInfo.typeRef.externalInfo) {
          lastReferenceInfo = referenceInfo
          continue
        }
        if (referenceInfo.isRight) {
          if (lastReferenceInfo) {
            if (lastReferenceInfo.typeRef.externalInfo) {
              // 继承外部类型引用
              referenceInfo.typeRef = lastReferenceInfo.typeRef
              referenceInfo.isExported = lastReferenceInfo.isExported
              referenceInfo.isUnresolved = lastReferenceInfo.isUnresolved
            } else if (lastReferenceInfo.typeRef.location) {
              // 继承位置信息
              referenceInfo.typeRef.location = lastReferenceInfo.typeRef.location
            }
          }
          continue
        }
        // 生成本地类型的ID
        const { typeRef } = referenceInfo
        if (typeRef.location) {
          typeRef.id = this.astParser
            .getIdGenerator()
            .generateTypeId(filePath, typeRef.location, typeRef.name)
        }
        lastReferenceInfo = referenceInfo
      }

      // 第二遍遍历：从后向前，处理类型继承和ID生成
      lastReferenceInfo = null
      for (let i = referenceStack.length; i > 0; ) {
        const referenceInfo = referenceStack[--i]
        if (referenceInfo.typeRef.externalInfo) {
          continue
        }
        if (referenceInfo.isRight) {
          // 为右侧引用生成类型ID
          const { typeRef, left } = referenceInfo
          typeRef.name = left.getText()
          typeRef.id = this.astParser
            .getIdGenerator()
            .generateTypeId(filePath, typeRef.location!, typeRef.name)
        } else if (lastReferenceInfo) {
          // 继承前一个引用的类型信息
          referenceInfo.typeRef = lastReferenceInfo.typeRef
          referenceInfo.isExported = lastReferenceInfo.isExported
          referenceInfo.isUnresolved = lastReferenceInfo.isUnresolved
        }
        if (referenceInfo.typeRef.id) {
          lastReferenceInfo = referenceInfo
        }
      }

      // 递归解析未解析的标识符
      for (const identifierNode of unresolvedIdentifier) {
        this.resolveReferenceStack(identifierNode, filePath)
      }
      return referenceStack
    }
    return null
  }

  /**
   * 分析表达式，提取类型引用信息
   * @private
   */
  private analyzeExpression(
    currentNode: Node, // 当前分析的节点
    left: Node, // 左侧节点
    right: Node, // 右侧节点
    filePath: string, // 文件路径
  ): SymbolReferenceInfo | null {
    if (Node.isAsExpression(right) || Node.isTypeAssertion(right)) {
      right = right.getExpression()
    }
    // 处理typedef调用（自定义类型定义）
    if (Node.isCallExpression(right)) {
      if (right.getExpression().getText() === 'typedef') {
        const args = right.getArguments()
        if (args.length >= 2) {
          let identifierNode = args[1]
          if (Node.isAsExpression(identifierNode) || Node.isTypeAssertion(identifierNode)) {
            identifierNode = identifierNode.getExpression()
          }
          // 尝试解析typedef引用的标识符
          const stack = this.resolveReferenceStack(
            identifierNode.asKind(SyntaxKind.Identifier)!,
            filePath,
          )
          if (stack) {
            const referenceInfo = stack[0]
            if (referenceInfo.typeRef.externalInfo) {
              // 返回外部类型引用
              return {
                typeRef: referenceInfo.typeRef,
                left,
                right: referenceInfo.right,
                isExported: referenceInfo.isExported,
                isUnresolved: referenceInfo.isUnresolved,
              }
            } else {
              // 创建本地类型引用
              stack.length = 0
              stack[0] = {
                typeRef: {
                  id: '',
                  name: currentNode.getText(),
                  source: 'local',
                  location: this.astParser.getLocationHelper().fromNode(right),
                },
                left,
                right,
              }
              return stack[0]
            }
          }
        }
        // 无法解析typedef引用时，创建本地类型
        return {
          typeRef: {
            id: '',
            name: currentNode.getText(),
            source: 'local',
            location: this.astParser.getLocationHelper().fromNode(right),
          },
          left,
          right,
        }
      }
    }
    // 处理标识符到标识符的赋值（类型别名）
    else if (currentNode === left && Node.isIdentifier(right)) {
      const stack = this.resolveReferenceStack(right, filePath)
      if (stack) {
        for (let i = stack.length; i > 0; ) {
          const referenceInfo = stack[--i]
          if (left !== referenceInfo.left) {
            continue
          }
          if (referenceInfo.typeRef.externalInfo) {
            return {
              typeRef: referenceInfo.typeRef,
              left,
              right,
              isExported: referenceInfo.isExported,
              isUnresolved: referenceInfo.isUnresolved,
            }
          }
          // 创建本地类型引用，继承位置信息
          return {
            typeRef: {
              id: '',
              name: currentNode.getText(),
              source: 'local',
              location: referenceInfo.typeRef.location,
            },
            left,
            right,
          }
        }
      }
    }
    // 处理右侧引用（值引用）
    else if (currentNode === right) {
      return {
        typeRef: {
          id: '',
          name: left.getText(),
          source: 'local',
        },
        left,
        right,
        isRight: true, // 标记为右侧引用
      }
    }
    return null
  }
}

/**
 * 类型定义分析器
 */
export class TypedefAnalyzer {
  private logger: Logger
  private typeDependencies = new Map<string, string[]>()
  private typeDefinitions = new Map<string, TypeDefinition>()
  private typeRegistry = new Map<string, TypeReferenceInfo>()
  private fileToTypes = new Map<string, string[]>()
  // 只需要存储未解析的引用信息
  private unresolvedReferences: Array<{
    typeId: string
    fieldIndex?: number // 如果是 fields 数组中的索引
    externalRef: TypeReferenceInfo // 外部引用，如 "./other-file:0:0:SomeType"
  }> = []
  private unresolvedTypes: Array<{
    typeId: string
    externalRef: TypeReferenceInfo // 外部引用，如 "./other-file:0:0:SomeType"
  }> = []
  private typeSymbolResolver: TypeSymbolResolver

  constructor(
    private astParser: AstParser,
    private context: AnalysisContext,
  ) {
    this.logger = createLogger('TypedefAnalyzer', context)
    this.typeSymbolResolver = new TypeSymbolResolver(astParser, context)
  }

  /**
   * 分析所有文件中的类型定义
   */
  async analyzeAll(options: TypeExtractionOptions = {}): Promise<{
    typeDefinitions: Map<string, TypeDefinition>
    typeDependencies: Map<string, string[]>
    typeRegistry: Map<string, TypeReferenceInfo>
    fileToTypes: Map<string, string[]>
    errors: AnalysisError[]
  }> {
    const defaultOptions: TypeExtractionOptions = {}

    const finalOptions = { ...defaultOptions, ...options }
    const errors: AnalysisError[] = []

    // 获取所有源文件
    const sourceFiles = this.astParser.getAllSourceFiles()

    // 第一遍：收集所有 typedef 调用
    const allTypedefCalls: Array<{
      filePath: string
      node: KindToNodeMappings[SyntaxKind.CallExpression]
      location: Location
    }> = []

    for (const sourceFile of sourceFiles) {
      const filePath = sourceFile.getFilePath()

      // 查找所有 typedef 调用
      const visitor = new FunctionCallVisitor(this.astParser, sourceFile, this.context)
      const typedefCalls = visitor.findTypedefCalls()

      for (const call of typedefCalls) {
        allTypedefCalls.push({
          filePath,
          node: call.node,
          location: call.location,
        })
      }
    }

    // 第二遍：提取类型定义
    for (const typedefCall of allTypedefCalls) {
      try {
        const extractionResult = await this.extractTypeDefinition(
          typedefCall.node,
          typedefCall.filePath,
          finalOptions,
        )

        if (extractionResult.typeDefinition) {
          this.typeDefinitions.set(
            extractionResult.typeDefinition.id,
            extractionResult.typeDefinition,
          )

          // 添加文件到类型的映射
          this.addFileToTypeMapping(
            this.astParser.getLocationHelper().normalizeFilePath(typedefCall.filePath),
            extractionResult.typeDefinition.id,
          )
        }

        // 收集错误
        errors.push(...extractionResult.errors)
      } catch (error) {
        errors.push(
          this.createError(
            ErrorCodes.TYPE_EXTRACTION_ERROR,
            `Failed to extract type definition: ${error instanceof Error ? error.message : String(error)}`,
            typedefCall.location,
            typedefCall.node,
          ),
        )
      }
    }

    // 第三遍：解析所有未解析的引用
    await this.resolveUnresolvedReferences()

    // 第四遍：解析所有未解析的类型
    await this.resolveUnresolvedTypes()

    // 第五遍：解析类型依赖关系
    await this.resolveTypeDependencies()

    return {
      typeDefinitions: this.typeDefinitions,
      typeDependencies: this.typeDependencies,
      typeRegistry: this.typeRegistry,
      fileToTypes: this.fileToTypes,
      errors,
    }
  }

  /**
   * 从 typedef 调用中提取类型定义
   */
  private async extractTypeDefinition(
    callNode: KindToNodeMappings[SyntaxKind.CallExpression],
    filePath: string,
    options: TypeExtractionOptions,
  ): Promise<TypeExtractionResult> {
    const errors: AnalysisError[] = []

    // 获取调用位置
    const location = this.astParser.getLocationHelper().fromNode(callNode)

    // 获取参数
    const args = callNode
      .getChildren()
      .filter((child) => child.getKind() === SyntaxKind.SyntaxList)
      .flatMap((list) => list.getChildren())

    if (args.length === 0) {
      errors.push(
        this.createError(
          ErrorCodes.TYPE_EXTRACTION_ERROR,
          'typedef call requires at least one argument',
          location,
          callNode,
        ),
      )

      return { errors }
    }

    const firstArg = args[0]

    // 检查第一个参数是否为对象字面量
    if (firstArg.getKind() !== SyntaxKind.ObjectLiteralExpression) {
      errors.push(
        this.createError(
          ErrorCodes.TYPE_EXTRACTION_ERROR,
          'First argument of typedef must be an object literal',
          this.astParser.getLocationHelper().fromNode(firstArg),
          firstArg,
        ),
      )

      return { errors }
    }

    const isTopLevel = this.isTopLevelDefinition(callNode) || undefined
    const referenceInfo = this.extractTypeReferenceInfo(callNode, filePath)
    if (referenceInfo?.isUnresolved) {
      this.unresolvedTypes.push({
        typeId: referenceInfo.typeRef.id,
        externalRef: referenceInfo.typeRef,
      })
    }
    const typeId =
      referenceInfo?.typeRef.id ||
      this.astParser.getIdGenerator().generateTypeId(filePath, location, '')
    const typeName = referenceInfo?.typeRef.name || ''
    const isExported = referenceInfo?.isExported

    // 解析对象字面量
    const objectResult = await this.parseObjectLiteral(
      firstArg.asKind(SyntaxKind.ObjectLiteralExpression)!,
      filePath,
      typeId,
    )

    errors.push(...objectResult.errors)

    // 确定类型种类（struct 或 decorated）
    const kind = objectResult.originalTypeId ? 'decorated' : 'struct'

    // 创建类型定义
    const typeDefinition: TypeDefinition = {
      id: typeId,
      name: typeName,
      kind,
      location,
      isAnonymous: typeName ? undefined : true,
      isTopLevel,
      isExported,
      fields:
        kind === 'struct'
          ? objectResult.properties.map((prop) => ({
              name: prop.name,
              typeId: prop.typeId,
              location: prop.location,
              description: prop.description,
            }))
          : undefined,
      originalTypeId: objectResult.originalTypeId,
      metaSymbols: objectResult.metaSymbols.length > 0 ? objectResult.metaSymbols : undefined,
      // parentTypeId: undefined,
    }

    // 注册类型
    this.registerType(typeDefinition)

    return {
      typeDefinition,
      errors,
    }
  }

  /**
   * 解析对象字面量
   */
  private async parseObjectLiteral(
    objectNode: KindToNodeMappings[SyntaxKind.ObjectLiteralExpression],
    filePath: string,
    typeId: string,
  ): Promise<{
    originalTypeId?: string
    properties: Array<FieldDefinition>
    metaSymbols: MetaSymbol[]
    errors: AnalysisError[]
  }> {
    let originalTypeId: string | undefined
    const properties: Array<FieldDefinition> = []
    const metaSymbols: MetaSymbol[] = []
    const errors: AnalysisError[] = []

    // 获取对象属性
    const propertyAssignments = objectNode
      .getProperties()
      .filter(
        (child) =>
          child.getKind() === SyntaxKind.PropertyAssignment ||
          child.getKind() === SyntaxKind.ShorthandPropertyAssignment,
      )

    for (const property of propertyAssignments) {
      try {
        const propertyName = this.getPropertyName(property)
        const propertyLocation = this.astParser.getLocationHelper().fromNode(property)

        // 检查是否是元符号
        if (propertyName.startsWith('@')) {
          const metaSymbol = await this.parseMetaSymbol(property, propertyName, propertyLocation)

          if (metaSymbol) {
            metaSymbols.push(metaSymbol)
            if (metaSymbol.name === '@type') {
              let valueNode = property.getLastChild()!
              if (Node.isAsExpression(valueNode) || Node.isTypeAssertion(valueNode)) {
                valueNode = valueNode.getExpression()
              }
              if (this.isTypedefCall(valueNode)) {
                // 创建匿名类型引用
                originalTypeId = this.astParser
                  .getIdGenerator()
                  .generateAnonymousTypeId(
                    filePath,
                    this.astParser.getLocationHelper().fromNode(valueNode),
                  )
              } else {
                // 解析常规类型引用
                const typeRef = await this.resolveTypeFromValue(
                  valueNode,
                  filePath,
                  propertyLocation,
                )
                if (typeRef.externalRef) {
                  this.unresolvedReferences.push({
                    typeId,
                    externalRef: typeRef.externalRef,
                  })
                }
                originalTypeId = typeRef.typeId
              }
            }
          }
          continue
        }

        // 解析属性值
        let valueNode =
          property.getKind() === SyntaxKind.PropertyAssignment ? property.getLastChild() : property

        if (!valueNode) {
          errors.push(
            this.createError(
              ErrorCodes.TYPE_EXTRACTION_ERROR,
              `Property ${propertyName} has no value`,
              propertyLocation,
              property,
            ),
          )
          continue
        }

        if (Node.isAsExpression(valueNode) || Node.isTypeAssertion(valueNode)) {
          valueNode = valueNode.getExpression()
        }

        // 检查属性值是否为 typedef 调用
        if (this.isTypedefCall(valueNode)) {
          // 处理嵌套类型定义
          // 创建匿名类型引用
          const anonymousTypeId = this.astParser
            .getIdGenerator()
            .generateAnonymousTypeId(
              filePath,
              this.astParser.getLocationHelper().fromNode(valueNode),
            )
          properties.push({
            name: propertyName,
            typeId: anonymousTypeId,
            location: propertyLocation,
          })
        } else {
          // 解析常规类型引用
          const typeRef = await this.resolveTypeFromValue(valueNode, filePath, propertyLocation)
          if (typeRef.externalRef) {
            this.unresolvedReferences.push({
              typeId,
              externalRef: typeRef.externalRef,
              fieldIndex: properties.length,
            })
          }
          properties.push({
            name: propertyName,
            typeId: typeRef.typeId,
            location: propertyLocation,
          })
        }
      } catch (error) {
        errors.push(
          this.createError(
            ErrorCodes.TYPE_EXTRACTION_ERROR,
            `Failed to parse property: ${error instanceof Error ? error.message : String(error)}`,
            this.astParser.getLocationHelper().fromNode(property),
            property,
          ),
        )
      }
    }

    return {
      originalTypeId,
      properties,
      metaSymbols,
      errors,
    }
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
      if (!CONSTANTS.META_SYMBOLS.includes(symbolName as (typeof CONSTANTS.META_SYMBOLS)[number])) {
        this.logger.warn(`Unrecognized meta symbol: ${symbolName}`, undefined, location)
      }

      // 获取元符号值
      let value: unknown
      if (propertyNode.getKind() === SyntaxKind.PropertyAssignment) {
        const valueNode = propertyNode.getLastChild()
        if (valueNode) {
          switch (valueNode.getKind()) {
            case SyntaxKind.TrueKeyword:
              value = true
              break
            case SyntaxKind.FalseKeyword:
              value = false
              break
            case SyntaxKind.NumericLiteral:
              value = parseFloat(valueNode.getText())
              break
            case SyntaxKind.StringLiteral:
              value = valueNode.getText().replace(/^['"]|['"]$/g, '')
              break
            case SyntaxKind.Identifier:
            default:
              value = valueNode.getText()
              break
          }
        }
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
   * 从值节点解析类型
   */
  private async resolveTypeFromValue(
    valueNode: Node,
    filePath: string,
    location: Location,
  ): Promise<{
    typeId: string
    externalRef?: TypeReferenceInfo
  }> {
    let text = ''

    // 检查是否为标识符（变量引用）
    if (Node.isIdentifier(valueNode)) {
      text = valueNode.getText()

      const referenceInfo = this.typeSymbolResolver.resolveTypeByIdentifier(valueNode, filePath)
      if (referenceInfo) {
        const { typeRef } = referenceInfo
        if (typeRef.externalInfo && !this.typeRegistry.has(typeRef.id)) {
          this.typeRegistry.set(typeRef.id, typeRef)
        }
        return {
          typeId: typeRef.id,
          externalRef: referenceInfo.isUnresolved ? typeRef : undefined,
        }
      }

      // 检查是否为内置类型
      if (this.isBuiltinType(text)) {
        return {
          typeId: this.astParser
            .getIdGenerator()
            .generateExternalTypeId(CONSTANTS.BUILTIN_MODULE, text),
        }
      }
    }

    // 对于其他情况，创建未知类型引用
    return {
      typeId: this.astParser.getIdGenerator().generateTypeId(filePath, location, text + '@unknown'),
    }
  }

  /**
   * 检查是否为内置类型
   */
  private isBuiltinType(typeName: string): boolean {
    const builtinTypes = [
      'string',
      'number',
      'boolean',
      'bigint',
      'symbol',
      'undefined',
      'null',
      'void',
      'any',
      'unknown',
      'never',
      'object',
      'array',
      'float64',
      'int32',
      'bool',
      'int',
      'float',
      'double',
    ]

    return builtinTypes.includes(typeName.toLowerCase())
  }

  /**
   * 提取类型名称
   */
  private extractTypeReferenceInfo(callNode: Node, filePath: string): SymbolReferenceInfo | null {
    // 查找变量声明
    let currentNode: Node | undefined = callNode.getParent()

    while (currentNode) {
      // 检查是否在函数、类或嵌套对象中
      if (CONTAINER_KINDS.has(currentNode.getKind())) {
        return null
      }

      switch (currentNode.getKind()) {
        // 检查是否为变量声明
        case SyntaxKind.VariableDeclaration:
          const nameNode = currentNode.getFirstChild()
          if (Node.isIdentifier(nameNode)) {
            return this.typeSymbolResolver.resolveTypeByIdentifier(nameNode, filePath)
          }
          break
        // 检查是否为导出声明
        case SyntaxKind.ExportAssignment:
          const location = this.astParser.getLocationHelper().fromNode(callNode)
          return {
            typeRef: {
              id: this.astParser.getIdGenerator().generateTypeId(filePath, location, 'default'),
              name: 'default',
              source: 'local',
              location,
            },
            left: null!,
            right: null!,
          }
      }

      currentNode = currentNode.getParent()
    }

    // 如果没有找到变量名，使用匿名类型
    return null
  }

  /**
   * 检查是否为顶层定义
   */
  private isTopLevelDefinition(node: Node): boolean {
    let currentNode: Node | undefined = node.getParent()

    while (currentNode) {
      // 检查是否在函数、类或嵌套对象中
      if (CONTAINER_KINDS.has(currentNode.getKind())) {
        return false
      }
      currentNode = currentNode.getParent()
    }

    return true
  }

  /**
   * 获取属性名称
   */
  private getPropertyName(propertyNode: Node): string {
    if (Node.isPropertyAssignment(propertyNode)) {
      const nameNode = propertyNode.getNameNode()
      if (nameNode) {
        return nameNode.getText().replace(/^['"]|['"]$/g, '')
      }
    } else if (Node.isShorthandPropertyAssignment(propertyNode)) {
      return propertyNode.getNameNode().getText()
    }

    return ''
  }

  /**
   * 检查是否为 typedef 调用
   */
  private isTypedefCall(node: Node): boolean {
    if (node.getKind() !== SyntaxKind.CallExpression) {
      return false
    }

    const expression = node.getFirstChild()
    if (!expression) {
      return false
    }

    return expression.getText() === 'typedef'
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
   * 添加文件到类型的映射
   */
  private addFileToTypeMapping(filePath: string, typeId: string): void {
    if (!this.fileToTypes.has(filePath)) {
      this.fileToTypes.set(filePath, [])
    }

    const types = this.fileToTypes.get(filePath)!
    if (!types.includes(typeId)) {
      types.push(typeId)
    }
  }

  /**
   * 注册类型到注册表
   */
  private registerType(typeDefinition: TypeDefinition): void {
    const typeRef: TypeReferenceInfo = {
      id: typeDefinition.id,
      name: typeDefinition.name,
      source: 'local',
      location: typeDefinition.location,
    }

    this.typeRegistry.set(typeDefinition.id, typeRef)
  }

  /**
   * 解析所有未解析的引用
   */
  private async resolveUnresolvedReferences(): Promise<void> {
    for (const unresolvedRef of this.unresolvedReferences) {
      const resolvedTypeId = this.resolveExternalTypeReference(unresolvedRef.externalRef.id)

      if (resolvedTypeId) {
        unresolvedRef.externalRef.id = resolvedTypeId
        const typeDef = this.typeDefinitions.get(unresolvedRef.typeId)!
        // 根据属性路径更新相应的字段
        if (typeDef.kind === 'decorated') {
          typeDef.originalTypeId = resolvedTypeId
        } else {
          typeDef.fields![unresolvedRef.fieldIndex!].typeId = resolvedTypeId
        }
      }
    }

    // 清理已处理的未解析引用
    this.unresolvedReferences = []
  }

  /**
   * 解析外部类型引用
   */
  private resolveExternalTypeReference(externalTypeId: string): string | undefined {
    const [modulePath, startLine, , typeName] = externalTypeId.split(':')

    if (startLine !== '0') {
      return externalTypeId
    }

    const types = this.fileToTypes.get(modulePath)
    const typeId = types?.find((typeId) => {
      const typeParts = typeId.split(':')
      if (typeParts.length === 4 && typeParts[0] === modulePath && typeParts[3] === typeName) {
        const typeDef = this.typeDefinitions.get(typeId)
        if (typeDef?.isExported) {
          return true
        }
      }
      return false
    })

    if (typeId) {
      this.typeRegistry.delete(externalTypeId)
    }

    return typeId
  }

  /**
   * 解析所有未解析的类型
   */
  private async resolveUnresolvedTypes(): Promise<void> {
    for (const unresolvedType of this.unresolvedTypes) {
      const externalTypeId = unresolvedType.typeId
      const resolvedTypeId = this.resolveExternalTypeReference(externalTypeId)

      if (resolvedTypeId) {
        unresolvedType.externalRef.id = resolvedTypeId

        const typeDef = this.typeDefinitions.get(externalTypeId)
        if (typeDef) {
          typeDef.id = resolvedTypeId
          this.typeDefinitions.delete(externalTypeId)
          this.typeDefinitions.set(resolvedTypeId, typeDef)
          this.typeRegistry.get(resolvedTypeId)!.location = typeDef.location

          const [modulePath] = externalTypeId.split(':')
          if (modulePath !== typeDef.location.filePath) {
            const types = this.fileToTypes.get(typeDef.location.filePath)
            if (types) {
              for (let i = types.length; i > 0; ) {
                if (types[--i] === externalTypeId) {
                  types[i] = resolvedTypeId

                  // types.splice(i, 1)
                  // if (!types.length) {
                  //   this.fileToTypes.delete(typeDef.location.filePath)
                  // }
                  break
                }
              }
            }
          }
        }
      }
    }

    this.unresolvedTypes = []
  }

  /**
   * 解析类型依赖关系
   */
  private async resolveTypeDependencies(): Promise<void> {
    const anonymousTypes = new Set<TypeDefinition>()

    for (const [typeId, typeDef] of this.typeDefinitions) {
      const dependencies = new Set<string>()

      // 收集字段类型依赖
      if (typeDef.fields) {
        for (const field of typeDef.fields) {
          dependencies.add(field.typeId)
          if (field.typeId.endsWith('@anonymous')) {
            this.typeDefinitions.get(field.typeId)!.parentTypeId = typeId
          }
        }
      }

      // 收集原始类型依赖
      if (typeDef.originalTypeId) {
        dependencies.add(typeDef.originalTypeId)
        if (typeDef.originalTypeId.endsWith('@anonymous')) {
          this.typeDefinitions.get(typeDef.originalTypeId)!.parentTypeId = typeId
        }
      }

      if (typeDef.isAnonymous) {
        anonymousTypes.add(typeDef)
      }

      if (dependencies.size > 0) {
        this.typeDependencies.set(typeId, Array.from(dependencies))
      }
    }

    // 第二遍：为匿名类型构建字段名链
    for (const anonymousTypeDef of anonymousTypes) {
      const fieldNameChain: string[] = []
      let currentTypeId = anonymousTypeDef.id
      let currentParentId = anonymousTypeDef.parentTypeId

      // 向上遍历构建字段名链
      while (currentParentId) {
        const parentTypeDef = this.typeDefinitions.get(currentParentId)
        if (!parentTypeDef) break

        // 查找当前类型在父类型中是哪个字段
        let foundFieldName: string | undefined
        if (parentTypeDef.fields) {
          for (const field of parentTypeDef.fields) {
            if (field.typeId === currentTypeId) {
              foundFieldName = field.name
              fieldNameChain.push(foundFieldName)
              break
            }
          }
        }

        // 如果当前父类型也是匿名的，继续向上查找
        if (parentTypeDef.isAnonymous) {
          currentTypeId = currentParentId
          currentParentId = parentTypeDef.parentTypeId
        } else {
          // 找到最外层的非匿名类型，停止遍历
          break
        }
      }

      // 构建最终的类型名称
      if (currentParentId) {
        fieldNameChain.push(this.typeDefinitions.get(currentParentId)!.name)
      } else {
        fieldNameChain.push('@anonymous')
      }
      const finalTypeName = fieldNameChain.reverse().join('/')
      anonymousTypeDef.name = finalTypeName
      this.typeRegistry.get(anonymousTypeDef.id)!.name = finalTypeName
    }
  }
}

/**
 * 类型分析器工厂
 */
export class TypedefAnalyzerFactory {
  /**
   * 创建类型分析器
   */
  static create(astParser: AstParser, context: AnalysisContext): TypedefAnalyzer {
    return new TypedefAnalyzer(astParser, context)
  }
}
