/**
 * AST 访问器
 * 提供自定义 AST 遍历和节点访问功能
 */

import type { Location } from '@/types'
import { createLogger, Logger, LoggingOptions } from '@/utils/logger'
import { KindToNodeMappings, Node, SourceFile, SyntaxKind, VariableDeclarationKind } from 'ts-morph'
import { AstParser } from './ast-parser'

/**
 * 访问者回调函数类型
 */
export type VisitorCallback = (node: Node, context: VisitorContext) => void | Promise<void>

/**
 * 访问者映射
 */
export interface VisitorMap {
  [kind: number]: VisitorCallback | VisitorCallback[]
}

/**
 * 访问者上下文
 */
export interface VisitorContext {
  /** 当前深度 */
  depth: number
  /** 父节点栈 */
  parentStack: Node[]
  /** 是否停止遍历 */
  stop: boolean
  /** 跳过当前节点的子节点 */
  skipChildren: boolean
  /** 文件路径 */
  filePath: string
  /** 自定义数据存储 */
  data: Map<string, any>
}

/**
 * 遍历选项
 */
export interface TraverseOptions {
  /** 最大遍历深度 */
  maxDepth?: number
  /** 是否包含子节点 */
  includeChildren?: boolean
  /** 是否在访问子节点前回调 */
  enter?: VisitorCallback
  /** 是否在访问子节点后回调 */
  leave?: VisitorCallback
  /** 特定节点类型的访问者 */
  visitors?: VisitorMap
  /** 初始上下文数据 */
  initialData?: Map<string, any>
}

/**
 * AST 访问器基类
 */
export abstract class BaseVisitor {
  protected logger: Logger

  constructor(
    protected astParser: AstParser,
    protected sourceFile: SourceFile,
    loggingOptions?: LoggingOptions,
  ) {
    this.logger = createLogger('BaseVisitor', loggingOptions)
  }

  /**
   * 遍历 AST
   */
  traverse(options: TraverseOptions = {}): void {
    const {
      maxDepth = 100,
      includeChildren = true,
      enter,
      leave,
      visitors = {},
      initialData = new Map(),
    } = options

    const context: VisitorContext = {
      depth: 0,
      parentStack: [],
      stop: false,
      skipChildren: false,
      filePath: this.sourceFile.getFilePath(),
      data: new Map(initialData),
    }

    this.visitNode(this.sourceFile, context, {
      maxDepth,
      includeChildren,
      enter: enter!,
      leave: leave!,
      visitors,
    })
  }

  /**
   * 访问单个节点
   */
  private visitNode(
    node: Node,
    context: VisitorContext,
    options: Required<
      Pick<TraverseOptions, 'maxDepth' | 'includeChildren' | 'enter' | 'leave' | 'visitors'>
    >,
  ): void {
    if (context.stop || context.depth > options.maxDepth) {
      return
    }

    const kind = node.getKind()
    const kindName = SyntaxKind[kind]

    // 记录当前节点到父节点栈
    context.parentStack.push(node)

    try {
      // 进入节点时的回调
      if (options.enter) {
        this.callVisitor(options.enter, node, context)
        if (context.stop) return
      }

      // 特定节点类型的访问者
      const visitor = options.visitors[kind]
      if (visitor) {
        if (Array.isArray(visitor)) {
          for (const v of visitor) {
            this.callVisitor(v, node, context)
            if (context.stop) return
          }
        } else {
          this.callVisitor(visitor, node, context)
          if (context.stop) return
        }
      }

      // 访问子节点
      if (options.includeChildren && !context.skipChildren) {
        const originalSkipChildren = context.skipChildren
        context.depth++

        for (const child of node.getChildren()) {
          this.visitNode(child, context, options)
          if (context.stop) return
        }

        context.depth--
        context.skipChildren = originalSkipChildren
      }

      // 离开节点时的回调
      if (options.leave) {
        this.callVisitor(options.leave, node, context)
        if (context.stop) return
      }
    } finally {
      // 从父节点栈中移除当前节点
      context.parentStack.pop()
    }
  }

