/**
 * 工具内部使用的类型定义
 */

import { CompilerOptions, Node, Symbol } from 'ts-morph'
import type {
  AnalysisResult,
  AssignedField,
  ExportOptions,
  ExternalTypeInfo,
  FieldDefinition,
  FieldDependency,
  FieldPathNode,
  Location,
  MetaSymbol,
  ObservedFieldNode,
  RuleDefinition,
  RuledefAnalysisResult,
  TypeDefinition,
  TypeReferenceInfo,
  TypedefAnalysisResult,
} from '../shared/types'
import { LogLevel, Logger, LoggingOptions } from '@/utils/logger'

/**
 * 分析器配置选项
 */
export interface AnalyzerOptions extends LoggingOptions {
  /** 是否启用调试模式 */
  debug?: boolean
  /** 是否跳过外部类型解析 */
  skipExternalTypes?: boolean
  /** 是否跳过 lib.d.ts 文件的加载 */
  skipLibCheck?: boolean
  /** 要排除的文件模式 */
  excludePatterns?: string[]
  /** 是否缓存 AST 解析结果 */
  cacheAst?: boolean
  /** 是否在结果中包含 projectRoot 字段 */
  includeProjectRoot?: boolean
  /** 项目根目录（用于路径解析） */
  projectRoot?: string
  /** tsconfig.json 文件路径 */
  tsconfigPath?: string
  /** 自定义路径别名映射 [别名模式 -> 实际路径数组] */
  pathAliases?: Record<string, string[]>
  /** 是否自动查找 tsconfig.json */
  autoFindTsconfig?: boolean
  /** 查找 tsconfig 的最大深度 */
  tsconfigSearchDepth?: number
  /** 是否在找不到 tsconfig 时抛出错误 */
  requireTsconfig?: boolean
  /** 是否静默模式（不输出任何日志） */
  silent?: boolean
  /** 编译器选项覆盖 */
  compilerOptions?: {
    /** 基础路径 */
    baseUrl?: string
    /** 路径映射 */
    paths?: Record<string, string[]>
    /** 其他 TypeScript 编译器选项 */
    [key: string]: any
  }
}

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
 * 路径解析配置
 */
export interface PathResolutionConfig {
  /** 基础路径 */
  baseUrl?: string
  /** 路径别名映射 */
  paths?: Record<string, string[]>
  /** tsconfig.json 所在目录 */
  tsconfigDir?: string
  /** 项目根目录 */
  projectRoot: string
  /** 是否启用路径解析 */
  enabled?: boolean
  /** 解析失败时的行为 */
  onResolveFailure?: 'throw' | 'warn' | 'ignore'
}

/**
 * 分析上下文 - 在整个分析过程中共享的数据
 */
export interface AnalysisContext extends LoggingOptions {
  /** 项目根目录 */
  projectRoot: string
  /** 分析选项 */
  options: AnalyzerOptions
  /** 已解析的文件映射 [文件路径 -> 文件信息] */
  parsedFiles: Map<string, ParsedFile>
  /** 符号引用注册表 */
  symbolReferenceRegistry: Map<Symbol, SymbolReferenceInfo[]>
  /** 类型注册表 [类型ID -> 类型引用信息] */
  typeRegistry: Map<string, TypeReferenceInfo>
  /** 类型定义映射 [类型ID -> 类型定义] */
  typeDefinitions: Map<string, TypeDefinition>
  /** 文件到类型的映射 [文件路径 -> 类型ID[]] */
  fileToTypes: Map<string, string[]>
  /** 类型依赖关系 [来源类型ID -> 目标类型ID[]] */
  typeDependencies: Map<string, string[]>
  /** 规则定义映射 [规则ID -> 规则定义] */
  ruleDefinitions: Map<string, RuleDefinition>
  /** 类型到规则映射 [类型ID -> 规则ID[]] */
  typeToRules: Map<string, string[]>
  /** 文件到规则的映射 [文件路径 -> 规则ID[]] */
  fileToRules: Map<string, string[]>
  /** 字段依赖关系列表 */
  fieldDependencies: FieldDependency[]
  /** 当前分析的堆栈（用于嵌套分析） */
  analysisStack: string[]
  /** 错误收集器 */
  errors: AnalysisError[]
  /** 警告收集器 */
  warnings: AnalysisWarning[]
  /** 路径解析器 */
  pathResolver?: PathResolver
  /** tsconfig 解析结果 */
  tsconfig?: TsConfigResult
}

/**
 * tsconfig 解析结果
 */
