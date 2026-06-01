/**
 * 命令行接口
 * 提供命令行工具功能
 */

import { Command } from 'commander'
import fs from 'fs/promises'
import path from 'path'
import { pathToFileURL } from 'url'
import { analyze, exportAnalysisResult } from './index'
import type { AnalysisResult, AnalyzerOptions, ExportOptions } from './types'
import { CONSTANTS } from './types'
import { FileUtils, PathUtils } from './utils/file'
import { LogLevel, Logger, createLogger } from './utils/logger'
import { initI18n, t, type SupportedLocale } from './locales'

/**
 * CLI 全局配置
 */
export interface CliGlobalConfig {
  /** 是否启用调试模式 */
  debug: boolean
  /** 是否输出详细日志 */
  verbose: boolean
  /** 是否静默模式（不输出任何日志） */
  silent: boolean
  /** 语言设置 */
  locale?: SupportedLocale
}

/**
 * 分析命令专用选项
 */
export interface AnalyzeCommandOptions extends AnalyzerOptions {
  /** 输出格式 */
  format: 'json' | 'yaml'
  /** 输出文件路径 */
  output?: string
  /** 是否美化输出 */
  pretty: boolean
  /** 是否仅分析不导出 */
  analyzeOnly: boolean
  /** 是否监视文件变化 */
  watch: boolean
  /** 监视间隔（毫秒） */
  watchInterval: number
  /** 项目根目录 */
  projectRoot?: string
  /** tsconfig.json 路径 */
  tsconfig?: string
  /** 是否自动查找 tsconfig */
  autoFindTsconfig?: boolean
  /** 基础 URL */
  baseUrl?: string
  /** 路径别名（JSON 字符串或文件路径） */
  paths?: string
  /** 路径别名映射（格式：alias:path,alias2:path2） */
  pathAlias?: Record<string, string[]>
  /** 排除模式 */
  exclude?: string[]
  /** 是否使用缓存 */
  cacheAst?: boolean
  /** 是否包含 projectRoot */
  includeProjectRoot?: boolean
  /** 跳过外部类型 */
  skipExternalTypes?: boolean
}

/**
 * Stats 命令选项
 */
export interface StatsOptions {
  filePath: string
}

/**
 * CLI 处理器
 */
export class CliHandler {
  private logger: Logger
  private program: Command
  private config: CliGlobalConfig

  constructor() {
    this.logger = createLogger('CLI')
    this.program = new Command()
    this.config = {
      debug: false,
      verbose: false,
      silent: false,
    }
  }

  /**
   * 初始化命令行程序
   */
  initialize(): void {
    this.program
      .name(t('cli.name'))
      .description(t('cli.description'))
      .enablePositionalOptions()
      .version(CONSTANTS.VERSION)
      .option('-d, --debug', t('cli.options.debug'))
      .option('-v, --verbose', t('cli.options.verbose'))
      .option('-s, --silent', t('cli.options.silent'))
      .option('--locale <zh|en>', t('cli.options.locale'))

    // analyze 命令
    this.program
      .command('analyze')
      .description(t('cli.commands.analyze.description'))
      .argument('<paths...>', t('cli.commands.analyze.args.paths'))
      .option('-f, --format <format>', t('cli.commands.analyze.options.format'), 'json')
      .option('-o, --output <path>', t('cli.commands.analyze.options.output'))
      .option('--pretty', t('cli.commands.analyze.options.pretty'), true)
      .option('--analyze-only', t('cli.commands.analyze.options.analyzeOnly'), false)
      .option('--skip-external-types', t('cli.commands.analyze.options.skipExternalTypes'), false)
      .option('--exclude <patterns...>', t('cli.commands.analyze.options.exclude'))
      .option('--no-cache-ast', t('cli.commands.analyze.options.noCacheAst'))
      .option('--watch', t('cli.commands.analyze.options.watch'), false)
      .option('--watch-interval <ms>', t('cli.commands.analyze.options.watchInterval'), '1000')
      .option('--no-include-project-root', t('cli.commands.analyze.options.noIncludeProjectRoot'))
      .option('--project-root <dir>', t('cli.commands.analyze.options.projectRoot'))
      .option('--tsconfig <path>', t('cli.commands.analyze.options.tsconfig'))
      .option('--no-auto-find-tsconfig', t('cli.commands.analyze.options.noAutoFindTsconfig'))
      .option('--base-url <path>', t('cli.commands.analyze.options.baseUrl'))
      .option('--paths <json|file>', t('cli.commands.analyze.options.paths'))
      .option(
        '--path-alias <mapping>',
        t('cli.commands.analyze.options.pathAlias'),
        this.parsePathAliases.bind(this),
      )
      .action(async (paths: string[], options: AnalyzeCommandOptions) => {
        await this.handleAnalyze(paths, options)
      })

    // stats 命令
    this.program
      .command('stats')
      .description(t('cli.commands.stats.description'))
      .argument('<path>', t('cli.commands.stats.args.path'))
      .action(async (filePath: string) => {
        await this.handleStats(filePath)
      })

    // version 命令
    this.program
      .command('version')
      .description(t('cli.commands.version.description'))
      .action(() => {
        this.handleVersion()
      })

    // help 命令
    this.program
      .command('help')
      .description(t('cli.commands.help.description'))
      .action(() => {
        this.handleHelp()
      })
  }

