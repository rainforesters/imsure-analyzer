/**
 * 端到端测试
 * 测试从输入到输出的完整流程
 */

import { exec } from 'child_process'
import fs from 'fs/promises'
import path from 'path'
import { promisify } from 'util'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

const execAsync = promisify(exec)

import { analyze, createAnalyzer, exportAnalysisResult } from '@/index'
import {
  createErrorProject,
  createMinimalProject,
  createSimpleProject,
} from '../fixtures/sample-project'
import { cleanupTempDir, createTempDir } from '../setup'

describe('端到端测试', () => {
  let tempDir: string

  beforeAll(() => {
    // 禁用部分控制台输出以保持测试输出清晰
    vi.spyOn(console, 'log').mockImplementation(() => {})
  })

  afterAll(() => {
    vi.restoreAllMocks()
  })

  describe('完整分析流程', () => {
    beforeEach(async () => {
      tempDir = await createTempDir('e2e-')
      await createSimpleProject(tempDir)
    })

    afterEach(async () => {
      await cleanupTempDir(tempDir)
    })

    it('应该完成从源代码到分析结果的完整流程', async () => {
      // 1. 分析源代码
      const result = await analyze(tempDir)

      // 2. 验证分析结果
      expect(result).toBeDefined()
      expect(result.meta.sourceFiles.length).toBeGreaterThan(0)
      expect(Object.keys(result.typedef.typeDefinitions).length).toBeGreaterThan(0)
      expect(Object.keys(result.ruledef.ruleDefinitions).length).toBeGreaterThan(0)

      // 3. 验证具体类型
      const moneyType = Object.values(result.typedef.typeDefinitions).find(
        (t) => t.name === 'Money',
      )
      expect(moneyType).toBeDefined()
      expect(moneyType!.kind).toBe('decorated')
      expect(moneyType!.metaSymbols?.some((s) => s.name === '@type')).toBe(true)

      const orderType = Object.values(result.typedef.typeDefinitions).find(
        (t) => t.name === 'Order',
      )
      expect(orderType).toBeDefined()
      expect(orderType!.kind).toBe('struct')
      expect(orderType!.fields?.length).toBeGreaterThan(5)

      // 4. 验证具体规则
      const calculateTotalsRule = Object.values(result.ruledef.ruleDefinitions).find(
        (r) => r.name === 'calculateTotals',
      )
      expect(calculateTotalsRule).toBeDefined()
      expect(calculateTotalsRule!.targetTypeName).toBe('Order')
      expect(calculateTotalsRule!.assignedFields.length).toBeGreaterThan(0)

      // 5. 验证字段依赖
      expect(result.ruledef.fieldDependencies.length).toBeGreaterThan(0)

      // 6. 验证文件映射
      expect(Object.keys(result.typedef.fileToTypes).length).toBeGreaterThan(0)
      expect(Object.keys(result.ruledef.fileToRules).length).toBeGreaterThan(0)

      // 7. 验证类型到规则映射
      expect(Object.keys(result.ruledef.typeToRules).length).toBeGreaterThan(0)
    })

    it('应该支持导出为 JSON 和 YAML', async () => {
      const result = await analyze(tempDir)

      // 导出为 JSON
      const jsonOutput = (await exportAnalysisResult(result, {
        format: 'json',
        pretty: true,
      })) as string

      expect(jsonOutput).toBeDefined()
      const jsonData = JSON.parse(jsonOutput)
      expect(jsonData.meta.version).toBe('1.0.0')

      // 导出为 YAML
      const yamlOutput = (await exportAnalysisResult(result, {
        format: 'yaml',
        pretty: true,
      })) as string

      expect(yamlOutput).toBeDefined()
      expect(yamlOutput).toContain('typedef:')
      expect(yamlOutput).toContain('ruledef:')

      // 导出到文件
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
      const jsonExists = await fs
        .access(jsonFilePath)
        .then(() => true)
        .catch(() => false)
      const yamlExists = await fs
        .access(yamlFilePath)
        .then(() => true)
        .catch(() => false)

      expect(jsonExists).toBe(true)
      expect(yamlExists).toBe(true)
    })

    it('应该支持分析器事件监听', async () => {
      const analyzer = createAnalyzer()

      const events: any[] = []

      // 监听事件
      analyzer.on('progress', (progress: number) => {
        events.push({ type: 'progress', data: progress })
      })

      analyzer.on('state-change', (state: any) => {
        events.push({ type: 'state-change', data: state.phase })
      })

      analyzer.on('type-found', (typeId: string, typeName: string) => {
        events.push({ type: 'type-found', data: { typeId, typeName } })
      })

      analyzer.on('rule-found', (ruleId: string, ruleName: string) => {
        events.push({ type: 'rule-found', data: { ruleId, ruleName } })
      })

      // 执行分析
      const result = await analyzer.analyze(tempDir)

      // 验证事件
      expect(events.length).toBeGreaterThan(0)
      expect(events.some((e) => e.type === 'progress')).toBe(true)
      expect(events.some((e) => e.type === 'state-change')).toBe(true)
      expect(events.some((e) => e.type === 'type-found')).toBe(true)
      expect(events.some((e) => e.type === 'rule-found')).toBe(true)

      // 验证状态变化序列
      const stateChanges = events.filter((e) => e.type === 'state-change').map((e) => e.data)
      expect(stateChanges).toContain('completed')

      // 验证进度
      const progresses = events.filter((e) => e.type === 'progress').map((e) => e.data)
      expect(Math.max(...progresses)).toBe(100)
      expect(Math.min(...progresses)).toBe(0)

      analyzer.dispose()
    })

    it('应该支持取消分析', async () => {
      const analyzer = createAnalyzer()

      // 开始分析但立即取消
      const analysisPromise = analyzer.analyze(tempDir)
      analyzer.cancel()

      // 应该能够取消
      await expect(analysisPromise).rejects.toThrow()

      const state = analyzer.getState()
      expect(state.phase).toBe('error')

      analyzer.dispose()
    })
  })

  describe('错误处理流程', () => {
    beforeEach(async () => {
      tempDir = await createTempDir('e2e-error-')
      await createErrorProject(tempDir)
    })

    afterEach(async () => {
      await cleanupTempDir(tempDir)
    })

    it('应该处理有错误的源代码', async () => {
      const result = await analyze(tempDir)

      // 应该仍然返回结果
      expect(result).toBeDefined()

      // 应该包含一些有效的分析
      expect(Object.keys(result.typedef.typeDefinitions).length).toBeGreaterThan(0)

      // 可能包含错误，但仍然可以继续
      const validFileTypes = Object.values(result.typedef.typeDefinitions).filter(
        (t) => t.name === 'ValidType',
      )
      expect(validFileTypes.length).toBe(1)
    })

    it('应该使用分析器实例处理错误', async () => {
      const analyzer = createAnalyzer()

      const errors: any[] = []
      analyzer.on('error', (error: any) => {
        errors.push(error)
      })

      const result = await analyzer.analyze(tempDir)

      // 应该收集到错误
      expect(errors.length).toBeGreaterThan(0)
      expect(errors.every((e) => e.severity === 'error')).toBe(true)

      // 应该仍然有结果
      expect(result).toBeDefined()

      analyzer.dispose()
    })
  })

  describe('CLI 端到端流程', () => {
    beforeEach(async () => {
      tempDir = await createTempDir('e2e-cli-')
      await createSimpleProject(tempDir)
    })

    afterEach(async () => {
      await cleanupTempDir(tempDir)
    })

    it('应该通过 CLI 完成完整流程', async () => {
      const cliPath = path.join(__dirname, '../../dist/cli.js')
      const outputPath = path.join(tempDir, 'cli-output.json')

      // 运行 CLI 分析
      const { stdout, stderr } = await execAsync(
        `node ${cliPath} analyze ${tempDir} --output ${outputPath} --format json`,
        { cwd: tempDir, maxBuffer: 10 * 1024 * 1024 },
      )

      // 验证 CLI 输出
      expect(stdout).toContain('开始分析')
      expect(stdout).toContain('分析完成')
      expect(stdout).toContain('分析统计')
      expect(stderr).toBe('')

      // 验证输出文件
      const exists = await fs
        .access(outputPath)
        .then(() => true)
        .catch(() => false)
      expect(exists).toBe(true)

      const content = await fs.readFile(outputPath, 'utf-8')
      const result = JSON.parse(content)

      // 验证分析结果
      expect(result.meta.version).toBe('1.0.0')
      expect(Object.keys(result.typedef.typeDefinitions).length).toBeGreaterThan(0)
    })

    it('应该通过 CLI 显示统计信息', async () => {
      const cliPath = path.join(__dirname, '../../dist/cli.js')
      const outputPath = path.join(tempDir, 'stats-test.json')

      // 先分析并导出
      await execAsync(`node ${cliPath} analyze ${tempDir} --output ${outputPath}`, { cwd: tempDir })

      // 显示统计
      const { stdout } = await execAsync(`node ${cliPath} stats ${outputPath}`, { cwd: tempDir })

      // 验证统计输出
      expect(stdout).toContain('分析结果统计')
      expect(stdout).toContain('类型定义')
      expect(stdout).toContain('规则定义')
      expect(stdout).toContain('文件映射')
    })

    it('应该通过 CLI 管理配置', async () => {
      const cliPath = path.join(__dirname, '../../dist/cli.js')

      // 生成配置
      const { stdout: initStdout } = await execAsync(`node ${cliPath} init`, {
        cwd: tempDir,
      })

      expect(initStdout).toContain('配置文件已生成')

      // 显示配置
      const { stdout: configStdout } = await execAsync(`node ${cliPath} config --show`, {
        cwd: tempDir,
      })

      expect(configStdout).toContain('配置文件:')

      // 验证配置
      const { stdout: validateStdout } = await execAsync(`node ${cliPath} config --validate`, {
        cwd: tempDir,
      })

      expect(validateStdout).toContain('配置文件验证通过')
    })
  })

  describe('集成工作流', () => {
    it('应该支持典型的开发工作流', async () => {
      tempDir = await createTempDir('e2e-workflow-')
      await createMinimalProject(tempDir)

      const analyzer = createAnalyzer()

      // 1. 初始分析
      const result1 = await analyzer.analyze(tempDir)
      expect(Object.keys(result1.typedef.typeDefinitions).length).toBe(1)

      // 2. 添加新文件
      const newFile = path.join(tempDir, 'new-type.ts')
      await fs.writeFile(
        newFile,
        `
export const NewType = typedef({
  id: string,
  value: number,
});

ruledef(
  NewType,
  'doubleValue',
  {
    value: true,
  },
  (obj) => {
    obj.value = obj.value * 2;
  }
);
`,
        'utf-8',
      )

      // 3. 重新分析（应该是增量的）
      const result2 = await analyzer.analyze(tempDir)
      expect(Object.keys(result2.typedef.typeDefinitions).length).toBe(2)

      // 4. 导出结果
      const jsonOutput = (await exportAnalysisResult(result2, {
        format: 'json',
        pretty: true,
      })) as string

      const jsonData = JSON.parse(jsonOutput)
      expect(Object.keys(jsonData.typedef.typeDefinitions).length).toBe(2)

      // 5. 获取统计
      const stats = analyzer.getStats()
      expect(stats.typeCount).toBe(2)
      expect(stats.ruleCount).toBe(2)

      analyzer.dispose()
      await cleanupTempDir(tempDir)
    })

    it('应该支持 CI/CD 工作流', async () => {
      tempDir = await createTempDir('e2e-ci-')
      await createSimpleProject(tempDir)

      // 模拟 CI/CD 环境
      const outputDir = path.join(tempDir, 'reports')
      await fs.mkdir(outputDir, { recursive: true })

      const analyzer = createAnalyzer({
        excludePatterns: ['**/*.test.ts', 'node_modules/**'],
      })

      // 分析并导出报告
      const result = await analyzer.analyze(tempDir)

      // 导出各种格式的报告
      await exportAnalysisResult(result, {
        format: 'json',
        outputPath: path.join(outputDir, 'analysis.json'),
        pretty: false, // CI 中使用紧凑格式
      })

      await exportAnalysisResult(result, {
        format: 'yaml',
        outputPath: path.join(outputDir, 'analysis.yaml'),
        pretty: true,
      })

      // 验证报告文件
      const jsonReport = await fs.readFile(path.join(outputDir, 'analysis.json'), 'utf-8')
      const yamlReport = await fs.readFile(path.join(outputDir, 'analysis.yaml'), 'utf-8')

      expect(jsonReport).toBeDefined()
      expect(yamlReport).toBeDefined()

      const jsonData = JSON.parse(jsonReport)

      // CI 检查：确保所有顶层类型都已导出
      const topLevelTypes = Object.values(jsonData.typedef.typeDefinitions).filter(
        (t: any) => t.isTopLevel,
      )

      const unexportedTypes = topLevelTypes.filter((t: any) => !t.isExported)

      // 在 CI 中，这可能会触发警告或失败
      console.log(`CI 检查: ${topLevelTypes.length} 个顶层类型，${unexportedTypes.length} 个未导出`)

      analyzer.dispose()
      await cleanupTempDir(tempDir)
    })
  })

  describe('边界情况', () => {
    it('应该处理空目录', async () => {
      tempDir = await createTempDir('e2e-empty-')

      await expect(analyze(tempDir)).rejects.toThrow()

      await cleanupTempDir(tempDir)
    })

    it('应该处理不包含 typedef/ruledef 的文件', async () => {
      tempDir = await createTempDir('e2e-no-defs-')

      await fs.writeFile(
        path.join(tempDir, 'regular.ts'),
        `
// 普通 TypeScript 文件，不包含 typedef 或 ruledef
export function add(a: number, b: number): number {
  return a + b;
}

export interface User {
  id: string;
  name: string;
}
`,
        'utf-8',
      )

      const result = await analyze(tempDir)

      // 应该成功分析，但没有类型定义
      expect(result).toBeDefined()
      expect(Object.keys(result.typedef.typeDefinitions).length).toBe(0)
      expect(Object.keys(result.ruledef.ruleDefinitions).length).toBe(0)

      await cleanupTempDir(tempDir)
    })

    it('应该处理非常大的单个文件', async () => {
      tempDir = await createTempDir('e2e-large-file-')

      // 创建一个大文件（包含重复的 typedef 定义）
      let largeContent = '// 大文件测试\n'
      for (let i = 0; i < 1000; i++) {
        largeContent += `
export const Type${i} = typedef({
  id: string,
  index: number,
});

ruledef(
  Type${i},
  'increment${i}',
  {
    index: true,
  },
  (obj) => {
    obj.index += 1;
  }
);
`
      }

      await fs.writeFile(path.join(tempDir, 'large.ts'), largeContent, 'utf-8')

      // 分析应该成功（尽管文件很大）
      const result = await analyze(tempDir)

      expect(result).toBeDefined()
      expect(Object.keys(result.typedef.typeDefinitions).length).toBe(1000)
      expect(Object.keys(result.ruledef.ruleDefinitions).length).toBe(1000)

      // 验证内存使用合理
      const stats = process.memoryUsage()
      expect(stats.heapUsed).toBeLessThan(1024 * 1024 * 1024) // 小于1GB

      await cleanupTempDir(tempDir)
    }, 60000) // 60秒超时
  })
})
