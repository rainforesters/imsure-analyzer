/**
 * 核心分析器
 * 整合 typedef 和 ruledef 分析器，提供完整的分析流程和结果整合
 */

import { AstParser, AstParserConfig } from '@/parser/ast-parser'
import type {
  AnalysisContext,
  AnalysisError,
  AnalysisResult,
  AnalysisWarning,
  AnalyzerEventListener,
  AnalyzerEventMap,
  AnalyzerOptions,
  AnalyzerState,
  RuleDefinition,
  RuledefAnalysisResult,
  TypeDefinition,
  TypedefAnalysisResult,
} from '@/types'
import { CONSTANTS } from '@/types'
import { FileUtils, PathUtils } from '@/utils/file'
import { createLogger, Logger, LoggingOptions } from '@/utils/logger'
import fs from 'fs'
import path from 'path'
import { ts } from 'ts-morph'
import { RuledefAnalyzer, RuledefAnalyzerFactory } from './ruledef'
import { TypedefAnalyzer, TypedefAnalyzerFactory } from './typedef'

/**
 * 分析进度信息
 */
export interface AnalysisProgress {
  /** 当前阶段 */
  phase: AnalyzerState['phase']
  /** 进度百分比 (0-100) */
  percentage: number
  /** 当前处理中的文件 */
  currentFile?: string
  /** 已处理文件数 */
  processedFiles: number
  /** 总文件数 */
  totalFiles: number
  /** 消息描述 */
  message: string
}

/**
 * 分析器统计信息
 */
export interface AnalysisStats {
  /** 分析开始时间 */
  startTime: Date
  /** 分析结束时间 */
  endTime?: Date
  /** 总耗时（毫秒） */
  duration?: number
  /** 分析的文件数量 */
  fileCount: number
  /** 发现的类型定义数量 */
  typeCount: number
  /** 发现的规则定义数量 */
  ruleCount: number
  /** 发现的字段依赖数量 */
  dependencyCount: number
  /** 错误数量 */
  errorCount: number
  /** 警告数量 */
  warningCount: number
}

/**
 * 核心分析器类
 */
export class CoreAnalyzer {
  private logger: Logger
  private astParser: AstParser | null = null
  private typedefAnalyzer: TypedefAnalyzer | null = null
  private ruledefAnalyzer: RuledefAnalyzer | null = null
  private context: AnalysisContext
  private state: AnalyzerState = {
    phase: 'initializing',
    progress: 0,
    processedFiles: 0,
    totalFiles: 0,
    startTime: new Date(),
  }
  private eventListeners = new Map<keyof AnalyzerEventMap, AnalyzerEventListener<any>[]>()
  private stats: AnalysisStats
  private abortController = new AbortController()

  constructor(options: AnalyzerOptions = {}) {
    // 创建 logger
    this.logger = createLogger('CoreAnalyzer', options)

    // 合并默认选项和用户选项
    const finalOptions = this.mergeOptions(options)

    // 创建分析上下文
    this.context = this.createContext(finalOptions)

    this.stats = {
      startTime: new Date(),
      fileCount: 0,
      typeCount: 0,
      ruleCount: 0,
      dependencyCount: 0,
      errorCount: 0,
      warningCount: 0,
    }
  }

  /**
   * 合并选项
   */
  private mergeOptions(options: AnalyzerOptions): AnalyzerOptions {
    const defaultOptions = { ...CONSTANTS.DEFAULT_ANALYZER_OPTIONS }

    // 合并路径别名
    const mergedPathAliases = {
      ...CONSTANTS.DEFAULT_PATH_ALIASES,
      ...(options.pathAliases || {}),
    }

    // 合并编译器选项
    const mergedCompilerOptions = {
      ...(defaultOptions.compilerOptions || {}),
      ...(options.compilerOptions || {}),
    }

    return {
      ...defaultOptions,
      ...options,
      pathAliases: mergedPathAliases,
      compilerOptions: mergedCompilerOptions,
    }
  }

  /**
   * 创建分析上下文
   */
  private createContext(options: AnalyzerOptions): AnalysisContext {
    // 确定项目根目录
    const projectRoot = this.determineProjectRoot(options)

    return {
      projectRoot,
      options,
      logger: this.logger,
      logLevel: options.logLevel,
      parsedFiles: new Map(),
      symbolReferenceRegistry: new Map(),
      typeRegistry: new Map(),
      typeDefinitions: new Map(),
      fileToTypes: new Map(),
      typeDependencies: new Map(),
      ruleDefinitions: new Map(),
      typeToRules: new Map(),
      fileToRules: new Map(),
      fieldDependencies: [],
      analysisStack: [],
      errors: [],
      warnings: [],
      pathResolver: undefined,
      tsconfig: undefined,
    }
  }