  /**
   * 运行命令行程序
   */
  async run(args: string[] = process.argv): Promise<void> {
    try {
      // 解析全局选项
      await this.parseGlobalOptions(args)

      // 设置日志级别
      this.setupLogging()

      // 初始化 i18n
      await initI18n(this.config.locale)

      // 初始化命令
      this.initialize()
      await this.program.parseAsync(args)

      if (!process.argv.slice(2).length) {
        this.program.outputHelp()
      }
    } catch (error) {
      this.handleError(error)
      process.exit(1)
    }
  }

  /**
   * 解析全局选项
   */
  private async parseGlobalOptions(args: string[]): Promise<void> {
    // 解析 --locale
    const localeIndex = args.indexOf('--locale')
    if (localeIndex !== -1 && args[localeIndex + 1]) {
      const locale = args[localeIndex + 1] as SupportedLocale
      if (locale === 'zh' || locale === 'en') {
        this.config.locale = locale
      }
    }

    // 解析 --debug
    if (args.includes('--debug') || args.includes('-d')) {
      this.config.debug = true
    }

    // 解析 --verbose
    if (args.includes('--verbose') || args.includes('-v')) {
      this.config.verbose = true
    }

    // 解析 --silent
    if (args.includes('--silent') || args.includes('-s')) {
      this.config.silent = true
    }
  }

  /**
   * 处理 analyze 命令
   */
  private async handleAnalyze(paths: string[], options: AnalyzeCommandOptions): Promise<void> {
    try {
      this.logger.info(t('cli.messages.startingAnalysis', { count: paths.length }))

      // 1. 首先确定项目根目录
      const hasUserSpecifiedProjectRoot = Boolean(options.projectRoot)
      const projectRoot = await this.determineProjectRoot(paths, options)

      // 2. 处理 tsconfig 和路径别名
      const { tsconfigPath, pathAliases, baseUrl } = await this.processTsConfigAndPaths(
        options,
        projectRoot,
      )

      // 3. 如果用户未明确指定项目根目录，且找到了 tsconfig，则基于 tsconfig 重新分析项目根目录
      let finalProjectRoot = projectRoot
      if (!hasUserSpecifiedProjectRoot && tsconfigPath) {
        finalProjectRoot = path.dirname(tsconfigPath)
      }
      this.logger.debug(t('cli.messages.projectRoot', { path: finalProjectRoot }))

      // 构建分析器选项
      const analyzerOptions: AnalyzerOptions = {
        skipExternalTypes: options.skipExternalTypes,
        excludePatterns: options.exclude || [],
        cacheAst: options.cacheAst !== false,
        includeProjectRoot: options.includeProjectRoot !== false,
        projectRoot: finalProjectRoot,
        tsconfigPath: tsconfigPath,
        pathAliases: pathAliases,
        logger: this.logger,
      }

      // 构建导出选项
      const exportOptions: ExportOptions = {
        format: options.format,
        pretty: options.pretty,
        outputPath: options.output,
      }

      // 检查监视模式
      if (options.watch) {
        await this.handleWatchMode(paths, analyzerOptions, exportOptions, {
          watchInterval: options.watchInterval,
          analyzeOnly: options.analyzeOnly,
          format: options.format,
          output: options.output,
          pretty: options.pretty,
        })
        return
      }

      // 执行分析
      const result = await analyze(paths, analyzerOptions)

      // 输出分析统计
      this.printAnalysisStats(result)

      // 导出结果（如果不是 analyze-only 模式）
      if (!options.analyzeOnly) {
        const output = await exportAnalysisResult(result, exportOptions)

        if (typeof output === 'string' && !options.output) {
          // 输出到控制台
          console.log(output)
        } else if (options.output) {
          this.logger.info(t('cli.messages.resultExported', { path: options.output }))
        }
      }

      this.logger.info(t('cli.messages.analysisComplete'))
    } catch (error) {
      throw error
    }
  }

