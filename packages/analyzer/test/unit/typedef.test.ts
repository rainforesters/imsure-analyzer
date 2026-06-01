/**
 * 类型定义分析器测试
 */

import fs from 'fs/promises'
import os from 'os'
import path from 'path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

// 导入要测试的分析器
import { TypedefAnalyzer, TypedefAnalyzerFactory } from '../../src/core/typedef'
import { AstParser } from '../../src/parser/ast-parser'
import type { AnalysisContext } from '../../src/types'

describe('类型定义分析器', () => {
  let tempDir: string
  let testFiles: Record<string, string>
  let astParser: AstParser
  let mockContext: AnalysisContext

  beforeEach(async () => {
    // 创建临时目录
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'typedef-test-'))

    // 创建测试文件
    testFiles = {
      'common-types.ts': `
// 基础类型定义
export const Money = typedef({
  '@type': float64,
  "@notnil": true,
});

const Address = typedef({
  id: string,
  street: string,
  city: string,
});

export const User = typedef({
  id: string,
  name: string,
  email: string,
  address: Address,
  metadata: typedef({
    created: number,
    updated: number,
    // tags: string[],
    // tags: string,
    tags: array as TypeDesc<array<TypeDesc<string>>>,
    labels: <TypeDesc<array<TypeDesc<{ item: unknown }>>>>array,
  }),
});
`,
      'order.ts': `
import { Money } from './common-types';

export const Order = typedef({
  id: string,
  items: typedef({
    productId: string,
    quantity: number,
    price: Money,
  // })[],
  }),
  total: Money,
  discount: typedef({
    '@type': Money,
    rate: number,
  }),
});

// 嵌套类型定义
const OrderSummary = typedef({
  order: Order,
  status: string,
  notes: typedef({
    '@type': string,
    priority: bool,
  }),
});
`,
      'complex.ts': `
import { User } from './common-types';

// 复杂类型定义
const ComplexType = typedef({
  // 元符号测试
  '@diff': true,
  '@or': false,
  
  // 普通字段
  basic: string,
  numeric: number,
  boolean: bool,
  
  // 嵌套类型
  nested: typedef({
    inner: string,
    deep: typedef({
      deepest: number,
    }),
  }),
  
  // 数组类型
  // array: string[],
  array: string,
  
  // 可选字段
  // optional?: string,
  optional: string,
  
  // 外部类型引用
  user: User,
  
  // 内置类型
  builtin: float64,
});
`,
    }

    // 写入测试文件
    for (const [filename, content] of Object.entries(testFiles)) {
      const filePath = path.join(tempDir, filename)
      await fs.writeFile(filePath, content, 'utf-8')
    }

    // 创建 AST 解析器
    astParser = new AstParser({ verbose: false })
    await astParser.initialize(Object.keys(testFiles).map((name) => path.join(tempDir, name)))
    await astParser.parseAll()

    // 创建模拟上下文
    mockContext = {
      projectRoot: tempDir,
      options: {
        skipExternalTypes: false,
        excludePatterns: [],
      },
      parsedFiles: new Map(),
      symbolReferenceRegistry: new Map(),
      typeRegistry: new Map(),
      typeDefinitions: new Map(),
      fileToTypes: new Map(),
      typeDependencies: new Map(),
      ruleDefinitions: new Map(),
      typeToRules: new Map(),
      fileToRules: new Map(),
      fieldDependencies: [],
      analysisStack: [],
      errors: [],
      warnings: [],
    }
  })

  afterEach(async () => {
    // 清理临时目录和资源
    await fs.rm(tempDir, { recursive: true, force: true })
    astParser.dispose()
  })

  describe('TypedefAnalyzer', () => {
    let analyzer: TypedefAnalyzer

    beforeEach(() => {
      analyzer = new TypedefAnalyzer(astParser, mockContext)
    })

    it('应该分析所有文件中的类型定义', async () => {
      const result = await analyzer.analyzeAll()

      expect(result.typeDefinitions.size).toBeGreaterThan(0)
      expect(result.typeDependencies.size).toBeGreaterThan(0)
      expect(result.typeRegistry.size).toBeGreaterThan(0)
      expect(result.fileToTypes.size).toBeGreaterThan(0)
      expect(result.errors).toHaveLength(0)
    })

    it('应该正确提取类型定义', async () => {
      const result = await analyzer.analyzeAll()

      // 检查 Money 类型
      const moneyType = Array.from(result.typeDefinitions.values()).find(
        (type) => type.name === 'Money',
      )

      expect(moneyType).toBeDefined()
      expect(moneyType!.kind).toBe('decorated')
      expect(moneyType!.isTopLevel).toBe(true)
      expect(moneyType!.isExported).toBe(true)
      expect(moneyType!.metaSymbols).toBeDefined()
      expect(moneyType!.metaSymbols!.some((s) => s.name === '@type')).toBe(true)
      expect(moneyType!.originalTypeId).toBeDefined()
    })

    it('应该正确提取 struct 类型', async () => {
      const result = await analyzer.analyzeAll()

      // 检查 User 类型
      const userType = Array.from(result.typeDefinitions.values()).find(
        (type) => type.name === 'User',
      )

      expect(userType).toBeDefined()
      expect(userType!.kind).toBe('struct')
      expect(userType!.fields).toBeDefined()
      expect(userType!.fields!.length).toBe(5)

      // 检查字段
      const addressField = userType!.fields!.find((f) => f.name === 'address')
      expect(addressField).toBeDefined()
      expect(addressField!.typeId).toBeDefined()

      const metadataField = userType!.fields!.find((f) => f.name === 'metadata')
      expect(metadataField).toBeDefined()
    })

    it('应该正确提取嵌套类型', async () => {
      const result = await analyzer.analyzeAll()

      // 查找嵌套类型
      const nestedTypes = Array.from(result.typeDefinitions.values()).filter(
        (type) => !type.isTopLevel,
      )

      expect(nestedTypes.length).toBeGreaterThan(0)

      // 检查嵌套类型是否有父类型ID
      for (const nestedType of nestedTypes) {
        expect(nestedType.parentTypeId).toBeDefined()
      }
    })

    it('应该正确解析类型依赖', async () => {
      const result = await analyzer.analyzeAll()

      // 检查 User 类型的依赖
      const userType = Array.from(result.typeDefinitions.values()).find(
        (type) => type.name === 'User',
      )

      expect(userType).toBeDefined()

      const userDeps = result.typeDependencies.get(userType!.id)
      expect(userDeps).toBeDefined()
      expect(userDeps!.length).toBeGreaterThan(0)

      // User 应该依赖 Address 类型
      const addressType = Array.from(result.typeDefinitions.values()).find(
        (type) => type.name === 'Address',
      )

      expect(addressType).toBeDefined()
      expect(userDeps!.includes(addressType!.id)).toBe(true)
    })

    it('应该正确处理元符号', async () => {
      const result = await analyzer.analyzeAll()

      // 检查包含元符号的类型
      const decoratedTypes = Array.from(result.typeDefinitions.values()).filter(
        (type) => type.kind === 'decorated',
      )

      expect(decoratedTypes.length).toBeGreaterThan(0)

      // 检查 Money 类型的元符号
      const moneyType = decoratedTypes.find((type) => type.name === 'Money')
      expect(moneyType).toBeDefined()
      expect(moneyType!.metaSymbols).toBeDefined()
      expect(moneyType!.metaSymbols!.length).toBeGreaterThan(0)

      // 检查 ComplexType 的元符号
      const complexType = Array.from(result.typeDefinitions.values()).find(
        (type) => type.name === 'ComplexType',
      )

      expect(complexType).toBeDefined()
      expect(complexType!.metaSymbols!.length).toBe(2)
      expect(complexType!.metaSymbols!.some((s) => s.name === '@diff')).toBe(true)
      expect(complexType!.metaSymbols!.some((s) => s.name === '@or')).toBe(true)
    })

    it('应该正确处理导入的类型引用', async () => {
      const result = await analyzer.analyzeAll()

      // 检查 Order 类型中的 Money 引用
      const orderType = Array.from(result.typeDefinitions.values()).find(
        (type) => type.name === 'Order',
      )

      expect(orderType).toBeDefined()

      const totalField = orderType!.fields!.find((f) => f.name === 'total')
      expect(totalField).toBeDefined()

      // total 字段应该引用 Money 类型
      expect(totalField!.typeId).toContain('Money')
    })

    it('应该正确生成类型ID', async () => {
      const result = await analyzer.analyzeAll()

      for (const [typeId, typeDef] of result.typeDefinitions) {
        expect(typeId).toBe(typeDef.id)

        // 检查ID格式
        expect(typeId).toMatch(/^[^:]+:\d+:\d+:[^:]+$/)

        // 匿名类型的ID应该包含 @anonymous
        if (!typeDef.name) {
          expect(typeId).toContain('@anonymous')
        }
      }
    })

    it('应该正确映射文件到类型', async () => {
      const result = await analyzer.analyzeAll()

      // 检查每个文件都有对应的类型映射
      for (const filename of Object.keys(testFiles)) {
        const filePath = path.join(tempDir, filename)
        const typeIds = result.fileToTypes.get(filePath)

        expect(typeIds).toBeDefined()
        expect(typeIds!.length).toBeGreaterThan(0)

        // 检查映射的类型是否都存在
        for (const typeId of typeIds!) {
          expect(result.typeDefinitions.has(typeId)).toBe(true)
        }
      }
    })

    it('应该正确注册类型到注册表', async () => {
      const result = await analyzer.analyzeAll()

      // 检查类型注册表
      expect(result.typeRegistry.size).greaterThanOrEqual(result.typeDefinitions.size)

      for (const [typeId, typeDef] of result.typeDefinitions) {
        const typeRef = result.typeRegistry.get(typeId)

        expect(typeRef).toBeDefined()
        expect(typeRef!.id).toBe(typeId)
        expect(typeRef!.name).toBe(typeDef.name)
        expect(typeRef!.source).toBe('local')
        expect(typeRef!.location).toEqual(typeDef.location)
      }
    })
  })

  describe('边界情况测试', () => {
    it('应该处理空的 typedef 调用', async () => {
      const emptyFilePath = path.join(tempDir, 'empty-typedef.ts')
      await fs.writeFile(emptyFilePath, 'const Empty = typedef();', 'utf-8')

      const parser = new AstParser({ verbose: false })
      await parser.initialize(emptyFilePath)
      await parser.parseAll()

      const context: AnalysisContext = {
        ...mockContext,
        projectRoot: tempDir,
      }

      const analyzer = new TypedefAnalyzer(parser, context)
      const result = await analyzer.analyzeAll()

      expect(result.errors.length).toBeGreaterThan(0)
      expect(result.typeDefinitions.size).toBe(0)

      parser.dispose()
    })

    it('应该处理非对象字面量的参数', async () => {
      const invalidFilePath = path.join(tempDir, 'invalid-typedef.ts')
      await fs.writeFile(invalidFilePath, 'const Invalid = typedef("not an object");', 'utf-8')

      const parser = new AstParser({ verbose: false })
      await parser.initialize(invalidFilePath)
      await parser.parseAll()

      const context: AnalysisContext = {
        ...mockContext,
        projectRoot: tempDir,
      }

      const analyzer = new TypedefAnalyzer(parser, context)
      const result = await analyzer.analyzeAll()

      expect(result.errors.length).toBeGreaterThan(0)
      expect(result.typeDefinitions.size).toBe(0)

      parser.dispose()
    })

    it('应该处理深度嵌套的类型', async () => {
      // 创建深度嵌套的类型定义
      let nestedContent = 'const Level0 = typedef({'
      for (let i = 1; i <= 15; i++) {
        nestedContent += `level${i}: typedef({`
      }
      nestedContent += 'value: string'
      for (let i = 1; i <= 15; i++) {
        nestedContent += '})'
      }
      nestedContent += '});'

      const nestedFilePath = path.join(tempDir, 'deeply-nested.ts')
      await fs.writeFile(nestedFilePath, nestedContent, 'utf-8')

      const parser = new AstParser({ verbose: false })
      await parser.initialize(nestedFilePath)
      await parser.parseAll()

      const context: AnalysisContext = {
        ...mockContext,
        projectRoot: tempDir,
      }

      const analyzer = new TypedefAnalyzer(parser, context)
      const result = await analyzer.analyzeAll()

      // 没有限制嵌套深度的错误
      expect(result.errors.length).toBe(0)
      expect(result.typeDefinitions.size).toBeGreaterThan(0)

      parser.dispose()
    })

    it('应该处理循环依赖', async () => {
      const circularFilePath = path.join(tempDir, 'circular.ts')
      const circularContent = `
const TypeA = typedef({
  b: TypeB,
});

const TypeB = typedef({
  a: TypeA,
});
`
      await fs.writeFile(circularFilePath, circularContent, 'utf-8')

      const parser = new AstParser({ verbose: false })
      await parser.initialize(circularFilePath)
      await parser.parseAll()

      const context: AnalysisContext = {
        ...mockContext,
        projectRoot: tempDir,
      }

      const analyzer = new TypedefAnalyzer(parser, context)
      const result = await analyzer.analyzeAll()

      // 应该能够处理循环依赖（尽管解析可能会有问题）
      expect(result.typeDefinitions.size).toBe(2)

      parser.dispose()
    })

    it('应该处理内置类型引用', async () => {
      const builtinFilePath = path.join(tempDir, 'builtin-types.ts')
      const builtinContent = `
const WithBuiltins = typedef({
  str: string,
  num: number,
  bool: boolean,
  arr: array,
  anyValue: any,
  unknownValue: unknown,
  neverValue: never,
  objectValue: object,
  floatVal: float64,
  intVal: int32,
});
`
      await fs.writeFile(builtinFilePath, builtinContent, 'utf-8')

      const parser = new AstParser({ verbose: false })
      await parser.initialize(builtinFilePath)
      await parser.parseAll()

      const context: AnalysisContext = {
        ...mockContext,
        projectRoot: tempDir,
      }

      const analyzer = new TypedefAnalyzer(parser, context)
      const result = await analyzer.analyzeAll()

      expect(result.errors).toHaveLength(0)
      expect(result.typeDefinitions.size).toBe(1)

      const typeDef = Array.from(result.typeDefinitions.values())[0]
      expect(typeDef.fields!.length).toBe(10)

      // 检查字段类型ID应该是外部类型ID格式
      for (const field of typeDef.fields!) {
        expect(field.typeId).toContain('__builtin__:0:0:')
      }

      parser.dispose()
    })
  })

  describe('TypedefAnalyzerFactory', () => {
    it('应该正确创建分析器实例', () => {
      const analyzer = TypedefAnalyzerFactory.create(astParser, mockContext)

      expect(analyzer).toBeInstanceOf(TypedefAnalyzer)
    })
  })

  describe('与示例代码的集成测试', () => {
    it('应该正确分析提供的示例代码', async () => {
      // 创建示例代码文件
      const exampleFiles = {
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

const PlaceOrderPage = typedef({
    order: Order,
})
`,
      }

      // 写入示例文件
      for (const [filename, content] of Object.entries(exampleFiles)) {
        const filePath = path.join(tempDir, filename)
        await fs.writeFile(filePath, content, 'utf-8')
      }

      // 创建新的解析器和分析器
      const parser = new AstParser({ verbose: false })
      await parser.initialize(Object.keys(exampleFiles).map((name) => path.join(tempDir, name)))
      await parser.parseAll()

      const context: AnalysisContext = {
        ...mockContext,
        projectRoot: tempDir,
      }

      const analyzer = new TypedefAnalyzer(parser, context)
      const result = await analyzer.analyzeAll()

      // 验证分析结果
      expect(result.errors).toHaveLength(0)

      // 检查 Money 类型
      const moneyType = Array.from(result.typeDefinitions.values()).find(
        (type) => type.name === 'Money',
      )
      expect(moneyType).toBeDefined()
      expect(moneyType!.kind).toBe('decorated')
      expect(moneyType!.isExported).toBe(true)
      expect(moneyType!.metaSymbols).toBeDefined()
      expect(moneyType!.metaSymbols!.some((s) => s.name === '@type')).toBe(true)

      // 检查 Order 类型
      const orderType = Array.from(result.typeDefinitions.values()).find(
        (type) => type.name === 'Order',
      )
      expect(orderType).toBeDefined()
      expect(orderType!.kind).toBe('struct')
      expect(orderType!.fields!.length).toBe(6) // address, express, freight, discount, total, input

      // 检查 Order 字段的类型引用
      const freightField = orderType!.fields!.find((f) => f.name === 'freight')
      expect(freightField).toBeDefined()
      expect(freightField!.typeId).toContain('Money')

      // 检查嵌套类型
      const addressType = result.typeDefinitions.get(
        orderType!.fields!.find((f) => f.name === 'address').typeId,
      )
      expect(addressType).toBeDefined()
      expect(addressType!.isTopLevel).toBeFalsy()
      expect(addressType!.parentTypeId).toBe(orderType!.id)

      // 检查深层嵌套类型
      const payType = result.typeDefinitions.get(
        result.typeDefinitions
          .get(orderType!.fields!.find((f) => f.name === 'input').typeId)!
          .fields!.find((f) => f.name === 'pay').typeId,
      )
      expect(payType).toBeDefined()
      expect(payType!.isTopLevel).toBeFalsy()

      // 检查 PlaceOrderPage 类型
      const pageType = Array.from(result.typeDefinitions.values()).find(
        (type) => type.name === 'PlaceOrderPage',
      )
      expect(pageType).toBeDefined()
      expect(pageType!.fields!.length).toBe(1)

      const orderField = pageType!.fields!.find((f) => f.name === 'order')
      expect(orderField).toBeDefined()
      expect(orderField!.typeId).toBe(orderType!.id)

      // 检查类型依赖
      expect(result.typeDependencies.size).toBeGreaterThan(0)

      // Order 应该依赖 Money 类型
      const orderDeps = result.typeDependencies.get(orderType!.id)
      expect(orderDeps).toBeDefined()
      expect(orderDeps!.some((depId) => depId.includes('Money'))).toBe(true)

      parser.dispose()
    })
  })
})