  /**
   * 确定项目根目录
   */
  private determineProjectRoot(options: AnalyzerOptions): string {
    // 1. 使用指定的项目根目录
    if (options.projectRoot) {
      return FileUtils.resolvePath(options.projectRoot)
    }

    // 2. 从 tsconfig 路径推断
    if (options.tsconfigPath) {
      const tsconfigDir = path.dirname(FileUtils.resolvePath(options.tsconfigPath))
      return tsconfigDir
    }

    // 3. 使用当前工作目录
    return process.cwd()
  }

  /**
   * 分析文件或目录
   */
  async analyze(paths: string | string[]): Promise<AnalysisResult> {
    const startTime = new Date()

    try {
      this.logger.info('Starting analysis...')
      this.updateState('initializing', 0, 'Initializing analyzer')

      // 重置状态
      this.resetAnalysis()
      this.stats.startTime = new Date()

      // 准备文件路径
      const pathList = Array.isArray(paths) ? paths : [paths]
      const resolvedPaths = pathList.map(
        (p) =>
          [FileUtils.resolvePath(p, this.context.projectRoot), FileUtils.resolvePath(p)].find((p) =>
            fs.existsSync(p),
          ) || p,
      )

      // 收集所有源文件
      const sourceFiles: string[] = []
      for (const path of resolvedPaths) {
        const exists = await FileUtils.exists(path)
        if (!exists) {
          this.addError(`Path does not exist: ${path}`)
          continue
        }

        const fileInfo = await FileUtils.getFileInfo(path)
        if (fileInfo.type === 'directory') {
          const files = await FileUtils.getSourceFiles(path, {
            exclude: this.context.options.excludePatterns,
          })
          sourceFiles.push(...files)
        } else if (fileInfo.type === 'file') {
          if (PathUtils.isSourceFile(path) && !PathUtils.isTestFile(path)) {
            sourceFiles.push(path)
          }
        }
      }

      this.stats.fileCount = sourceFiles.length
      this.logger.info(`Found ${sourceFiles.length} source file(s)`)

      if (sourceFiles.length === 0) {
        throw new Error('No source files found for analysis')
      }

      // 初始化 AST 解析器
      this.updateState('parsing', 10, 'Initializing AST parser')

      // 构建 AST 解析器配置
      const astParserConfig: AstParserConfig = this.buildAstParserConfig()
      this.astParser = new AstParser(astParserConfig)

      // 添加文件到解析器
      for (let i = 0; i < sourceFiles.length; i++) {
        const file = sourceFiles[i]
        const progress = 10 + Math.floor((i / sourceFiles.length) * 20)
        const relativePath = PathUtils.relativePath(this.context.projectRoot, file)
        this.updateState('parsing', progress, `Adding file: ${relativePath}`)

        try {
          await this.astParser.addSource(file)
        } catch (error) {
          this.addError(
            `Failed to add file ${file}: ${error instanceof Error ? error.message : String(error)}`,
            undefined,
            file,
          )
        }
      }

      // 解析所有文件
      this.updateState('parsing', 30, 'Parsing source files')
      await this.astParser.parseAll()

      // 更新上下文中的路径解析器和 tsconfig
      this.context.pathResolver = this.astParser.getPathResolver()
      this.context.tsconfig = this.astParser.getTsConfigResult()!

      // 记录配置信息
      if (this.context.tsconfig) {
        this.logger.info(`Using tsconfig: ${this.context.tsconfig.filePath}`)
        if (this.context.tsconfig.paths) {
          this.logger.debug(`Path aliases: ${JSON.stringify(this.context.tsconfig.paths)}`)
        }
      }

      // 创建类型分析器
      this.updateState('analyzing', 40, 'Analyzing type definitions')
      this.typedefAnalyzer = TypedefAnalyzerFactory.create(this.astParser, this.context)

      // 分析类型定义
      const typedefResult = await this.typedefAnalyzer.analyzeAll()

      // 更新上下文中的类型信息
      this.context.typeDefinitions = typedefResult.typeDefinitions
      this.context.typeDependencies = typedefResult.typeDependencies
      this.context.typeRegistry = typedefResult.typeRegistry
      this.context.fileToTypes = typedefResult.fileToTypes
      this.context.errors.push(...typedefResult.errors)

      this.stats.typeCount = typedefResult.typeDefinitions.size
      this.logger.info(`Analyzed ${typedefResult.typeDefinitions.size} type definition(s)`)

      // 创建规则分析器
      this.updateState('analyzing', 70, 'Analyzing rule definitions')
      this.ruledefAnalyzer = RuledefAnalyzerFactory.create(this.astParser, this.context)

      // 分析规则定义
      const ruledefResult = await this.ruledefAnalyzer.analyzeAll()

      // 更新上下文中的规则信息
      this.context.ruleDefinitions = ruledefResult.ruleDefinitions
      this.context.fileToRules = ruledefResult.fileToRules
      this.context.fieldDependencies = ruledefResult.fieldDependencies
      this.context.errors.push(...ruledefResult.errors)

      this.stats.ruleCount = ruledefResult.ruleDefinitions.size
      this.stats.dependencyCount = ruledefResult.fieldDependencies.length
      this.logger.info(`Analyzed ${ruledefResult.ruleDefinitions.size} rule definition(s)`)

      // 构建类型到规则的映射
      this.updateState('resolving', 90, 'Building type-rule mappings')
      this.buildTypeToRulesMapping(ruledefResult.typeToRules)

      // 分析完成
      this.updateState('finalizing', 95, 'Generating analysis results')
      const result = this.buildAnalysisResult(sourceFiles)

      this.updateState('completed', 100, 'Analysis completed')
      this.stats.endTime = new Date()
      this.stats.duration = this.stats.endTime.getTime() - this.stats.startTime.getTime()
      this.stats.errorCount = this.context.errors.length
      this.stats.warningCount = this.context.warnings.length

      this.logger.info(`Analysis completed in ${this.stats.duration}ms`)
      this.logger.info(
        `Stats: ${this.stats.typeCount} type(s), ${this.stats.ruleCount} rule(s), ${this.stats.dependencyCount} dependency(ies)`,
      )

      return result
    } catch (error) {
      this.updateState(
        'error',
        0,
        `Analysis failed: ${error instanceof Error ? error.message : String(error)}`,
      )
      this.addError(`Analysis failed: ${error instanceof Error ? error.message : String(error)}`)

      // 即使失败也返回部分结果
      const partialResult = this.buildAnalysisResult([])
      throw new Error(`Analysis failed: ${error instanceof Error ? error.message : String(error)}`)
    }
  }