  /**
   * 处理 tsconfig 和路径别名
   */
  private async processTsConfigAndPaths(
    options: AnalyzeCommandOptions,
    projectRoot: string,
  ): Promise<{
    tsconfigPath: string | undefined
    pathAliases: Record<string, string[]> | undefined
    baseUrl: string | undefined
  }> {
    let tsconfigPath: string | undefined
    let pathAliases: Record<string, string[]> | undefined
    let baseUrl: string | undefined

    // 1. 处理 tsconfig 路径
    if (options.tsconfig) {
      // 命令行指定的 tsconfig
      tsconfigPath = FileUtils.resolvePath(options.tsconfig)
    } else if (options.autoFindTsconfig !== false) {
      // 自动查找 tsconfig
      tsconfigPath = (await this.findTsConfig(projectRoot)) || undefined
    }

    // 2. 如果有 tsconfig，加载并提取配置
    if (tsconfigPath && (await FileUtils.exists(tsconfigPath))) {
      try {
        const tsconfigData = await this.loadTsConfig(tsconfigPath)

        // 更新基础 URL
        if (tsconfigData.compilerOptions?.baseUrl) {
          baseUrl = path.resolve(path.dirname(tsconfigPath), tsconfigData.compilerOptions.baseUrl)
          this.logger.debug(t('cli.logger.fromTsconfigBaseUrl', { url: baseUrl }))
        }

        // 更新路径别名
        if (tsconfigData.compilerOptions?.paths) {
          pathAliases = tsconfigData.compilerOptions.paths
          this.logger.debug(
            t('cli.logger.fromTsconfigPaths', { paths: JSON.stringify(pathAliases) }),
          )
        }
      } catch (error) {
        this.logger.warn(
          t('cli.errors.tsconfigLoadFailed', {
            error: error instanceof Error ? error.message : String(error),
          }),
        )
      }
    }

    // 3. 处理命令行指定的路径别名（--paths）
    if (options.paths) {
      const parsed = await this.parsePathsOption(options.paths)
      if (parsed) {
        pathAliases = { ...pathAliases, ...parsed }
        this.logger.debug(t('cli.logger.fromCommandLinePaths'))
      }
    }

    // 4. 处理命令行指定的路径别名映射（--path-alias）
    if (options.pathAlias && Object.keys(options.pathAlias).length > 0) {
      pathAliases = { ...pathAliases, ...options.pathAlias }
      this.logger.debug(
        t('cli.logger.fromCommandLinePathAlias', { aliases: JSON.stringify(options.pathAlias) }),
      )
    }

    // 5. 处理命令行指定的基础 URL
    if (options.baseUrl) {
      baseUrl = FileUtils.resolvePath(options.baseUrl)
      this.logger.debug(t('cli.logger.fromCommandLineBaseUrl', { url: baseUrl }))
    }

    // 6. 输出路径别名信息
    if (pathAliases && Object.keys(pathAliases).length > 0) {
      this.logger.info(
        t('cli.messages.usingPathAliases', { count: Object.keys(pathAliases).length }),
      )
    }

    return { tsconfigPath, pathAliases, baseUrl }
  }