export interface TsConfigResult {
  /** tsconfig.json 文件路径 */
  filePath: string
  /** 解析的编译器选项 */
  compilerOptions: Record<string, any>
  /** 包含的文件模式 */
  include?: string[]
  /** 排除的文件模式 */
  exclude?: string[]
  /** 路径别名映射 */
  paths?: Record<string, string[]>
  /** 基础路径 */
  baseUrl?: string
  /** 原始配置 */
  rawConfig?: Record<string, any>
}

/**
 * 路径解析器接口
 */
export interface PathResolver {
  /** 解析导入路径 */
  resolve(importPath: string, fromFilePath: string): string | null
  /** 获取基础 URL */
  getBaseUrl(): string | null
  /** 获取路径别名映射 */
  getPathAliases(): Record<string, string[]>
  /** 更新配置 */
  updateConfig(config: {
    baseUrl?: string
    paths?: Record<string, string[]>
    tsconfigDir?: string
  }): void
}

/**
 * AST 节点类型 - 简化的节点标识
 */
export interface AstNodeInfo {
  /** 节点类型 */
  kind: string
  /** 节点文本 */
  text: string
  /** 节点位置 */
  location: Location
  /** 父节点信息（如果有） */
  parent?: {
    kind: string
    text: string
  }
}

/**
 * 已解析的文件信息
 */
export interface ParsedFile {
  /** 文件路径 */
  filePath: string
  /** 文件内容 */
  content: string
  /** 文件最后修改时间 */
  modifiedAt: Date
  /** 导入的模块列表 */
  imports: FileImport[]
  /** 导出的模块列表 */
  exports: FileExport[]
  /** 文件中的类型定义 ID 列表 */
  typeIds: string[]
  /** 文件中的规则定义 ID 列表 */
  ruleIds: string[]
}

/**
 * 文件导入信息
 */
export interface FileImport {
  /** 导入的模块路径 */
  modulePath: string
  /** 导入的默认导出名称 */
  defaultImport?: string
  /** 导入的命名导出 */
  namedImports: Array<{
    name: string
    alias?: string
  }>
  /** 是否导入整个模块 */
  namespaceImport?: string
  /** 导入位置 */
  location: Location
}

/**
 * 文件导出信息
 */
export interface FileExport {
  /** 导出的名称 */
  name: string
  /** 导出的类型（变量、函数、类等） */
  type: 'variable' | 'function' | 'class' | 'type' | 'interface'
  /** 如果是重导出，原始模块路径 */
  reexportFrom?: string
  /** 导出位置 */
  location: Location
}

/**
 * 符号引用信息接口
 * 用于存储符号引用相关的类型和节点信息
 */
export interface SymbolReferenceInfo {
  /** 类型引用信息，包含类型ID、名称、来源等 */
  typeRef: TypeReferenceInfo
  /** 左侧节点（通常是标识符或变量声明） */
  left: Node
  /** 右侧节点（通常是赋值表达式或初始值） */
  right: Node
  /** 标识当前引用是否是右侧引用（用于类型推导） */
  isRight?: boolean
  /** 标识该符号是否被导出 */
  isExported?: boolean
  /** 标识该类型引用是否尚未解析 */
  isUnresolved?: boolean
}

/**
 * 分析错误
 */
export interface AnalysisError {
  /** 错误代码 */
  code: string
  /** 错误消息 */
  message: string
  /** 错误位置 */
  location?: Location
  /** 错误严重程度 */
  severity: 'error' | 'warning'
  /** 相关节点信息 */
  node?: AstNodeInfo
  /** 错误堆栈 */
  stack?: string
}

/**
 * 分析警告
 */
export interface AnalysisWarning {
  /** 警告代码 */
  code: string
  /** 警告消息 */
  message: string
  /** 警告位置 */
  location?: Location
  /** 相关节点信息 */
  node?: AstNodeInfo
}

/**
 * 函数调用信息
 */
export interface FunctionCallInfo {
  /** 函数名称 */
  functionName: string
  /** 调用位置 */
  location: Location
  /** 参数列表 */
  arguments: Array<{
    /** 参数值（原始文本） */
    text: string
    /** 参数位置 */
    location: Location
    /** 参数 AST 节点信息 */
    node?: AstNodeInfo
  }>
  /** 调用者信息（如果是方法调用） */
  caller?: {
    /** 调用者类型 */
    type: 'variable' | 'property' | 'identifier'
    /** 调用者名称 */
    name: string
    /** 调用者位置 */
    location: Location
  }
}

/**
 * 对象表达式信息
 */
export interface ObjectExpressionInfo {
  /** 对象属性列表 */
  properties: Array<{
    /** 属性名称 */
    name: string
    /** 属性值信息 */
    value: PropertyValueInfo
    /** 属性位置 */
    location: Location
    /** 元符号标记（如果属性名以@开头） */
    isMetaSymbol?: boolean
  }>
  /** 对象位置 */
  location: Location
}

