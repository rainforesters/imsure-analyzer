/**
 * 规则定义分析器测试
 */

import fs from 'fs/promises'
import os from 'os'
import path from 'path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

// 导入要测试的分析器
import { FieldPathParser, RuledefAnalyzer, RuledefAnalyzerFactory } from '../../src/core/ruledef'
import { AstParser } from '../../src/parser/ast-parser'
import type { AnalysisContext } from '../../src/types'

describe('规则定义分析器', () => {
  let tempDir: string
  let testFiles: Record<string, string>
  let astParser: AstParser
  let mockContext: AnalysisContext

  beforeEach(async () => {
    // 创建临时目录
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ruledef-test-'))

    // 创建测试文件（包含 typedef 和 ruledef）
    testFiles = {
      'common-types.ts': `
// 基础类型定义
export const Money = typedef({
  '@type': float64,
});

export const Address = typedef({
  id: string,
  street: string,
  city: string,
});

export const User = typedef({
  id: string,
  name: string,
  email: string,
  address: Address,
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
  discount: Money,
  shipping: typedef({
    address: Address,
    cost: Money,
  }),
});

// 规则定义
ruledef(
  Order,
  'calcTotal',
  {
    items: true,
    discount: true,
  },
  (me) => {
    let subtotal = 0;
    for (const item of me.items) {
      subtotal += item.price * item.quantity;
    }
    me.total = subtotal - me.discount;
  }
);

ruledef(
  Order,
  'updateShipping',
  {
    shipping: {
      address: {
        id: true,
        street: true,
      },
    },
  },
  async (order) => {
    order.shipping.cost = await Api.calculateShipping({
      addressId: order.shipping.address.id,
      street: order.shipping.address.street,
    });
  }
);
`,
      'complex-rules.ts': `
import { User, Address } from './common-types';
import { Order } from './order';

const ComplexType = typedef({
  user: User,
  order: Order,
  settings: typedef({
    notifications: bool,
    theme: string,
  }),
});

// 复杂规则定义
ruledef(
  ComplexType,
  'syncData',
  {
    '@or': true,
    user: {
      name: { '@diff': true },
      email: true,
    },
    order: {
      total: true,
      shipping: {
        cost: true,
      },
    },
  },
  (data) => {
    data.settings.notifications = true;
    data.order.discount = data.order.total * 0.1;
    
    // 方法调用赋值
    data.user.name = data.user.name.trim();
    
    // 链式调用
    const result = SomeService.process(data).getResult();
    data.order.id = result.id;
  }
);

// 简单规则
ruledef(
  ComplexType,
  'simpleRule',
  {
    settings: {
      theme: true,
    },
  },
  ({ settings }) => {
    settings.theme = 'dark';
  }
);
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

    // 创建模拟上下文（包含类型信息）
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

    // // 模拟类型注册表（简化）
    // const moneyTypeId = IdGenerator.generateExternalTypeId(
    //   './common-types',
    //   'Money'
    // )
    // const addressTypeId = IdGenerator.generateExternalTypeId(
    //   './common-types',
    //   'Address'
    // )
    // const userTypeId = IdGenerator.generateExternalTypeId(
    //   './common-types',
    //   'User'
    // )
    // const orderTypeId = IdGenerator.generateExternalTypeId('./order', 'Order')
    // const complexTypeId = IdGenerator.generateExternalTypeId(
    //   './complex-rules',
    //   'ComplexType'
    // )

    // mockContext.typeRegistry.set(moneyTypeId, {
    //   id: moneyTypeId,
    //   name: 'Money',
    //   source: 'external',
    //   externalInfo: {
    //     module: './common-types',
    //     originalName: 'Money',
    //   },
    // })

    // mockContext.typeRegistry.set(addressTypeId, {
    //   id: addressTypeId,
    //   name: 'Address',
    //   source: 'external',
    //   externalInfo: {
    //     module: './common-types',
    //     originalName: 'Address',
    //   },
    // })

    // mockContext.typeRegistry.set(userTypeId, {
    //   id: userTypeId,
    //   name: 'User',
    //   source: 'external',
    //   externalInfo: {
    //     module: './common-types',
    //     originalName: 'User',
    //   },
    // })

    // mockContext.typeRegistry.set(orderTypeId, {
    //   id: orderTypeId,
    //   name: 'Order',
    //   source: 'external',
    //   externalInfo: {
    //     module: './order',
    //     originalName: 'Order',
    //   },
    // })

    // mockContext.typeRegistry.set(complexTypeId, {
    //   id: complexTypeId,
    //   name: 'ComplexType',
    //   source: 'external',
    //   externalInfo: {
    //     module: './complex-rules',
    //     originalName: 'ComplexType',
    //   },
    // })
  })

  afterEach(async () => {
    // 清理临时目录和资源
    await fs.rm(tempDir, { recursive: true, force: true })
    astParser.dispose()
  })

  describe('FieldPathParser', () => {
    it('应该正确解析字段路径', () => {
      const targetTypeId = 'Order'
      const fullPath = 'shipping.address.street'

      const nodes = FieldPathParser.parse(fullPath, targetTypeId)

      expect(nodes).toHaveLength(3)
      expect(nodes[0].name).toBe('shipping')
      expect(nodes[0].typeId).toBe('Order.shipping')
      expect(nodes[1].name).toBe('address')
      expect(nodes[1].typeId).toBe('Order.shipping.address')
      expect(nodes[2].name).toBe('street')
      expect(nodes[2].typeId).toBe(targetTypeId)
    })

    it('应该处理空路径', () => {
      const nodes = FieldPathParser.parse('', 'Order')
      expect(nodes).toHaveLength(0)
    })

    it('应该处理单级路径', () => {
      const nodes = FieldPathParser.parse('total', 'Order')

      expect(nodes).toHaveLength(1)
      expect(nodes[0].name).toBe('total')
      expect(nodes[0].typeId).toBe('Order')
    })

    it('应该正确构建字段路径', () => {
      const nodes = [
        { name: 'shipping', typeId: 'Order.shipping' },
        { name: 'address', typeId: 'Order.shipping.address' },
        { name: 'street', typeId: 'Order' },
      ]

      const fullPath = FieldPathParser.build(nodes)
      expect(fullPath).toBe('shipping.address.street')
    })

    it('应该正确获取父路径', () => {
      expect(FieldPathParser.getParentPath('shipping.address.street')).toBe('shipping.address')
      expect(FieldPathParser.getParentPath('total')).toBe('')
      expect(FieldPathParser.getParentPath('')).toBe('')
    })

    it('应该正确获取字段名称', () => {
      expect(FieldPathParser.getFieldName('shipping.address.street')).toBe('street')
      expect(FieldPathParser.getFieldName('total')).toBe('total')
      expect(FieldPathParser.getFieldName('')).toBe('')
    })
  })

  describe('RuledefAnalyzer', () => {
    let analyzer: RuledefAnalyzer

    beforeEach(() => {
      analyzer = new RuledefAnalyzer(astParser, mockContext)
    })

    it('应该分析所有文件中的规则定义', async () => {
      const result = await analyzer.analyzeAll()

      expect(result.ruleDefinitions.size).toBeGreaterThan(0)
      expect(result.fieldDependencies.length).toBeGreaterThan(0)
      expect(result.typeToRules.size).toBeGreaterThan(0)
      expect(result.fileToRules.size).toBeGreaterThan(0)
      expect(result.errors).toHaveLength(0)
    })

    it('应该正确提取规则定义', async () => {
      const result = await analyzer.analyzeAll()

      // 检查 calcTotal 规则
      const calcTotalRule = Array.from(result.ruleDefinitions.values()).find(
        (rule) => rule.name === 'calcTotal',
      )

      expect(calcTotalRule).toBeDefined()
      expect(calcTotalRule!.targetTypeName).toBe('Order')
      expect(calcTotalRule!.observedFieldTree).toBeDefined()
      expect(calcTotalRule!.assignedFields).toBeDefined()
      expect(calcTotalRule!.assignedFields.length).toBeGreaterThan(0)
    })

    it('应该正确解析观察字段树', async () => {
      const result = await analyzer.analyzeAll()

      const updateShippingRule = Array.from(result.ruleDefinitions.values()).find(
        (rule) => rule.name === 'updateShipping',
      )

      expect(updateShippingRule).toBeDefined()
      expect(updateShippingRule!.observedFieldTree.children).toBeDefined()

      // 检查观察字段结构
      const shippingNode = updateShippingRule!.observedFieldTree.children?.find(
        (child) => child.name === 'shipping',
      )
      expect(shippingNode).toBeDefined()

      const addressNode = shippingNode!.children?.find((child) => child.name === 'address')
      expect(addressNode).toBeDefined()
      expect(addressNode!.children?.length).toBe(2) // id 和 street
    })

    it('应该正确分析赋值逻辑', async () => {
      const result = await analyzer.analyzeAll()

      const calcTotalRule = Array.from(result.ruleDefinitions.values()).find(
        (rule) => rule.name === 'calcTotal',
      )

      expect(calcTotalRule).toBeDefined()
      expect(calcTotalRule!.assignedFields.length).toBe(1)
      expect(calcTotalRule!.assignedFields[0].fullPath).toBe('total')
      expect(calcTotalRule!.assignedFields[0].assignmentType).toBe('direct')
    })

    it('应该正确识别异步调用', async () => {
      const result = await analyzer.analyzeAll()

      const updateShippingRule = Array.from(result.ruleDefinitions.values()).find(
        (rule) => rule.name === 'updateShipping',
      )

      expect(updateShippingRule).toBeDefined()

      const asyncAssignment = updateShippingRule!.assignedFields.find(
        (field) => field.assignmentType === 'asyncCall',
      )
      expect(asyncAssignment).toBeDefined()
      expect(asyncAssignment!.fullPath).toBe('shipping.cost')
    })

    it('应该正确识别方法调用', async () => {
      const result = await analyzer.analyzeAll()

      const syncDataRule = Array.from(result.ruleDefinitions.values()).find(
        (rule) => rule.name === 'syncData',
      )

      expect(syncDataRule).toBeDefined()

      const methodCallAssignment = syncDataRule!.assignedFields.find(
        (field) => field.assignmentType === 'methodCall',
      )
      expect(methodCallAssignment).toBeDefined()
      expect(methodCallAssignment!.fullPath).toBe('user.name')
    })

    it('应该正确解析元符号', async () => {
      const result = await analyzer.analyzeAll()

      const syncDataRule = Array.from(result.ruleDefinitions.values()).find(
        (rule) => rule.name === 'syncData',
      )

      expect(syncDataRule).toBeDefined()

      // 检查根节点是否有 @or 元符号
      expect(syncDataRule!.observedFieldTree.metaSymbols).toBeDefined()
      const orMetaSymbol = syncDataRule!.observedFieldTree.metaSymbols?.find(
        (s) => s.name === '@or',
      )
      expect(orMetaSymbol).toBeDefined()

      // 检查嵌套节点是否有 @diff 元符号
      const nameNode = syncDataRule!.observedFieldTree.children
        ?.find((c) => c.name === 'user')
        ?.children?.find((c) => c.name === 'name')

      expect(nameNode).toBeDefined()
      expect(nameNode!.metaSymbols).toBeDefined()
      const diffMetaSymbol = nameNode!.metaSymbols?.find((s) => s.name === '@diff')
      expect(diffMetaSymbol).toBeDefined()
    })

    it('应该正确提取字段依赖', async () => {
      const result = await analyzer.analyzeAll()

      expect(result.fieldDependencies.length).toBeGreaterThan(0)

      // 检查 calcTotal 规则的依赖
      const calcTotalDeps = result.fieldDependencies.filter((dep) => dep.ruleName === 'calcTotal')

      expect(calcTotalDeps.length).toBe(2) // items 和 discount 都影响 total

      // 每个依赖都应该有正确的结构
      for (const dep of calcTotalDeps) {
        expect(dep.observedField).toBeDefined()
        expect(dep.affectedField).toBe('total')
        expect(dep.ruleId).toBeDefined()
        expect(dep.ruleName).toBe('calcTotal')
        expect(dep.targetTypeId).toBeDefined()
        expect(dep.targetTypeName).toBe('Order')
      }
    })

    it('应该正确映射类型到规则', async () => {
      const result = await analyzer.analyzeAll()

      // 检查 Order 类型有多少规则
      const orderRules = Array.from(result.typeToRules.entries()).find(([key]) =>
        /order\.ts:\d+:\d+:Order/.test(key),
      )?.[1]

      expect(orderRules).toBeDefined()
      expect(orderRules!.length).toBe(2) // calcTotal 和 updateShipping

      // 检查规则ID是否正确
      const calcTotalRule = Array.from(result.ruleDefinitions.values()).find(
        (rule) => rule.name === 'calcTotal',
      )
      expect(calcTotalRule).toBeDefined()
      expect(orderRules!.includes(calcTotalRule!.id)).toBe(true)
    })

    it('应该正确映射文件到规则', async () => {
      const result = await analyzer.analyzeAll()

      // 检查 order.ts 文件有多少规则
      const orderFilePath = path.join(tempDir, 'order.ts')
      const orderFileRules = result.fileToRules.get(orderFilePath)

      expect(orderFileRules).toBeDefined()
      expect(orderFileRules!.length).toBe(2) // calcTotal 和 updateShipping

      // 检查 complex-rules.ts 文件有多少规则
      const complexFilePath = path.join(tempDir, 'complex-rules.ts')
      const complexFileRules = result.fileToRules.get(complexFilePath)

      expect(complexFileRules).toBeDefined()
      expect(complexFileRules!.length).toBe(2) // syncData 和 simpleRule
    })
  })

  describe('边界情况测试', () => {
    it('应该处理参数不足的 ruledef 调用', async () => {
      const invalidFilePath = path.join(tempDir, 'invalid-ruledef.ts')
      await fs.writeFile(invalidFilePath, 'ruledef(Order, "test");', 'utf-8')

      const parser = new AstParser({ verbose: false })
      await parser.initialize(invalidFilePath)
      await parser.parseAll()

      const context: AnalysisContext = {
        ...mockContext,
        projectRoot: tempDir,
      }

      const analyzer = new RuledefAnalyzer(parser, context)
      const result = await analyzer.analyzeAll()

      expect(result.errors.length).toBeGreaterThan(0)
      expect(result.ruleDefinitions.size).toBe(0)

      parser.dispose()
    })

    it('应该处理非对象字面量的观察字段', async () => {
      const invalidFilePath = path.join(tempDir, 'invalid-observed.ts')
      await fs.writeFile(
        invalidFilePath,
        `
const Order = typedef({ total: Money });
ruledef(Order, "test", "not an object", () => {});
`,
        'utf-8',
      )

      const parser = new AstParser({ verbose: false })
      await parser.initialize(invalidFilePath)
      await parser.parseAll()

      const context: AnalysisContext = {
        ...mockContext,
        projectRoot: tempDir,
      }

      const analyzer = new RuledefAnalyzer(parser, context)
      const result = await analyzer.analyzeAll()

      expect(result.errors.length).toBeGreaterThan(0)

      parser.dispose()
    })

    it('应该处理找不到目标类型的情况', async () => {
      const invalidFilePath = path.join(tempDir, 'unknown-type.ts')
      await fs.writeFile(
        invalidFilePath,
        `
ruledef(UnknownType, "test", {}, () => {});
`,
        'utf-8',
      )

      const parser = new AstParser({ verbose: false })
      await parser.initialize(invalidFilePath)
      await parser.parseAll()

      const context: AnalysisContext = {
        ...mockContext,
        projectRoot: tempDir,
      }

      const analyzer = new RuledefAnalyzer(parser, context)
      const result = await analyzer.analyzeAll()

      expect(result.errors.length).toBeGreaterThan(0)

      parser.dispose()
    })

    it('应该处理深度嵌套的观察字段', async () => {
      // 创建深度嵌套的观察字段
      let nestedContent = 'const DeepType = typedef({ value: string });\n'
      nestedContent += 'ruledef(DeepType, "deepRule", {\n'
      for (let i = 1; i <= 15; i++) {
        nestedContent += `level${i}: {\n`
      }
      nestedContent += 'value: true'
      for (let i = 1; i <= 15; i++) {
        nestedContent += '}'
      }
      nestedContent += '\n}, () => {});'

      const nestedFilePath = path.join(tempDir, 'deeply-nested.ts')
      await fs.writeFile(nestedFilePath, nestedContent, 'utf-8')

      const parser = new AstParser({ verbose: false })
      await parser.initialize(nestedFilePath)
      await parser.parseAll()

      const context: AnalysisContext = {
        ...mockContext,
        projectRoot: tempDir,
      }

      const analyzer = new RuledefAnalyzer(parser, context)
      const result = await analyzer.analyzeAll()

      // 没有限制嵌套深度的错误
      expect(result.errors.length).toBe(0)
      expect(result.ruleDefinitions.size).toBe(1)

      parser.dispose()
    })

    it('应该处理非函数回调', async () => {
      const invalidFilePath = path.join(tempDir, 'invalid-callback.ts')
      await fs.writeFile(
        invalidFilePath,
        `
const Order = typedef({ total: Money });
ruledef(Order, "test", {}, "not a function");
`,
        'utf-8',
      )

      const parser = new AstParser({ verbose: false })
      await parser.initialize(invalidFilePath)
      await parser.parseAll()

      const context: AnalysisContext = {
        ...mockContext,
        projectRoot: tempDir,
      }

      const analyzer = new RuledefAnalyzer(parser, context)
      const result = await analyzer.analyzeAll()

      expect(result.errors.length).toBeGreaterThan(0)

      parser.dispose()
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

      // 创建新的解析器和分析器
      const parser = new AstParser({ verbose: false })
      await parser.initialize(Object.keys(exampleFiles).map((name) => path.join(tempDir, name)))
      await parser.parseAll()

      const context: AnalysisContext = {
        ...mockContext,
        projectRoot: tempDir,
      }

      // // 模拟示例代码中的类型
      // const moneyTypeId = IdGenerator.generateExternalTypeId(
      //   './common-types',
      //   'Money'
      // )
      // const orderTypeId = IdGenerator.generateExternalTypeId(
      //   './PlaceOrderPage',
      //   'Order'
      // )
      // const pageTypeId = IdGenerator.generateExternalTypeId(
      //   './PlaceOrderPage',
      //   'PlaceOrderPage'
      // )

      // context.typeRegistry.set(moneyTypeId, {
      //   id: moneyTypeId,
      //   name: 'Money',
      //   source: 'external',
      //   externalInfo: {
      //     module: './common-types',
      //     originalName: 'Money',
      //   },
      // })

      // context.typeRegistry.set(orderTypeId, {
      //   id: orderTypeId,
      //   name: 'Order',
      //   source: 'external',
      //   externalInfo: {
      //     module: './PlaceOrderPage',
      //     originalName: 'Order',
      //   },
      // })

      // context.typeRegistry.set(pageTypeId, {
      //   id: pageTypeId,
      //   name: 'PlaceOrderPage',
      //   source: 'external',
      //   externalInfo: {
      //     module: './PlaceOrderPage',
      //     originalName: 'PlaceOrderPage',
      //   },
      // })

      const analyzer = new RuledefAnalyzer(parser, context)
      const result = await analyzer.analyzeAll()

      // 验证分析结果
      expect(result.errors).toHaveLength(0)
      expect(result.ruleDefinitions.size).toBe(3)

      // 检查 total 规则
      const totalRule = Array.from(result.ruleDefinitions.values()).find(
        (rule) => rule.name === 'total',
      )
      expect(totalRule).toBeDefined()
      expect(totalRule!.targetTypeName).toBe('Order')
      expect(totalRule!.observedFieldTree.metaSymbols).toBeDefined()
      expect(totalRule!.observedFieldTree.metaSymbols!.some((s) => s.name === '@or')).toBe(true)
      expect(totalRule!.assignedFields.length).toBe(1)
      expect(totalRule!.assignedFields[0].fullPath).toBe('total')

      // 检查 calcFreight 规则
      const calcFreightRule = Array.from(result.ruleDefinitions.values()).find(
        (rule) => rule.name === 'calcFreight',
      )
      expect(calcFreightRule).toBeDefined()
      expect(calcFreightRule!.targetTypeName).toBe('PlaceOrderPage')

      // 检查观察字段树
      const orderNode = calcFreightRule!.observedFieldTree.children?.find(
        (child) => child.name === 'order',
      )
      expect(orderNode).toBeDefined()
      expect(orderNode!.metaSymbols).toBeDefined()
      expect(orderNode!.metaSymbols!.some((s) => s.name === '@or')).toBe(true)

      // 检查嵌套观察字段
      const addressNode = orderNode!.children?.find((child) => child.name === 'address')
      expect(addressNode).toBeDefined()
      expect(addressNode!.children?.find((c) => c.name === 'id')).toBeDefined()

      const expressNode = orderNode!.children?.find((child) => child.name === 'express')
      expect(expressNode).toBeDefined()
      const codeNode = expressNode!.children?.find((c) => c.name === 'code')
      expect(codeNode).toBeDefined()
      expect(codeNode!.metaSymbols).toBeDefined()
      expect(codeNode!.metaSymbols!.some((s) => s.name === '@diff')).toBe(true)

      // 检查异步赋值
      expect(calcFreightRule!.assignedFields.length).toBe(1)
      expect(calcFreightRule!.assignedFields[0].fullPath).toBe('order.freight')
      expect(calcFreightRule!.assignedFields[0].assignmentType).toBe('asyncCall')

      // 检查 calcTotal 规则
      const calcTotalRule = Array.from(result.ruleDefinitions.values()).find(
        (rule) => rule.name === 'calcTotal',
      )
      expect(calcTotalRule).toBeDefined()
      expect(calcTotalRule!.assignedFields.length).toBe(1)
      expect(calcTotalRule!.assignedFields[0].fullPath).toBe('order.total')
      expect(calcTotalRule!.assignedFields[0].assignmentType).toBe('direct')

      // 检查字段依赖
      expect(result.fieldDependencies.length).toBeGreaterThan(0)

      // 检查类型到规则的映射
      expect(result.typeToRules.size).toBe(2) // Order 和 PlaceOrderPage

      // 检查文件到规则的映射
      const pageFilePath = path.join(tempDir, 'PlaceOrderPage.ts')
      const pageRules = result.fileToRules.get(pageFilePath)
      expect(pageRules).toBeDefined()
      expect(pageRules!.length).toBe(3)

      parser.dispose()
    })
  })

  // 测试用例文件：ruledef-test-cases.ts
  describe('示例代码分析测试', () => {
    let astParser: AstParser
    let mockContext: AnalysisContext
    beforeEach(async () => {
      // 创建示例代码文件
      const exampleCode = `
import { Order } from './order'

// 测试用例1：基本赋值
ruledef(Order, 'testRule1', {
  items: { price: true, quantity: true },
  total: true,
  discount: true
}, (self) => {
  // 直接赋值
  self.total = 100;  // ✓ 分析出：total

  // 属性访问赋值
  self.discount = 0.1;  // ✓ 分析出：discount

  // 嵌套属性赋值
  self.items[0].price = 50;  // ✗ 数组，暂不分析
  self.items[0].quantity = 2;  // ✗ 数组，暂不分析

  // 复合赋值
  self.total += 10;  // ✓ 分析出：total
  self.total *= 1.1;  // ✓ 分析出：total
});

// 测试用例2：async 函数中的 await 赋值
ruledef(Order, 'testRule2', {
  productList: true,
  freight: true,
  details: { price: true }
}, async (self) => {
  // await 直接调用
  self.freight = await Api.calcFreight();  // ✓ 分析出：freight，类型：asyncCall

  // await 表达式在属性访问中
  self.productList = (await getProducts()).list;  // ✓ 分析出：productList，类型：asyncCall

  // 嵌套 await
  self.details.price = await fetchPrice(await getItemId());  // ✓ 分析出：details.price，类型：asyncCall
});

// 测试用例3：函数调用中的赋值
ruledef(Order, 'testRule3', {
  quantity: true,
  price: true,
  total: true
}, (self) => {
  // 方法调用赋值
  self.total = calculateTotal();  // ✓ 分析出：total，类型：methodCall

  // 立即执行函数中的赋值
  (() => {
    self.quantity = getQuantity();  // ✓ 分析出：quantity，类型：methodCall
  })();

  // 函数参数中的赋值
  deferrun(() => self.price = fetchPrice());  // ✓ 分析出：price，类型：methodCall

  // 箭头函数直接返回赋值
  const updater = () => (self.total = recalc());  // ✓ 分析出：total，类型：methodCall
});

// 测试用例4：嵌套多层函数
ruledef(Order, 'testRule4', {
  a: true,
  b: { c: true, d: true },
  e: { f: { g: true } }
}, (self) => {
  // 一层嵌套
  setTimeout(() => {
    self.a = 1;  // ✓ 分析出：a，类型：direct

    // 二层嵌套
    fetchData().then(() => {
      self.b.c = 2;  // ✓ 分析出：b.c，类型：direct

      // 三层嵌套 + async
      asyncProcess(async () => {
        self.b.d = await getD();  // ✓ 分析出：b.d，类型：asyncCall

        // 立即执行函数
        (function () {
          self.e.f.g = 3;  // ✓ 分析出：e.f.g，类型：direct
        })();
      });
    });
  });
});

// 测试用例5：解构参数
ruledef(Order, 'testRule5', {
  total: true,
  items: { price: true },
  shipping: { cost: true }
}, ({ total, items, shipping }) => {
  // 解构参数的直接属性赋值
  total = 100;  // ✗ 不分析（直接赋值解构变量）
  items.price = 50;  // ✓ 分析出：items.price

  // 解构参数的嵌套属性赋值
  shipping.cost = 20;  // ✓ 分析出：shipping.cost

  // 嵌套函数中使用解构参数
  setTimeout(() => {
    total += 10;  // ✗ 不分析（直接赋值解构变量）
    items.price *= 1.1;  // ✓ 分析出：items.price
  });
});

// 测试用例6：变量解构
ruledef(Order, 'testRule6', {
  order: { total: true, items: true },
  user: { name: true, balance: true }
}, (self) => {
  // 从 self 解构
  const { order, user } = self;

  order.total = 100;  // ✓ 分析出：order.total
  user.name = 'John';  // ✓ 分析出：user.name

  // 从解构变量再次解构
  const { items, address } = order;
  let { balance } = user;

  items.push({});  // ✗ 数组，暂不分析
  balance = 1000;  // ✗ 不分析（直接赋值解构变量）

  // 解构变量的属性赋值
  items[0].price = 50;  // ✗ 数组，暂不分析

  address.id = 1; // ✓ 分析出：order.address.id

  // 嵌套函数中使用解构变量
  updateBalance(async () => {
    user.balance = await fetchBalance();  // ✓ 分析出：user.balance，类型：asyncCall
  });
});

// 测试用例7：混合所有情况
ruledef(Order, 'testRule7', {
  order: {
    id: true,
    amount: true,
    items: {
      name: true,
      price: true,
      quantity: true
    }
  },
  user: {
    info: { name: true, email: true },
    settings: { notifications: true }
  }
}, async ({ order, user }) => {
  // 解构参数的基本赋值
  order.id = await generateId();  // ✓ 分析出：order.id，类型：asyncCall
  order.amount = calculateAmount();  // ✓ 分析出：order.amount，类型：methodCall

  // 解构参数的嵌套赋值
  order.items[0].name = 'Product A';  // ✗ 数组，暂不分析
  order.items[0].price = 99.99;  // ✗ 数组，暂不分析
  order.items[0].quantity += 1;  // ✗ 数组，暂不分析

  // 从解构参数再次解构
  const { info, settings } = user;
  const { items } = order;

  info.name = 'Alice';  // ✓ 分析出：user.info.name
  info.email = 'alice@example.com';  // ✓ 分析出：user.info.email
  settings.notifications = true;  // ✓ 分析出：user.settings.notifications

  // 多层嵌套函数
  initialize(async () => {
    // 闭包中使用解构变量
    items[1] = {
      name: 'Product B',
      price: await fetchPrice('B')
    }; // ✗ 数组，暂不分析

    // 立即执行函数
    (() => {
      info.email = (await fetchUser()).email;  // ✓ 分析出：user.info.email，类型：asyncCall
    })();

    // 定时器中的赋值
    setTimeout(async () => {
      settings.notifications = await checkNotifications();  // ✓ 分析出：user.settings.notifications，类型：asyncCall

      // 再嵌套一层
      process(() => {
        order.amount = recalcAmount(order.items);  // ✓ 分析出：order.amount，类型：methodCall
      });
    }, 1000);
  });

  // 直接对解构变量的赋值（应该排除）
  order = {};  // ✗ 不分析
  user = {};  // ✗ 不分析
  info = {};  // ✗ 不分析
  items = [];  // ✗ 不分析
});

// 测试用例8：边界情况
ruledef(Order, 'testRule8', {
  value: true,
  nested: { deep: { field: true } },
  computed: true
}, (obj) => {
  // 参数名不是 self
  obj.value = 1;  // ✓ 分析出：value

  // 非常深的属性访问
  obj.nested.deep.field = 'test';  // ✓ 分析出：nested.deep.field

  // 在条件语句中的赋值
  if (condition) {
    obj.value = 2;  // ✓ 分析出：value
  }

  // 在循环中的赋值
  for (let i = 0; i < 3; i++) {
    obj.computed = i * 10;  // ✓ 分析出：computed
  }

  // try-catch 中的赋值
  try {
    obj.value = riskyOperation();  // ✓ 分析出：value，类型：methodCall
  } catch (e) {
    obj.value = defaultValue;  // ✓ 分析出：value
  }

  // 赋值给其他变量，也要继续分析
  const other = obj;
  other.value = 3;  // ✓ 分析出：value
});

// 测试用例9：重命名解构
ruledef(Order, 'testRule9', {
  orderInfo: { total: true, subtotal: true },
  userData: { profile: true },
  config: { theme: true }
}, (self) => {
  // 基本重命名解构
  const { orderInfo: order, userData: user } = self;
  order.total = 100;  // ✓ 分析出：orderInfo.total
  user.profile = 'VIP';  // ✓ 分析出：userData.profile

  // 重命名解构 + 默认值
  const { config: settings = {} } = self;
  settings.theme = 'dark';  // ✓ 分析出：config.theme

  // 多层重命名解构
  const {
    orderInfo: { total: orderTotal, subtotal: orderSubtotal }
  } = self;
  orderTotal = 200;  // ✗ 不分析（直接赋值解构变量）
  orderSubtotal += 50;  // ✗ 不分析（直接赋值解构变量）

  // 混合重命名
  const {
    orderInfo: orderDetails,
    userData: { profile: userProfile }
  } = self;
  orderDetails.total = calculateTotal();  // ✓ 分析出：orderInfo.total，类型：methodCall
  userProfile = {};  // ✗ 不分析（直接赋值解构变量）
  userProfile.name = 'Admin';  // ✓ 分析出：userData.profile.name

  // 嵌套函数中的重命名解构使用
  setTimeout(() => {
    const { config: cfg } = self;
    cfg.theme = await getTheme();  // ✓ 分析出：config.theme，类型：asyncCall
  });
});

// 测试用例10：嵌套解构
ruledef(Order, 'testRule10', {
  order: {
    id: true,
    items: { list: true },
    customer: {
      info: { name: true, email: true },
      settings: { notifications: true }
    }
  },
  meta: { version: true }
}, (self) => {
  // 深层嵌套解构
  const {
    order: {
      id: orderId,
      customer: {
        info: customerInfo,
        settings: customerSettings
      }
    },
    meta
  } = self;

  orderId = '12345';  // ✗ 不分析（直接赋值解构变量）
  customerInfo.name = 'Bob';  // ✓ 分析出：order.customer.info.name
  customerSettings.notifications = false;  // ✓ 分析出：order.customer.settings.notifications
  meta.version = 2.0;  // ✓ 分析出：meta.version

  // 数组与嵌套解构混合
  const {
    order: {
      items: { list: itemList },
      customer: {
        info: { email: customerEmail }
      }
    }
  } = self;

  itemList.push({});  // ✗ 数组，暂不分析
  customerEmail = 'bob@example.com';  // ✗ 不分析（直接赋值解构变量）

  // 解构嵌套中的重命名
  const {
    order: {
      customer: {
        info: { name: customerName }
      }
    }
  } = self;

  customerName = 'Robert';  // ✗ 不分析（直接赋值解构变量）

  // 在async函数中使用嵌套解构
  fetchOrderDetails().then(async ({
    order: {
      items,
      customer
    }
  }) => {
    items.list = await fetchItems();  // ✗ 不分析，解构来源不是源于 ruledef 回调函数的第一个参数
    customer.info.email = getEmail();  // ✗ 不分析，解构来源不是源于 ruledef 回调函数的第一个参数
  });
});

// 测试用例11：复杂混合解构（解构参数 + 重命名 + 嵌套）
ruledef(Order, 'testRule11', {
  order: {
    summary: { total: true },
    details: { products: true },
    payment: { method: true, amount: true }
  },
  user: {
    personal: { name: true },
    account: { balance: true }
  }
}, ({
  order: orderData,
  user: {
    personal: userInfo,
    account: { balance: userBalance }
  }
}) => {
  // 解构参数中的重命名
  orderData.summary.total = calculateTotal();  // ✓ 分析出：order.summary.total，类型：methodCall

  // 解构参数中的嵌套重命名
  userInfo.name = 'Charlie';  // ✓ 分析出：user.personal.name

  // 注意：userBalance是解构出来的变量，不是路径
  userBalance = 1000;  // ✗ 不分析（直接赋值解构变量）

  // 从解构参数再次解构并重命名
  const {
    details: orderDetails,
    payment: { method: paymentMethod }
  } = orderData;

  orderDetails.products = await fetchProducts();  // ✓ 分析出：order.details.products，类型：asyncCall
  paymentMethod = 'credit_card';  // ✗ 不分析（直接赋值解构变量）

  // 多层嵌套函数中的复杂解构
  processOrder(async () => {
    const {
      order: {
        payment: paymentInfo
      }
    } = await getFullData();

    paymentInfo.amount = await calculateAmount();  // ✗ 不分析，解构来源不是源于 ruledef 回调函数的第一个参数
  });
});

// 测试用例12：解构与赋值混合的边缘情况
ruledef(Order, 'testRule12', {
  a: { b: { c: true } },
  x: { y: true },
  nested: { deep: { value: true } }
}, (self) => {
  // 部分解构，部分不解构
  const { a } = self;
  const x = self.x;

  a.b.c = 1;  // ✓ 分析出：a.b.c
  x.y = 2;  // ✓ 分析出：x.y

  // 解构后重赋值给其他变量
  let target = self;
  const { nested: n } = target;
  n.deep.value = 3;  // ✓ 分析出：nested.deep.value

  // 链式解构
  const { a: { b: bObj } } = self;
  const { c: cValue } = bObj;
  cValue = 4;  // ✗ 不分析（直接赋值解构变量）

  // 解构与重新指向
  let objRef = self;
  const { x: xData } = objRef;
  objRef = otherObj;  // 重新指向
  xData.y = 5;  // ✓ 分析出：x.y（因为xData是原始self.x的引用）

  // 在条件中解构
  if (someCondition) {
    const { a: aData } = self;
    aData.b.c = 6;  // ✓ 分析出：a.b.c
  }

  // 循环中解构
  for (let i = 0; i < 3; i++) {
    const { nested: nest } = self;
    nest.deep.value = i;  // ✓ 分析出：nested.deep.value
  }
});

// 测试用例13：解构与动态属性访问
ruledef(Order, 'testRule13', {
  dynamic: { field1: true, field2: true },
  container: { items: true }
}, (self) => {
  // 解构与动态属性结合
  const { dynamic: dyn } = self;
  const fieldName = 'field1';
  let fieldName2 = 'field2';

  dyn[fieldName] = 'value1';  // ✗ 不分析，动态属性
  dyn[fieldName2] = 'value2';  // ✗ 不分析，动态属性
  dyn['field3'] = 'value3';  // ✓ 分析出：dynamic.field3
  dyn.field4 = 'value4';  // ✓ 分析出：dynamic.field4

  // 多层解构与动态访问
  const { container: { items: itemList } } = self;
  const index = 0;

  itemList[index] = {};  // ✗ 数组，暂不分析

  // 解构变量作为中间变量
  const tmp = self;
  const { container } = tmp;
  const { items } = container;
  items.push({});  // ✗ 数组，暂不分析
});
`

      const testFilePath = path.join(tempDir, 'ruledef-test-cases.ts')
      await fs.writeFile(testFilePath, exampleCode, 'utf-8')

      // 创建类型定义文件
      const typedefFile = `
const Order = typedef({
  // 测试用例1
  items: typedef({
    price: number,
    quantity: number,
  // })[],
  }),
  total: number,
  discount: number,
  
  // 测试用例2
  // productList: any[],
  productList: any,
  freight: number,
  details: typedef({
    price: number,
  }),
  
  // 测试用例3
  quantity: number,
  price: number,
  
  // 测试用例4
  a: number,
  b: typedef({
    c: number,
    d: number,
  }),
  e: typedef({
    f: typedef({
      g: number,
    }),
  }),
  
  // 测试用例5
  shipping: typedef({
    cost: number,
  }),
  
  // 测试用例6
  order: typedef({
    total: number,
    // items: any[],
    items: any,
    address: typedef({
      id: number,
    }),
  }),
  user: typedef({
    name: string,
    balance: number,
  }),
  
  // 测试用例7
  user: typedef({
    info: typedef({
      name: string,
      email: string,
    }),
    settings: typedef({
      notifications: boolean,
    }),
  }),
  
  // 测试用例8
  value: any,
  nested: typedef({
    deep: typedef({
      field: any,
    }),
  }),
  computed: any,
  
  // 测试用例9
  orderInfo: typedef({
    total: number,
    subtotal: number,
  }),
  userData: typedef({
    profile: string,
  }),
  config: typedef({
    theme: string,
  }),
  
  // 测试用例10
  order: typedef({
    id: string,
    items: typedef({
      // list: any[],
      list: any,
    }),
    customer: typedef({
      info: typedef({
        name: string,
        email: string,
      }),
      settings: typedef({
        notifications: boolean,
      }),
    }),
  }),
  meta: typedef({
    version: number,
  }),
  
  // 测试用例11
  order: typedef({
    summary: typedef({
      total: number,
    }),
    details: typedef({
      // products: any[],
      products: any,
    }),
    payment: typedef({
      method: string,
      amount: number,
    }),
  }),
  user: typedef({
    personal: typedef({
      name: string,
    }),
    account: typedef({
      balance: number,
    }),
  }),
  
  // 测试用例12
  a: typedef({
    b: typedef({
      c: number,
    }),
  }),
  x: typedef({
    y: number,
  }),
  nested: typedef({
    deep: typedef({
      value: number,
    }),
  }),
  
  // 测试用例13
  dynamic: typedef({
    field1: string,
    field2: string,
  }),
  container: typedef({
    // items: any[],
    items: any,
  }),
});

const Api = typedef({
  calcFreight: () => Promise<number>,
});

const SomeService = typedef({
  process: (data: any) => any,
});
`

      const typedefFilePath = path.join(tempDir, 'test-types.ts')
      await fs.writeFile(typedefFilePath, typedefFile, 'utf-8')

      // 创建新的解析器和分析器
      astParser = new AstParser({ verbose: false })
      await astParser.initialize([
        path.join(tempDir, 'test-types.ts'),
        path.join(tempDir, 'ruledef-test-cases.ts'),
      ])
      await astParser.parseAll()

      // 更新上下文
      // 创建模拟上下文（包含类型信息）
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
      mockContext.projectRoot = tempDir
      mockContext.typeRegistry.set('Order', {
        id: 'Order',
        name: 'Order',
        source: 'local',
      })
    })

    it('应该正确分析示例代码中的所有规则', async () => {
      const analyzer = new RuledefAnalyzer(astParser, mockContext)
      const result = await analyzer.analyzeAll()

      // 验证基本分析结果
      expect(result.errors).toHaveLength(0)
      expect(result.ruleDefinitions.size).toBe(13)

      // 测试用例1：基本赋值
      const rule1 = Array.from(result.ruleDefinitions.values()).find(
        (rule) => rule.name === 'testRule1',
      )
      expect(rule1).toBeDefined()
      expect(rule1!.assignedFields.length).toBe(4) // total(3次) + discount(1次)
      expect(
        rule1!.assignedFields.every(
          (f) => f.fullPath.includes('total') || f.fullPath.includes('discount'),
        ),
      ).toBe(true)

      // 测试用例2：async函数中的await赋值
      const rule2 = Array.from(result.ruleDefinitions.values()).find(
        (rule) => rule.name === 'testRule2',
      )
      expect(rule2).toBeDefined()
      expect(rule2!.assignedFields.length).toBe(3) // freight, productList, details.price
      expect(rule2!.assignedFields.every((f) => f.assignmentType === 'asyncCall')).toBe(true)

      // 测试用例3：函数调用中的赋值
      const rule3 = Array.from(result.ruleDefinitions.values()).find(
        (rule) => rule.name === 'testRule3',
      )
      expect(rule3).toBeDefined()
      expect(rule3!.assignedFields.length).toBe(4) // total, quantity, price, total(第二次)
      expect(rule3!.assignedFields.every((f) => f.assignmentType === 'methodCall')).toBe(true)

      // 测试用例5：解构参数
      const rule5 = Array.from(result.ruleDefinitions.values()).find(
        (rule) => rule.name === 'testRule5',
      )
      expect(rule5).toBeDefined()
      // 应该只分析 items.price 和 shipping.cost，不分析直接赋值给解构变量的情况
      expect(rule5!.assignedFields.length).toBe(3) // items.price(2次) + shipping.cost(1次)

      // 测试用例6：变量解构
      const rule6 = Array.from(result.ruleDefinitions.values()).find(
        (rule) => rule.name === 'testRule6',
      )
      expect(rule6).toBeDefined()
      // 应该分析 order.total, user.name, order.address.id, user.balance
      expect(rule6!.assignedFields.length).toBe(4)

      // 测试用例7：混合所有情况
      const rule7 = Array.from(result.ruleDefinitions.values()).find(
        (rule) => rule.name === 'testRule7',
      )
      expect(rule7).toBeDefined()
      // 验证异步调用和方法调用都被正确识别
      const asyncAssignments = rule7!.assignedFields.filter((f) => f.assignmentType === 'asyncCall')
      const methodAssignments = rule7!.assignedFields.filter(
        (f) => f.assignmentType === 'methodCall',
      )
      expect(asyncAssignments.length).toBeGreaterThan(0)
      expect(methodAssignments.length).toBeGreaterThan(0)

      // 测试用例8：边界情况
      const rule8 = Array.from(result.ruleDefinitions.values()).find(
        (rule) => rule.name === 'testRule8',
      )
      expect(rule8).toBeDefined()
      // 验证各种边界情况都被分析
      expect(rule8!.assignedFields.length).toBeGreaterThan(0)

      // 测试用例9：重命名解构
      const rule9 = Array.from(result.ruleDefinitions.values()).find(
        (rule) => rule.name === 'testRule9',
      )
      expect(rule9).toBeDefined()
      // 验证重命名解构后的属性访问
      const totalAssignments = rule9!.assignedFields.filter((f) =>
        f.fullPath.includes('orderInfo.total'),
      )
      expect(totalAssignments.length).toBeGreaterThan(0)

      // 测试用例10：嵌套解构
      const rule10 = Array.from(result.ruleDefinitions.values()).find(
        (rule) => rule.name === 'testRule10',
      )
      expect(rule10).toBeDefined()
      // 验证深层嵌套解构
      const deepAssignments = rule10!.assignedFields.filter(
        (f) =>
          f.fullPath.includes('order.customer.info.name') ||
          f.fullPath.includes('order.customer.settings.notifications'),
      )
      expect(deepAssignments.length).toBeGreaterThan(0)

      // 测试用例13：动态属性访问
      const rule13 = Array.from(result.ruleDefinitions.values()).find(
        (rule) => rule.name === 'testRule13',
      )
      expect(rule13).toBeDefined()
      // 只分析静态属性访问，不分析动态属性访问
      const staticPropertyAssignments = rule13!.assignedFields.filter(
        (f) => f.fullPath === 'dynamic.field3' || f.fullPath === 'dynamic.field4',
      )
      expect(staticPropertyAssignments.length).toBe(2)

      // 验证字段依赖关系
      expect(result.fieldDependencies.length).toBeGreaterThan(0)

      // 验证类型到规则的映射
      expect(result.typeToRules.size).toBeGreaterThan(0)
      const orderRules = Array.from(result.typeToRules.entries()).find(([key]) =>
        /order\.ts:\d+:\d+:Order/.test(key),
      )?.[1]
      expect(orderRules).toBeDefined()
      expect(orderRules!.length).toBe(13)

      // 验证文件到规则的映射
      const testFilePath = path.join(tempDir, 'ruledef-test-cases.ts')
      const testFileRules = result.fileToRules.get(testFilePath)
      expect(testFileRules).toBeDefined()
      expect(testFileRules!.length).toBe(13)
    })

    it('应该正确识别赋值类型', async () => {
      const analyzer = new RuledefAnalyzer(astParser, mockContext)
      const result = await analyzer.analyzeAll()

      // 检查异步调用
      const asyncRule = Array.from(result.ruleDefinitions.values()).find(
        (rule) => rule.name === 'testRule2',
      )
      expect(asyncRule).toBeDefined()
      const asyncAssignments = asyncRule!.assignedFields.filter(
        (f) => f.assignmentType === 'asyncCall',
      )
      expect(asyncAssignments.length).toBe(3)

      // 检查方法调用
      const methodRule = Array.from(result.ruleDefinitions.values()).find(
        (rule) => rule.name === 'testRule3',
      )
      expect(methodRule).toBeDefined()
      const methodAssignments = methodRule!.assignedFields.filter(
        (f) => f.assignmentType === 'methodCall',
      )
      expect(methodAssignments.length).toBe(4)

      // 检查直接赋值
      const directRule = Array.from(result.ruleDefinitions.values()).find(
        (rule) => rule.name === 'testRule1',
      )
      expect(directRule).toBeDefined()
      const directAssignments = directRule!.assignedFields.filter(
        (f) => f.assignmentType === 'direct',
      )
      expect(directAssignments.length).toBe(4)
    })

    it('应该正确排除数组访问和动态属性', async () => {
      const analyzer = new RuledefAnalyzer(astParser, mockContext)
      const result = await analyzer.analyzeAll()

      // 检查数组访问被排除
      const rule1 = Array.from(result.ruleDefinitions.values()).find(
        (rule) => rule.name === 'testRule1',
      )
      expect(rule1).toBeDefined()
      const arrayAccessPaths = rule1!.assignedFields.filter(
        (f) => f.fullPath.includes('items[0]') || f.fullPath.includes('items.'),
      )
      expect(arrayAccessPaths.length).toBe(0)

      // 检查动态属性访问被排除
      const rule13 = Array.from(result.ruleDefinitions.values()).find(
        (rule) => rule.name === 'testRule13',
      )
      expect(rule13).toBeDefined()
      const dynamicAccessPaths = rule13!.assignedFields.filter(
        (f) =>
          f.fullPath.includes('dynamic.field1') ||
          f.fullPath.includes('dynamic.field2') ||
          f.fullPath.includes('dynamic[fieldName]') ||
          f.fullPath.includes('dynamic[fieldName2]'),
      )
      expect(dynamicAccessPaths.length).toBe(0)

      // 检查静态字符串属性访问被分析
      const staticAccessPaths = rule13!.assignedFields.filter(
        (f) => f.fullPath === 'dynamic.field3' || f.fullPath === 'dynamic.field4',
      )
      expect(staticAccessPaths.length).toBe(2)
    })

    it('应该正确处理解构变量跟踪', async () => {
      const analyzer = new RuledefAnalyzer(astParser, mockContext)
      const result = await analyzer.analyzeAll()

      // 测试用例5：解构参数
      const rule5 = Array.from(result.ruleDefinitions.values()).find(
        (rule) => rule.name === 'testRule5',
      )
      expect(rule5).toBeDefined()
      // 不应该分析直接赋值给解构变量的情况
      const totalDirectAssignments = rule5!.assignedFields.filter((f) => f.fullPath === 'total')
      expect(totalDirectAssignments.length).toBe(0)
      // 应该分析通过解构变量访问属性的情况
      const priceAssignments = rule5!.assignedFields.filter((f) => f.fullPath === 'items.price')
      expect(priceAssignments.length).toBe(2)

      // 测试用例6：变量解构
      const rule6 = Array.from(result.ruleDefinitions.values()).find(
        (rule) => rule.name === 'testRule6',
      )
      expect(rule6).toBeDefined()
      // 应该分析通过解构变量访问属性的情况
      const orderTotalAssignments = rule6!.assignedFields.filter(
        (f) => f.fullPath === 'order.total',
      )
      expect(orderTotalAssignments.length).toBe(1)
      // 不应该分析直接赋值给解构变量的情况
      const balanceDirectAssignments = rule6!.assignedFields.filter((f) => f.fullPath === 'balance')
      expect(balanceDirectAssignments.length).toBe(0)

      // 测试用例9：重命名解构
      const rule9 = Array.from(result.ruleDefinitions.values()).find(
        (rule) => rule.name === 'testRule9',
      )
      expect(rule9).toBeDefined()
      // 应该能够跟踪重命名解构
      const renamedTotalAssignments = rule9!.assignedFields.filter(
        (f) => f.fullPath === 'orderInfo.total',
      )
      expect(renamedTotalAssignments.length).toBeGreaterThan(0)
      const renamedProfileAssignments = rule9!.assignedFields.filter(
        (f) => f.fullPath === 'userData.profile',
      )
      expect(renamedProfileAssignments.length).toBeGreaterThan(0)
    })

    it('应该正确处理嵌套函数中的赋值', async () => {
      const analyzer = new RuledefAnalyzer(astParser, mockContext)
      const result = await analyzer.analyzeAll()

      // 测试用例4：嵌套多层函数
      const rule4 = Array.from(result.ruleDefinitions.values()).find(
        (rule) => rule.name === 'testRule4',
      )
      expect(rule4).toBeDefined()
      // 应该分析嵌套函数中的所有赋值
      expect(rule4!.assignedFields.length).toBe(4) // a, b.c, b.d, e.f.g

      // 验证各层嵌套的赋值都被正确识别
      const aAssignments = rule4!.assignedFields.filter((f) => f.fullPath === 'a')
      const bcAssignments = rule4!.assignedFields.filter((f) => f.fullPath === 'b.c')
      const bdAssignments = rule4!.assignedFields.filter((f) => f.fullPath === 'b.d')
      const efgAssignments = rule4!.assignedFields.filter((f) => f.fullPath === 'e.f.g')

      expect(aAssignments.length).toBe(1)
      expect(bcAssignments.length).toBe(1)
      expect(bdAssignments.length).toBe(1)
      expect(efgAssignments.length).toBe(1)

      // 验证异步调用被正确识别
      expect(bdAssignments[0].assignmentType).toBe('asyncCall')
    })
  })

  describe('类型查找同名定义冲突测试', () => {
    it('应该正确处理同名类型定义冲突', async () => {
      // 创建包含同名冲突的测试文件
      const conflictFiles = {
        'conflict-test.ts': `
const A = typedef({ name: string })

// 外部 ruledef，引用外层的 A
ruledef(A, 'OuterRule', { name: true }, (self) => {
  console.log('Outer rule')
  
  // 内部再次定义同名的 A（shadowing）
  const A = typedef({ name: string, inner: bool })
  
  // 内部 ruledef，引用内层的 A
  ruledef(A, 'InnerRule', { name: true, inner: true }, (innerSelf) => {
    console.log('Inner rule')
    innerSelf.name = 'inner'
    innerSelf.inner = true
  })
  
  // 这里应该使用外层的 A
  self.name = 'outer'
})

// 另一个测试：嵌套多层
const B = typedef({ value: number })

ruledef(B, 'MultiLevelRule', { value: true }, (level1) => {
  const B = typedef({ value: number, level: 1 })
  
  ruledef(B, 'Level1Rule', { value: true, level: true }, (level2) => {
    const B = typedef({ value: number, level: 2 })
    
    ruledef(B, 'Level2Rule', { value: true, level: true }, (level3) => {
      level3.value = 100
      level3.level = 2
    })
    
    level2.value = level2.value * 2
    level2.level = 1
  })
  
  level1.value = 10
})

// 测试函数内部的类型定义
const C = typedef({ count: number })

ruledef(C, 'FunctionScopeTest', { count: true }, (self) => {
  // 在函数作用域内定义同名类型
  function innerFunction() {
    const C = typedef({ count: number, flag: bool })
    
    ruledef(C, 'ScopedRule', { count: true, flag: true }, (scopedSelf) => {
      scopedSelf.count = 999
      scopedSelf.flag = true
    })
    
    // 这个应该引用函数作用域内的 C
    const innerObj = typeinit(C, { count: 0, flag: false })
    return innerObj
  }
  
  // 这里应该引用外层的 C
  self.count = self.count + 1
  
  const result = innerFunction()
  console.log(result)
})

// 测试 if 语句块内的类型定义
const D = typedef({ data: string })

ruledef(D, 'BlockScopeTest', { data: true }, (self) => {
  if (true) {
    const D = typedef({ data: string, extra: number })
    
    ruledef(D, 'BlockScopedRule', { data: true, extra: true }, (blockSelf) => {
      blockSelf.data = 'block'
      blockSelf.extra = 42
    })
  }
  
  // 这里应该引用外层的 D
  self.data = 'outer'
})

// 测试类型定义引用链
const BaseType = typedef({ id: string })
const DerivedType = typedef({ ...BaseType, name: string })

ruledef(DerivedType, 'ChainTest', { id: true, name: true }, (self) => {
  // 内部重新定义 BaseType
  const BaseType = typedef({ id: string, modified: bool })
  
  // 这里应该引用内部的 BaseType
  const modifiedBase = typeinit(BaseType, { id: 'inner', modified: true })
  
  // 但这里的 self 应该还是外层的 DerivedType
  self.id = modifiedBase.id
  self.name = 'derived'
})
`,
      }

      // 写入测试文件
      for (const [filename, content] of Object.entries(conflictFiles)) {
        const filePath = path.join(tempDir, filename)
        await fs.writeFile(filePath, content, 'utf-8')
      }

      // 创建新的解析器和分析器
      const parser = new AstParser({ verbose: false })
      await parser.initialize(Object.keys(conflictFiles).map((name) => path.join(tempDir, name)))
      await parser.parseAll()

      const context: AnalysisContext = {
        ...mockContext,
        projectRoot: tempDir,
        typeRegistry: new Map(),
      }

      const analyzer = new RuledefAnalyzer(parser, context)
      const result = await analyzer.analyzeAll()

      // 验证分析结果
      expect(result.errors).toHaveLength(0)

      // 验证所有规则都被正确分析
      expect(result.ruleDefinitions.size).greaterThanOrEqual(10) // 总共10个规则定义

      // 验证外层规则引用外层类型
      const outerRule = Array.from(result.ruleDefinitions.values()).find(
        (rule) => rule.name === 'OuterRule',
      )
      expect(outerRule).toBeDefined()
      expect(outerRule!.targetTypeName).toBe('A')
      expect(outerRule!.assignedFields.length).toBe(1)
      expect(outerRule!.assignedFields[0].fullPath).toBe('name')

      // 验证内层规则引用内层类型
      const innerRule = Array.from(result.ruleDefinitions.values()).find(
        (rule) => rule.name === 'InnerRule',
      )
      expect(innerRule).toBeDefined()
      expect(innerRule!.targetTypeName).toBe('A') // 注意：同名，需要检查上下文
      expect(innerRule!.assignedFields.length).toBe(2)
      expect(innerRule!.assignedFields.some((f) => f.fullPath === 'name')).toBe(true)
      expect(innerRule!.assignedFields.some((f) => f.fullPath === 'inner')).toBe(true)

      // 验证多层嵌套规则
      const level2Rule = Array.from(result.ruleDefinitions.values()).find(
        (rule) => rule.name === 'Level2Rule',
      )
      expect(level2Rule).toBeDefined()
      expect(level2Rule!.assignedFields.length).toBe(2)
      expect(level2Rule!.assignedFields.some((f) => f.fullPath === 'value')).toBe(true)
      expect(level2Rule!.assignedFields.some((f) => f.fullPath === 'level')).toBe(true)

      // 验证函数作用域内的规则
      const scopedRule = Array.from(result.ruleDefinitions.values()).find(
        (rule) => rule.name === 'ScopedRule',
      )
      expect(scopedRule).toBeDefined()
      expect(scopedRule!.assignedFields.some((f) => f.fullPath === 'count')).toBe(true)
      expect(scopedRule!.assignedFields.some((f) => f.fullPath === 'flag')).toBe(true)

      // 验证块作用域内的规则
      const blockScopedRule = Array.from(result.ruleDefinitions.values()).find(
        (rule) => rule.name === 'BlockScopedRule',
      )
      expect(blockScopedRule).toBeDefined()
      expect(blockScopedRule!.assignedFields.some((f) => f.fullPath === 'data')).toBe(true)
      expect(blockScopedRule!.assignedFields.some((f) => f.fullPath === 'extra')).toBe(true)

      // 验证类型引用链
      const chainRule = Array.from(result.ruleDefinitions.values()).find(
        (rule) => rule.name === 'ChainTest',
      )
      expect(chainRule).toBeDefined()
      expect(chainRule!.targetTypeName).toBe('DerivedType')
      expect(chainRule!.assignedFields.length).toBe(2)
      expect(chainRule!.assignedFields.some((f) => f.fullPath === 'id')).toBe(true)
      expect(chainRule!.assignedFields.some((f) => f.fullPath === 'name')).toBe(true)

      // 验证字段依赖关系
      expect(result.fieldDependencies.length).toBeGreaterThan(0)

      // 验证每个规则的目标类型上下文
      const rulesByType = new Map<string, string[]>()
      for (const rule of result.ruleDefinitions.values()) {
        const typeRules = rulesByType.get(rule.targetTypeName) || []
        typeRules.push(rule.name)
        rulesByType.set(rule.targetTypeName, typeRules)
      }

      // 同名类型A应该有多个规则
      const aRules = rulesByType.get('A') || []
      expect(aRules.length).toBe(2) // OuterRule 和 InnerRule
      expect(aRules.includes('OuterRule')).toBe(true)
      expect(aRules.includes('InnerRule')).toBe(true)

      // 同名类型B应该有多个规则
      const bRules = rulesByType.get('B') || []
      expect(bRules.length).toBe(3) // MultiLevelRule, Level1Rule, Level2Rule

      parser.dispose()
    })

    it('应该正确跟踪类型定义的词法作用域', async () => {
      // 测试更复杂的词法作用域场景
      const scopeFiles = {
        'scope-test.ts': `
// 测试词法作用域链
const GlobalType = typedef({ global: string })

function createModule() {
  const ModuleType = typedef({ module: string, global: GlobalType })
  
  function createComponent() {
    const ComponentType = typedef({ 
      component: string,
      module: ModuleType,
      global: GlobalType 
    })
    
    ruledef(ComponentType, 'ComponentRule', 
      { component: true, module: { module: true }, global: { global: true } },
      (self) => {
        self.component = 'component'
        self.module.module = 'module'
        self.global.global = 'global'
      }
    )
    
    return ComponentType
  }
  
  ruledef(ModuleType, 'ModuleRule',
    { module: true, global: { global: true } },
    (self) => {
      self.module = 'module'
      self.global.global = 'global'
    }
  )
  
  const Component = createComponent()
  return { ModuleType, Component }
}

ruledef(GlobalType, 'GlobalRule',
  { global: true },
  (self) => {
    self.global = 'global'
  }
)

const { ModuleType, Component } = createModule()

// 闭包测试
function createClosure() {
  const ClosureType = typedef({ closure: string })
  let closureInstance
  
  ruledef(ClosureType, 'ClosureRule', { closure: true }, (self) => {
    self.closure = 'closure'
    closureInstance = self
  })
  
  return {
    getType: () => ClosureType,
    getInstance: () => closureInstance
  }
}

const closure1 = typedef({ name: string })
const closure2 = typedef({ name: string })

// 两个闭包应该有不同的类型实例
ruledef(closure1, 'Closure1Rule', { closure: true }, (self) => {
  self.closure = 'closure1'
})

ruledef(closure2, 'Closure2Rule', { closure: true }, (self) => {
  self.closure = 'closure2'
})
`,
      }

      // 写入测试文件
      for (const [filename, content] of Object.entries(scopeFiles)) {
        const filePath = path.join(tempDir, filename)
        await fs.writeFile(filePath, content, 'utf-8')
      }

      const parser = new AstParser({ verbose: false })
      await parser.initialize(Object.keys(scopeFiles).map((name) => path.join(tempDir, name)))
      await parser.parseAll()

      const context: AnalysisContext = {
        ...mockContext,
        projectRoot: tempDir,
        typeRegistry: new Map(),
      }

      const analyzer = new RuledefAnalyzer(parser, context)
      const result = await analyzer.analyzeAll()

      // 验证词法作用域处理
      expect(result.errors).toHaveLength(0)
      expect(result.ruleDefinitions.size).toBe(6)

      // 验证每个规则都在正确的词法作用域中
      const componentRule = Array.from(result.ruleDefinitions.values()).find(
        (rule) => rule.name === 'ComponentRule',
      )
      expect(componentRule).toBeDefined()

      const moduleRule = Array.from(result.ruleDefinitions.values()).find(
        (rule) => rule.name === 'ModuleRule',
      )
      expect(moduleRule).toBeDefined()

      const globalRule = Array.from(result.ruleDefinitions.values()).find(
        (rule) => rule.name === 'GlobalRule',
      )
      expect(globalRule).toBeDefined()

      // 验证闭包场景
      const closure1Rule = Array.from(result.ruleDefinitions.values()).find(
        (rule) => rule.name === 'Closure1Rule',
      )
      expect(closure1Rule).toBeDefined()

      const closure2Rule = Array.from(result.ruleDefinitions.values()).find(
        (rule) => rule.name === 'Closure2Rule',
      )
      expect(closure2Rule).toBeDefined()

      parser.dispose()
    })

    it('应该处理类型别名和重新导出', async () => {
      const aliasFiles = {
        'alias-test.ts': `
// 基本类型定义
const OriginalType = typedef({ 
  id: string, 
  name: string 
})

// 类型别名
const AliasedType = OriginalType

// 重新命名导出
const RenamedType = typedef({ ...OriginalType, extra: number })

// 多层别名
const FirstAlias = OriginalType
const SecondAlias = FirstAlias
const ThirdAlias = SecondAlias

// 使用原始类型
ruledef(OriginalType, 'OriginalRule', { id: true, name: true }, (self) => {
  self.id = 'original'
  self.name = 'original'
})

// 使用别名
ruledef(AliasedType, 'AliasRule', { id: true, name: true }, (self) => {
  self.id = 'alias'
  self.name = 'alias'
})

// 使用重命名类型
ruledef(RenamedType, 'RenamedRule', 
  { id: true, name: true, extra: true }, 
  (self) => {
    self.id = 'renamed'
    self.name = 'renamed'
    self.extra = 42
  }
)

// 使用多层别名
ruledef(ThirdAlias, 'MultiAliasRule', { id: true, name: true }, (self) => {
  self.id = 'multialias'
  self.name = 'multialias'
})

// 混合使用：内部重新定义别名
ruledef(OriginalType, 'MixedRule', { id: true }, (self) => {
  const LocalAlias = typedef({ ...OriginalType, local: bool })
  
  ruledef(LocalAlias, 'LocalAliasRule', 
    { id: true, name: true, local: true }, 
    (localSelf) => {
      localSelf.id = 'local'
      localSelf.name = 'local'
      localSelf.local = true
    }
  )
  
  self.id = 'mixed'
})
`,
      }

      // 写入测试文件
      for (const [filename, content] of Object.entries(aliasFiles)) {
        const filePath = path.join(tempDir, filename)
        await fs.writeFile(filePath, content, 'utf-8')
      }

      const parser = new AstParser({ verbose: false })
      await parser.initialize(Object.keys(aliasFiles).map((name) => path.join(tempDir, name)))
      await parser.parseAll()

      const context: AnalysisContext = {
        ...mockContext,
        projectRoot: tempDir,
        typeRegistry: new Map(),
      }

      const analyzer = new RuledefAnalyzer(parser, context)
      const result = await analyzer.analyzeAll()

      // 验证类型别名处理
      expect(result.errors).toHaveLength(0)
      expect(result.ruleDefinitions.size).toBe(6)

      // 验证所有规则都被正确分析
      const rules = Array.from(result.ruleDefinitions.values())

      const originalRule = rules.find((rule) => rule.name === 'OriginalRule')
      expect(originalRule).toBeDefined()
      expect(originalRule!.assignedFields.length).toBe(2)

      const aliasRule = rules.find((rule) => rule.name === 'AliasRule')
      expect(aliasRule).toBeDefined()

      const renamedRule = rules.find((rule) => rule.name === 'RenamedRule')
      expect(renamedRule).toBeDefined()
      expect(renamedRule!.assignedFields.length).toBe(3)

      const multiAliasRule = rules.find((rule) => rule.name === 'MultiAliasRule')
      expect(multiAliasRule).toBeDefined()

      const localAliasRule = rules.find((rule) => rule.name === 'LocalAliasRule')
      expect(localAliasRule).toBeDefined()
      expect(localAliasRule!.assignedFields.length).toBe(3)

      parser.dispose()
    })
  })

  describe('RuledefAnalyzerFactory', () => {
    it('应该正确创建分析器实例', () => {
      const analyzer = RuledefAnalyzerFactory.create(astParser, mockContext)

      expect(analyzer).toBeInstanceOf(RuledefAnalyzer)
    })
  })
})