  /**
   * 调用访问者回调
   */
  private callVisitor(callback: VisitorCallback, node: Node, context: VisitorContext): void {
    try {
      const result = callback(node, context)
      if (result instanceof Promise) {
        // 对于异步回调，我们同步等待（简化处理，实际使用时可能需要调整）
        result.catch((error) => {
          this.logger.error(
            `Visitor callback error: ${error.message}`,
            error,
            this.getNodeLocation(node),
          )
        })
      }
    } catch (error) {
      this.logger.error(
        `Visitor callback error: ${error instanceof Error ? error.message : String(error)}`,
        error,
        this.getNodeLocation(node),
      )
    }
  }

  /**
   * 获取节点位置
   */
  protected getNodeLocation(node: Node): Location {
    return this.astParser.getLocationHelper().fromNode(node)
  }

  /**
   * 获取节点文本（截断过长的文本）
   */
  protected getNodeText(node: Node, maxLength: number = 100): string {
    const text = node.getText()
    if (text.length <= maxLength) {
      return text
    }
    return text.substring(0, maxLength) + '...'
  }

  /**
   * 获取父节点
   */
  protected getParentNode(node: Node): Node | undefined {
    return node.getParent()
  }

  /**
   * 获取祖先节点链
   */
  protected getAncestorNodes(node: Node, maxDepth: number = 10): Node[] {
    const ancestors: Node[] = []
    let current: Node | undefined = node.getParent()
    let depth = 0

    while (current && depth < maxDepth) {
      ancestors.push(current)
      current = current.getParent()
      depth++
    }

    return ancestors
  }

  /**
   * 查找最近的祖先节点类型
   */
  protected findNearestAncestor(node: Node, predicate: (n: Node) => boolean): Node | undefined {
    let current: Node | undefined = node.getParent()

    while (current) {
      if (predicate(current)) {
        return current
      }
      current = current.getParent()
    }

    return undefined
  }

  /**
   * 查找最近的祖先节点类型（按种类）
   */
  protected findNearestAncestorByKind<TKind extends SyntaxKind>(
    node: Node,
    kind: TKind | TKind[],
  ): KindToNodeMappings[TKind] | undefined {
    const kinds = Array.isArray(kind) ? kind : [kind]

    return this.findNearestAncestor(node, (n) =>
      kinds.includes(n.getKind() as TKind),
    ) as KindToNodeMappings[TKind]
  }
}

/**
 * 函数调用访问器
 */
export class FunctionCallVisitor extends BaseVisitor {
  private calls: Array<{
    node: KindToNodeMappings[SyntaxKind.CallExpression]
    functionName: string
    arguments: string[]
    location: Location
    parentKind?: SyntaxKind
  }> = []

  constructor(astParser: AstParser, sourceFile: SourceFile, loggingOptions?: LoggingOptions) {
    super(astParser, sourceFile, loggingOptions)
  }

  /**
   * 查找所有函数调用
   */
  findFunctionCalls(functionName?: string | RegExp): typeof this.calls {
    this.calls = []

    this.traverse({
      visitors: {
        [SyntaxKind.CallExpression]: (node) => {
          const callNode = node.asKind(SyntaxKind.CallExpression)!
          const expression = callNode.getFirstChildIfKind(SyntaxKind.Identifier)
          if (!expression) {
            // 可能是成员表达式调用，如 obj.method()
            const propertyAccess = callNode.getFirstChildIfKind(SyntaxKind.PropertyAccessExpression)
            if (propertyAccess) {
              const nameNode = propertyAccess.getLastChild()
              if (nameNode) {
                this.processCallExpression(callNode, nameNode.getText())
              }
            }
            return
          }

          this.processCallExpression(callNode, expression.getText())
        },
      },
    })

    if (functionName) {
      return this.calls.filter((call) => {
        if (typeof functionName === 'string') {
          return call.functionName === functionName
        } else {
          return functionName.test(call.functionName)
        }
      })
    }

    return this.calls
  }

  /**
   * 查找 typedef 调用
   */
  findTypedefCalls(): typeof this.calls {
    return this.findFunctionCalls('typedef')
  }

  /**
   * 查找 ruledef 调用
   */
  findRuledefCalls(): typeof this.calls {
    return this.findFunctionCalls('ruledef')
  }

  /**
   * 处理调用表达式
   */
  private processCallExpression(
    node: KindToNodeMappings[SyntaxKind.CallExpression],
    functionName: string,
  ): void {
    // 获取参数
    const args = node.getArguments()
    const argTexts = args.map((arg) => this.getNodeText(arg, 50))

    // 获取父节点类型
    const parent = this.getParentNode(node)
    const parentKind = parent?.getKind()

    this.calls.push({
      node,
      functionName,
      arguments: argTexts,
      location: this.getNodeLocation(node),
      parentKind,
    })
  }
}

