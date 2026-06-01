/**
 * JSON 导出器
 * 将分析结果导出为 JSON 格式，支持美化输出和文件写入
 */

import type { AnalysisResult } from '@/types'
import { FileUtils } from '@/utils/file'
import { Logger } from '@/utils/logger'

/**
 * JSON 导出选项
 */
export interface JsonExportOptions {
  /** 是否美化输出 */
  pretty?: boolean
  /** 缩进空格数（仅当 pretty 为 true 时有效） */
  indent?: number
  /** 是否包含位置信息的详细信息 */
  detailedLocations?: boolean
  /** 是否压缩输出 */
  compact?: boolean
  /** 最大字符串长度（超过则截断） */
  maxStringLength?: number
  /** 是否包含元数据 */
  includeMeta?: boolean
}

/**
 * JSON 导出器
 */
export class JsonExporter {
  private logger: Logger

  constructor() {
    this.logger = new Logger('JsonExporter')
  }

  /**
   * 导出分析结果为 JSON 字符串
   */
  export(result: AnalysisResult, options: JsonExportOptions = {}): string {
    const defaultOptions: JsonExportOptions = {
      pretty: true,
      indent: 2,
      detailedLocations: false,
      compact: false,
      maxStringLength: 1000,
      includeMeta: true,
    }

    const finalOptions = { ...defaultOptions, ...options }

    try {
      // 转换结果为可序列化的格式
      const serializableResult = this.prepareForSerialization(result, finalOptions)

      // 生成 JSON 字符串
      if (finalOptions.compact) {
        return JSON.stringify(serializableResult)
      } else if (finalOptions.pretty) {
        return JSON.stringify(serializableResult, null, finalOptions.indent)
      } else {
        return JSON.stringify(serializableResult)
      }
    } catch (error) {
      this.logger.error(
        `JSON export failed: ${error instanceof Error ? error.message : String(error)}`,
      )
      throw error
    }
  }

  /**
   * 将 JSON 字符串写入文件
   */
  async writeToFile(json: string, filePath: string): Promise<void> {
    try {
      await FileUtils.writeFile(filePath, json, { encoding: 'utf-8' })
      this.logger.info(`JSON exported to: ${filePath}`)
    } catch (error) {
      this.logger.error(
        `Failed to write JSON file: ${error instanceof Error ? error.message : String(error)}`,
      )
      throw error
    }
  }

  /**
   * 直接导出分析结果到文件
   */
  async exportToFile(
    result: AnalysisResult,
    filePath: string,
    options?: JsonExportOptions,
  ): Promise<void> {
    const json = this.export(result, options)
    await this.writeToFile(json, filePath)
  }

  /**
   * 准备数据用于序列化
   */
  private prepareForSerialization(result: AnalysisResult, options: JsonExportOptions): any {
    const prepared: any = {}

    // 处理类型定义部分
    if (result.typedef) {
      prepared.typedef = this.prepareTypedefForSerialization(result.typedef, options)
    }

    // 处理规则定义部分
    if (result.ruledef) {
      prepared.ruledef = this.prepareRuledefForSerialization(result.ruledef, options)
    }

    // 处理元数据
    if (options.includeMeta && result.meta) {
      prepared.meta = this.prepareMetaForSerialization(result.meta, options)
    }

    return prepared
  }

  /**
   * 准备类型定义数据用于序列化
   */
  private prepareTypedefForSerialization(typedef: any, options: JsonExportOptions): any {
    const prepared: any = {}

    // 处理类型定义
    if (typedef.typeDefinitions) {
      prepared.typeDefinitions = this.processObjectForSerialization(
        typedef.typeDefinitions,
        (typeDef: any) => this.prepareTypeDefinition(typeDef, options),
      )
    }

    // 处理类型依赖
    if (typedef.typeDependencies) {
      prepared.typeDependencies = this.processObjectForSerialization(
        typedef.typeDependencies,
        (deps: any) => deps, // 依赖关系已经是数组，直接保留
      )
    }

    // 处理类型注册表
    if (typedef.typeRegistry) {
      prepared.typeRegistry = this.processObjectForSerialization(
        typedef.typeRegistry,
        (typeRef: any) => this.prepareTypeReference(typeRef, options),
      )
    }

    // 处理文件到类型的映射
    if (typedef.fileToTypes) {
      prepared.fileToTypes = this.processObjectForSerialization(
        typedef.fileToTypes,
        (types: any) => types, // 类型ID数组直接保留
      )
    }

    return prepared
  }

