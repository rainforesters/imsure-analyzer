/**
 * 测试环境配置
 * 设置全局测试配置、模拟、断言扩展等
 */

import fs from 'fs/promises'
import os from 'os'
import path from 'path'
import { afterEach, beforeEach, vi } from 'vitest'

// 设置测试超时时间
vi.setConfig({
  testTimeout: 30000, // 30秒
  hookTimeout: 60000, // 60秒
})

// 全局测试夹具目录
let globalTempDir: string | null = null

/**
 * 创建临时目录
 */
export async function createTempDir(prefix = 'test-'): Promise<string> {
  const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), prefix))
  return tempDir
}

/**
 * 获取全局临时目录
 */
export async function getGlobalTempDir(): Promise<string> {
  if (!globalTempDir) {
    globalTempDir = await createTempDir('global-test-')
  }
  return globalTempDir
}

/**
 * 清理临时目录
 */
export async function cleanupTempDir(dirPath: string): Promise<void> {
  try {
    await fs.rm(dirPath, { recursive: true, force: true })
  } catch (error) {
    // 忽略清理错误
    console.warn(`清理临时目录失败: ${dirPath}`, error)
  }
}

/**
 * 创建测试文件
 */
export async function createTestFile(
  dirPath: string,
  filename: string,
  content: string,
): Promise<string> {
  const filePath = path.join(dirPath, filename)
  await fs.writeFile(filePath, content, 'utf-8')
  return filePath
}

/**
 * 创建测试 TypeScript 项目
 */
export async function createTestProject(
  dirPath: string,
  files: Record<string, string>,
): Promise<void> {
  for (const [filename, content] of Object.entries(files)) {
    await createTestFile(dirPath, filename, content)
  }
}

/**
 * 等待文件系统稳定
 */
export async function waitForFsStability(ms = 100): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms))
}

// 全局 beforeEach 和 afterEach
beforeEach(async () => {
  // 重置所有模拟
  vi.clearAllMocks()

  // 确保每个测试有独立的临时目录
  globalTempDir = null
})

afterEach(async () => {
  // 清理全局临时目录
  if (globalTempDir) {
    await cleanupTempDir(globalTempDir)
    globalTempDir = null
  }
})

// 自定义断言扩展
import { expect } from 'vitest'

// 扩展 expect 以支持位置验证
expect.extend({
  toBeValidLocation(location: any) {
    const { isNot } = this

    const valid =
      location &&
      typeof location === 'object' &&
      typeof location.filePath === 'string' &&
      typeof location.startLine === 'number' &&
      typeof location.startColumn === 'number' &&
      typeof location.endLine === 'number' &&
      typeof location.endColumn === 'number' &&
      location.startLine >= 1 &&
      location.startColumn >= 1 &&
      location.endLine >= location.startLine &&
      (location.endLine > location.startLine || location.endColumn >= location.startColumn)

    return {
      pass: valid,
      message: () =>
        `${isNot ? '不应该' : '应该'}是有效的位置信息，但是收到: ${JSON.stringify(location)}`,
    }
  },

  toBeValidTypeId(id: any) {
    const { isNot } = this

    const valid =
      typeof id === 'string' &&
      // 本地类型ID格式: file:line:column:name
      (/^[^:]+:\d+:\d+:[^:]+$/.test(id) ||
        // 外部类型ID格式: module:0:0:name
        /^[^:]+:0:0:[^:]+$/.test(id) ||
        // 匿名类型ID包含 @anonymous
        id.includes('@anonymous'))

    return {
      pass: valid,
      message: () => `${isNot ? '不应该' : '应该'}是有效的类型ID，但是收到: ${id}`,
    }
  },

  toHaveMetaSymbols(node: any, symbols: string[]) {
    const { isNot } = this

    if (!node || !node.metaSymbols) {
      return {
        pass: false,
        message: () => '节点没有元符号',
      }
    }

    const hasAllSymbols = symbols.every((symbol) =>
      node.metaSymbols.some((s: any) => s.name === symbol),
    )

    return {
      pass: hasAllSymbols,
      message: () =>
        `节点${isNot ? '不应该' : '应该'}包含元符号: ${symbols.join(', ')}` +
        `，实际包含: ${node.metaSymbols.map((s: any) => s.name).join(', ')}`,
    }
  },

  toBeAnalysisError(error: any) {
    const { isNot } = this

    const valid =
      error &&
      typeof error === 'object' &&
      typeof error.code === 'string' &&
      typeof error.message === 'string' &&
      typeof error.severity === 'string' &&
      ['error', 'warning'].includes(error.severity)

    return {
      pass: valid,
      message: () =>
        `${isNot ? '不应该' : '应该'}是有效的分析错误，但是收到: ${JSON.stringify(error)}`,
    }
  },
})

// 声明自定义匹配器的类型
declare global {
  namespace jest {
    interface Matchers<R> {
      toBeValidLocation(): R
      toBeValidTypeId(): R
      toHaveMetaSymbols(symbols: string[]): R
      toBeAnalysisError(): R
    }
  }
}