/**
 * 属性值信息
 */
export type PropertyValueInfo =
  | { type: 'literal'; value: unknown; location: Location }
  | { type: 'identifier'; name: string; location: Location }
  | { type: 'object'; value: ObjectExpressionInfo; location: Location }
  | { type: 'function'; location: Location }
  | { type: 'call'; functionName: string; location: Location }
  | { type: 'unknown'; text: string; location: Location }

/**
 * 类型信息提取结果
 */
export interface TypeExtractionResult {
  /** 类型定义 */
  typeDefinition?: TypeDefinition
  /** 提取过程中发现的错误 */
  errors: AnalysisError[]
}

/**
 * 规则信息提取结果
 */
export interface RuleExtractionResult {
  /** 规则定义 */
  ruleDefinition?: RuleDefinition
  /** 提取过程中发现的错误 */
  errors: AnalysisError[]
}

/**
 * 路径解析选项
 */
export interface PathResolutionOptions {
  /** 基础目录（用于相对路径解析） */
  baseDir?: string
  /** 是否解析 node_modules 中的模块 */
  resolveNodeModules?: boolean
  /** 模块解析策略 */
  moduleResolution?: 'node' | 'classic'
  /** 路径别名映射 */
  alias?: Record<string, string | string[]>
}

/**
 * 导出工具函数类型
 */
export type ExportFunction = (
  result: AnalysisResult,
  options: ExportOptions,
) => Promise<string | void>

/**
 * 分析器状态
 */
export interface AnalyzerState {
  /** 当前分析阶段 */
  phase:
    | 'initializing'
    | 'parsing'
    | 'analyzing'
    | 'resolving'
    | 'finalizing'
    | 'completed'
    | 'error'
  /** 分析进度（0-100） */
  progress: number
  /** 当前处理中的文件 */
  currentFile?: string
  /** 已处理文件数 */
  processedFiles: number
  /** 总文件数 */
  totalFiles: number
  /** 开始时间 */
  startTime: Date
  /** 估计剩余时间（毫秒） */
  estimatedRemainingTime?: number
}

/**
 * 事件监听器类型
 */
export interface AnalyzerEventMap {
  'state-change': (state: AnalyzerState) => void
  error: (error: AnalysisError) => void
  warning: (warning: AnalysisWarning) => void
  progress: (progress: number) => void
}

/**
 * 事件监听器函数
 */
export type AnalyzerEventListener<K extends keyof AnalyzerEventMap> = AnalyzerEventMap[K]

/**
 * 分析器接口
 */
export interface IAnalyzer {
  /** 分析文件或目录 */
  analyze(paths: string | string[], options?: AnalyzerOptions): Promise<AnalysisResult>
  /** 导出分析结果 */
  export(result: AnalysisResult, options: ExportOptions): Promise<void>
  /** 添加事件监听器 */
  on<K extends keyof AnalyzerEventMap>(event: K, listener: AnalyzerEventListener<K>): void
  /** 移除事件监听器 */
  off<K extends keyof AnalyzerEventMap>(event: K, listener: AnalyzerEventListener<K>): void
  /** 获取分析器状态 */
  getState(): AnalyzerState
  /** 取消分析 */
  cancel(): void
}

/**
 * 常量定义
 */
export const CONSTANTS = {
  /** 内置类型模块名称 */
  BUILTIN_MODULE: '__builtin__',
  /** 匿名类型名称 */
  ANONYMOUS_TYPE_NAME: '@anonymous',
  /** 支持的元符号前缀 */
  META_SYMBOL_PREFIX: '@',
  /** 支持的元符号列表 */
  META_SYMBOLS: [
    '@name',
    '@type',
    '@mock',
    '@value',
    '@verify',
    '@adjust',
    '@assert',
    '@init',
    '@retain',
    '@release',
    '@noinit',
    '@notnil',
    '@change',
    '@or',
    '@diff',
    '@class',
  ] as const,
  /** 默认分析选项 */
  DEFAULT_ANALYZER_OPTIONS: {
    skipExternalTypes: false,
    excludePatterns: ['node_modules/**', 'dist/**', '**/*.test.ts', '**/*.spec.ts'] as string[],
    cacheAst: true,
    includeProjectRoot: true,
    projectRoot: process.cwd(),
    tsconfigPath: undefined,
    pathAliases: {},
    autoFindTsconfig: true,
    tsconfigSearchDepth: 5,
    requireTsconfig: false,
    compilerOptions: {},
  } as const,
  /** 默认路径别名 */
  DEFAULT_PATH_ALIASES: {
    '@/*': ['./src/*'],
  } as Record<string, string[]>,
  /** 工具版本 */
  VERSION: '1.0.0',
} as const