  /**
   * 处理路径别名选项（--paths）
   */
  private async parsePathsOption(pathsOption: string): Promise<Record<string, string[]> | null> {
    try {
      // 尝试解析为 JSON
      try {
        const paths = JSON.parse(pathsOption)
        if (typeof paths === 'object' && paths !== null) {
          return paths
        }
      } catch {
        // 不是有效的 JSON，尝试作为文件路径
      }

      // 尝试作为文件路径
      const filePath = FileUtils.resolvePath(pathsOption)
      if (await FileUtils.exists(filePath)) {
        const content = await FileUtils.readFile(filePath)
        const paths = JSON.parse(content)
        if (typeof paths === 'object' && paths !== null) {
          this.logger.debug(t('cli.logger.fromFilePaths', { path: filePath }))
          return paths
        }
      }

      this.logger.warn(t('cli.errors.pathAliasParseFailed', { option: pathsOption }))
      return null
    } catch (error) {
      this.logger.warn(
        t('cli.errors.pathAliasFileFailed', {
          error: error instanceof Error ? error.message : String(error),
        }),
      )
      return null
    }
  }

  /**
   * 解析路径别名选项（--path-alias）
   * 格式: alias:path,alias2:path2
   */
  private parsePathAliases(
    value: string,
    previous: Record<string, string[]> = {},
  ): Record<string, string[]> {
    const aliases: Record<string, string[]> = { ...previous }

    // 格式: alias:path,alias2:path2
    const pairs = value.split(',')

    for (const pair of pairs) {
      const [alias, path] = pair.split(':').map((s) => s.trim())
      if (alias && path) {
        aliases[alias] = [path]
      }
    }

    return aliases
  }

  /**
   * 加载 tsconfig
   */
  private async loadTsConfig(tsconfigPath: string): Promise<any> {
    const content = await FileUtils.readFile(tsconfigPath)
    return JSON.parse(content)
  }

  /**
   * 确定项目根目录
   */
  private async determineProjectRoot(
    paths: string[],
    options: AnalyzeCommandOptions,
  ): Promise<string> {
    // 1. 命令行指定的项目根目录
    if (options.projectRoot) {
      return FileUtils.resolvePath(options.projectRoot)
    }

    // 2. tsconfig 所在目录
    if (options.tsconfig) {
      const tsconfigDir = path.dirname(FileUtils.resolvePath(options.tsconfig))
      return tsconfigDir
    }

    // 3. 从第一个路径推断
    if (paths.length > 0) {
      const firstPath = FileUtils.resolvePath(paths[0])
      const stat = await fs.stat(firstPath).catch(() => null)

      if (stat?.isDirectory()) {
        return firstPath
      } else if (stat?.isFile()) {
        return path.dirname(firstPath)
      }
    }

    // 4. 默认使用当前工作目录
    return process.cwd()
  }

  /**
   * 查找 tsconfig.json
   */
  private async findTsConfig(projectRoot: string): Promise<string | null> {
    // 1. 检查项目根目录
    const tsconfigInRoot = path.join(projectRoot, 'tsconfig.json')
    if (await FileUtils.exists(tsconfigInRoot)) {
      return tsconfigInRoot
    }

    // 2. 向上查找
    return await PathUtils.findTsConfig(projectRoot, 5)
  }