  /**
   * 构建 AST 解析器配置
   */
  private buildAstParserConfig(): AstParserConfig {
    const options = this.context.options

    // 构建编译器选项
    const compilerOptions: Record<string, any> = {
      target: ts.ScriptTarget.ES2020,
      module: ts.ModuleKind.ESNext,
      strict: true,
      esModuleInterop: true,
      skipLibCheck: options.skipLibCheck !== false,
      forceConsistentCasingInFileNames: true,
    }

    // 合并自定义编译器选项
    if (options.compilerOptions) {
      Object.assign(compilerOptions, options.compilerOptions)
    }

    return {
      compilerOptions,
      tsconfigPath: options.tsconfigPath,
      skipLibCheck: options.skipLibCheck,
      useInMemoryFileSystem: false,
      maxFileSize: 10 * 1024 * 1024, // 10MB
      verbose: options.debug || false,
      projectRoot: this.context.projectRoot,
      pathAliases: options.pathAliases,
      logger: this.logger,
      logLevel: options.logLevel,
    }
  }

  /**
   * 获取分析器状态
   */
  getState(): AnalyzerState {
    return { ...this.state }
  }

  /**
   * 获取分析统计信息
   */
  getStats(): AnalysisStats {
    return { ...this.stats }
  }

  /**
   * 获取分析上下文
   */
  getContext(): AnalysisContext {
    return { ...this.context }
  }

  /**
   * 获取分析进度信息
   */
  getProgress(): AnalysisProgress {
    const phaseMessages: Record<AnalyzerState['phase'], string> = {
      initializing: 'Initializing',
      parsing: 'Parsing files',
      analyzing: 'Analyzing code',
      resolving: 'Resolving dependencies',
      finalizing: 'Generating results',
      completed: 'Analysis completed',
      error: 'Analysis failed',
    }

    return {
      phase: this.state.phase,
      percentage: this.state.progress,
      currentFile: this.state.currentFile,
      processedFiles: this.state.processedFiles,
      totalFiles: this.state.totalFiles,
      message: phaseMessages[this.state.phase],
    }
  }

