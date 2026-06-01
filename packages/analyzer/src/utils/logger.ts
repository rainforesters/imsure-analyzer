/**
 * 日志工具
 * 提供分级日志输出、格式化、日志文件记录等功能
 */

import type { Location } from '@/types'
import { inspect } from 'util'

/**
 * 日志级别
 */
export enum LogLevel {
  ERROR = 1,
  WARN = 2,
  INFO = 3,
  DEBUG = 4,
  TRACE = 5,
}

/**
 * 日志条目
 */
export interface LogEntry {
  timestamp: Date
  level: LogLevel
  message: string
  data?: any
  location?: Location
  source?: string
}

/**
 * 日志格式化器接口
 */
export interface LogFormatter {
  format(entry: LogEntry): string
}

/**
 * 日志处理器接口
 */
export interface LogHandler {
  handle(entry: LogEntry): void
}

/**
 * 日志相关配置选项
 */
export interface LoggingOptions {
  /** 日志级别（当 logger 未提供时生效） */
  logLevel?: LogLevel
  /** 自定义 Logger 实例（优先级高于 logLevel） */
  logger?: Logger
}

/**
 * 控制台日志格式化器
 */
export class ConsoleFormatter implements LogFormatter {
  private colors = {
    [LogLevel.ERROR]: '\x1b[31m', // 红色
    [LogLevel.WARN]: '\x1b[33m', // 黄色
    [LogLevel.INFO]: '\x1b[32m', // 绿色
    [LogLevel.DEBUG]: '\x1b[34m', // 蓝色
    [LogLevel.TRACE]: '\x1b[37m', // 白色
    reset: '\x1b[0m',
  }

  private levelNames = {
    [LogLevel.ERROR]: 'ERROR',
    [LogLevel.WARN]: 'WARN',
    [LogLevel.INFO]: 'INFO',
    [LogLevel.DEBUG]: 'DEBUG',
    [LogLevel.TRACE]: 'TRACE',
  }

  format(entry: LogEntry): string {
    const timestamp = entry.timestamp.toISOString().replace('T', ' ').substring(0, 19)
    const levelName = this.levelNames[entry.level]
    const color = this.colors[entry.level]
    const reset = this.colors.reset

    let message = `[${timestamp}] ${color}${levelName.padEnd(5)}${reset}`

    if (entry.source) {
      message += ` [${entry.source}]`
    }

    message += ` ${entry.message}`

    if (entry.location) {
      const file = entry.location.filePath.split('/').pop()
      message += ` at ${file}:${entry.location.startLine}:${entry.location.startColumn}`
    }

    if (entry.data !== undefined) {
      const dataStr =
        typeof entry.data === 'string'
          ? entry.data
          : inspect(entry.data, { depth: 3, colors: true })
      message += `\n${dataStr}`
    }

    return message
  }
}

/**
 * JSON 日志格式化器
 */
export class JsonFormatter implements LogFormatter {
  format(entry: LogEntry): string {
    const logObject = {
      timestamp: entry.timestamp.toISOString(),
      level: LogLevel[entry.level],
      message: entry.message,
      source: entry.source,
      location: entry.location,
      data: entry.data,
    }

    return JSON.stringify(logObject, null, 2)
  }
}

/**
 * 控制台日志处理器
 */
export class ConsoleHandler implements LogHandler {
  constructor(
    private formatter: LogFormatter = new ConsoleFormatter(),
    private minLevel: LogLevel = LogLevel.TRACE,
  ) {}

  handle(entry: LogEntry): void {
    if (entry.level <= this.minLevel) {
      console.log(this.formatter.format(entry))
    }
  }

  setMinLevel(level: LogLevel): void {
    this.minLevel = level
  }
}

/**
 * 文件日志处理器
 */
export class FileHandler implements LogHandler {
  private fs: typeof import('fs')
  private stream: import('fs').WriteStream | null = null

