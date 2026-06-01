/**
 * 核心分析器测试
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import fs from 'fs/promises'
import path from 'path'
import os from 'os'

// 导入要测试的分析器
import { CoreAnalyzer, AnalyzerFactory, AnalyzerManager } from '@/core/analyzer'
import type { AnalysisResult, AnalyzerOptions } from '@/types'
import { LogLevel } from '@/utils/logger'

describe('核心分析器', () => {
  let tempDir: string
  let testFiles: Record<string, string>

  beforeEach(async () => {
    // 创建临时目录
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'analyzer-test-'))

    // 创建测试文件
    testFiles = {
      'common-types.ts': `
// 基础类型定义
export const Money = typedef({
  '@type': float64,
});

export const User = typedef({
  id: string,
  name: string,
  email: string,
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
  })[],
  total: Money,
  discount: Money,
});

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
`,
      'user-rules.ts': `
import { User } from './common-types';

ruledef(
  User,
  'validateEmail',
  {
    email: true,
  },
  (user) => {
    if (!user.email.includes('@')) {
      user.email = 'invalid@example.com';
    }
  }
);

ruledef(
  User,
  'formatName',
  {
    name: true,
  },
  (user) => {
    user.name = user.name.trim().toUpperCase();
  }
);
`,
    }

    // 写入测试文件
    for (const [filename, content] of Object.entries(testFiles)) {
      const filePath = path.join(tempDir, filename)
      await fs.writeFile(filePath, content, 'utf-8')
    }
  })

  afterEach(async () => {
    // 清理临时目录
    await fs.rm(tempDir, { recursive: true, force: true })
  })

  describe('CoreAnalyzer', () => {
    let analyzer: CoreAnalyzer

    beforeEach(() => {
      analyzer = new CoreAnalyzer()
    })

    afterEach(() => {
      analyzer.dispose()
    })

    it('应该正确分析文件并返回结果', async () => {
      const result = await analyzer.analyze(tempDir)

      expect(result).toBeDefined()
      expect(result.typedef).toBeDefined()
      expect(result.ruledef).toBeDefined()
      expect(result.meta).toBeDefined()

      // 检查元信息
      expect(result.meta.version).toBe('1.0.0')
      expect(result.meta.sourceFiles.length).toBe(3)

      // 检查类型分析结果
      expect(Object.keys(result.typedef.typeDefinitions).length).toBeGreaterThan(0)
      expect(Object.keys(result.typedef.typeRegistry).length).toBeGreaterThan(0)
      expect(Object.keys(result.typedef.fileToTypes).length).toBeGreaterThan(0)

      // 检查规则分析结果
      expect(Object.keys(result.ruledef.ruleDefinitions).length).toBeGreaterThan(0)
      expect(result.ruledef.fieldDependencies.length).toBeGreaterThan(0)
      expect(Object.keys(result.ruledef.typeToRules).length).toBeGreaterThan(0)
      expect(Object.keys(result.ruledef.fileToRules).length).toBeGreaterThan(0)
    })

    it('应该处理单个文件分析', async () => {
      const filePath = path.join(tempDir, 'order.ts')
      const result = await analyzer.analyze(filePath)

      expect(result.meta.sourceFiles).toContain(filePath)
      expect(Object.keys(result.typedef.typeDefinitions).length).toBeGreaterThan(0)
      expect(Object.keys(result.ruledef.ruleDefinitions).length).toBe(1)
    })

    it('应该处理多个文件分析', async () => {
      const files = Object.keys(testFiles).map((name) => path.join(tempDir, name))
      const result = await analyzer.analyze(files)

      expect(result.meta.sourceFiles.length).toBe(3)
      expect(Object.keys(result.typedef.typeDefinitions).length).toBeGreaterThan(0)
      expect(Object.keys(result.ruledef.ruleDefinitions).length).toBe(3)
    })

    it('应该排除测试文件', async () => {
      // 创建一个测试文件
      const testFilePath = path.join(tempDir, 'test.spec.ts')
      await fs.writeFile(testFilePath, '// 测试文件', 'utf-8')

      const result = await analyzer.analyze(tempDir)

      // 测试文件应该被排除
      expect(result.meta.sourceFiles).not.toContain(testFilePath)
    })

    it('应该支持调试模式', async () => {
      const debugAnalyzer = new CoreAnalyzer()

      const consoleSpy = vi.spyOn(console, 'log')

      try {
        const result = await debugAnalyzer.analyze(path.join(tempDir, 'order.ts'))
        expect(result).toBeDefined()

        // 调试模式应该输出日志
        expect(consoleSpy).toHaveBeenCalled()
      } finally {
        debugAnalyzer.dispose()
        consoleSpy.mockRestore()
      }
    })

    it('应该处理分析错误', async () => {
      // 创建一个有语法错误的文件
      const errorFilePath = path.join(tempDir, 'error.ts')
      await fs.writeFile(errorFilePath, 'const x = ; // 语法错误', 'utf-8')

      const result = await analyzer.analyze(tempDir)

      // 应该仍然返回结果，但可能包含错误
      expect(result).toBeDefined()

      // 检查分析器状态
      const state = analyzer.getState()
      expect(state.phase).toBe('completed')
    })

    it('应该提供进度信息', async () => {
      const progressEvents: number[] = []
      analyzer.on('progress', (progress) => {
        progressEvents.push(progress)
      })

      await analyzer.analyze(tempDir)

      // 应该收到进度更新
      expect(progressEvents.length).toBeGreaterThan(0)
      expect(progressEvents[progressEvents.length - 1]).toBe(100)
    })

    it('应该提供状态变更信息', async () => {
      const stateEvents: any[] = []
      analyzer.on('state-change', (state) => {
        stateEvents.push(state)
      })

      await analyzer.analyze(tempDir)

      // 应该收到状态更新
      expect(stateEvents.length).toBeGreaterThan(0)
      expect(stateEvents.map((s) => s.phase)).toContain('completed')
    })

    it('应该获取分析统计信息', async () => {
      await analyzer.analyze(tempDir)

      const stats = analyzer.getStats()

      expect(stats.startTime).toBeInstanceOf(Date)
      expect(stats.endTime).toBeInstanceOf(Date)
      expect(stats.duration).toBeGreaterThan(0)
      expect(stats.fileCount).toBe(3)
      expect(stats.typeCount).toBeGreaterThan(0)
      expect(stats.ruleCount).toBeGreaterThan(0)
      expect(stats.dependencyCount).toBeGreaterThan(0)
    })

    it('应该清理资源', () => {
      analyzer.dispose()

      const state = analyzer.getState()
      // 清理后状态应该是初始状态
      expect(state.phase).toBe('initializing')
      expect(state.progress).toBe(0)
    })
  })

  describe('AnalyzerFactory', () => {
    it('应该创建分析器实例', () => {
      const analyzer = AnalyzerFactory.create()
      expect(analyzer).toBeInstanceOf(CoreAnalyzer)
      analyzer.dispose()
    })

    it('应该创建分析器并立即分析', async () => {
      const result = await AnalyzerFactory.analyze(tempDir)

      expect(result).toBeDefined()
      expect(result.typedef).toBeDefined()
      expect(result.ruledef).toBeDefined()
    })

    it('应该支持分析选项', async () => {
      const result = await AnalyzerFactory.analyze(tempDir, {
        skipExternalTypes: true,
      })

      expect(result).toBeDefined()
    })
  })

  describe('AnalyzerManager', () => {
    let manager: AnalyzerManager

    beforeEach(() => {
      manager = AnalyzerManager.getInstance()
    })

    afterEach(() => {
      manager.cleanup()
    })

    it('应该是单例', () => {
      const instance1 = AnalyzerManager.getInstance()
      const instance2 = AnalyzerManager.getInstance()

      expect(instance1).toBe(instance2)
    })

    it('应该创建和管理分析器', () => {
      const analyzer1 = manager.createAnalyzer('analyzer1')
      const analyzer2 = manager.createAnalyzer('analyzer2')

      expect(analyzer1).toBeInstanceOf(CoreAnalyzer)
      expect(analyzer2).toBeInstanceOf(CoreAnalyzer)
      expect(analyzer1).not.toBe(analyzer2)

      expect(manager.getAnalyzer('analyzer1')).toBe(analyzer1)
      expect(manager.getAnalyzer('analyzer2')).toBe(analyzer2)

      expect(manager.getAnalyzerIds()).toEqual(['analyzer1', 'analyzer2'])
    })

    it('应该移除分析器', () => {
      const analyzer = manager.createAnalyzer('test-analyzer')
      expect(manager.getAnalyzer('test-analyzer')).toBe(analyzer)

      const removed = manager.removeAnalyzer('test-analyzer')
      expect(removed).toBe(true)
      expect(manager.getAnalyzer('test-analyzer')).toBeUndefined()
    })

    it('应该清理所有分析器', () => {
      manager.createAnalyzer('analyzer1')
      manager.createAnalyzer('analyzer2')

      expect(manager.getAnalyzerIds().length).toBe(2)

      manager.cleanup()
      expect(manager.getAnalyzerIds().length).toBe(0)
    })

    it('应该管理默认选项', () => {
      const defaultOptions = manager.getDefaultOptions()
      expect(defaultOptions.logLevel).toBeUndefined()

      manager.setDefaultOptions({ logLevel: LogLevel.INFO })
      const newDefaultOptions = manager.getDefaultOptions()
      expect(newDefaultOptions.logLevel).toBe(LogLevel.INFO)

      // 新创建的分析器应该使用新的默认选项
      const analyzer = manager.createAnalyzer('test')
      const context = analyzer.getContext()
      expect(context.options.logLevel).toBe(LogLevel.INFO)
    })
  })

  describe('集成测试', () => {
    it('应该正确处理复杂的代码结构', async () => {
      // 创建更复杂的测试文件
      const complexFiles = {
        'types.ts': `
export const Base = typedef({
  id: string,
  createdAt: number,
});

export const Extended = typedef({
  ...Base,
  extra: string,
});

export const Complex = typedef({
  base: Base,
  extended: Extended,
  items: typedef({
    value: number,
    label: string,
  })[],
});
`,
        'rules.ts': `
import { Complex } from './types';

ruledef(
  Complex,
  'updateBase',
  {
    base: {
      id: { '@diff': true },
    },
  },
  (complex) => {
    complex.base.createdAt = Date.now();
  }
);

ruledef(
  Complex,
  'processItems',
  {
    items: {
      value: true,
      label: true,
    },
  },
  (complex) => {
    for (const item of complex.items) {
      item.label = item.label.toUpperCase();
    }
  }
);
`,
      }

      // 写入文件
      for (const [filename, content] of Object.entries(complexFiles)) {
        const filePath = path.join(tempDir, filename)
        await fs.writeFile(filePath, content, 'utf-8')
      }

      const analyzer = new CoreAnalyzer()
      const result = await analyzer.analyze(tempDir)

      try {
        // 验证结果
        expect(result.typedef.typeDefinitions).toBeDefined()
        expect(result.ruledef.ruleDefinitions).toBeDefined()

        // 检查类型继承
        const extendedType = Object.values(result.typedef.typeDefinitions).find(
          (t) => t.name === 'Extended',
        )
        expect(extendedType).toBeDefined()

        // 检查规则
        const updateBaseRule = Object.values(result.ruledef.ruleDefinitions).find(
          (r) => r.name === 'updateBase',
        )
        expect(updateBaseRule).toBeDefined()
        expect(updateBaseRule!.observedFieldTree.children).toBeDefined()

        // 检查字段依赖
        expect(result.ruledef.fieldDependencies.length).toBeGreaterThan(0)

        // 检查类型到规则映射
        const complexTypeId = Object.keys(result.typedef.typeDefinitions).find((id) =>
          id.includes('Complex'),
        )
        expect(complexTypeId).toBeDefined()

        const complexRules = result.ruledef.typeToRules[complexTypeId!]
        expect(complexRules).toBeDefined()
        expect(complexRules!.length).toBe(2)
      } finally {
        analyzer.dispose()
      }
    })

    it('应该处理循环依赖', async () => {
      const circularFiles = {
        'circular.ts': `
const TypeA = typedef({
  b: TypeB,
});

const TypeB = typedef({
  a: TypeA,
});

ruledef(
  TypeA,
  'updateA',
  {
    b: {
      a: true,
    },
  },
  (a) => {
    a.b.a = a;
  }
);
`,
      }

      for (const [filename, content] of Object.entries(circularFiles)) {
        const filePath = path.join(tempDir, filename)
        await fs.writeFile(filePath, content, 'utf-8')
      }

      const analyzer = new CoreAnalyzer()
      const result = await analyzer.analyze(tempDir)

      try {
        // 应该能够处理循环依赖
        expect(result).toBeDefined()
        expect(result.typedef.typeDefinitions).toBeDefined()
        expect(result.ruledef.ruleDefinitions).toBeDefined()

        // 检查循环依赖
        const typeADeps =
          result.typedef.typeDependencies[Object.keys(result.typedef.typeDefinitions)[0]]
        expect(typeADeps).toBeDefined()
      } finally {
        analyzer.dispose()
      }
    })

    it('应该处理大型代码库', async () => {
      // 为这个测试创建独立的临时目录，避免与其他测试冲突
      const largeCodebaseDir = await fs.mkdtemp(path.join(os.tmpdir(), 'large-codebase-'))

      try {
        // 创建多个文件模拟大型代码库
        const files: Record<string, string> = {}

        for (let i = 0; i < 10; i++) {
          files[`module${i}.ts`] = `
export const Type${i} = typedef({
  id: string,
  value: number,
  related: ${i > 0 ? `Type${i - 1}` : 'null'},
});

ruledef(
  Type${i},
  'update${i}',
  {
    value: true,
    ${i > 0 ? 'related: { id: true },' : ''}
  },
  (obj) => {
    obj.value = obj.value * 2;
    ${i > 0 ? 'obj.related.id = "updated";' : ''}
  }
);
`
        }

        // 写入文件到独立的临时目录
        for (const [filename, content] of Object.entries(files)) {
          const filePath = path.join(largeCodebaseDir, filename)
          await fs.writeFile(filePath, content, 'utf-8')
        }

        const analyzer = new CoreAnalyzer()
        const result = await analyzer.analyze(largeCodebaseDir)

        try {
          // 验证结果
          expect(result.meta.sourceFiles.length).toBe(10)
          expect(Object.keys(result.typedef.typeDefinitions).length).toBe(10)
          expect(Object.keys(result.ruledef.ruleDefinitions).length).toBe(10)
          expect(result.ruledef.fieldDependencies.length).toBeGreaterThan(0)

          // 检查性能统计
          const stats = analyzer.getStats()
          expect(stats.duration).toBeGreaterThan(0)
          expect(stats.typeCount).toBe(10)
          expect(stats.ruleCount).toBe(10)
        } finally {
          analyzer.dispose()
        }
      } finally {
        // 清理独立的临时目录
        await fs.rm(largeCodebaseDir, { recursive: true, force: true })
      }
    })
  })
})