  /**
   * 添加事件监听器
   */
  on<K extends keyof AnalyzerEventMap>(event: K, listener: AnalyzerEventListener<K>): void {
    if (!this.eventListeners.has(event)) {
      this.eventListeners.set(event, [])
    }
    this.eventListeners.get(event)!.push(listener)
  }

  /**
   * 移除事件监听器
   */
  off<K extends keyof AnalyzerEventMap>(event: K, listener: AnalyzerEventListener<K>): void {
    const listeners = this.eventListeners.get(event)
    if (listeners) {
      const index = listeners.indexOf(listener)
      if (index > -1) {
        listeners.splice(index, 1)
      }
    }
  }

  /**
   * 取消分析
   */
  cancel(): void {
    this.abortController.abort()
    this.updateState('error', 0, 'Analysis cancelled')
    this.logger.info('Analysis cancelled')
  }

  /**
   * 清理资源
   */
  dispose(): void {
    if (this.astParser) {
      this.astParser.dispose()
      this.astParser = null
    }

    this.typedefAnalyzer = null
    this.ruledefAnalyzer = null

    this.eventListeners.clear()
    this.logger.info('Analyzer resources cleaned up')
  }

  /**
   * 更新分析器状态
   */
  private updateState(phase: AnalyzerState['phase'], progress: number, message?: string): void {
    const oldState = { ...this.state }

    this.state.phase = phase
    this.state.progress = Math.max(0, Math.min(100, progress))

    if (message && this.context.options.debug) {
      this.logger.debug(message)
    }

    // 触发状态变更事件
    this.emit('state-change', this.state)

    // 触发进度事件
    if (progress !== oldState.progress) {
      this.emit('progress', progress)
    }
  }

  /**
   * 构建分析结果
   */
  private buildAnalysisResult(sourceFiles: string[]): AnalysisResult {
    // 转换 Map 为 Record 格式
    const typeDefinitions: Record<string, TypeDefinition> = {}
    for (const [id, def] of this.context.typeDefinitions) {
      typeDefinitions[id] = def
    }

    const typeDependencies: Record<string, string[]> = {}
    for (const [id, deps] of this.context.typeDependencies) {
      typeDependencies[id] = deps
    }

    const typeRegistry: Record<string, any> = {}
    for (const [id, ref] of this.context.typeRegistry) {
      typeRegistry[id] = ref
    }

    const fileToTypes: Record<string, string[]> = {}
    for (const [path, types] of this.context.fileToTypes) {
      fileToTypes[path] = types
    }

    const ruleDefinitions: Record<string, RuleDefinition> = {}
    for (const [id, def] of this.context.ruleDefinitions) {
      ruleDefinitions[id] = def
    }

    const typeToRules: Record<string, string[]> = {}
    for (const [typeId, rules] of this.context.typeToRules) {
      typeToRules[typeId] = rules
    }

    const fileToRules: Record<string, string[]> = {}
    for (const [path, rules] of this.context.fileToRules) {
      fileToRules[path] = rules
    }

    const typedefResult: TypedefAnalysisResult = {
      typeDefinitions,
      typeDependencies,
      typeRegistry,
      fileToTypes,
    }

    const ruledefResult: RuledefAnalysisResult = {
      ruleDefinitions,
      fieldDependencies: this.context.fieldDependencies,
      typeToRules,
      fileToRules,
    }

    return {
      typedef: typedefResult,
      ruledef: ruledefResult,
      meta: {
        version: CONSTANTS.VERSION,
        projectRoot: this.context.options.includeProjectRoot ? this.context.projectRoot : undefined,
        sourceFiles: sourceFiles.map((file) =>
          this.astParser!.getLocationHelper().normalizeFilePath(file),
        ),
      },
    }
  }

  /**
   * 构建类型到规则的映射
   */
  private buildTypeToRulesMapping(typeToRules: Map<string, string[]>): void {
    this.context.typeToRules = typeToRules
  }

  /**
   * 添加错误
   */
  private addError(
    message: string,
    location?: { filePath: string; line: number; column: number },
    filePath?: string,
  ): void {
    const error: AnalysisError = {
      code: 'ANALYSIS_ERROR',
      message,
      severity: 'error',
      location: location
        ? {
            filePath: location.filePath,
            startLine: location.line,
            endLine: location.line,
            startColumn: location.column,
            endColumn: location.column + 1,
          }
        : filePath
          ? {
              filePath,
              startLine: 1,
              endLine: 1,
              startColumn: 1,
              endColumn: 1,
            }
          : undefined,
    }

    this.context.errors.push(error)
    this.emit('error', error)
    this.logger.error(message, undefined, error.location)
  }

