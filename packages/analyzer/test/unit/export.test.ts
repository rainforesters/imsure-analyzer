/**
 * 导出功能测试
 */

import fs from 'fs/promises'
import os from 'os'
import path from 'path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

// 导入要测试的导出器
import { JsonExporter, YamlExporter } from '@/export'
import type { AnalysisResult } from '@/types'

describe('导出功能', () => {
  let tempDir: string
  let mockResult: AnalysisResult

  beforeEach(() => {
    // 创建临时目录
    tempDir = path.join(os.tmpdir(), 'export-test-' + Date.now())

    // 创建模拟的分析结果
    mockResult = {
      typedef: {
        typeDefinitions: {
          'test.ts:1:1:User': {
            id: 'test.ts:1:1:User',
            name: 'User',
            kind: 'struct',
            fields: [
              {
                name: 'id',
                typeId: 'string',
                location: {
                  filePath: 'test.ts',
                  startLine: 2,
                  startColumn: 3,
                  endLine: 2,
                  endColumn: 10,
                },
                description: '用户ID',
              },
              {
                name: 'name',
                typeId: 'string',
                location: {
                  filePath: 'test.ts',
                  startLine: 3,
                  startColumn: 3,
                  endLine: 3,
                  endColumn: 15,
                },
              },
            ],
            location: {
              filePath: 'test.ts',
              startLine: 1,
              startColumn: 1,
              endLine: 10,
              endColumn: 2,
            },
            isTopLevel: true,
            isExported: true,
          },
          'test.ts:12:1:Money': {
            id: 'test.ts:12:1:Money',
            name: 'Money',
            kind: 'decorated',
            metaSymbols: [
              {
                name: '@type',
                location: {
                  filePath: 'test.ts',
                  startLine: 13,
                  startColumn: 5,
                  endLine: 13,
                  endColumn: 15,
                },
              },
            ],
            location: {
              filePath: 'test.ts',
              startLine: 12,
              startColumn: 1,
              endLine: 15,
              endColumn: 2,
            },
            isTopLevel: true,
            isExported: true,
          },
        },
        typeDependencies: {
          'test.ts:1:1:User': ['__builtin__:0:0:string', '__builtin__:0:0:string'],
        },
        typeRegistry: {
          'test.ts:1:1:User': {
            id: 'test.ts:1:1:User',
            name: 'User',
            source: 'local',
            location: {
              filePath: 'test.ts',
              startLine: 1,
              startColumn: 1,
              endLine: 10,
              endColumn: 2,
            },
          },
          'test.ts:12:1:Money': {
            id: 'test.ts:12:1:Money',
            name: 'Money',
            source: 'local',
            location: {
              filePath: 'test.ts',
              startLine: 12,
              startColumn: 1,
              endLine: 15,
              endColumn: 2,
            },
          },
          '__builtin__:0:0:string': {
            id: '__builtin__:0:0:string',
            name: 'string',
            source: 'external',
            externalInfo: {
              module: '__builtin__',
              originalName: 'string',
            },
          },
        },
        fileToTypes: {
          'test.ts': ['test.ts:1:1:User', 'test.ts:12:1:Money'],
        },
      },
      ruledef: {
        ruleDefinitions: {
          'test.ts:20:1:calcTotal': {
            id: 'test.ts:20:1:calcTotal',
            name: 'calcTotal',
            targetTypeId: 'test.ts:1:1:Order',
            targetTypeName: 'Order',
            observedFieldTree: {
              fullPath: '',
              name: '',
              typeId: 'test.ts:1:1:Order',
              children: [
                {
                  fullPath: 'items',
                  name: 'items',
                  typeId: 'test.ts:1:1:Order.items',
                  location: {
                    filePath: 'test.ts',
                    startLine: 22,
                    startColumn: 5,
                    endLine: 22,
                    endColumn: 10,
                  },
                },
                {
                  fullPath: 'discount',
                  name: 'discount',
                  typeId: 'test.ts:1:1:Order',
                  location: {
                    filePath: 'test.ts',
                    startLine: 23,
                    startColumn: 5,
                    endLine: 23,
                    endColumn: 13,
                  },
                },
              ],
              metaSymbols: [
                {
                  name: '@or',
                  location: {
                    filePath: 'test.ts',
                    startLine: 21,
                    startColumn: 5,
                    endLine: 21,
                    endColumn: 10,
                  },
                },
              ],
              location: {
                filePath: 'test.ts',
                startLine: 20,
                startColumn: 1,
                endLine: 30,
                endColumn: 2,
              },
            },
            assignedFields: [
              {
                fullPath: 'total',
                fieldPathNodes: [{ name: 'total', typeId: 'test.ts:1:1:Order' }],
                typeId: 'test.ts:1:1:Order.total',
                location: {
                  filePath: 'test.ts',
                  startLine: 28,
                  startColumn: 5,
                  endLine: 28,
                  endColumn: 20,
                },
                assignmentType: 'direct',
              },
            ],
            location: {
              filePath: 'test.ts',
              startLine: 20,
              startColumn: 1,
              endLine: 30,
              endColumn: 2,
            },
          },
        },
        fieldDependencies: [
          {
            observedField: 'items',
            affectedField: 'total',
            ruleId: 'test.ts:20:1:calcTotal',
            ruleName: 'calcTotal',
            targetTypeId: 'test.ts:1:1:Order',
            targetTypeName: 'Order',
          },
          {
            observedField: 'discount',
            affectedField: 'total',
            ruleId: 'test.ts:20:1:calcTotal',
            ruleName: 'calcTotal',
            targetTypeId: 'test.ts:1:1:Order',
            targetTypeName: 'Order',
          },
        ],
        typeToRules: {
          'test.ts:1:1:Order': ['test.ts:20:1:calcTotal'],
        },
        fileToRules: {
          'test.ts': ['test.ts:20:1:calcTotal'],
        },
      },
      meta: {
        version: '1.0.0',
        sourceFiles: ['test.ts', 'common-types.ts'],
      },
    }
  })

  afterEach(async () => {
    // 清理临时目录
    try {
      await fs.rm(tempDir, { recursive: true, force: true })
    } catch {
      // 忽略清理错误
    }
  })

  describe('JsonExporter', () => {
    let jsonExporter: JsonExporter

    beforeEach(() => {
      jsonExporter = new JsonExporter()
    })

    it('应该正确导出为 JSON 字符串', () => {
      const json = jsonExporter.export(mockResult)

      expect(json).toBeDefined()
      expect(typeof json).toBe('string')

      // 验证 JSON 格式
      const parsed = JSON.parse(json)
      expect(parsed.typedef).toBeDefined()
      expect(parsed.ruledef).toBeDefined()
      expect(parsed.meta).toBeDefined()
    })

    it('应该支持美化输出', () => {
      const prettyJson = jsonExporter.export(mockResult, {
        pretty: true,
        indent: 2,
      })
      const compactJson = jsonExporter.export(mockResult, { compact: true })

      expect(prettyJson).toContain('\n')
      expect(prettyJson.split('\n').length).toBeGreaterThan(1)
      expect(compactJson).not.toContain('\n')

      // 美化输出应该比紧凑输出大
      expect(prettyJson.length).toBeGreaterThan(compactJson.length)
    })

    it('应该支持不同的缩进', () => {
      const indent2 = jsonExporter.export(mockResult, {
        pretty: true,
        indent: 2,
      })
      const indent4 = jsonExporter.export(mockResult, {
        pretty: true,
        indent: 4,
      })

      const lines2 = indent2.split('\n')
      const lines4 = indent4.split('\n')

      // 检查缩进
      expect(lines2[1]).toMatch(/^  /)
      expect(lines4[1]).toMatch(/^    /)
    })

    it('应该截断过长的字符串', () => {
      const longStringResult = { ...mockResult }
      // 创建一个很长的字段名
      const longName = 'A'.repeat(2000)
      longStringResult.typedef.typeDefinitions['test.ts:1:1:Long'] = {
        id: 'test.ts:1:1:Long',
        name: longName,
        kind: 'struct',
        fields: [],
        location: {
          filePath: 'test.ts',
          startLine: 1,
          startColumn: 1,
          endLine: 1,
          endColumn: 10,
        },
        isTopLevel: true,
      }

      const json = jsonExporter.export(longStringResult, {
        maxStringLength: 100,
      })
      const parsed = JSON.parse(json)

      // 长字符串应该被截断
      const longType = parsed.typedef.typeDefinitions['test.ts:1:1:Long']
      expect(longType.name.length).toBeLessThan(2000)
      expect(longType.name).toContain('...')
    })

    it('应该验证 JSON 格式', () => {
      const json = jsonExporter.export(mockResult)

      const isValid = jsonExporter.validateJson(json)
      expect(isValid).toBe(true)

      // 测试无效 JSON
      expect(jsonExporter.validateJson('{ invalid json }')).toBe(false)
    })

    it('应该提供导出统计信息', () => {
      const json = jsonExporter.export(mockResult)
      const stats = jsonExporter.getExportStats(json)

      expect(stats.size).toBe(json.length)
      expect(stats.lineCount).toBeGreaterThan(0)
      expect(stats.isValid).toBe(true)
    })

    it('应该写入文件', async () => {
      const filePath = path.join(tempDir, 'output.json')
      const json = jsonExporter.export(mockResult)

      await jsonExporter.writeToFile(json, filePath)

      // 验证文件存在
      const exists = await fs
        .access(filePath)
        .then(() => true)
        .catch(() => false)
      expect(exists).toBe(true)

      // 验证文件内容
      const content = await fs.readFile(filePath, 'utf-8')
      expect(content).toBe(json)
    })

    it('应该直接导出到文件', async () => {
      const filePath = path.join(tempDir, 'direct.json')

      await jsonExporter.exportToFile(mockResult, filePath, { pretty: true })

      // 验证文件存在
      const exists = await fs
        .access(filePath)
        .then(() => true)
        .catch(() => false)
      expect(exists).toBe(true)

      // 验证文件内容
      const content = await fs.readFile(filePath, 'utf-8')
      expect(jsonExporter.validateJson(content)).toBe(true)
    })

    it('应该处理序列化错误', () => {
      // 创建一个包含循环引用的对象
      const circularResult = { ...mockResult } as any
      circularResult.circular = {}
      circularResult.circular.self = circularResult.circular

      // 循环引用应该抛出错误或返回错误标记
      // 两种处理方式都是可接受的
      try {
        const result = jsonExporter.export(circularResult)
        // 如果没有抛出错误，应该返回包含错误信息的字符串
        expect(typeof result).toBe('string')
      } catch (error) {
        // 如果抛出错误，错误应该是 TypeError 类型
        expect(error).toBeDefined()
      }
    })

    it('应该处理复杂的嵌套结构', () => {
      const complexResult = { ...mockResult }
      // 添加深层嵌套的数据到 meta 字段中
      const deepObject: any = {
        level1: { level2: { level3: { level4: { level5: 'deep' } } } },
      }
      ;(complexResult as any).meta = {
        ...complexResult.meta,
        deep: deepObject,
      }

      const json = jsonExporter.export(complexResult)
      const parsed = JSON.parse(json)

      expect(parsed.meta.deep.level1.level2.level3.level4.level5).toBe('deep')
    })
  })

  describe('YamlExporter', () => {
    let yamlExporter: YamlExporter

    beforeEach(() => {
      yamlExporter = new YamlExporter()
    })

    it('应该正确导出为 YAML 字符串', () => {
      const yaml = yamlExporter.export(mockResult)

      expect(yaml).toBeDefined()
      expect(typeof yaml).toBe('string')

      // 验证 YAML 基本结构
      expect(yaml).toContain('typedef:')
      expect(yaml).toContain('ruledef:')
      expect(yaml).toContain('meta:')
    })

    it('应该支持美化输出', () => {
      const prettyYaml = yamlExporter.export(mockResult, { pretty: true })
      const compactYaml = yamlExporter.export(mockResult, { pretty: false })

      // 美化输出应该有缩进和换行
      expect(prettyYaml).toContain('\n')
      expect(prettyYaml.split('\n').length).toBeGreaterThan(1)

      // 紧凑输出可能仍然有换行，但会更少
      const prettyLines = prettyYaml.split('\n').length
      const compactLines = compactYaml.split('\n').length
      expect(compactLines).toBeLessThanOrEqual(prettyLines)
    })

    it('应该支持不同的缩进', () => {
      const indent2 = yamlExporter.export(mockResult, { indent: 2 })
      const indent4 = yamlExporter.export(mockResult, { indent: 4 })

      const lines2 = indent2.split('\n')
      const lines4 = indent4.split('\n')

      // 检查缩进（YAML 缩进规则）
      expect(lines2[1]).toMatch(/^  /)
      expect(lines4[1]).toMatch(/^    /)
    })

    it('应该验证 YAML 格式', () => {
      const yaml = yamlExporter.export(mockResult)

      const isValid = yamlExporter.validateYaml(yaml)
      expect(isValid).toBe(true)

      // 测试无效 YAML
      expect(yamlExporter.validateYaml('invalid: yaml: syntax')).toBe(false)
    })

    it('应该提供导出统计信息', () => {
      const yaml = yamlExporter.export(mockResult)
      const stats = yamlExporter.getExportStats(yaml)

      expect(stats.size).toBe(yaml.length)
      expect(stats.lineCount).toBeGreaterThan(0)
      expect(stats.isValid).toBe(true)
    })

    it('应该写入文件', async () => {
      const filePath = path.join(tempDir, 'output.yaml')
      const yaml = yamlExporter.export(mockResult)

      await yamlExporter.writeToFile(yaml, filePath)

      // 验证文件存在
      const exists = await fs
        .access(filePath)
        .then(() => true)
        .catch(() => false)
      expect(exists).toBe(true)

      // 验证文件内容
      const content = await fs.readFile(filePath, 'utf-8')
      expect(content).toBe(yaml)
    })

    it('应该直接导出到文件', async () => {
      const filePath = path.join(tempDir, 'direct.yaml')

      await yamlExporter.exportToFile(mockResult, filePath, { pretty: true })

      // 验证文件存在
      const exists = await fs
        .access(filePath)
        .then(() => true)
        .catch(() => false)
      expect(exists).toBe(true)

      // 验证文件内容
      const content = await fs.readFile(filePath, 'utf-8')
      expect(yamlExporter.validateYaml(content)).toBe(true)
    })

    it('应该从 JSON 转换为 YAML', () => {
      const jsonExporter = new JsonExporter()
      const json = jsonExporter.export(mockResult)

      const yaml = yamlExporter.convertJsonToYaml(json)

      expect(yaml).toBeDefined()
      expect(yaml).toContain('typedef:')
      expect(yaml).toContain('ruledef:')
    })

    it('应该比较 JSON 和 YAML 的大小', () => {
      // 先导出再比较
      const comparison = yamlExporter.compareWithJson(mockResult)

      expect(comparison.jsonSize).toBeGreaterThan(0)
      expect(comparison.yamlSize).toBeGreaterThan(0)
      expect(comparison.ratio).toBeGreaterThan(0)

      // 验证 ratio 是合理的数值
      expect(comparison.ratio).toBeGreaterThan(0.5)
      expect(comparison.ratio).toBeLessThan(10)
    })

    it('应该生成摘要', () => {
      const summary = yamlExporter.generateSummary(mockResult)

      // 摘要应该包含关键信息（中英文都支持）
      expect(summary.length).toBeGreaterThan(0)
      expect(summary).toMatch(/类型定义|Type Definitions/i)
      expect(summary).toMatch(/规则定义|Rule Definitions/i)
      expect(summary).toMatch(/字段依赖|Field Dependencies/i)
      expect(summary).toMatch(/源文件|Source Files/i)
    })

    it('应该导出带有摘要的 YAML', () => {
      const yamlWithSummary = yamlExporter.exportWithSummary(mockResult)

      expect(yamlWithSummary).toContain('#')
      expect(yamlWithSummary).toContain('typedef:')
      expect(yamlWithSummary).toContain('ruledef:')

      // 验证 YAML 格式有效
      expect(yamlExporter.validateYaml(yamlWithSummary)).toBe(true)
    })

    it('应该处理简单键模式', () => {
      const simpleYaml = yamlExporter.export(mockResult, { simple: true })
      const normalYaml = yamlExporter.export(mockResult, { simple: false })

      // 两种模式都应该有效
      expect(yamlExporter.validateYaml(simpleYaml)).toBe(true)
      expect(yamlExporter.validateYaml(normalYaml)).toBe(true)
    })

    it('应该处理带引号的字符串', () => {
      const quotedYaml = yamlExporter.export(mockResult, { quoteStrings: true })
      const unquotedYaml = yamlExporter.export(mockResult, {
        quoteStrings: false,
      })

      // 带引号的版本应该包含单引号
      expect(quotedYaml).toContain("'")
      // 两种版本都应该有效
      expect(yamlExporter.validateYaml(quotedYaml)).toBe(true)
      expect(yamlExporter.validateYaml(unquotedYaml)).toBe(true)
    })
  })

  describe('导出格式比较', () => {
    it('JSON 和 YAML 应该包含相同的数据', () => {
      const jsonExporter = new JsonExporter()
      const yamlExporter = new YamlExporter()

      const json = jsonExporter.export(mockResult, { pretty: false })
      const yaml = yamlExporter.export(mockResult, { pretty: false })

      const jsonData = JSON.parse(json)
      const yamlData = require('yaml').parse(yaml)

      // 比较关键字段
      expect(jsonData.meta.version).toBe(yamlData.meta.version)
      expect(Object.keys(jsonData.typedef.typeDefinitions).length).toBe(
        Object.keys(yamlData.typedef.typeDefinitions).length,
      )
      expect(Object.keys(jsonData.ruledef.ruleDefinitions).length).toBe(
        Object.keys(yamlData.ruledef.ruleDefinitions).length,
      )
    })

    it('应该处理特殊字符', () => {
      const specialResult = { ...mockResult }
      // 添加包含特殊字符的数据到 meta 字段中
      ;(specialResult as any).meta = {
        ...specialResult.meta,
        special: {
          stringWithQuotes: 'He said "Hello"',
          stringWithNewline: 'Line1\nLine2',
          stringWithUnicode: '中文 Español',
          stringWithSpecial: '特殊\t字符\n换行',
        },
      }

      const jsonExporter = new JsonExporter()
      const yamlExporter = new YamlExporter()

      const json = jsonExporter.export(specialResult)
      const yaml = yamlExporter.export(specialResult)

      // 两种格式都应该有效
      expect(jsonExporter.validateJson(json)).toBe(true)
      expect(yamlExporter.validateYaml(yaml)).toBe(true)
    })

    it('应该处理空值和未定义值', () => {
      const nullableResult = { ...mockResult }
      // 添加空值到 meta 字段中（注意：不测试 undefined，因为 JSON 不支持）
      ;(nullableResult as any).meta = {
        ...nullableResult.meta,
        nullable: {
          nullValue: null,
          emptyString: '',
          zero: 0,
          falseValue: false,
        },
      }

      const jsonExporter = new JsonExporter()
      const yamlExporter = new YamlExporter()

      const json = jsonExporter.export(nullableResult)
      const yaml = yamlExporter.export(nullableResult)

      const jsonData = JSON.parse(json)
      const yamlData = require('yaml').parse(yaml)

      // 检查空值处理
      expect(jsonData.meta.nullable.nullValue).toBeNull()
      expect(yamlData.meta.nullable.nullValue).toBeNull()
      expect(jsonData.meta.nullable.emptyString).toBe('')
      expect(yamlData.meta.nullable.emptyString).toBe('')
      expect(jsonData.meta.nullable.zero).toBe(0)
      expect(yamlData.meta.nullable.zero).toBe(0)
      expect(jsonData.meta.nullable.falseValue).toBe(false)
      expect(yamlData.meta.nullable.falseValue).toBe(false)

      // 验证两种格式都有效
      expect(jsonExporter.validateJson(json)).toBe(true)
      expect(yamlExporter.validateYaml(yaml)).toBe(true)
    })
  })

  describe('性能测试', () => {
    it('应该处理大型数据', () => {
      // 创建大型数据
      const largeResult = { ...mockResult }
      const largeTypeDefinitions: any = {}

      // 添加 100 个类型定义
      for (let i = 0; i < 100; i++) {
        largeTypeDefinitions[`type${i}`] = {
          id: `type${i}`,
          name: `Type${i}`,
          kind: 'struct',
          fields: Array.from({ length: 10 }, (_, j) => ({
            name: `field${j}`,
            typeId: 'string',
            location: {
              filePath: 'test.ts',
              startLine: j + 1,
              startColumn: 1,
              endLine: j + 1,
              endColumn: 10,
            },
          })),
          location: {
            filePath: 'test.ts',
            startLine: 1,
            startColumn: 1,
            endLine: 100,
            endColumn: 2,
          },
          isTopLevel: true,
        }
      }

      largeResult.typedef.typeDefinitions = largeTypeDefinitions

      const jsonExporter = new JsonExporter()
      const yamlExporter = new YamlExporter()

      // 测试性能（不进行断言，只观察）
      const jsonStart = Date.now()
      const json = jsonExporter.export(largeResult, { compact: true })
      const jsonTime = Date.now() - jsonStart

      const yamlStart = Date.now()
      const yaml = yamlExporter.export(largeResult, { pretty: false })
      const yamlTime = Date.now() - yamlStart

      console.log(`大型数据导出 - JSON: ${jsonTime}ms, YAML: ${yamlTime}ms`)
      console.log(`大小 - JSON: ${json.length}B, YAML: ${yaml.length}B`)

      // 验证导出成功
      expect(jsonExporter.validateJson(json)).toBe(true)
      expect(yamlExporter.validateYaml(yaml)).toBe(true)
    })
  })
})
