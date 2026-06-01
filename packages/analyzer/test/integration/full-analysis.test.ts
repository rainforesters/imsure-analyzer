/**
 * 完整分析流程测试
 * 测试从源代码到分析结果的完整流程
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import fs from 'fs/promises'
import path from 'path'
import os from 'os'

// 导入主入口函数
import { analyze, exportAnalysisResult } from '@/index'
import type { AnalysisResult, ExportOptions } from '@/types'

describe('完整分析流程', () => {
  let tempDir: string
  let exampleFiles: Record<string, string>

  beforeEach(async () => {
    // 创建临时目录
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'full-analysis-test-'))

    // 创建示例代码（基于提供的示例）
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
    'calcFreight', // 规则名
    { // 观察字段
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

  it('应该完成完整的分析流程', async () => {
    // 步骤1: 分析源代码
    const result = await analyze(tempDir)

    // 验证分析结果
    expect(result).toBeDefined()
    expect(result.typedef).toBeDefined()
    expect(result.ruledef).toBeDefined()
    expect(result.meta).toBeDefined()

    // 检查元信息
    expect(result.meta.version).toBe('1.0.0')
    expect(result.meta.sourceFiles).toHaveLength(2)

    // 检查类型定义
    expect(Object.keys(result.typedef.typeDefinitions).length).toBeGreaterThan(0)

    // 查找 Money 类型
    const moneyType = Object.values(result.typedef.typeDefinitions).find((t) => t.name === 'Money')
    expect(moneyType).toBeDefined()
    expect(moneyType!.kind).toBe('decorated')
    expect(moneyType!.metaSymbols).toBeDefined()
    expect(moneyType!.metaSymbols!.some((s) => s.name === '@type')).toBe(true)

    // 查找 Order 类型
    const orderType = Object.values(result.typedef.typeDefinitions).find((t) => t.name === 'Order')
    expect(orderType).toBeDefined()
    expect(orderType!.kind).toBe('struct')
    expect(orderType!.fields!.length).toBe(6)

    // 查找 PlaceOrderPage 类型
    const pageType = Object.values(result.typedef.typeDefinitions).find(
      (t) => t.name === 'PlaceOrderPage',
    )
    expect(pageType).toBeDefined()
    expect(pageType!.fields!.length).toBe(1)

    // 检查规则定义
    expect(Object.keys(result.ruledef.ruleDefinitions).length).toBe(3)

    // 检查 total 规则
    const totalRule = Object.values(result.ruledef.ruleDefinitions).find((r) => r.name === 'total')
    expect(totalRule).toBeDefined()
    expect(totalRule!.targetTypeName).toBe('Order')
    expect(totalRule!.observedFieldTree.metaSymbols).toBeDefined()
    expect(totalRule!.observedFieldTree.metaSymbols!.some((s) => s.name === '@or')).toBe(true)
    expect(totalRule!.assignedFields.length).toBe(1)

    // 检查 calcFreight 规则
    const calcFreightRule = Object.values(result.ruledef.ruleDefinitions).find(
      (r) => r.name === 'calcFreight',
    )
    expect(calcFreightRule).toBeDefined()
    expect(calcFreightRule!.targetTypeName).toBe('PlaceOrderPage')
    expect(calcFreightRule!.assignedFields[0].assignmentType).toBe('asyncCall')

    // 检查 calcTotal 规则
    const calcTotalRule = Object.values(result.ruledef.ruleDefinitions).find(
      (r) => r.name === 'calcTotal',
    )
    expect(calcTotalRule).toBeDefined()
    expect(calcTotalRule!.assignedFields[0].assignmentType).toBe('direct')

    // 检查字段依赖
    expect(result.ruledef.fieldDependencies.length).toBeGreaterThan(0)

    // 检查类型到规则映射
    const orderTypeId = Object.keys(result.typedef.typeDefinitions).find(
      (id) => result.typedef.typeDefinitions[id].name === 'Order',
    )
    expect(orderTypeId).toBeDefined()

    const orderRules = result.ruledef.typeToRules[orderTypeId!]
    expect(orderRules).toBeDefined()
    expect(orderRules!.length).toBe(1) // Order 有一个规则：total

    const pageTypeId = Object.keys(result.typedef.typeDefinitions).find(
      (id) => result.typedef.typeDefinitions[id].name === 'PlaceOrderPage',
    )
    expect(pageTypeId).toBeDefined()

    const pageRules = result.ruledef.typeToRules[pageTypeId!]
    expect(pageRules).toBeDefined()
    expect(pageRules!.length).toBe(2) // PlaceOrderPage 有两个规则

    // 检查文件到类型映射
    const commonTypesFile = path.join(tempDir, 'common-types.ts')
    const commonTypesTypes = result.typedef.fileToTypes[commonTypesFile]
    expect(commonTypesTypes).toBeDefined()
    expect(commonTypesTypes!.length).toBeGreaterThan(0)

    const pageFile = path.join(tempDir, 'PlaceOrderPage.ts')
    const pageTypes = result.typedef.fileToTypes[pageFile]
    expect(pageTypes).toBeDefined()
    expect(pageTypes!.length).toBeGreaterThan(0)

    // 检查文件到规则映射
    const pageFileRules = result.ruledef.fileToRules[pageFile]
    expect(pageFileRules).toBeDefined()
    expect(pageFileRules!.length).toBe(3)

    // 步骤2: 导出为 JSON
    const jsonOptions: ExportOptions = {
      format: 'json',
      pretty: true,
    }

    const jsonResult = await exportAnalysisResult(result, jsonOptions)
    expect(jsonResult).toBeDefined()

    // 验证 JSON 格式
    const jsonObject = JSON.parse(jsonResult as string)
    expect(jsonObject.typedef).toBeDefined()
    expect(jsonObject.ruledef).toBeDefined()
    expect(jsonObject.meta).toBeDefined()

    // 步骤3: 导出为 YAML
    const yamlOptions: ExportOptions = {
      format: 'yaml',
      pretty: true,
    }

    const yamlResult = await exportAnalysisResult(result, yamlOptions)
    expect(yamlResult).toBeDefined()
    expect(typeof yamlResult).toBe('string')
    expect(yamlResult).toContain('typedef:')
    expect(yamlResult).toContain('ruledef:')

    // 步骤4: 导出到文件
    const jsonFilePath = path.join(tempDir, 'analysis.json')
    const yamlFilePath = path.join(tempDir, 'analysis.yaml')

    await exportAnalysisResult(result, {
      format: 'json',
      outputPath: jsonFilePath,
      pretty: true,
    })

    await exportAnalysisResult(result, {
      format: 'yaml',
      outputPath: yamlFilePath,
      pretty: true,
    })

    // 验证文件存在
    const jsonFileExists = await fs
      .access(jsonFilePath)
      .then(() => true)
      .catch(() => false)
    const yamlFileExists = await fs
      .access(yamlFilePath)
      .then(() => true)
      .catch(() => false)

    expect(jsonFileExists).toBe(true)
    expect(yamlFileExists).toBe(true)

    // 验证文件内容
    const jsonContent = await fs.readFile(jsonFilePath, 'utf-8')
    const yamlContent = await fs.readFile(yamlFilePath, 'utf-8')

    expect(jsonContent).toBeDefined()
    expect(yamlContent).toBeDefined()

    const parsedJson = JSON.parse(jsonContent)
    expect(parsedJson.meta.version).toBe('1.0.0')
  })

  it('应该处理分析选项', async () => {
    // 使用不同的选项进行分析
    const result = await analyze(tempDir, {
      skipExternalTypes: false,
      excludePatterns: ['**/*.test.ts'],
    })

    expect(result).toBeDefined()
    expect(result.typedef.typeDefinitions).toBeDefined()
    expect(result.ruledef.ruleDefinitions).toBeDefined()
  })

  it('应该处理分析错误并继续', async () => {
    // 添加一个有错误的文件
    const errorFilePath = path.join(tempDir, 'error.ts')
    await fs.writeFile(errorFilePath, 'const x = ; // 语法错误', 'utf-8')

    // 分析应该仍然成功（跳过错误文件）
    const result = await analyze(tempDir)

    expect(result).toBeDefined()
    expect(result.meta.sourceFiles).not.toContain(errorFilePath)
  })

  it('应该处理大型代码库的性能', async () => {
    // 创建多个文件测试性能
    const files: Record<string, string> = {}
    const fileCount = 20

    for (let i = 0; i < fileCount; i++) {
      files[`module${i}.ts`] = `
export const Type${i} = typedef({
  id: string,
  value: number,
});

ruledef(
  Type${i},
  'update${i}',
  {
    value: true,
  },
  (obj) => {
    obj.value = obj.value * 2;
  }
);
`
    }

    // 写入文件
    for (const [filename, content] of Object.entries(files)) {
      const filePath = path.join(tempDir, filename)
      await fs.writeFile(filePath, content, 'utf-8')
    }

    // 分析所有文件
    const startTime = Date.now()
    const result = await analyze(tempDir)
    const endTime = Date.now()
    const duration = endTime - startTime

    expect(result).toBeDefined()
    expect(result.meta.sourceFiles.length).toBe(fileCount + 2) // 加上原有的2个文件
    expect(Object.keys(result.typedef.typeDefinitions).length).toBe(fileCount + 3) // 加上原有的3个类型

    // 记录性能信息（不进行断言，只用于观察）
    console.log(`分析 ${fileCount + 2} 个文件耗时: ${duration}ms`)
  })

  it('应该保持结果的稳定性', async () => {
    // 多次运行分析，结果应该一致
    const results: AnalysisResult[] = []

    for (let i = 0; i < 3; i++) {
      const result = await analyze(tempDir)
      results.push(result)
    }

    // 检查结果的一致性
    for (let i = 1; i < results.length; i++) {
      // 类型定义数量应该一致
      expect(Object.keys(results[i].typedef.typeDefinitions).length).toBe(
        Object.keys(results[0].typedef.typeDefinitions).length,
      )

      // 规则定义数量应该一致
      expect(Object.keys(results[i].ruledef.ruleDefinitions).length).toBe(
        Object.keys(results[0].ruledef.ruleDefinitions).length,
      )
    }
  })
})
