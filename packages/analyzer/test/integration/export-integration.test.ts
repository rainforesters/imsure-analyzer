/**
 * 导出集成测试
 * 测试分析到导出的完整流程
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import fs from 'fs/promises'
import path from 'path'
import os from 'os'

// 导入完整流程的函数
import { analyze, exportAnalysisResult } from '@/index'
import type { ExportOptions } from '@/types'

describe('导出集成测试', () => {
  let tempDir: string
  let exampleFiles: Record<string, string>

  beforeEach(async () => {
    // 创建临时目录
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'export-integration-test-'))

    // 创建示例代码
    exampleFiles = {
      'common-types.ts': `
export const Money = typedef({
    '@type': float64,
})
`,
      'PlaceOrderPage.ts': `
import { Money as money } from './common-types'

const Order = typedef({
    address: typedef({
        id: string,
    }),
    express: typedef({
        code: string,
    }),
    freight: money,
    discount: money,
    total: money,

    input: typedef({
        pay: typedef({
            done: bool,
        }),
    }),
})

ruledef(
    Order,
    'total',
    {
        '@or': true,
        freight: true,
        discount: true,
    },
    (me) => {
        const FmtMoney = typedef({ '@type': money })
        me.total = typeinit(FmtMoney, me.freight - me.discount)
    }
)

const PlaceOrderPage = typedef({
    order: Order,
})

ruledef(
    PlaceOrderPage,
    'calcFreight',
    {
        order: {
            '@or': true,
            address: {
                id: true,
            },
            express: {
                code: { '@diff': true },
            },
        },
    },
    async (self) => {
        self.order.freight = await Api.calcFreight({
            address_id: self.order.address.id,
            express_code: self.order.express.code,
        })
    }
)

ruledef(
    PlaceOrderPage,
    'calcTotal',
    {
        order: {
            '@or': true,
            freight: true,
            discount: true,
        },
    },
    ({ order }) => {
        order.total = order.freight - order.discount
    }
)
`,
    }

    // 写入示例文件
    for (const [filename, content] of Object.entries(exampleFiles)) {
      const filePath = path.join(tempDir, filename)
      await fs.writeFile(filePath, content, 'utf-8')
    }
  })

  afterEach(async () => {
    // 清理临时目录
    await fs.rm(tempDir, { recursive: true, force: true })
  })

  it('应该完成分析到 JSON 导出的完整流程', async () => {
    // 步骤1: 分析代码
    const analysisResult = await analyze(tempDir)

    // 步骤2: 导出为 JSON 字符串
    const jsonOptions: ExportOptions = {
      format: 'json',
      pretty: true,
    }

    const jsonString = (await exportAnalysisResult(analysisResult, jsonOptions)) as string

    // 验证 JSON 输出
    expect(jsonString).toBeDefined()
    expect(typeof jsonString).toBe('string')

    const jsonData = JSON.parse(jsonString)
    expect(jsonData.typedef).toBeDefined()
    expect(jsonData.ruledef).toBeDefined()
    expect(jsonData.meta).toBeDefined()
    expect(jsonData.meta.version).toBe('1.0.0')

    // 验证数据完整性
    expect(Object.keys(jsonData.typedef.typeDefinitions).length).toBeGreaterThan(0)
    expect(Object.keys(jsonData.ruledef.ruleDefinitions).length).toBe(3)
  })

  it('应该完成分析到 YAML 导出的完整流程', async () => {
    // 步骤1: 分析代码
    const analysisResult = await analyze(tempDir)

    // 步骤2: 导出为 YAML 字符串
    const yamlOptions: ExportOptions = {
      format: 'yaml',
      pretty: true,
    }

    const yamlString = (await exportAnalysisResult(analysisResult, yamlOptions)) as string

    // 验证 YAML 输出
    expect(yamlString).toBeDefined()
    expect(typeof yamlString).toBe('string')
    expect(yamlString).toContain('typedef:')
    expect(yamlString).toContain('ruledef:')
    expect(yamlString).toContain('meta:')
  })

  it('应该导出到文件', async () => {
    // 分析代码
    const analysisResult = await analyze(tempDir)

    // 导出到 JSON 文件
    const jsonFilePath = path.join(tempDir, 'analysis.json')
    await exportAnalysisResult(analysisResult, {
      format: 'json',
      outputPath: jsonFilePath,
      pretty: true,
    })

    // 验证 JSON 文件
    const jsonExists = await fs
      .access(jsonFilePath)
      .then(() => true)
      .catch(() => false)
    expect(jsonExists).toBe(true)

    const jsonContent = await fs.readFile(jsonFilePath, 'utf-8')
    const jsonData = JSON.parse(jsonContent)
    expect(jsonData.meta.version).toBe('1.0.0')

    // 导出到 YAML 文件
    const yamlFilePath = path.join(tempDir, 'analysis.yaml')
    await exportAnalysisResult(analysisResult, {
      format: 'yaml',
      outputPath: yamlFilePath,
      pretty: true,
    })

    // 验证 YAML 文件
    const yamlExists = await fs
      .access(yamlFilePath)
      .then(() => true)
      .catch(() => false)
    expect(yamlExists).toBe(true)

    const yamlContent = await fs.readFile(yamlFilePath, 'utf-8')
    expect(yamlContent).toContain('typedef:')
  })

  it('应该处理不同的导出选项', async () => {
    const analysisResult = await analyze(tempDir)

    // 测试紧凑 JSON
    const compactJson = (await exportAnalysisResult(analysisResult, {
      format: 'json',
      pretty: false,
    })) as string

    expect(compactJson).not.toContain('\n')

    // 测试美化 JSON
    const prettyJson = (await exportAnalysisResult(analysisResult, {
      format: 'json',
      pretty: true,
    })) as string

    expect(prettyJson).toContain('\n')
    expect(prettyJson.length).toBeGreaterThan(compactJson.length)

    // 测试紧凑 YAML
    const compactYaml = (await exportAnalysisResult(analysisResult, {
      format: 'yaml',
      pretty: false,
    })) as string

    // 测试美化 YAML
    const prettyYaml = (await exportAnalysisResult(analysisResult, {
      format: 'yaml',
      pretty: true,
    })) as string

    expect(prettyYaml.split('\n').length).toBeGreaterThan(compactYaml.split('\n').length)
  })

  it('应该处理导出错误', async () => {
    const analysisResult = await analyze(tempDir)

    // 测试不支持的格式
    await expect(
      exportAnalysisResult(analysisResult, {
        format: 'xml' as any, // 故意使用不支持的格式
        pretty: true,
      }),
    ).rejects.toThrow()

    // 测试无效的输出路径
    const invalidPath = '/invalid/path/analysis.json'
    await expect(
      exportAnalysisResult(analysisResult, {
        format: 'json',
        outputPath: invalidPath,
        pretty: true,
      }),
    ).rejects.toThrow()
  })

  it('应该保持导出的稳定性', async () => {
    const analysisResult = await analyze(tempDir)

    // 多次导出，结果应该一致
    const exports: string[] = []

    for (let i = 0; i < 3; i++) {
      const json = (await exportAnalysisResult(analysisResult, {
        format: 'json',
        pretty: true,
      })) as string
      exports.push(json)
    }

    // 检查所有导出都相同
    for (let i = 1; i < exports.length; i++) {
      expect(exports[i]).toBe(exports[0])
    }
  })

  it('应该导出包含完整位置信息', async () => {
    const analysisResult = await analyze(tempDir)

    const json = (await exportAnalysisResult(analysisResult, {
      format: 'json',
      pretty: true,
    })) as string

    const jsonData = JSON.parse(json)

    // 检查位置信息是否完整
    const firstType = Object.values(jsonData.typedef.typeDefinitions)[0] as any
    expect(firstType.location).toBeDefined()
    expect(firstType.location.filePath).toBeDefined()
    expect(firstType.location.startLine).toBeDefined()
    expect(firstType.location.startColumn).toBeDefined()

    const firstRule = Object.values(jsonData.ruledef.ruleDefinitions)[0] as any
    expect(firstRule.location).toBeDefined()
    expect(firstRule.observedFieldTree.location).toBeDefined()

    if (firstRule.assignedFields && firstRule.assignedFields.length > 0) {
      expect(firstRule.assignedFields[0].location).toBeDefined()
    }
  })

  it('应该处理大型分析结果的导出', async () => {
    // 创建多个文件以生成大型分析结果
    const largeFiles: Record<string, string> = {}

    for (let i = 0; i < 10; i++) {
      largeFiles[`module${i}.ts`] = `
export const Type${i} = typedef({
  id: string,
  value: number,
  data: typedef({
    nested: string,
    items: string[],
  }),
});

ruledef(
  Type${i},
  'update${i}',
  {
    value: true,
    data: {
      nested: true,
      items: true,
    },
  },
  (obj) => {
    obj.value = obj.value * 2;
    obj.data.nested = obj.data.nested.toUpperCase();
  }
);
`
    }

    // 写入文件
    for (const [filename, content] of Object.entries(largeFiles)) {
      const filePath = path.join(tempDir, filename)
      await fs.writeFile(filePath, content, 'utf-8')
    }

    // 分析
    const startAnalysis = Date.now()
    const analysisResult = await analyze(tempDir)
    const analysisTime = Date.now() - startAnalysis

    // 导出为 JSON
    const startJsonExport = Date.now()
    const json = (await exportAnalysisResult(analysisResult, {
      format: 'json',
      pretty: false, // 使用紧凑格式加快速度
    })) as string
    const jsonExportTime = Date.now() - startJsonExport

    // 导出为 YAML
    const startYamlExport = Date.now()
    const yaml = (await exportAnalysisResult(analysisResult, {
      format: 'yaml',
      pretty: false,
    })) as string
    const yamlExportTime = Date.now() - startYamlExport

    console.log(`大型导出性能:`)
    console.log(`  - 分析时间: ${analysisTime}ms`)
    console.log(`  - JSON 导出时间: ${jsonExportTime}ms, 大小: ${json.length}B`)
    console.log(`  - YAML 导出时间: ${yamlExportTime}ms, 大小: ${yaml.length}B`)

    // 验证导出成功
    expect(json).toBeDefined()
    expect(yaml).toBeDefined()

    const jsonData = JSON.parse(json)
    expect(Object.keys(jsonData.typedef.typeDefinitions).length).toBeGreaterThan(0)
  })

  it('应该支持增量导出', async () => {
    const analysisResult = await analyze(tempDir)

    // 第一次导出
    const json1 = (await exportAnalysisResult(analysisResult, {
      format: 'json',
      pretty: true,
    })) as string

    // 修改一个文件
    const modifiedContent = exampleFiles['PlaceOrderPage.ts'] + '\n// 添加注释'
    await fs.writeFile(path.join(tempDir, 'PlaceOrderPage.ts'), modifiedContent, 'utf-8')

    // 第二次分析（应该更快，因为有缓存）
    const analysisResult2 = await analyze(tempDir)

    // 第二次导出
    const json2 = (await exportAnalysisResult(analysisResult2, {
      format: 'json',
      pretty: true,
    })) as string

    // 两次导出应该不同（因为文件被修改了）
    expect(json1).not.toBe(json2)
  })
})
