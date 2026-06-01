/**
 * 主入口文件
 * 导出公共 API，提供 analyze 和 exportAnalysisResult 函数
 */

import { AnalyzerFactory, AnalyzerManager, CoreAnalyzer } from './core/analyzer'
import { JsonExporter } from './export/json-exporter'
import { YamlExporter } from './export/yaml-exporter'
import { CONSTANTS } from './types'
import type { AnalysisResult, AnalyzerEventMap, AnalyzerOptions, ExportOptions } from './types'

/**
 * 分析源代码文件或目录
 * @param paths 文件或目录路径
 * @param options 分析器选项
 * @returns 分析结果
 */
export async function analyze(
  paths: string | string[],
  options?: AnalyzerOptions,
): Promise<AnalysisResult> {
  return AnalyzerFactory.analyze(paths, options)
}

/**
 * 导出分析结果
 * @param result 分析结果
 * @param options 导出选项
 * @returns 导出的字符串或 void（如果指定了 outputPath）
 */
export async function exportAnalysisResult(
  result: AnalysisResult,
  options: ExportOptions,
): Promise<string | void> {
  const { format, pretty = false, outputPath } = options

  switch (format) {
    case 'json': {
      const exporter = new JsonExporter()
      const json = exporter.export(result, { pretty })

      if (outputPath) {
        await exporter.writeToFile(json, outputPath)
        return
      }

      return json
    }

    case 'yaml': {
      const exporter = new YamlExporter()
      const yaml = exporter.export(result, { pretty })

      if (outputPath) {
        await exporter.writeToFile(yaml, outputPath)
        return
      }

      return yaml
    }

    default:
      throw new Error(`Unsupported export format: ${format}`)
  }
}

/**
 * 创建分析器实例（用于更精细的控制）
 * @param options 分析器选项
 * @returns 分析器实例
 */
export function createAnalyzer(options?: AnalyzerOptions): CoreAnalyzer {
  return AnalyzerFactory.create(options)
}

/**
 * 获取分析器管理器（单例）
 * @returns 分析器管理器
 */
export function getAnalyzerManager(): AnalyzerManager {
  return AnalyzerManager.getInstance()
}

/**
 * 导出类型定义
 */
export type {
  AnalysisResult,
  AnalyzerOptions,
  AnalyzerState,
  AssignedField,
  ExportOptions,
  FieldDefinition,
  FieldDependency,
  // 从外部类型重新导出
  Location,
  MetaSymbol,
  ObservedFieldNode,
  RuleDefinition,
  RuledefAnalysisResult,
  TypeDefinition,
  TypeReferenceInfo,
  TypedefAnalysisResult,
} from './types'

/**
 * 导出核心类（高级用法）
 */
export { AnalyzerFactory, AnalyzerManager, CoreAnalyzer }

/**
 * 导出工具类
 */
export { FileUtils, PathUtils } from './utils/file'
export { IdGenerator, LocationHelper } from './utils/location'
export { Logger } from './utils/logger'

/**
 * 导出分析器事件类型
 */
export type { AnalyzerEventMap }

/**
 * 工具版本
 */
export const VERSION = CONSTANTS.VERSION