  constructor(
    private filePath: string,
    private formatter: LogFormatter = new JsonFormatter(),
    private minLevel: LogLevel = LogLevel.INFO,
  ) {
    this.fs = require('fs')
  }

  handle(entry: LogEntry): void {
    if (entry.level <= this.minLevel) {
      if (!this.stream) {
        this.stream = this.fs.createWriteStream(this.filePath, { flags: 'a' })
      }

      const logLine = this.formatter.format(entry) + '\n'
      this.stream.write(logLine)
    }
  }

  close(): void {
    if (this.stream) {
      this.stream.end()
      this.stream = null
    }
  }

  setMinLevel(level: LogLevel): void {
    this.minLevel = level
  }
}

/**
 * 内存日志处理器（用于测试）
 */
export class MemoryHandler implements LogHandler {
  public entries: LogEntry[] = []

  constructor(private minLevel: LogLevel = LogLevel.TRACE) {}

  handle(entry: LogEntry): void {
    if (entry.level <= this.minLevel) {
      this.entries.push(entry)
    }
  }

  clear(): void {
    this.entries = []
  }

  filterByLevel(level: LogLevel): LogEntry[] {
    return this.entries.filter((entry) => entry.level === level)
  }

  getMessages(): string[] {
    return this.entries.map((entry) => entry.message)
  }

  setMinLevel(level: LogLevel): void {
    this.minLevel = level
  }
}

/**
 * 日志管理器
 */
export class Logger {
  private handlers: LogHandler[] = []
  private minLevel: LogLevel = LogLevel.INFO
  private source?: string

  constructor(source?: string, options?: { level?: LogLevel }) {
    this.source = source
    if (options?.level !== undefined) {
      this.minLevel = options.level
    }
    // 默认添加控制台处理器
    this.addHandler(new ConsoleHandler())
  }

  /**
   * 添加日志处理器
   */
  addHandler(handler: LogHandler): void {
    this.handlers.push(handler)
  }

  /**
   * 移除日志处理器
   */
  removeHandler(handler: LogHandler): void {
    const index = this.handlers.indexOf(handler)
    if (index > -1) {
      this.handlers.splice(index, 1)
    }
  }

  /**
   * 设置最小日志级别
   */
  setLevel(level: LogLevel): void {
    this.minLevel = level
    // 同时更新所有处理器的级别
    for (const handler of this.handlers) {
      if (
        handler instanceof ConsoleHandler ||
        handler instanceof FileHandler ||
        handler instanceof MemoryHandler
      ) {
        handler.setMinLevel(level)
      }
    }
  }

  /**
   * 获取当前日志级别
   */
  getLevel(): LogLevel {
    return this.minLevel
  }

  /**
   * 创建子日志器
   */
  createChild(source: string): Logger {
    const child = new Logger(source, { level: this.minLevel })
    child.handlers = [...this.handlers]
    return child
  }

  /**
   * 记录错误日志
   */
  error(message: string, data?: any, location?: Location): void {
    this.log(LogLevel.ERROR, message, data, location)
  }

  /**
   * 记录警告日志
   */
  warn(message: string, data?: any, location?: Location): void {
    this.log(LogLevel.WARN, message, data, location)
  }

  /**
   * 记录信息日志
   */
  info(message: string, data?: any, location?: Location): void {
    this.log(LogLevel.INFO, message, data, location)
  }

  /**
   * 记录调试日志
   */
  debug(message: string, data?: any, location?: Location): void {
    this.log(LogLevel.DEBUG, message, data, location)
  }

  /**
   * 记录跟踪日志
   */
  trace(message: string, data?: any, location?: Location): void {
    this.log(LogLevel.TRACE, message, data, location)
  }