/**
 * 类型定义访问器
 */
export class TypeDefinitionVisitor extends BaseVisitor {
  private typeDefinitions: Array<{
    name: string
    location: Location
    isExported: boolean
    isDefaultExport: boolean
    kind: 'interface' | 'type' | 'class' | 'enum'
  }> = []

  constructor(astParser: AstParser, sourceFile: SourceFile, loggingOptions?: LoggingOptions) {
    super(astParser, sourceFile, loggingOptions)
  }

  /**
   * 查找所有类型定义
   */
  findTypeDefinitions(): typeof this.typeDefinitions {
    this.typeDefinitions = []

    this.traverse({
      visitors: {
        // 接口定义
        [SyntaxKind.InterfaceDeclaration]: (node) => {
          const interfaceNode = node.asKind(SyntaxKind.InterfaceDeclaration)
          if (!interfaceNode) return

          const name = interfaceNode.getName()
          const isExported = interfaceNode.isExported()

          this.typeDefinitions.push({
            name,
            location: this.getNodeLocation(node),
            isExported,
            isDefaultExport: false,
            kind: 'interface',
          })
        },

        // 类型别名定义
        [SyntaxKind.TypeAliasDeclaration]: (node) => {
          const typeNode = node.asKind(SyntaxKind.TypeAliasDeclaration)
          if (!typeNode) return

          const name = typeNode.getName()
          const isExported = typeNode.isExported()

          this.typeDefinitions.push({
            name,
            location: this.getNodeLocation(node),
            isExported,
            isDefaultExport: false,
            kind: 'type',
          })
        },

        // 类定义
        [SyntaxKind.ClassDeclaration]: (node) => {
          const classNode = node.asKind(SyntaxKind.ClassDeclaration)
          if (!classNode) return

          const name = classNode.getName()!
          const isExported = classNode.isExported()

          this.typeDefinitions.push({
            name,
            location: this.getNodeLocation(node),
            isExported,
            isDefaultExport: false,
            kind: 'class',
          })
        },

        // 枚举定义
        [SyntaxKind.EnumDeclaration]: (node) => {
          const enumNode = node.asKind(SyntaxKind.EnumDeclaration)
          if (!enumNode) return

          const name = enumNode.getName()
          const isExported = enumNode.isExported()

          this.typeDefinitions.push({
            name,
            location: this.getNodeLocation(node),
            isExported,
            isDefaultExport: false,
            kind: 'enum',
          })
        },
      },
    })

    return this.typeDefinitions
  }
}

/**
 * 变量声明访问器
 */
export class VariableDeclarationVisitor extends BaseVisitor {
  private variableDeclarations: Array<{
    name: string
    type: string | undefined
    location: Location
    isExported: boolean
    isConst: boolean
    initializer?: string
  }> = []

  constructor(astParser: AstParser, sourceFile: SourceFile, loggingOptions?: LoggingOptions) {
    super(astParser, sourceFile, loggingOptions)
  }

  /**
   * 查找所有变量声明（简化版）
   */
  findVariableDeclarations(): typeof this.variableDeclarations {
    this.variableDeclarations = []

    // 获取所有 VariableDeclaration 节点
    const variableDeclarations = this.sourceFile.getDescendantsOfKind(
      SyntaxKind.VariableDeclaration,
    )

    variableDeclarations.forEach((varDecl) => {
      const variableStatement = this.findNearestAncestorByKind(
        varDecl,
        SyntaxKind.VariableStatement,
      )
      const isExported = variableStatement?.isExported() || false
      const isConst = variableStatement?.getDeclarationKind() === VariableDeclarationKind.Const

      this.variableDeclarations.push({
        name: varDecl.getName(),
        type: varDecl.getTypeNode()?.getText(),
        location: this.getNodeLocation(varDecl),
        isExported,
        isConst,
        initializer: varDecl.getInitializer()?.getText(),
      })
    })

    return this.variableDeclarations
  }
}

/**
 * 对象字面量访问器
 */
export class ObjectLiteralVisitor extends BaseVisitor {
  private objectLiterals: Array<{
    location: Location
    properties: Array<{
      name: string
      value: string
      location: Location
    }>
    parentKind?: SyntaxKind
  }> = []