  /**
   * 准备规则定义数据用于序列化
   */
  private prepareRuledefForSerialization(ruledef: any, options: JsonExportOptions): any {
    const prepared: any = {}

    // 处理规则定义
    if (ruledef.ruleDefinitions) {
      prepared.ruleDefinitions = this.processObjectForSerialization(
        ruledef.ruleDefinitions,
        (ruleDef: any) => this.prepareRuleDefinition(ruleDef, options),
      )
    }

    // 处理字段依赖
    if (ruledef.fieldDependencies) {
      prepared.fieldDependencies = Array.isArray(ruledef.fieldDependencies)
        ? ruledef.fieldDependencies.map((dep: any) => this.prepareFieldDependency(dep, options))
        : []
    }

    // 处理类型到规则的映射
    if (ruledef.typeToRules) {
      prepared.typeToRules = this.processObjectForSerialization(
        ruledef.typeToRules,
        (rules: any) => rules, // 规则ID数组直接保留
      )
    }

    // 处理文件到规则的映射
    if (ruledef.fileToRules) {
      prepared.fileToRules = this.processObjectForSerialization(
        ruledef.fileToRules,
        (rules: any) => rules, // 规则ID数组直接保留
      )
    }

    return prepared
  }

  /**
   * 准备类型定义
   */
  private prepareTypeDefinition(typeDef: any, options: JsonExportOptions): any {
    const prepared: any = { ...typeDef }

    // 处理位置信息
    if (prepared.location) {
      prepared.location = this.prepareLocation(prepared.location, options)
    }

    // 处理字段列表
    if (Array.isArray(prepared.fields)) {
      prepared.fields = prepared.fields.map((field: any) =>
        this.prepareFieldDefinition(field, options),
      )
    }

    // 处理元符号列表
    if (Array.isArray(prepared.metaSymbols)) {
      prepared.metaSymbols = prepared.metaSymbols.map((symbol: any) =>
        this.prepareMetaSymbol(symbol, options),
      )
    }

    // 截断过长的文本
    if (
      options.maxStringLength &&
      prepared.name &&
      prepared.name.length > options.maxStringLength
    ) {
      prepared.name = prepared.name.substring(0, options.maxStringLength) + '...'
    }

    return prepared
  }

  /**
   * 准备类型引用
   */
  private prepareTypeReference(typeRef: any, options: JsonExportOptions): any {
    const prepared: any = { ...typeRef }

    // 处理位置信息
    if (prepared.location) {
      prepared.location = this.prepareLocation(prepared.location, options)
    }

    // 处理外部类型信息
    if (prepared.externalInfo) {
      prepared.externalInfo = { ...prepared.externalInfo }
    }

    return prepared
  }

  /**
   * 准备字段定义
   */
  private prepareFieldDefinition(field: any, options: JsonExportOptions): any {
    const prepared: any = { ...field }

    // 处理位置信息
    if (prepared.location) {
      prepared.location = this.prepareLocation(prepared.location, options)
    }

    // 截断过长的描述
    if (
      options.maxStringLength &&
      prepared.description &&
      prepared.description.length > options.maxStringLength
    ) {
      prepared.description = prepared.description.substring(0, options.maxStringLength) + '...'
    }

    return prepared
  }

  /**
   * 准备规则定义
   */
  private prepareRuleDefinition(ruleDef: any, options: JsonExportOptions): any {
    const prepared: any = { ...ruleDef }

    // 处理位置信息
    if (prepared.location) {
      prepared.location = this.prepareLocation(prepared.location, options)
    }

    // 处理观察字段树
    if (prepared.observedFieldTree) {
      prepared.observedFieldTree = this.prepareObservedFieldNode(
        prepared.observedFieldTree,
        options,
      )
    }

    // 处理赋值字段列表
    if (Array.isArray(prepared.assignedFields)) {
      prepared.assignedFields = prepared.assignedFields.map((field: any) =>
        this.prepareAssignedField(field, options),
      )
    }

    return prepared
  }