  /**
   * 处理监视模式
   */
  private async handleWatchMode(
    paths: string[],
    analyzerOptions: AnalyzerOptions,
    exportOptions: ExportOptions,
    options: {
      watchInterval: number
      analyzeOnly: boolean
      format: string
      output?: string
      pretty: boolean
    },
  ): Promise<void> {
    this.logger.info(t('cli.messages.watchModeEnter'))

    let lastAnalysisTime = 0
    const filesToWatch = new Set<string>()

    // 收集所有要监视的文件
    for (const path of paths) {
      const resolvedPath = FileUtils.resolvePath(path)
      const exists = await FileUtils.exists(resolvedPath)

      if (!exists) {
        this.logger.warn(t('cli.errors.pathNotExist', { path: resolvedPath }))
        continue
      }

      const fileInfo = await FileUtils.getFileInfo(resolvedPath)
      if (fileInfo.type === 'directory') {
        const files = await FileUtils.getSourceFiles(resolvedPath)
        files.forEach((file) => filesToWatch.add(file))
      } else {
        filesToWatch.add(resolvedPath)
      }
    }

    this.logger.info(t('cli.messages.watchingFiles', { count: filesToWatch.size }))

    // 初始分析
    await this.performAnalysis(paths, analyzerOptions, exportOptions, options)
    lastAnalysisTime = Date.now()

    // 设置监视间隔
    const watchInterval = options.watchInterval

    const intervalId = setInterval(async () => {
      try {
        // 检查文件是否有变化
        let hasChanges = false

        for (const filePath of filesToWatch) {
          try {
            const stats = await fs.stat(filePath)
            const mtime = stats.mtime.getTime()

            if (mtime > lastAnalysisTime) {
              hasChanges = true
              break
            }
          } catch (error) {
            // 文件可能被删除，忽略错误
          }
        }

        if (hasChanges) {
          this.logger.info(t('cli.messages.fileChanged'))
          await this.performAnalysis(paths, analyzerOptions, exportOptions, options)
          lastAnalysisTime = Date.now()
        }
      } catch (error) {
        this.logger.error(
          t('cli.errors.watchError', {
            error: error instanceof Error ? error.message : String(error),
          }),
        )
      }
    }, watchInterval)

    // 处理退出信号
    const cleanup = () => {
      clearInterval(intervalId)
      this.logger.info(t('cli.messages.watchModeStop'))
      process.exit(0)
    }

    process.on('SIGINT', cleanup)
    process.on('SIGTERM', cleanup)

    // 等待用户中断
    await new Promise(() => {
      // 保持程序运行
    })
  }

  /**
   * 执行分析
   */
  private async performAnalysis(
    paths: string[],
    analyzerOptions: AnalyzerOptions,
    exportOptions: ExportOptions,
    options: {
      analyzeOnly: boolean
      format: string
      output?: string
      pretty: boolean
    },
  ): Promise<void> {
    try {
      const result = await analyze(paths, analyzerOptions)

      // 输出分析统计
      this.printAnalysisStats(result)

      // 导出结果
      if (!options.analyzeOnly) {
        await exportAnalysisResult(result, exportOptions)

        if (exportOptions.outputPath) {
          this.logger.info(t('cli.messages.resultExported', { path: exportOptions.outputPath }))
        }
      }
    } catch (error) {
      this.logger.error(
        t('cli.messages.analysisFailed', {
          error: error instanceof Error ? error.message : String(error),
        }),
      )
    }
  }

  /**
   * 处理 stats 命令
   */
  private async handleStats(filePath: string): Promise<void> {
    try {
      const content = await FileUtils.readFile(filePath)
      let data: any

      // 尝试解析 JSON 或 YAML
      if (filePath.endsWith('.json')) {
        data = JSON.parse(content)
      } else if (filePath.endsWith('.yaml') || filePath.endsWith('.yml')) {
        const yaml = await import('yaml')
        data = yaml.parse(content)
      } else {
        throw new Error(t('cli.errors.unsupportedFormat'))
      }

      this.printStats(data)
    } catch (error) {
      throw new Error(
        t('cli.errors.statsReadFailed', {
          error: error instanceof Error ? error.message : String(error),
        }),
      )
    }
  }

  /**
   * 处理 version 命令
   */
  private handleVersion(): void {
    console.log(t('cli.version.message', { version: CONSTANTS.VERSION }))
    console.log(t('cli.description'))
  }

  /**
   * 处理 help 命令
   */
  private handleHelp(): void {
    this.program.outputHelp()
  }

  /**
   * 设置日志
   */
  private setupLogging(): void {
    if (this.config.silent) {
      // 静默模式，禁用所有日志
      this.logger.setLevel(0 as LogLevel)
    } else if (this.config.debug) {
      this.logger.setLevel(LogLevel.DEBUG)
    } else if (this.config.verbose) {
      this.logger.setLevel(LogLevel.INFO)
    } else {
      this.logger.setLevel(LogLevel.WARN)
    }
  }