  constructor(astParser: AstParser, sourceFile: SourceFile, loggingOptions?: LoggingOptions) {
    super(astParser, sourceFile, loggingOptions)
  }

  /**
   * 查找所有对象字面量
   */
  findObjectLiterals(): typeof this.objectLiterals {
    this.objectLiterals = []

    this.traverse({
      visitors: {
        [SyntaxKind.ObjectLiteralExpression]: (node) => {
          const objectNode = node.asKind(SyntaxKind.ObjectLiteralExpression)
          if (!objectNode) return

          const properties: Array<{
            name: string
            value: string
            location: Location
          }> = []

          // 获取所有属性
          const propertyAssignments = objectNode.getProperties()
          for (const prop of propertyAssignments) {
            if (prop.isKind(SyntaxKind.PropertyAssignment)) {
              const name = prop.getName()
              const value = prop.getInitializer()?.getText() || ''
              const location = this.getNodeLocation(prop)

              properties.push({ name, value, location })
            }
          }

          // 获取父节点类型
          const parent = this.getParentNode(node)
          const parentKind = parent?.getKind()

          this.objectLiterals.push({
            location: this.getNodeLocation(node),
            properties,
            parentKind,
          })
        },
      },
    })

    return this.objectLiterals
  }

  /**
   * 查找包含特定属性的对象字面量
   */
  findObjectLiteralsWithProperty(propertyName: string): typeof this.objectLiterals {
    const allLiterals = this.findObjectLiterals()

    return allLiterals.filter((literal) =>
      literal.properties.some((prop) => prop.name === propertyName),
    )
  }
}

/**
 * 导出声明访问器
 */
export class ExportVisitor extends BaseVisitor {
  private exports: Array<{
    kind: 'named' | 'default' | 'all' | 'namespace' | 'commonjs' // 导出类型
    name: string
    originalName?: string // 原始名称（如果是重命名导出）
    isReExport?: boolean // 是否是重导出
    isDeclaration?: boolean // 是否是声明导出（export const/function/class等）
    isType?: boolean // 是否是类型导出（export interface/type）
    value?: string // 导出的值（对于默认导出或赋值）
    fromModule?: string // 来自哪个模块（如果是重导出）
    location: Location
  }> = []

  constructor(astParser: AstParser, sourceFile: SourceFile, loggingOptions?: LoggingOptions) {
    super(astParser, sourceFile, loggingOptions)
  }