  /**
   * 准备观察字段节点
   */
  private prepareObservedFieldNode(node: any, options: JsonExportOptions): any {
    const prepared: any = { ...node }

    // 处理位置信息
    if (prepared.location) {
      prepared.location = this.prepareLocation(prepared.location, options)
    }

    // 处理元符号列表
    if (Array.isArray(prepared.metaSymbols)) {
      prepared.metaSymbols = prepared.metaSymbols.map((symbol: any) =>
        this.prepareMetaSymbol(symbol, options),
      )
    }

    // 递归处理子节点
    if (Array.isArray(prepared.children)) {
      prepared.children = prepared.children.map((child: any) =>
        this.prepareObservedFieldNode(child, options),
      )
    }

    return prepared
  }

  /**
   * 准备赋值字段
   */
  private prepareAssignedField(field: any, options: JsonExportOptions): any {
    const prepared: any = { ...field }

    // 处理位置信息
    if (prepared.location) {
      prepared.location = this.prepareLocation(prepared.location, options)
    }

    // 处理字段路径节点
    if (Array.isArray(prepared.fieldPathNodes)) {
      prepared.fieldPathNodes = prepared.fieldPathNodes.map((node: any) => ({
        name: node.name,
        typeId: node.typeId,
      }))
    }

    return prepared
  }

  /**
   * 准备字段依赖
   */
  private prepareFieldDependency(dep: any, options: JsonExportOptions): any {
    const prepared: any = { ...dep }

    // 处理元符号列表
    if (Array.isArray(prepared.metaSymbols)) {
      prepared.metaSymbols = prepared.metaSymbols.map((symbol: any) =>
        this.prepareMetaSymbol(symbol, options),
      )
    }

    return prepared
  }

  /**
   * 准备元符号
   */
  private prepareMetaSymbol(symbol: any, options: JsonExportOptions): any {
    const prepared: any = { ...symbol }

    // 处理位置信息
    if (prepared.location) {
      prepared.location = this.prepareLocation(prepared.location, options)
    }

    return prepared
  }

  /**
   * 准备位置信息
   */
  private prepareLocation(location: any, options: JsonExportOptions): any {
    if (!options.detailedLocations) {
      // 简化位置信息
      return {
        filePath: location.filePath,
        startLine: location.startLine,
        startColumn: location.startColumn,
        endLine: location.endLine,
        endColumn: location.endColumn,
      }
    }

    return { ...location }
  }

  /**
   * 准备元数据
   */
  private prepareMetaForSerialization(meta: any, options: JsonExportOptions): any {
    const prepared: any = { ...meta }

    // 处理源文件列表
    if (Array.isArray(prepared.sourceFiles) && options.maxStringLength) {
      prepared.sourceFiles = prepared.sourceFiles.map((file: string) => {
        if (file.length > options.maxStringLength!) {
          return file.substring(0, options.maxStringLength) + '...'
        }
        return file
      })
    }

    return prepared
  }

  /**
   * 处理对象中的每个值
   */
  private processObjectForSerialization(
    obj: Record<string, any>,
    processor: (value: any) => any,
  ): Record<string, any> {
    const result: Record<string, any> = {}

    for (const [key, value] of Object.entries(obj)) {
      try {
        result[key] = processor(value)
      } catch (error) {
        this.logger.warn(`Error processing key ${key}: ${error}`)
        result[key] = null
      }
    }

    return result
  }

  /**
   * 验证 JSON 字符串
   */
  validateJson(json: string): boolean {
    try {
      JSON.parse(json)
      return true
    } catch {
      return false
    }
  }

  /**
   * 获取导出统计信息
   */
  getExportStats(json: string): {
    size: number
    lineCount: number
    isValid: boolean
  } {
    return {
      size: json.length,
      lineCount: json.split('\n').length,
      isValid: this.validateJson(json),
    }
  }
}