  /**
   * 添加警告
   */
  private addWarning(
    message: string,
    location?: { filePath: string; line: number; column: number },
    filePath?: string,
  ): void {
    const warning: AnalysisWarning = {
      code: 'ANALYSIS_WARNING',
      message,
      location: location
        ? {
            filePath: location.filePath,
            startLine: location.line,
            endLine: location.line,
            startColumn: location.column,
            endColumn: location.column + 1,
          }
        : filePath
          ? {
              filePath,
              startLine: 1,
              endLine: 1,
              startColumn: 1,
              endColumn: 1,
            }
          : undefined,
    }

    this.context.warnings.push(warning)
    this.emit('warning', warning)
    this.logger.warn(message, undefined, warning.location)
  }

  /**
   * 重置分析状态
   */
  private resetAnalysis(): void {
    this.context.parsedFiles.clear()
    this.context.typeRegistry.clear()
    this.context.typeDefinitions.clear()
    this.context.fileToTypes.clear()
    this.context.typeDependencies.clear()
    this.context.ruleDefinitions.clear()
    this.context.fileToRules.clear()
    this.context.fieldDependencies = []
    this.context.analysisStack = []
    this.context.errors = []
    this.context.warnings = []

    this.abortController = new AbortController()
  }

  /**
   * 触发事件
   */
  private emit<K extends keyof AnalyzerEventMap>(
    event: K,
    ...args: Parameters<AnalyzerEventListener<K>>
  ): void {
    const listeners = this.eventListeners.get(event)
    if (listeners) {
      for (const listener of listeners) {
        try {
          listener(...args)
        } catch (error) {
          this.logger.error(`Event listener error (${event}): ${error}`)
        }
      }
    }
  }
}

/**
 * 分析器管理器（单例模式）
 */
export class AnalyzerManager {
  private static instance: AnalyzerManager
  private analyzers = new Map<string, CoreAnalyzer>()
  private defaultOptions: AnalyzerOptions

  private constructor() {
    this.defaultOptions = { ...CONSTANTS.DEFAULT_ANALYZER_OPTIONS }
  }

  /**
   * 获取单例实例
   */
  static getInstance(): AnalyzerManager {
    if (!AnalyzerManager.instance) {
      AnalyzerManager.instance = new AnalyzerManager()
    }
    return AnalyzerManager.instance
  }

  /**
   * 创建分析器
   */
  createAnalyzer(id: string, options?: AnalyzerOptions): CoreAnalyzer {
    const finalOptions = { ...this.defaultOptions, ...options }
    const analyzer = new CoreAnalyzer(finalOptions)
    this.analyzers.set(id, analyzer)
    return analyzer
  }

  /**
   * 获取分析器
   */
  getAnalyzer(id: string): CoreAnalyzer | undefined {
    return this.analyzers.get(id)
  }

  /**
   * 移除分析器
   */
  removeAnalyzer(id: string): boolean {
    const analyzer = this.analyzers.get(id)
    if (analyzer) {
      analyzer.dispose()
      return this.analyzers.delete(id)
    }
    return false
  }

  /**
   * 获取所有分析器ID
   */
  getAnalyzerIds(): string[] {
    return Array.from(this.analyzers.keys())
  }

  /**
   * 清理所有分析器
   */
  cleanup(): void {
    for (const analyzer of this.analyzers.values()) {
      analyzer.dispose()
    }
    this.analyzers.clear()
  }

  /**
   * 设置默认选项
   */
  setDefaultOptions(options: AnalyzerOptions): void {
    this.defaultOptions = { ...this.defaultOptions, ...options }
  }

  /**
   * 获取默认选项
   */
  getDefaultOptions(): AnalyzerOptions {
    return { ...this.defaultOptions }
  }
}

/**
 * 分析器工厂
 */
export class AnalyzerFactory {
  /**
   * 创建分析器实例
   */
  static create(options?: AnalyzerOptions): CoreAnalyzer {
    return new CoreAnalyzer(options)
  }

  /**
   * 创建分析器并立即开始分析
   */
  static async analyze(
    paths: string | string[],
    options?: AnalyzerOptions,
  ): Promise<AnalysisResult> {
    const analyzer = this.create(options)
    try {
      const result = await analyzer.analyze(paths)
      return result
    } finally {
      analyzer.dispose()
    }
  }
}
