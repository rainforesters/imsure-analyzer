/**
 * YAML 导出器
 * 将分析结果导出为 YAML 格式，支持美化输出和文件写入
 */

import type { AnalysisResult } from '@/types'
import { FileUtils } from '@/utils/file'
import { Logger } from '@/utils/logger'
import yaml from 'yaml'
import { JsonExporter } from './json-exporter'

/**
 * YAML 导出选项
 */
export interface YamlExportOptions {
  /** 是否美化输出 */
  pretty?: boolean
  /** 缩进空格数 */
  indent?: number
  /** 是否包含位置信息的详细信息 */
  detailedLocations?: boolean
  /** 最大字符串长度（超过则截断） */
  maxStringLength?: number
  /** 是否包含元数据 */
  includeMeta?: boolean
  /** 是否使用简化的 YAML 格式 */
  simple?: boolean
  /** 是否在标量周围添加引号 */
  quoteStrings?: boolean
}

/**
 * YAML 导出器
 */
export class YamlExporter {
  private logger: Logger
  private jsonExporter: JsonExporter

  constructor() {
    this.logger = new Logger('YamlExporter')
    this.jsonExporter = new JsonExporter()
  }

  /**
   * 导出分析结果为 YAML 字符串
   */
  export(result: AnalysisResult, options: YamlExportOptions = {}): string {
    const defaultOptions: YamlExportOptions = {
      pretty: true,
      indent: 2,
      detailedLocations: false,
      maxStringLength: 1000,
      includeMeta: true,
      simple: false,
      quoteStrings: false,
    }

    const finalOptions = { ...defaultOptions, ...options }

    try {
      // 准备数据
      const preparedData = this.jsonExporter['prepareForSerialization'](result, finalOptions)

      // YAML 选项
      const yamlOptions = {
        indent: finalOptions.indent,
        simpleKeys: finalOptions.simple,
        singleQuote: finalOptions.quoteStrings,
      }

      // 生成 YAML 字符串
      if (finalOptions.pretty) {
        return yaml.stringify(preparedData, yamlOptions)
      } else {
        // 紧凑模式
        return yaml.stringify(preparedData, {
          ...yamlOptions,
          lineWidth: 0, // 无换行
        })
      }
    } catch (error) {
      this.logger.error(
        `YAML export failed: ${error instanceof Error ? error.message : String(error)}`,
      )
      throw error
    }
  }

  /**
   * 将 YAML 字符串写入文件
   */
  async writeToFile(yamlContent: string, filePath: string): Promise<void> {
    try {
      await FileUtils.writeFile(filePath, yamlContent, { encoding: 'utf-8' })
      this.logger.info(`YAML exported to: ${filePath}`)
    } catch (error) {
      this.logger.error(
        `Failed to write YAML file: ${error instanceof Error ? error.message : String(error)}`,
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
    options?: YamlExportOptions,
  ): Promise<void> {
    const yamlContent = this.export(result, options)
    await this.writeToFile(yamlContent, filePath)
  }

  /**
   * 从 JSON 转换为 YAML
   */
  convertJsonToYaml(json: string, options?: YamlExportOptions): string {
    try {
      const data = JSON.parse(json)
      return this.export(data as AnalysisResult, options)
    } catch (error) {
      this.logger.error(
        `JSON to YAML conversion failed: ${error instanceof Error ? error.message : String(error)}`,
      )
      throw error
    }
  }

  /**
   * 验证 YAML 字符串
   */
  validateYaml(yamlContent: string): boolean {
    try {
      yaml.parse(yamlContent)
      return true
    } catch {
      return false
    }
  }

  /**
   * 获取导出统计信息
   */
  getExportStats(yamlContent: string): {
    size: number
    lineCount: number
    isValid: boolean
  } {
    return {
      size: yamlContent.length,
      lineCount: yamlContent.split('\n').length,
      isValid: this.validateYaml(yamlContent),
    }
  }

  /**
   * 比较 JSON 和 YAML 的大小
   */
  compareWithJson(
    result: AnalysisResult,
    jsonOptions?: any,
    yamlOptions?: YamlExportOptions,
  ): {
    jsonSize: number
    yamlSize: number
    ratio: number
  } {
    const json = this.jsonExporter.export(result, jsonOptions || {})
    const yamlContent = this.export(result, yamlOptions)

    return {
      jsonSize: json.length,
      yamlSize: yamlContent.length,
      ratio: yamlContent.length / json.length,
    }
  }

  /**
   * 生成摘要信息
   */
  generateSummary(result: AnalysisResult): string {
    const summary: string[] = []

    // 类型统计
    if (result.typedef?.typeDefinitions) {
      const typeCount = Object.keys(result.typedef.typeDefinitions).length
      summary.push(`Type definitions: ${typeCount}`)
    }

    // 规则统计
    if (result.ruledef?.ruleDefinitions) {
      const ruleCount = Object.keys(result.ruledef.ruleDefinitions).length
      summary.push(`Rule definitions: ${ruleCount}`)
    }

    // 依赖统计
    if (result.ruledef?.fieldDependencies) {
      const depCount = result.ruledef.fieldDependencies.length
      summary.push(`Field dependencies: ${depCount}`)
    }

    // 文件统计
    if (result.meta?.sourceFiles) {
      const fileCount = result.meta.sourceFiles.length
      summary.push(`Source files: ${fileCount}`)
    }

    return summary.join('\n')
  }

  /**
   * 导出为带有摘要的 YAML
   */
  exportWithSummary(result: AnalysisResult, options?: YamlExportOptions): string {
    const yamlContent = this.export(result, options)
    const summary = this.generateSummary(result)

    return `# AST Analysis Results\n# ${new Date().toISOString()}\n#\n# Summary:\n${summary
      .split('\n')
      .map((line) => `# ${line}`)
      .join('\n')}\n\n${yamlContent}`
  }
}