/**
 * 错误代码枚举
 */
export enum ErrorCodes {
  /** 文件相关错误 */
  FILE_NOT_FOUND = 'FILE_NOT_FOUND',
  FILE_READ_ERROR = 'FILE_READ_ERROR',
  FILE_PARSE_ERROR = 'FILE_PARSE_ERROR',

  /** AST 相关错误 */
  AST_NODE_NOT_FOUND = 'AST_NODE_NOT_FOUND',
  AST_NODE_TYPE_MISMATCH = 'AST_NODE_TYPE_MISMATCH',
  AST_TRAVERSAL_ERROR = 'AST_TRAVERSAL_ERROR',

  /** 类型分析错误 */
  TYPE_EXTRACTION_ERROR = 'TYPE_EXTRACTION_ERROR',
  TYPE_DEPENDENCY_CYCLE = 'TYPE_DEPENDENCY_CYCLE',
  TYPE_NOT_FOUND = 'TYPE_NOT_FOUND',
  TYPE_REFERENCE_ERROR = 'TYPE_REFERENCE_ERROR',

  /** 规则分析错误 */
  RULE_EXTRACTION_ERROR = 'RULE_EXTRACTION_ERROR',
  RULE_TARGET_NOT_FOUND = 'RULE_TARGET_NOT_FOUND',
  RULE_FIELD_NOT_FOUND = 'RULE_FIELD_NOT_FOUND',
  RULE_DEPENDENCY_ERROR = 'RULE_DEPENDENCY_ERROR',

  /** 配置错误 */
  INVALID_CONFIGURATION = 'INVALID_CONFIGURATION',
  INVALID_OPTION_VALUE = 'INVALID_OPTION_VALUE',

  /** 导出错误 */
  EXPORT_ERROR = 'EXPORT_ERROR',
  EXPORT_FORMAT_NOT_SUPPORTED = 'EXPORT_FORMAT_NOT_SUPPORTED',
  EXPORT_FILE_WRITE_ERROR = 'EXPORT_FILE_WRITE_ERROR',

  /** 内部错误 */
  INTERNAL_ERROR = 'INTERNAL_ERROR',
  NOT_IMPLEMENTED = 'NOT_IMPLEMENTED',
}

/**
 * 警告代码枚举
 */
export enum WarningCodes {
  /** 分析警告 */
  UNSUPPORTED_FEATURE = 'UNSUPPORTED_FEATURE',
  DEPRECATED_SYNTAX = 'DEPRECATED_SYNTAX',
  AMBIGUOUS_REFERENCE = 'AMBIGUOUS_REFERENCE',
  UNRESOLVED_IMPORT = 'UNRESOLVED_IMPORT',

  /** 性能警告 */
  LARGE_FILE_WARNING = 'LARGE_FILE_WARNING',
  DEEP_NESTING_WARNING = 'DEEP_NESTING_WARNING',
  MANY_DEPENDENCIES_WARNING = 'MANY_DEPENDENCIES_WARNING',

  /** 使用警告 */
  POTENTIAL_ISSUE = 'POTENTIAL_ISSUE',
  MISSING_META_SYMBOL = 'MISSING_META_SYMBOL',
  UNUSED_TYPE = 'UNUSED_TYPE',
  UNUSED_RULE = 'UNUSED_RULE',
}

/**
 * 工具函数类型
 */
export type TypePredicate<T> = (value: unknown) => value is T
export type AsyncProcessor<T, R> = (input: T) => Promise<R>
export type SyncProcessor<T, R> = (input: T) => R
export type Validator<T> = (value: T) => { valid: boolean; error?: string }

/**
 * 通用工具配置
 */
export interface UtilityConfig {
  /** 是否启用严格模式 */
  strictMode: boolean
  /** 是否启用缓存 */
  enableCache: boolean
  /** 缓存大小限制 */
  cacheSizeLimit: number
  /** 超时设置（毫秒） */
  timeout: number
  /** 重试次数 */
  maxRetries: number
}

/**
 * 导出所有类型
 */
export type {
  AnalysisResult,
  AssignedField,
  ExportOptions,
  ExternalTypeInfo,
  FieldDefinition,
  FieldDependency,
  FieldPathNode,
  Location,
  MetaSymbol,
  ObservedFieldNode,
  RuleDefinition,
  RuledefAnalysisResult,
  TypeDefinition,
  TypeReferenceInfo,
  TypedefAnalysisResult,
}
