/**
 * 共享类型定义
 * 这些类型是工具内部模块之间以及对外 API 共同使用的核心类型
 */

// ==================== 基础类型 ====================

export interface Location {
  /** 文件路径 */
  filePath: string
  /** 起始行号（从1开始） */
  startLine: number
  /** 结束行号（从1开始） */
  endLine: number
  /** 起始列号（从1开始） */
  startColumn: number
  /** 结束列号（从1开始） */
  endColumn: number
}

export interface MetaSymbol {
  /** 元符号名称 */
  name: `@${string}`
  /** 位置信息 */
  location: Location
}

// ==================== 类型定义相关 ====================

export type LocalTypeKind = 'struct' | 'decorated'

export interface FieldDefinition {
  /** 字段名称 */
  name: string
  /** 引用的类型ID */
  typeId: string
  /** 字段位置信息 */
  location: Location
  /** 字段描述/注释 */
  description?: string
}

export interface TypeDefinition {
  /** 类型唯一标识符 - 格式: [文件路径]:[起始行]:[起始列]:[类型名|@anonymous] */
  id: string
  /** 类型名称（匿名类型为空字符串） */
  name: string
  /** 类型种类 */
  kind: LocalTypeKind
  /** 原始类型（仅decorated类型有） */
  originalTypeId?: string
  /** 字段列表（仅struct类型有） */
  fields?: FieldDefinition[]
  /** 元符号列表 */
  metaSymbols?: MetaSymbol[]
  /** 位置信息 */
  location: Location
  /** 父类型ID（如果是嵌套类型） */
  parentTypeId?: string
  /** 是否为匿名类型 */
  isAnonymous?: boolean
  /** 是否在顶层定义（非嵌套） */
  isTopLevel?: boolean
  /** 是否导出 */
  isExported?: boolean
}

export type TypeSource = 'local' | 'external'

export interface ExternalTypeInfo {
  /** 模块名称（基础类型和内置类型为 __builtin__，其他为导入的模块名） */
  module: string
  /** 原始类型名称（在源模块中的名称） */
  originalName: string
}

export interface TypeReferenceInfo {
  /**
   * 类型唯一标识符
   * 本地类型: [文件路径]:[起始行]:[起始列]:[类型名|@anonymous]
   * 外部类型: [模块名]:0:0:[类型名]
   */
  id: string
  /** 类型名称 */
  name: string
  /** 类型来源 */
  source: TypeSource
  /** 外部类型信息（如果是外部类型） */
  externalInfo?: ExternalTypeInfo
  /** 位置信息（如果是本地类型） */
  location?: Location
}

export interface TypedefAnalysisResult {
  /** 项目定义的所有类型 [类型ID -> 类型定义] */
  typeDefinitions: Record<string, TypeDefinition>
  /** 项目类型的依赖关系 [来源类型ID -> 目标类型ID[]] */
  typeDependencies: Record<string, string[]>
  /** 类型信息仓库 - 所有可访问的类型信息 */
  typeRegistry: Record<string, TypeReferenceInfo>
  /** 文件与类型映射 [文件路径 -> 类型ID[]] */
  fileToTypes: Record<string, string[]>
}

// ==================== 规则定义相关 ====================

export interface ObservedFieldNode {
  /** 当前节点的完整路径（根节点为空字符串） */
  fullPath: string
  /** 字段名称（根节点为空字符串） */
  name: string
  /** 字段类型ID（根节点为目标类型ID） */
  typeId: string
  /** 子字段观察 */
  children?: ObservedFieldNode[]
  /** 元符号列表 */
  metaSymbols?: MetaSymbol[]
  /** 位置信息 */
  location: Location
}

export interface FieldPathNode {
  /** 字段名称 */
  name: string
  /** 字段类型ID */
  typeId: string
}

export interface AssignedField {
  /** 完整字段路径 */
  fullPath: string
  /** 字段路径节点数组 */
  fieldPathNodes: FieldPathNode[]
  /** 被赋值的字段类型ID */
  typeId: string
  /** 赋值位置 */
  location: Location
  /** 赋值方式 */
  assignmentType: 'direct' | 'methodCall' | 'asyncCall'
  /** 是否赋值所有字段（用于 Object.assign 等情况） */
  isAllFields?: boolean
}

export interface RuleDefinition {
  /** 规则唯一标识符 - 格式: [文件路径]:[起始行]:[起始列]:[规则名] */
  id: string
  /** 规则名称 */
  name: string
  /** 目标类型ID（规则作用的类型） */
  targetTypeId: string
  /** 目标类型名称 */
  targetTypeName: string
  /** 从目标类型根节点开始的观察字段树 */
  observedFieldTree: ObservedFieldNode
  /** 赋值字段列表 */
  assignedFields: AssignedField[]
  /** 规则位置信息 */
  location: Location
}

export interface FieldDependency {
  /** 标记观察字段是否为叶子节点 */
  observedFieldIsLeaf?: boolean
  /** 被观察的字段路径 */
  observedField: string
  /** 受影响的字段路径 */
  affectedField: string
  /** 所属规则ID */
  ruleId: string
  /** 所属规则名称 */
  ruleName: string
  /** 目标类型ID（规则作用的类型） */
  targetTypeId: string
  /** 目标类型名称 */
  targetTypeName: string
  /** 元符号列表 */
  metaSymbols?: MetaSymbol[]
}

export interface RuledefAnalysisResult {
  /** 项目定义的所有规则 [规则ID -> 规则定义] */
  ruleDefinitions: Record<string, RuleDefinition>
  /** 字段依赖关系列表 */
  fieldDependencies: FieldDependency[]
  /** 类型与规则映射 [类型ID -> 规则ID[]] */
  typeToRules: Record<string, string[]>
  /** 文件与规则映射 [文件路径 -> 规则ID[]] */
  fileToRules: Record<string, string[]>
}

// ==================== 分析结果 ====================

export interface AnalysisResult {
  /** 类型定义分析结果 */
  typedef: TypedefAnalysisResult
  /** 规则定义分析结果 */
  ruledef: RuledefAnalysisResult
  /** 元信息 */
  meta: {
    /** 分析工具版本 */
    version: string
    /** 项目根目录 */
    projectRoot?: string
    /** 源文件列表 */
    sourceFiles: string[]
  }
}

export interface ExportOptions {
  /** 输出格式 */
  format: 'json' | 'yaml'
  /** 是否美化输出 */
  pretty?: boolean
  /** 输出文件路径 */
  outputPath?: string
}