  /**
   * 打印分析统计
   */
  private printAnalysisStats(result: AnalysisResult): void {
    if (this.config.silent) {
      return
    }

    const typeCount = Object.keys(result.typedef?.typeDefinitions || {}).length
    const ruleCount = Object.keys(result.ruledef?.ruleDefinitions || {}).length
    const depCount = result.ruledef?.fieldDependencies?.length || 0
    const fileCount = result.meta?.sourceFiles?.length || 0

    console.log(`\n${t('cli.stats.title')}`)
    console.log(`  ${t('cli.stats.fileCount', { count: fileCount })}`)
    console.log(`  ${t('cli.stats.typeCount', { count: typeCount })}`)
    console.log(`  ${t('cli.stats.ruleCount', { count: ruleCount })}`)
    console.log(`  ${t('cli.stats.dependencyCount', { count: depCount })}`)
    console.log()

    this.printStats(result)
  }

  /**
   * 打印统计信息
   */
  private printStats(result: AnalysisResult): void {
    console.log(`\n${t('cli.stats.resultTitle')}`)
    console.log('='.repeat(50))

    // 基本信息
    if (result.meta) {
      console.log(`\n${t('cli.stats.basicInfo')}`)
      console.log(`  ${t('cli.stats.version', { version: result.meta.version })}`)
      console.log(
        `  ${t('cli.stats.sourceFileCount', { count: result.meta.sourceFiles?.length || 0 })}`,
      )
    }

    // 类型统计
    if (result.typedef) {
      console.log(`\n${t('cli.stats.typeDefinitions')}`)
      const types = result.typedef.typeDefinitions || {}
      const typeCount = Object.keys(types).length
      console.log(`  ${t('cli.stats.total', { count: typeCount })}`)

      // 按种类统计
      const kindStats: Record<string, number> = {}
      // 顶层类型统计
      let topLevelCount = 0
      // 顶层已导出类型统计
      let topLevelExportedCount = 0
      // 嵌套类型统计
      let nestedCount = 0
      // 非顶层非嵌套类型统计
      let nonTopLevelNonNestedCount = 0

      Object.values(types).forEach((type: any) => {
        kindStats[type.kind] = (kindStats[type.kind] || 0) + 1

        if (type.isTopLevel) {
          topLevelCount++
          if (type.isExported) {
            topLevelExportedCount++
          }
        } else if (!type.name) {
          nestedCount++
        } else {
          // 非顶层非嵌套类型
          nonTopLevelNonNestedCount++
        }
      })

      Object.entries(kindStats).forEach(([kind, count]) => {
        console.log(`  ${kind}: ${count}`)
      })

      // 导出统计
      const exportedCount = Object.values(types).filter((type: any) => type.isExported).length

      console.log(`\n  ${t('cli.stats.exportStats')}`)
      console.log(`    ${t('cli.stats.exported', { count: exportedCount })}`)
      console.log(`    ${t('cli.stats.notExported', { count: typeCount - exportedCount })}`)

      // 验证导出统计是否符合预期
      if (exportedCount !== topLevelExportedCount) {
        console.log(
          `    ${t('cli.warnings.exportStatsMismatch', { actual: exportedCount, expected: topLevelExportedCount })}`,
        )
      }

      // 层级统计
      console.log(`\n  ${t('cli.stats.levelStats')}`)
      console.log(`    ${t('cli.stats.topLevel', { count: topLevelCount })}`)
      console.log(`    ${t('cli.stats.nested', { count: nestedCount })}`)
      console.log(
        `    ${t('cli.stats.nonTopLevelNonNested', { count: nonTopLevelNonNestedCount })}`,
      )

      // 验证总数是否匹配
      const totalByCategory = topLevelCount + nestedCount + nonTopLevelNonNestedCount
      if (totalByCategory !== typeCount) {
        console.log(
          `    ${t('cli.warnings.categoryStatsMismatch', { total: totalByCategory, count: typeCount })}`,
        )
      }

      // 顶层类型的导出统计
      console.log(`\n  ${t('cli.stats.topLevelStats')}`)
      console.log(`    ${t('cli.stats.topLevelTotal', { count: topLevelCount })}`)
      console.log(`    ${t('cli.stats.topLevelExported', { count: topLevelExportedCount })}`)
      console.log(
        `    ${t('cli.stats.topLevelNotExported', { count: topLevelCount - topLevelExportedCount })}`,
      )

      const exportRate =
        topLevelCount > 0 ? ((topLevelExportedCount / topLevelCount) * 100).toFixed(1) + '%' : '0%'
      console.log(`    ${t('cli.stats.exportRate', { rate: exportRate })}`)

      // 总结
      console.log(`\n  ${t('cli.stats.summary')}`)
      console.log(`    ${t('cli.stats.exportableTypes', { count: topLevelCount })}`)
      console.log(
        `    ${t('cli.stats.nonExportableTypes', { count: nestedCount + nonTopLevelNonNestedCount })}`,
      )
      console.log(`    ${t('cli.stats.actualExported', { count: exportedCount })}`)

      const actualExportRate =
        topLevelCount > 0 ? ((exportedCount / topLevelCount) * 100).toFixed(1) + '%' : '0%'
      console.log(`    ${t('cli.stats.actualExportRate', { rate: actualExportRate })}`)
    }

    // 规则统计
    if (result.ruledef) {
      console.log(`\n${t('cli.stats.ruleDefinitions')}`)
      const rules = result.ruledef.ruleDefinitions || {}
      const ruleCount = Object.keys(rules).length
      console.log(`  ${t('cli.stats.total', { count: ruleCount })}`)

      // 赋值类型统计
      const assignmentStats: Record<string, number> = {
        direct: 0,
        methodCall: 0,
        asyncCall: 0,
      }

      Object.values(rules).forEach((rule: any) => {
        ;(rule.assignedFields || []).forEach((field: any) => {
          assignmentStats[field.assignmentType] = (assignmentStats[field.assignmentType] || 0) + 1
        })
      })

      console.log(`\n  ${t('cli.stats.assignmentStats')}`)
      console.log(`    ${t('cli.stats.direct')}: ${assignmentStats.direct}`)
      console.log(`    ${t('cli.stats.methodCall')}: ${assignmentStats.methodCall}`)
      console.log(`    ${t('cli.stats.asyncCall')}: ${assignmentStats.asyncCall}`)

      // 依赖统计
      const depCount = result.ruledef.fieldDependencies?.length || 0
      console.log(`\n  ${t('cli.stats.fieldDependencies', { count: depCount })}`)
    }

    // 文件映射统计
    console.log(`\n${t('cli.stats.fileMapping')}`)
    if (result.typedef?.fileToTypes) {
      const fileCount = Object.keys(result.typedef.fileToTypes).length
      console.log(`  ${t('cli.stats.filesWithTypes', { count: fileCount })}`)
    }

    if (result.ruledef?.fileToRules) {
      const fileCount = Object.keys(result.ruledef.fileToRules).length
      console.log(`  ${t('cli.stats.filesWithRules', { count: fileCount })}`)
    }

    console.log('='.repeat(50))
    console.log()
  }

  /**
   * 处理错误
   */
  private handleError(error: any): void {
    if (this.config.silent) {
      process.exit(1)
    }

    console.error(`\n${t('cli.errors.errorLabel')}`)

    if (error instanceof Error) {
      console.error(`  ${error.message}`)

      if (this.config.debug && error.stack) {
        console.error(`\n${t('cli.errors.stackTraceLabel')}`)
        console.error(error.stack)
      }
    } else {
      console.error(`  ${String(error)}`)
    }

    console.error(`\n${t('cli.help.hint')}`)
    console.error(`  ${t('cli.help.useHelp')}`)
    console.error(`  ${t('cli.help.useDebug')}`)
    console.error()
  }
}

/**
 * 运行 CLI
 */
export async function runCli(args: string[] = process.argv): Promise<void> {
  const cli = new CliHandler()
  await cli.run(args)
}

// 如果直接运行此文件，启动 CLI
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  runCli().catch((error) => {
    console.error(t('cli.errors.cliRunFailed', { error }))
    process.exit(1)
  })
}
