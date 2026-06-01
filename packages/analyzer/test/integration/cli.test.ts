/**
 * CLI 集成测试
 * 测试命令行接口的功能
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import fs from 'fs/promises'
import path from 'path'
import os from 'os'
import { exec } from 'child_process'
import { promisify } from 'util'

const execAsync = promisify(exec)

describe('CLI 集成测试', () => {
  let tempDir: string
  let cliPath: string

  beforeEach(async () => {
    // 创建临时目录
    tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'cli-test-'))

    // 获取 CLI 路径（需要先构建）
    cliPath = path.join(__dirname, '../../dist/cli.js')

    // 创建测试文件
    const testFiles = {
      'common-types.ts': `
export const Money = typedef({
  '@type': 'float64',
});

export const User = typedef({
  id: 'string',
  name: 'string',
});
`,
      'orders.ts': `
import { Money } from './common-types';

export const Order = typedef({
  id: 'string',
  total: Money,
  items: typedef({
    productId: 'string',
    quantity: 'number',
  })[],
});

ruledef(
  Order,
  'calcTotal',
  {
    items: true,
  },
  (order) => {
    let total = 0;
    for (const item of order.items) {
      total += item.quantity * 10;
    }
    order.total = total;
  }
);
`,
    }

    for (const [filename, content] of Object.entries(testFiles)) {
      const filePath = path.join(tempDir, filename)
      await fs.writeFile(filePath, content, 'utf-8')
    }
  })

  afterEach(async () => {
    await fs.rm(tempDir, { recursive: true, force: true })
  })

  describe('基本命令', () => {
    it('应该显示版本信息', async () => {
      try {
        const { stdout } = await execAsync(`node ${cliPath} version`, {
          cwd: tempDir,
        })
        expect(stdout).toMatch(/\d+\.\d+\.\d+/)
      } catch (error) {
        // 如果 dist 不存在，跳过测试
        if (error instanceof Error && error.message.includes('ENOENT')) {
          console.log('CLI not built, skipping version test')
          return
        }
        throw error
      }
    })

    it('应该显示帮助信息', async () => {
      try {
        const { stdout } = await execAsync(`node ${cliPath} help`, {
          cwd: tempDir,
        })
        expect(stdout).toContain('Usage:')
        expect(stdout).toContain('Commands:')
        expect(stdout).toContain('analyze')
      } catch (error) {
        if (error instanceof Error && error.message.includes('ENOENT')) {
          console.log('CLI not built, skipping help test')
          return
        }
        throw error
      }
    })

    it('应该分析文件并输出到控制台', async () => {
      try {
        const { stdout } = await execAsync(
          `node ${cliPath} analyze ${path.join(tempDir, 'orders.ts')}`,
          { cwd: tempDir, maxBuffer: 10 * 1024 * 1024 },
        )

        expect(stdout).toContain('开始分析')
        expect(stdout).toContain('分析完成')
        expect(stdout).toContain('分析统计')
        expect(stdout).toContain('类型定义')
        expect(stdout).toContain('规则定义')
      } catch (error) {
        if (error instanceof Error && error.message.includes('ENOENT')) {
          console.log('CLI not built, skipping analyze test')
          return
        }
        throw error
      }
    })

    it('应该分析文件并输出到文件', async () => {
      try {
        const outputPath = path.join(tempDir, 'output.json')

        await execAsync(
          `node ${cliPath} analyze ${path.join(tempDir, 'orders.ts')} --output ${outputPath}`,
          { cwd: tempDir },
        )

        const exists = await fs
          .access(outputPath)
          .then(() => true)
          .catch(() => false)
        expect(exists).toBe(true)

        const content = await fs.readFile(outputPath, 'utf-8')
        const json = JSON.parse(content)
        expect(json.typedef).toBeDefined()
        expect(json.ruledef).toBeDefined()
      } catch (error) {
        if (error instanceof Error && error.message.includes('ENOENT')) {
          console.log('CLI not built, skipping output test')
          return
        }
        throw error
      }
    })

    it('应该支持 YAML 输出格式', async () => {
      try {
        const outputPath = path.join(tempDir, 'output.yaml')

        await execAsync(`node ${cliPath} analyze ${tempDir} --format yaml --output ${outputPath}`, {
          cwd: tempDir,
        })

        const exists = await fs
          .access(outputPath)
          .then(() => true)
          .catch(() => false)
        expect(exists).toBe(true)

        const content = await fs.readFile(outputPath, 'utf-8')
        expect(content).toContain('typedef:')
        expect(content).toContain('ruledef:')
      } catch (error) {
        if (error instanceof Error && error.message.includes('ENOENT')) {
          console.log('CLI not built, skipping yaml test')
          return
        }
        throw error
      }
    })

    it('应该支持仅分析模式', async () => {
      try {
        const { stdout } = await execAsync(`node ${cliPath} analyze ${tempDir} --analyze-only`, {
          cwd: tempDir,
        })

        expect(stdout).toContain('开始分析')
        expect(stdout).toContain('分析完成')
        expect(stdout).toContain('分析统计')
        // 不应该输出 JSON 对象
        expect(stdout).not.toMatch(/^\s*\{/)
      } catch (error) {
        if (error instanceof Error && error.message.includes('ENOENT')) {
          console.log('CLI not built, skipping analyze-only test')
          return
        }
        throw error
      }
    })

    it('应该支持排除模式', async () => {
      try {
        const testFilePath = path.join(tempDir, 'test.spec.ts')
        await fs.writeFile(testFilePath, '// 测试文件', 'utf-8')

        const { stdout } = await execAsync(
          `node ${cliPath} analyze ${tempDir} --exclude "**/*.spec.ts"`,
          { cwd: tempDir, maxBuffer: 10 * 1024 * 1024 },
        )

        expect(stdout).toContain('分析完成')
      } catch (error) {
        if (error instanceof Error && error.message.includes('ENOENT')) {
          console.log('CLI not built, skipping exclude test')
          return
        }
        throw error
      }
    })
  })

  describe('统计功能', () => {
    it('应该显示统计信息', async () => {
      try {
        const outputPath = path.join(tempDir, 'stats.json')

        await execAsync(`node ${cliPath} analyze ${tempDir} --output ${outputPath}`, {
          cwd: tempDir,
        })

        const { stdout } = await execAsync(`node ${cliPath} stats ${outputPath}`, { cwd: tempDir })

        expect(stdout).toContain('分析结果统计')
        expect(stdout).toContain('类型定义')
        expect(stdout).toContain('规则定义')
      } catch (error) {
        if (error instanceof Error && error.message.includes('ENOENT')) {
          console.log('CLI not built, skipping stats test')
          return
        }
        throw error
      }
    })
  })
})
