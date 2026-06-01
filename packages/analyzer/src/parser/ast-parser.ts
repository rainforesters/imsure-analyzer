/**
 * AST 解析器基础
 * 提供 ts-morph 项目初始化、文件解析、AST 遍历的基础框架
 */

import type { Location, TsConfigResult } from '@/types'
import { FileUtils, PathUtils } from '@/utils/file'
import { IdGenerator, LocationHelper } from '@/utils/location'
import { createLogger, Logger, LoggingOptions } from '@/utils/logger'
import fs from 'fs'
import path from 'path'
import {
  CompilerOptions,
  ModuleKind,
  Node,
  Project,
  ScriptTarget,
  SourceFile,
  SyntaxKind,
} from 'ts-morph'

/**
 * AST 解析器配置
 */
export interface AstParserConfig extends LoggingOptions {
  /** TypeScript 编译器选项 */
  compilerOptions?: CompilerOptions
  /** tsconfig.json 文件路径 */
  tsconfigPath?: string
  /** 是否跳过 lib.d.ts 文件的加载 */
  skipLibCheck?: boolean
  /** 是否在内存中执行编译 */
  useInMemoryFileSystem?: boolean
  /** 最大文件大小（字节），超过此大小的文件将跳过解析 */
  maxFileSize?: number
  /** 是否启用详细日志 */
  verbose?: boolean
  /** 项目根目录 */
  projectRoot?: string
  /** 路径别名映射 */
  pathAliases?: Record<string, string[]>
}

/**
 * 解析上下文
 */
export interface ParseContext {
  /** 源文件 */
  sourceFile: SourceFile
  /** 文件路径 */
  filePath: string
  /** 文件内容 */
  content: string
  /** 解析开始时间 */
  startTime: Date
  /** 解析选项 */
  config: AstParserConfig
}

/**
 * 解析结果
 */
export interface ParseResult {
  /** 源文件 */
  sourceFile: SourceFile
  /** 文件路径 */
  filePath: string
  /** 解析是否成功 */
  success: boolean
  /** 错误信息（如果解析失败） */
  error?: string
  /** 解析耗时（毫秒） */
  duration: number
  /** 文件大小（字节） */
  fileSize: number
  /** 文件行数 */
  lineCount: number
}

/**
 * AST 节点信息
 */
export interface AstNodeInfo {
  /** 节点类型 */
  kind: SyntaxKind
  /** 节点类型名称 */
  kindName: string
  /** 节点文本 */
  text: string
  /** 节点位置 */
  location: Location
  /** 子节点数量 */
  childCount: number
  /** 父节点信息（如果有） */
  parentInfo?: {
    kind: SyntaxKind
    kindName: string
    text: string
  }
}

/**
 * 路径解析器
 */
export class PathResolver {
  private baseUrl: string | null = null
  private paths: Record<string, string[]> = {}
  private tsconfigDir: string | null = null
  private projectRoot: string

  constructor(projectRoot: string) {
    this.projectRoot = projectRoot
  }

  /**
   * 更新配置
   */
  updateConfig(config: {
    baseUrl?: string
    paths?: Record<string, string[]>
    tsconfigDir?: string
  }): void {
    if (config.baseUrl) {
      this.baseUrl = path.resolve(this.projectRoot, config.baseUrl)
    }

    if (config.paths) {
      this.paths = config.paths
    }

    if (config.tsconfigDir) {
      this.tsconfigDir = config.tsconfigDir
    }
  }