  /**
   * 查找所有导出声明
   */
  findExports(): typeof this.exports {
    this.exports = []

    this.traverse({
      visitors: {
        // 处理 ExportDeclaration: export { ... } from '...' 或 export * from '...'
        [SyntaxKind.ExportDeclaration]: (node) => {
          const exportNode = node.asKind(SyntaxKind.ExportDeclaration)
          if (!exportNode) return

          // 获取模块说明符（如果有）
          const moduleSpecifier = exportNode.getModuleSpecifier()
          const fromModule = moduleSpecifier?.getText()?.replace(/['"]/g, '')

          // 检查是否是重导出（re-export）
          const isReExport = !!moduleSpecifier

          // 获取导出子句（export clause）
          // 注意：在 ts-morph 中，我们需要检查是否有 namedExports 或 namespaceExport
          const namedExports = exportNode.getNamedExports()
          const namespaceExport = exportNode.getNamespaceExport()

          // 1. 处理命名导出: export { a, b } 或 export { a, b } from './module'
          if (namedExports.length > 0) {
            for (const exportSpec of namedExports) {
              const originalName = exportSpec.getName()
              const alias = exportSpec.getAliasNode()?.getText()
              const exportName = alias || originalName

              this.exports.push({
                name: exportName,
                originalName: originalName !== exportName ? originalName : undefined,
                kind: 'named',
                location: this.getNodeLocation(exportSpec),
                fromModule,
                isReExport,
              })
            }
            return
          }

          // 2. 处理命名空间导出: export * as name from './module'
          if (namespaceExport) {
            const name = namespaceExport.getName()
            this.exports.push({
              name,
              kind: 'namespace',
              location: this.getNodeLocation(namespaceExport),
              fromModule,
              isReExport: true,
            })
            return
          }

          // 3. 处理全部导出: export * from './module'
          // 这里我们检查：有模块说明符，但没有命名导出和命名空间导出
          if (moduleSpecifier) {
            this.exports.push({
              name: '*',
              kind: 'all',
              location: this.getNodeLocation(exportNode),
              fromModule,
              isReExport: true,
            })
          }

          // 4. 处理 export {} 空导出（TypeScript 特性）
          // 这种情况可能不需要处理，但如果有需要可以添加
        },

        // 处理默认导出: export default ...
        [SyntaxKind.ExportAssignment]: (node) => {
          const exportNode = node.asKind(SyntaxKind.ExportAssignment)
          if (!exportNode) return

          // 检查是否是 export = （CommonJS 风格导出）
          const isExportEquals = exportNode.isExportEquals()

          const expression = exportNode.getExpression()
          const exportName = 'default'
          const value = expression?.getText()

          this.exports.push({
            name: exportName,
            kind: isExportEquals ? 'commonjs' : 'default',
            location: this.getNodeLocation(node),
            value,
            isDeclaration: !isExportEquals,
          })
        },

        // 处理声明式导出: export const/let/var ...
        [SyntaxKind.VariableStatement]: (node) => {
          const variableStatement = node.asKind(SyntaxKind.VariableStatement)
          if (!variableStatement?.hasModifier(SyntaxKind.ExportKeyword)) return

          const isDefault = variableStatement.hasModifier(SyntaxKind.DefaultKeyword)

          if (isDefault) {
            // 处理 export default const/let/var
            const declarations = variableStatement.getDeclarations()
            for (const declaration of declarations) {
              const name = declaration.getName() || 'default'
              this.exports.push({
                name: 'default',
                kind: 'default',
                location: this.getNodeLocation(node),
                value: name !== 'default' ? name : undefined,
                isDeclaration: true,
              })
            }
          } else {
            // 处理 export const/let/var
            const declarations = variableStatement.getDeclarations()
            for (const declaration of declarations) {
              const name = declaration.getName()
              this.exports.push({
                name,
                kind: 'named',
                location: this.getNodeLocation(declaration),
                isDeclaration: true,
              })
            }
          }
        },

        // 处理函数导出
        [SyntaxKind.FunctionDeclaration]: (node) => {
          const func = node.asKind(SyntaxKind.FunctionDeclaration)
          if (!func?.hasModifier(SyntaxKind.ExportKeyword)) return

          const name = func.getName() || '(anonymous)'
          const isDefault = func.hasModifier(SyntaxKind.DefaultKeyword)

          this.exports.push({
            name: isDefault ? 'default' : name,
            kind: isDefault ? 'default' : 'named',
            location: this.getNodeLocation(node),
            isDeclaration: true,
          })
        },

        // 处理类导出
        [SyntaxKind.ClassDeclaration]: (node) => {
          const classDecl = node.asKind(SyntaxKind.ClassDeclaration)
          if (!classDecl?.hasModifier(SyntaxKind.ExportKeyword)) return

          const name = classDecl.getName() || '(anonymous)'
          const isDefault = classDecl.hasModifier(SyntaxKind.DefaultKeyword)

          this.exports.push({
            name: isDefault ? 'default' : name,
            kind: isDefault ? 'default' : 'named',
            location: this.getNodeLocation(node),
            isDeclaration: true,
          })
        },

        // 处理接口导出
        [SyntaxKind.InterfaceDeclaration]: (node) => {
          const interfaceDecl = node.asKind(SyntaxKind.InterfaceDeclaration)
          if (!interfaceDecl?.hasModifier(SyntaxKind.ExportKeyword)) return

          const name = interfaceDecl.getName()
          const isDefault = interfaceDecl.hasModifier(SyntaxKind.DefaultKeyword)

          this.exports.push({
            name: isDefault ? 'default' : name,
            kind: isDefault ? 'default' : 'named',
            location: this.getNodeLocation(node),
            isDeclaration: true,
            isType: true,
          })
        },

        // 处理类型别名导出
        [SyntaxKind.TypeAliasDeclaration]: (node) => {
          const typeAlias = node.asKind(SyntaxKind.TypeAliasDeclaration)
          if (!typeAlias?.hasModifier(SyntaxKind.ExportKeyword)) return

          const name = typeAlias.getName()
          const isDefault = typeAlias.hasModifier(SyntaxKind.DefaultKeyword)

          this.exports.push({
            name: isDefault ? 'default' : name,
            kind: isDefault ? 'default' : 'named',
            location: this.getNodeLocation(node),
            isDeclaration: true,
            isType: true,
          })
        },

        // 处理枚举导出
        [SyntaxKind.EnumDeclaration]: (node) => {
          const enumDecl = node.asKind(SyntaxKind.EnumDeclaration)
          if (!enumDecl?.hasModifier(SyntaxKind.ExportKeyword)) return

          const name = enumDecl.getName()
          const isDefault = enumDecl.hasModifier(SyntaxKind.DefaultKeyword)

          this.exports.push({
            name: isDefault ? 'default' : name,
            kind: isDefault ? 'default' : 'named',
            location: this.getNodeLocation(node),
            isDeclaration: true,
          })
        },

        // 处理模块导出：export module/namespace
        [SyntaxKind.ModuleDeclaration]: (node) => {
          const moduleDecl = node.asKind(SyntaxKind.ModuleDeclaration)
          if (!moduleDecl?.hasModifier(SyntaxKind.ExportKeyword)) return

          const name = moduleDecl.getName()
          const isDefault = moduleDecl.hasModifier(SyntaxKind.DefaultKeyword)

          this.exports.push({
            name: isDefault ? 'default' : name,
            kind: isDefault ? 'default' : 'named',
            location: this.getNodeLocation(node),
            isDeclaration: true,
          })
        },
      },
    })

    return this.exports
  }
}

/**
 * 导入声明访问器
 */
export class ImportVisitor extends BaseVisitor {
  private imports: Array<{
    module: string
    specifiers: Array<{
      name: string
      alias?: string
      isDefault: boolean
      isNamespace: boolean
    }>
    location: Location
  }> = []

  constructor(astParser: AstParser, sourceFile: SourceFile, loggingOptions?: LoggingOptions) {
    super(astParser, sourceFile, loggingOptions)
  }

  /**
   * 查找所有导入声明
   */
  findImports(): typeof this.imports {
    this.imports = []

    this.traverse({
      visitors: {
        [SyntaxKind.ImportDeclaration]: (node) => {
          const importNode = node.asKind(SyntaxKind.ImportDeclaration)
          if (!importNode) return

          const module = importNode.getModuleSpecifier()?.getText() || ''
          const specifiers: Array<{
            name: string
            alias?: string
            isDefault: boolean
            isNamespace: boolean
          }> = []

          // 默认导入
          const defaultImport = importNode.getDefaultImport()
          if (defaultImport) {
            specifiers.push({
              name: defaultImport.getText(),
              isDefault: true,
              isNamespace: false,
            })
          }

          // 命名空间导入
          const namespaceImport = importNode.getNamespaceImport()
          if (namespaceImport) {
            specifiers.push({
              name: namespaceImport.getText(),
              alias: undefined,
              isDefault: false,
              isNamespace: true,
            })
          }

          // 命名导入
          const namedImports = importNode.getNamedImports()
          if (namedImports) {
            for (const importSpec of namedImports) {
              const name = importSpec.getName()
              const alias = importSpec.getAliasNode()?.getText()

              specifiers.push({
                name,
                alias,
                isDefault: false,
                isNamespace: false,
              })
            }
          }

          this.imports.push({
            module,
            specifiers,
            location: this.getNodeLocation(node),
          })
        },
      },
    })

    return this.imports
  }
}

/**
 * 访问器工厂
 */
export class VisitorFactory {
  /**
   * 创建访问器实例
   */
  static create<T extends BaseVisitor>(
    visitorClass: new (
      astParser: AstParser,
      sourceFile: SourceFile,
      loggingOptions?: LoggingOptions,
    ) => T,
    astParser: AstParser,
    sourceFile: SourceFile,
    loggingOptions?: LoggingOptions,
  ): T {
    return new visitorClass(astParser, sourceFile, loggingOptions)
  }

  /**
   * 批量创建访问器
   */
  static createMultiple(
    astParser: AstParser,
    sourceFile: SourceFile,
    visitorClasses: Array<
      new (
        astParser: AstParser,
        sourceFile: SourceFile,
        loggingOptions?: LoggingOptions,
      ) => BaseVisitor
    >,
    loggingOptions?: LoggingOptions,
  ): BaseVisitor[] {
    return visitorClasses.map(
      (VisitorClass) => new VisitorClass(astParser, sourceFile, loggingOptions),
    )
  }
}
