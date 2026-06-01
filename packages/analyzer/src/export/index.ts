/**
 * 导出功能统一入口
 * 提供统一的导出接口和工具函数
 */

export { JsonExporter } from './json-exporter'
export { YamlExporter } from './yaml-exporter'

export type { JsonExportOptions } from './json-exporter'
export type { YamlExportOptions } from './yaml-exporter'

import type { AnalysisResult, ExportOptions } from '@/types'
import { JsonExporter } from './json-exporter'
import { YamlExporter } from './yaml-exporter'

/**
 * 导出分析结果
 */
export async function exportResult(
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
      throw new Error(`不支持的导出格式: ${format}`)
  }
}

/**
 * 获取支持的导出格式
 */
export function getSupportedFormats(): Array<{
  format: string
  description: string
  extensions: string[]
}> {
  return [
    {
      format: 'json',
      description: 'JavaScript Object Notation',
      extensions: ['.json'],
    },
    {
      format: 'yaml',
      description: "YAML Ain't Markup Language",
      extensions: ['.yaml', '.yml'],
    },
  ]
}

/**
 * 根据文件扩展名猜测导出格式
 */
export function guessFormatFromExtension(filePath: string): 'json' | 'yaml' | null {
  const extension = filePath.toLowerCase().split('.').pop()

  switch (extension) {
    case 'json':
      return 'json'
    case 'yaml':
    case 'yml':
      return 'yaml'
    default:
      return null
  }
}

/**
 * 验证导出选项
 */
export function validateExportOptions(options: ExportOptions): string[] {
  const errors: string[] = []

  // 验证格式
  const supportedFormats = getSupportedFormats().map((f) => f.format)
  if (!supportedFormats.includes(options.format)) {
    errors.push(`不支持的格式: ${options.format}，支持的格式有: ${supportedFormats.join(', ')}`)
  }

  // 验证输出路径（如果提供）
  if (options.outputPath) {
    const extension = options.outputPath.toLowerCase().split('.').pop()
    const expectedExtensions =
      getSupportedFormats().find((f) => f.format === options.format)?.extensions || []

    if (!expectedExtensions.some((ext) => options.outputPath!.toLowerCase().endsWith(ext))) {
      errors.push(`输出文件扩展名应为: ${expectedExtensions.join(' 或 ')}`)
    }
  }

  return errors
}

/**
 * 创建默认的导出选项
 */
export function createDefaultExportOptions(format: 'json' | 'yaml' = 'json'): ExportOptions {
  return {
    format,
    pretty: true,
  }
}

/**
 * 导出工具函数：将对象转换为安全的 JSON/YAML 值
 */
export function toSafeValue(value: any, maxDepth: number = 5, currentDepth: number = 0): any {
  if (currentDepth > maxDepth) {
    return '[深度超出限制]'
  }

  if (value === null || value === undefined) {
    return value
  }

  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return value
  }

  if (Array.isArray(value)) {
    return value.map((item) => toSafeValue(item, maxDepth, currentDepth + 1))
  }

  if (typeof value === 'object') {
    const result: any = {}
    for (const [key, val] of Object.entries(value)) {
      result[key] = toSafeValue(val, maxDepth, currentDepth + 1)
    }
    return result
  }

  if (typeof value === 'function') {
    return '[函数]'
  }

  if (typeof value === 'symbol') {
    return '[符号]'
  }

  return String(value)
}