  /**
   * 解析导入路径
   */
  resolve(importPath: string, fromFilePath: string): string | null {
    // 移除引号
    const cleanPath = importPath.replace(/^['"]|['"]$/g, '')

    // 1. 绝对路径
    if (path.isAbsolute(cleanPath)) {
      return cleanPath
    }

    // 2. 相对路径
    if (cleanPath.startsWith('.')) {
      return path.resolve(path.dirname(fromFilePath), cleanPath)
    }

    // 3. 路径别名（如 @/ 或 /@/）
    const resolvedAlias = this.resolvePathAlias(cleanPath, fromFilePath)
    if (resolvedAlias) {
      return resolvedAlias
    }

    // 4. 模块导入（node_modules）
    return this.resolveModule(cleanPath, fromFilePath)
  }

  /**
   * 解析路径别名
   */
  private resolvePathAlias(importPath: string, fromFilePath: string): string | null {
    // 检查所有路径别名
    for (const [pattern, replacements] of Object.entries(this.paths)) {
      // 将模式转换为正则表达式
      const regexPattern = pattern.replace(/\*/g, '([^/]*)')
      const regex = new RegExp(`^${regexPattern}$`)
      const match = importPath.match(regex)

      if (match) {
        // 尝试所有可能的替换
        for (const replacement of replacements) {
          let resolvedPath = replacement

          // 替换通配符
          if (replacement.includes('*')) {
            for (let i = 1; i < match.length; i++) {
              resolvedPath = resolvedPath.replace('*', match[i])
            }
          }

          // 解析路径
          const baseDir = this.baseUrl || this.tsconfigDir || this.projectRoot
          if (baseDir) {
            const absolutePath = path.resolve(baseDir, resolvedPath)

            // 检查文件是否存在
            if (this.fileExists(absolutePath)) {
              return absolutePath
            }

            // 尝试添加扩展名
            const withExtensions = this.tryWithExtensions(absolutePath)
            if (withExtensions) {
              return withExtensions
            }
          }
        }
      }
    }

    // 特殊处理常见的别名模式
    if (importPath.startsWith('@/') || importPath.startsWith('/@/')) {
      const cleanPath = importPath.replace(/^\/?@\//, '')
      const baseDir = this.baseUrl || this.tsconfigDir || this.projectRoot

      if (baseDir) {
        const absolutePath = path.resolve(baseDir, cleanPath)

        // 检查文件是否存在
        if (this.fileExists(absolutePath)) {
          return absolutePath
        }

        // 尝试添加扩展名
        const withExtensions = this.tryWithExtensions(absolutePath)
        if (withExtensions) {
          return withExtensions
        }
      }
    }

    return null
  }

  /**
   * 解析模块导入
   */
  private resolveModule(importPath: string, fromFilePath: string): string | null {
    try {
      // 尝试使用 Node.js 的模块解析
      const resolved = require.resolve(importPath, {
        paths: [
          path.dirname(fromFilePath),
          this.projectRoot,
          ...(this.tsconfigDir ? [this.tsconfigDir] : []),
          ...module.paths,
        ],
      })
      return resolved
    } catch {
      // 模块未找到，返回 null
      return null
    }
  }

  /**
   * 检查文件是否存在
   */
  private fileExists(filePath: string): boolean {
    try {
      fs.accessSync(filePath)
      return true
    } catch {
      return false
    }
  }

  /**
   * 尝试添加扩展名
   */
  private tryWithExtensions(basePath: string): string | null {
    const extensions = ['.ts', '.tsx', '.js', '.jsx', '.json', '']

    for (const ext of extensions) {
      const fullPath = `${basePath}${ext}`
      if (this.fileExists(fullPath)) {
        return fullPath
      }
    }

    // 尝试 index 文件
    for (const ext of extensions) {
      const indexPath = path.join(basePath, `index${ext}`)
      if (this.fileExists(indexPath)) {
        return indexPath
      }
    }

    return null
  }

  /**
   * 获取所有路径别名
   */
  getPathAliases(): Record<string, string[]> {
    return { ...this.paths }
  }

  /**
   * 获取基础 URL
   */
  getBaseUrl(): string | null {
    return this.baseUrl
  }
}

/**
 * AST 解析器类
 */
export class AstParser {
  private project: Project
  private sourceFiles = new Map<string, SourceFile>()
  private parseResults = new Map<string, ParseResult>()
  private logger: Logger
  private config: AstParserConfig
  private pathResolver: PathResolver
  private locationHelper: LocationHelper
  private idGenerator: IdGenerator

  constructor(config: AstParserConfig = {}) {
    this.config = {
      compilerOptions: {
        target: ScriptTarget.ES2020,
        module: ModuleKind.ESNext,
        strict: true,
        esModuleInterop: true,
        skipLibCheck: true,
        forceConsistentCasingInFileNames: true,
      },
      skipLibCheck: true,
      useInMemoryFileSystem: false,
      maxFileSize: 10 * 1024 * 1024, // 10MB
      verbose: false,
      projectRoot: process.cwd(),
      ...config,
    }

    // 创建 logger
    this.logger = createLogger('AstParser', config)

    this.pathResolver = new PathResolver(this.config.projectRoot || process.cwd())

    // 初始化 ts-morph 项目
    this.project = new Project({
      tsConfigFilePath: this.config.tsconfigPath || undefined,
      defaultCompilerOptions: this.config.compilerOptions,
      skipAddingFilesFromTsConfig: true,
      skipFileDependencyResolution: true,
      useInMemoryFileSystem: this.config.useInMemoryFileSystem,
    })

    this.pathResolver.updateConfig({
      baseUrl: this.config.projectRoot,
      paths: this.config.pathAliases,
      tsconfigDir: this.config.tsconfigPath ? path.dirname(this.config.tsconfigPath) : undefined,
    })

    this.locationHelper = new LocationHelper({
      projectRoot: this.config.projectRoot,
      useRelativePaths: true,
    })

    this.idGenerator = new IdGenerator({
      projectRoot: this.config.projectRoot,
      useRelativePaths: true,
    })
  }

  /**
   * 初始化项目，添加文件或目录
   */
  async initialize(paths: string | string[]): Promise<void> {
    const pathList = Array.isArray(paths) ? paths : [paths]

    for (const path of pathList) {
      try {
        await this.addSource(path)
      } catch (error) {
        this.logger.error(`Failed to add source: ${path}`, error)
      }
    }

    this.logger.info(
      `Initialized AST parser with ${this.project.getSourceFiles().length} source files`,
    )
  }

  /**
   * 获取路径解析器
   */
  getPathResolver(): PathResolver {
    return this.pathResolver
  }

  /**
   * 获取 tsconfig 解析结果
   */
  getTsConfigResult(): TsConfigResult | null {
    return null
  }

  /**
   * 获取位置帮助器
   */
  getLocationHelper(): LocationHelper {
    return this.locationHelper
  }

  /**
   * 获取ID生成器
   */
  getIdGenerator(): IdGenerator {
    return this.idGenerator
  }

  /**
   * 添加源代码文件或目录
   */
  async addSource(sourcePath: string): Promise<void> {
    const resolvedPath = FileUtils.resolvePath(sourcePath)
    const exists = await FileUtils.exists(resolvedPath)

    if (!exists) {
      throw new Error(`Source path does not exist: ${resolvedPath}`)
    }

    const fileInfo = await FileUtils.getFileInfo(resolvedPath)

    if (fileInfo.type === 'directory') {
      // 如果是目录，递归添加所有源文件
      const sourceFiles = await FileUtils.getSourceFiles(resolvedPath)
      for (const file of sourceFiles) {
        await this.addSourceFile(file)
      }
    } else {
      // 如果是文件，直接添加
      await this.addSourceFile(resolvedPath)
    }
  }

  /**
   * 添加单个源文件
   */
  private async addSourceFile(filePath: string): Promise<void> {
    // 检查文件大小
    const fileInfo = await FileUtils.getFileInfo(filePath)
    if (fileInfo.size > (this.config.maxFileSize || 10 * 1024 * 1024)) {
      this.logger.warn(`Skipping large file: ${filePath} (${fileInfo.size} bytes)`)
      return
    }

    // 检查文件类型
    if (!PathUtils.isSourceFile(filePath)) {
      this.logger.debug(`Skipping non-source file: ${filePath}`)
      return
    }

    // 检查是否已解析
    if (this.sourceFiles.has(filePath)) {
      this.logger.debug(`File already parsed: ${filePath}`)
      return
    }

    try {
      // 读取文件内容
      const content = await FileUtils.readFile(filePath)

      // 添加到项目
      const sourceFile = this.project.createSourceFile(filePath, content, {
        overwrite: true,
      })

      this.sourceFiles.set(filePath, sourceFile)
      this.logger.debug(`Added source file: ${filePath}`)
    } catch (error) {
      this.logger.error(`Failed to add source file: ${filePath}`, error)
      throw error
    }
  }

  /**
   * 解析所有已添加的源文件
   */
  async parseAll(): Promise<Map<string, ParseResult>> {
    const results = new Map<string, ParseResult>()

    for (const [filePath, sourceFile] of this.sourceFiles) {
      try {
        const result = await this.parseFile(sourceFile)
        results.set(filePath, result)
        this.parseResults.set(filePath, result)
      } catch (error) {
        this.logger.error(`Failed to parse file: ${filePath}`, error)

        const errorResult: ParseResult = {
          sourceFile,
          filePath,
          success: false,
          error: error instanceof Error ? error.message : String(error),
          duration: 0,
          fileSize: 0,
          lineCount: 0,
        }

        results.set(filePath, errorResult)
        this.parseResults.set(filePath, errorResult)
      }
    }

    this.logger.info(
      `Parsed ${results.size} files, ${Array.from(results.values()).filter((r) => r.success).length} successful`,
    )
    return results
  }

  /**
   * 解析单个文件
   */
  private async parseFile(sourceFile: SourceFile): Promise<ParseResult> {
    const startTime = new Date()
    const filePath = sourceFile.getFilePath()

    this.logger.debug(`Parsing file: ${filePath}`)

    try {
      // 获取文件内容统计
      const content = sourceFile.getFullText()
      const fileSize = content.length
      const lineCount = content.split('\n').length

      // 尝试获取诊断信息
      const diagnostics = sourceFile.getPreEmitDiagnostics()
      if (diagnostics.length > 0 && this.config.verbose) {
        this.logger.warn(`File has ${diagnostics.length} diagnostics: ${filePath}`)
        for (const diagnostic of diagnostics.slice(0, 3)) {
          // 只显示前3个
          this.logger.debug(`  ${diagnostic.getMessageText()}`)
        }
      }

      const duration = Date.now() - startTime.getTime()

      const result: ParseResult = {
        sourceFile,
        filePath,
        success: true,
        duration,
        fileSize,
        lineCount,
      }

      if (this.config.verbose) {
        this.logger.debug(
          `Parsed file in ${duration}ms: ${filePath} (${fileSize} bytes, ${lineCount} lines)`,
        )
      }

      return result
    } catch (error) {
      const duration = Date.now() - startTime.getTime()
      this.logger.error(`Parse error after ${duration}ms: ${filePath}`, error)

      throw error
    }
  }

  /**
   * 获取解析结果
   */
  getParseResult(filePath: string): ParseResult | undefined {
    return this.parseResults.get(filePath)
  }

  /**
   * 获取所有解析结果
   */
  getAllParseResults(): Map<string, ParseResult> {
    return new Map(this.parseResults)
  }

  /**
   * 获取源文件
   */
  getSourceFile(filePath: string): SourceFile | undefined {
    return this.sourceFiles.get(filePath)
  }

  /**
   * 获取所有源文件
   */
  getAllSourceFiles(): SourceFile[] {
    return Array.from(this.sourceFiles.values())
  }

  /**
   * 获取 AST 节点信息
   */
  getNodeInfo(node: Node, includeParent: boolean = false): AstNodeInfo {
    const location = this.locationHelper.fromNode(node)

    const kind = node.getKind()
    const kindName = SyntaxKind[kind]
    const text = node.getText().substring(0, 100) // 限制文本长度

    const info: AstNodeInfo = {
      kind,
      kindName,
      text,
      location,
      childCount: node.getChildCount(),
    }

    if (includeParent) {
      const parent = node.getParent()
      if (parent) {
        info.parentInfo = {
          kind: parent.getKind(),
          kindName: SyntaxKind[parent.getKind()],
          text: parent.getText().substring(0, 50),
        }
      }
    }

    return info
  }

  /**
   * 查找所有满足条件的节点
   */
  findNodes(
    sourceFile: SourceFile,
    predicate: (node: Node) => boolean,
    maxDepth: number = 20,
  ): Node[] {
    const results: Node[] = []

    const traverse = (node: Node, depth: number) => {
      if (depth > maxDepth) {
        return
      }

      if (predicate(node)) {
        results.push(node)
      }

      for (const child of node.getChildren()) {
        traverse(child, depth + 1)
      }
    }

    traverse(sourceFile, 0)
    return results
  }

  /**
   * 查找指定类型的节点
   */
  findNodesByKind(
    sourceFile: SourceFile,
    kind: SyntaxKind | SyntaxKind[],
    maxDepth: number = 20,
  ): Node[] {
    const kinds = Array.isArray(kind) ? kind : [kind]
    return this.findNodes(sourceFile, (node) => kinds.includes(node.getKind()), maxDepth)
  }

  /**
   * 查找函数调用节点
   */
  findFunctionCalls(sourceFile: SourceFile, functionName?: string | RegExp): Node[] {
    const callExpressions = this.findNodesByKind(sourceFile, SyntaxKind.CallExpression)

    if (!functionName) {
      return callExpressions
    }

    return callExpressions.filter((node) => {
      const expression = node.getFirstChildIfKind(SyntaxKind.Identifier)
      if (!expression) {
        return false
      }

      const name = expression.getText()

      if (typeof functionName === 'string') {
        return name === functionName
      } else {
        return functionName.test(name)
      }
    })
  }

  /**
   * 获取导入声明
   */
  getImports(sourceFile: SourceFile): Array<{
    moduleSpecifier: string
    moduleSpecifierFilePath?: string
    namedImports: Array<{ name: string; alias?: string }>
    defaultImport?: string
    namespaceImport?: string
    location: Location
  }> {
    const imports: Array<{
      moduleSpecifier: string
      moduleSpecifierFilePath?: string
      namedImports: Array<{ name: string; alias?: string }>
      defaultImport?: string
      namespaceImport?: string
      location: Location
    }> = []

    const importDeclarations = sourceFile.getImportDeclarations()

    for (const importDecl of importDeclarations) {
      const moduleSpecifier = importDecl.getModuleSpecifierValue()
      const moduleSpecifierFilePath = importDecl.getModuleSpecifierSourceFile()?.getFilePath()
      const namedImports: Array<{ name: string; alias?: string }> = []

      // 获取默认导入
      const defaultImport = importDecl.getDefaultImport()?.getText()

      // 获取命名空间导入
      const namespaceImport = importDecl.getNamespaceImport()?.getText()

      // 获取命名导入
      const namedImportsNode = importDecl.getNamedImports()
      if (namedImportsNode) {
        for (const importSpec of namedImportsNode) {
          const name = importSpec.getName()
          const alias = importSpec.getAliasNode()?.getText()
          namedImports.push({ name, alias })
        }
      }

      // 获取位置
      const location = this.locationHelper.fromNode(importDecl)

      imports.push({
        moduleSpecifier,
        moduleSpecifierFilePath,
        namedImports,
        defaultImport,
        namespaceImport,
        location,
      })
    }

    return imports
  }

  /**
   * 获取导出声明
   */
  getExports(sourceFile: SourceFile): Array<{
    name: string
    type: 'variable' | 'function' | 'class' | 'type' | 'interface' | 'default' | 'namespace'
    location: Location
    isReExport?: boolean
    fromModule?: string
  }> {
    const exports: Array<{
      name: string
      type: 'variable' | 'function' | 'class' | 'type' | 'interface' | 'default' | 'namespace'
      location: Location
      isReExport?: boolean
      fromModule?: string
    }> = []

    // 1. 处理声明处的导出
    const exportedDeclarations = sourceFile.getExportedDeclarations()
    for (const [name, declarations] of exportedDeclarations.entries()) {
      for (const declaration of declarations) {
        if (declaration.isKind(SyntaxKind.VariableDeclaration)) {
          exports.push({
            name,
            type: 'variable',
            location: this.locationHelper.fromNode(declaration),
          })
        } else if (declaration.isKind(SyntaxKind.FunctionDeclaration)) {
          exports.push({
            name,
            type: 'function',
            location: this.locationHelper.fromNode(declaration),
          })
        } else if (declaration.isKind(SyntaxKind.ClassDeclaration)) {
          exports.push({
            name,
            type: 'class',
            location: this.locationHelper.fromNode(declaration),
          })
        } else if (declaration.isKind(SyntaxKind.TypeAliasDeclaration)) {
          exports.push({
            name,
            type: 'type',
            location: this.locationHelper.fromNode(declaration),
          })
        } else if (declaration.isKind(SyntaxKind.InterfaceDeclaration)) {
          exports.push({
            name,
            type: 'interface',
            location: this.locationHelper.fromNode(declaration),
          })
        }
      }
    }

    // 2. 处理重导出
    const exportDeclarations = sourceFile.getExportDeclarations()
    for (const exportDecl of exportDeclarations) {
      if (exportDecl.isTypeOnly()) {
        continue
      }

      const fromModule = exportDecl.getModuleSpecifierValue()
      const isReExport = !!fromModule

      // 处理命名重导出
      const exportSpecifiers = exportDecl.getNamedExports()
      if (exportSpecifiers.length > 0) {
        for (const spec of exportSpecifiers) {
          // 更好的方法：尝试获取原模块信息来确定类型
          // 或者至少标记为 unknown 而不是硬编码为 variable
          exports.push({
            name: spec.getName(),
            type: 'variable', // 可以考虑更智能的类型推断
            location: this.locationHelper.fromNode(spec),
            isReExport,
            fromModule,
          })
        }
      }

      // 处理全部导出：export * from 'module'
      if (exportDecl.getNamedExports().length === 0 && fromModule) {
        exports.push({
          name: '*',
          type: 'namespace',
          location: this.locationHelper.fromNode(exportDecl),
          isReExport: true,
          fromModule,
        })
      }

      // 处理命名空间重导出：export * as name from 'module'
      const namespaceExport = exportDecl.getNamespaceExport()
      if (namespaceExport) {
        exports.push({
          name: namespaceExport.getName(),
          type: 'namespace',
          location: this.locationHelper.fromNode(exportDecl),
          isReExport: true,
          fromModule,
        })
      }
    }

    // 3. 处理默认导出
    const defaultExport = sourceFile.getDefaultExportSymbol()
    if (defaultExport) {
      const declarations = defaultExport.getDeclarations()
      if (declarations.length > 0) {
        exports.push({
          name: 'default',
          type: 'default',
          location: this.locationHelper.fromNode(declarations[0]),
        })
      }
    }

    // 4. 处理 module.exports 和 export = 语法
    const exportAssignments = sourceFile.getExportAssignments()
    for (const assignment of exportAssignments) {
      const expression = assignment.getExpression()
      if (expression) {
        exports.push({
          name: 'default', // export = 通常视为默认导出
          type: 'default',
          location: this.locationHelper.fromNode(assignment),
        })
      }
    }

    return exports
  }

  /**
   * 检查文件是否有语法错误
   */
  hasSyntaxErrors(sourceFile: SourceFile): boolean {
    const diagnostics = sourceFile.getPreEmitDiagnostics()
    return diagnostics.some((d) => d.getCategory() === 1) // 错误类别为1
  }

  /**
   * 重新解析文件（如果文件已更改）
   */
  async reparseFile(filePath: string): Promise<ParseResult> {
    const sourceFile = this.sourceFiles.get(filePath)
    if (!sourceFile) {
      throw new Error(`File not found: ${filePath}`)
    }

    // 检查文件是否已更改
    const currentContent = sourceFile.getFullText()
    const newContent = await FileUtils.readFile(filePath)

    if (currentContent === newContent) {
      // 文件未更改，返回缓存结果
      const cachedResult = this.parseResults.get(filePath)
      if (cachedResult) {
        return cachedResult
      }
    }

    // 文件已更改，重新解析
    this.sourceFiles.delete(filePath)
    this.parseResults.delete(filePath)

    await this.addSourceFile(filePath)
    const newSourceFile = this.sourceFiles.get(filePath)

    if (!newSourceFile) {
      throw new Error(`Failed to reload file: ${filePath}`)
    }

    return await this.parseFile(newSourceFile)
  }

  /**
   * 清理资源
   */
  dispose(): void {
    this.sourceFiles.clear()
    this.parseResults.clear()
  }

  /**
   * 获取项目统计信息
   */
  getStats(): {
    totalFiles: number
    parsedFiles: number
    successfulParses: number
    failedParses: number
    totalFileSize: number
    totalLines: number
  } {
    const results = Array.from(this.parseResults.values())

    return {
      totalFiles: this.sourceFiles.size,
      parsedFiles: results.length,
      successfulParses: results.filter((r) => r.success).length,
      failedParses: results.filter((r) => !r.success).length,
      totalFileSize: results.reduce((sum, r) => sum + r.fileSize, 0),
      totalLines: results.reduce((sum, r) => sum + r.lineCount, 0),
    }
  }
}