  /**
   * 通用日志方法
   */
  private log(level: LogLevel, message: string, data?: any, location?: Location): void {
    if (level > this.minLevel) {
      return
    }

    const entry: LogEntry = {
      timestamp: new Date(),
      level,
      message,
      data,
      location,
      source: this.source,
    }

    for (const handler of this.handlers) {
      try {
        handler.handle(entry)
      } catch (error) {
        // 防止日志处理器自身出错导致崩溃
        console.error('Log handler error:', error)
      }
    }
  }

  /**
   * 关闭所有处理器（释放资源）
   */
  close(): void {
    for (const handler of this.handlers) {
      if (handler instanceof FileHandler) {
        handler.close()
      }
    }
  }

  /**
   * 创建默认的日志器（控制台输出）
   */
  static createDefaultLogger(source?: string): Logger {
    const logger = new Logger(source)
    const consoleHandler = new ConsoleHandler()
    logger.addHandler(consoleHandler)
    return logger
  }

  /**
   * 创建文件日志器
   */
  static createFileLogger(filePath: string, source?: string): Logger {
    const logger = new Logger(source)
    const fileHandler = new FileHandler(filePath)
    logger.addHandler(fileHandler)
    return logger
  }

  /**
   * 创建测试日志器（内存存储）
   */
  static createTestLogger(source?: string): [Logger, MemoryHandler] {
    const logger = new Logger(source)
    const memoryHandler = new MemoryHandler()
    logger.addHandler(memoryHandler)
    return [logger, memoryHandler]
  }
}

/**
 * 根据 LoggingOptions 创建或获取 Logger 实例
 * @param name Logger 名称
 * @param options 日志配置选项
 * @returns Logger 实例
 */
export function createLogger(name: string, options?: LoggingOptions): Logger {
  // 1. 优先使用传入的 logger，创建子 logger
  if (options?.logger) {
    return options.logger.createChild(name)
  }

  // 2. 否则根据 logLevel 创建新 logger
  const level = options?.logLevel ?? LogLevel.INFO
  return new Logger(name, { level })
}

/**
 * 合并多个来源的日志选项（优先级：右侧覆盖左侧）
 */
export function mergeLoggingOptions(
  base?: LoggingOptions,
  override?: LoggingOptions,
): LoggingOptions | undefined {
  if (!base && !override) return undefined
  if (!base) return override
  if (!override) return base

  return {
    // override 的 logger 优先级最高，直接覆盖
    logger: override.logger ?? base.logger,
    // logLevel 同样覆盖
    logLevel: override.logLevel ?? base.logLevel,
  }
}

/**
 * 获取有效的日志级别
 */
export function getEffectiveLogLevel(options?: LoggingOptions): LogLevel {
  if (options?.logger) {
    return options.logger.getLevel()
  }
  return options?.logLevel ?? LogLevel.INFO
}

/**
 * 全局日志管理器
 */
export class LogManager {
  private static instance: LogManager
  private loggers = new Map<string, Logger>()
  private defaultLogger: Logger

  private constructor() {
    this.defaultLogger = Logger.createDefaultLogger('global')
  }

  /**
   * 获取单例实例
   */
  static getInstance(): LogManager {
    if (!LogManager.instance) {
      LogManager.instance = new LogManager()
    }
    return LogManager.instance
  }

  /**
   * 获取或创建指定源的日志器
   */
  getLogger(source: string): Logger {
    if (!this.loggers.has(source)) {
      const logger = this.defaultLogger.createChild(source)
      this.loggers.set(source, logger)
    }
    return this.loggers.get(source)!
  }

  /**
   * 设置全局日志级别
   */
  setGlobalLevel(level: LogLevel): void {
    for (const logger of this.loggers.values()) {
      logger.setLevel(level)
    }
    this.defaultLogger.setLevel(level)
  }

  /**
   * 关闭所有日志器
   */
  closeAll(): void {
    for (const logger of this.loggers.values()) {
      logger.close()
    }
    this.defaultLogger.close()
    this.loggers.clear()
  }

  /**
   * 获取全局日志器
   */
  get global(): Logger {
    return this.defaultLogger
  }
}
