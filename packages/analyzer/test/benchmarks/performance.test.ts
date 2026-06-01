/**
 * 性能测试
 * 测试分析器的性能表现
 */

import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest'
import fs from 'fs/promises'
import path from 'path'
import os from 'os'

import { CoreAnalyzer } from '@/core/analyzer'
import { analyze } from '@/index'
import { createComplexProject } from '../fixtures/sample-project'
import { createTempDir, cleanupTempDir } from '../setup'

describe('性能测试', () => {
  let tempDir: string
  let performanceData: Array<{
    scale: number
    fileCount: number
    analysisTime: number
    memoryUsage: number
  }> = []

  beforeAll(async () => {
    // 禁用控制台输出以避免干扰性能测试
    vi.spyOn(console, 'log').mockImplementation(() => {})
    vi.spyOn(console, 'info').mockImplementation(() => {})
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterAll(async () => {
    // 恢复控制台输出
    vi.restoreAllMocks()

    // 输出性能报告
    console.log('\n📊 性能测试报告:')
    console.log('='.repeat(60))
    performanceData.forEach((data) => {
      console.log(`\n规模: ${data.scale}x`)
      console.log(`  文件数量: ${data.fileCount}`)
      console.log(`  分析时间: ${data.analysisTime}ms`)
      console.log(`  内存使用: ${(data.memoryUsage / 1024 / 1024).toFixed(2)} MB`)
      console.log(`  平均每文件: ${(data.analysisTime / data.fileCount).toFixed(2)}ms`)
    })
    console.log('='.repeat(60))
  })

  describe('小规模项目', () => {
    it('应该快速分析小型项目（< 10 文件）', async () => {
      tempDir = await createTempDir('perf-small-')
      await createComplexProject(tempDir, 1) // 1个模块，约4个文件

      const startTime = Date.now()
      const startMemory = process.memoryUsage().heapUsed

      const result = await analyze(tempDir)

      const endTime = Date.now()
      const endMemory = process.memoryUsage().heapUsed
      const analysisTime = endTime - startTime
      const memoryUsage = endMemory - startMemory

      // 收集性能数据
      performanceData.push({
        scale: 1,
        fileCount: result.meta.sourceFiles.length,
        analysisTime,
        memoryUsage,
      })

      // 验证结果
      expect(result.typedef.typeDefinitions).toBeDefined()
      expect(result.ruledef.ruleDefinitions).toBeDefined()

      // 性能断言
      expect(analysisTime).toBeLessThan(5000) // 应该在5秒内完成
      expect(memoryUsage).toBeLessThan(200 * 1024 * 1024) // 内存增加应该小于200MB

      await cleanupTempDir(tempDir)
    }, 10000) // 10秒超时
  })

  describe('中规模项目', () => {
    it('应该有效分析中型项目（10-50 文件）', async () => {
      tempDir = await createTempDir('perf-medium-')
      await createComplexProject(tempDir, 5) // 5个模块，约20个文件

      const startTime = Date.now()
      const startMemory = process.memoryUsage().heapUsed

      const result = await analyze(tempDir)

      const endTime = Date.now()
      const endMemory = process.memoryUsage().heapUsed
      const analysisTime = endTime - startTime
      const memoryUsage = endMemory - startMemory

      // 收集性能数据
      performanceData.push({
        scale: 5,
        fileCount: result.meta.sourceFiles.length,
        analysisTime,
        memoryUsage,
      })

      // 性能断言
      expect(analysisTime).toBeLessThan(15000) // 应该在15秒内完成
      expect(memoryUsage).toBeLessThan(500 * 1024 * 1024) // 内存增加应该小于500MB

      await cleanupTempDir(tempDir)
    }, 20000) // 20秒超时
  })

  describe('大规模项目', () => {
    it('应该能够处理大型项目（50+ 文件）', async () => {
      tempDir = await createTempDir('perf-large-')
      await createComplexProject(tempDir, 10) // 10个模块，约40个文件

      const startTime = Date.now()
      const startMemory = process.memoryUsage().heapUsed

      const result = await analyze(tempDir)

      const endTime = Date.now()
      const endMemory = process.memoryUsage().heapUsed
      const analysisTime = endTime - startTime
      const memoryUsage = endMemory - startMemory

      // 收集性能数据
      performanceData.push({
        scale: 10,
        fileCount: result.meta.sourceFiles.length,
        analysisTime,
        memoryUsage,
      })

      // 验证结果
      expect(Object.keys(result.typedef.typeDefinitions).length).toBeGreaterThan(0)

      // 性能断言（更宽松的限制）
      expect(analysisTime).toBeLessThan(30000) // 应该在30秒内完成

      await cleanupTempDir(tempDir)
    }, 40000) // 40秒超时
  })

  describe('缓存性能', () => {
    it('应该从缓存中受益', async () => {
      tempDir = await createTempDir('perf-cache-')
      await createComplexProject(tempDir, 3)

      // 第一次分析（冷缓存）
      const firstStart = Date.now()
      await analyze(tempDir)
      const firstTime = Date.now() - firstStart

      // 第二次分析（热缓存）
      const secondStart = Date.now()
      await analyze(tempDir)
      const secondTime = Date.now() - secondStart

      // 第三次分析（禁用缓存）
      const thirdStart = Date.now()
      await analyze(tempDir)
      const thirdTime = Date.now() - thirdStart

      // 缓存应该提升性能
      expect(secondTime).toBeLessThan(firstTime * 0.8) // 第二次应该比第一次快至少20%
      expect(thirdTime).toBeGreaterThan(secondTime * 1.2) // 禁用缓存应该更慢

      console.log(`缓存性能比较:`)
      console.log(`  第一次（冷缓存）: ${firstTime}ms`)
      console.log(`  第二次（热缓存）: ${secondTime}ms`)
      console.log(`  第三次（无缓存）: ${thirdTime}ms`)
      console.log(`  缓存提升: ${(((firstTime - secondTime) / firstTime) * 100).toFixed(1)}%`)

      await cleanupTempDir(tempDir)
    }, 30000)
  })

  describe('内存使用', () => {
    it('应该有合理的内存使用', async () => {
      tempDir = await createTempDir('perf-memory-')
      await createComplexProject(tempDir, 2)

      const analyzer = new CoreAnalyzer()

      // 监听内存使用
      const memorySamples: number[] = []
      const interval = setInterval(() => {
        memorySamples.push(process.memoryUsage().heapUsed)
      }, 100)

      try {
        await analyzer.analyze(tempDir)
      } finally {
        clearInterval(interval)
        analyzer.dispose()
      }

      // 计算内存使用统计
      const maxMemory = Math.max(...memorySamples)
      const minMemory = Math.min(...memorySamples)
      const avgMemory = memorySamples.reduce((a, b) => a + b, 0) / memorySamples.length
      const memoryIncrease = maxMemory - minMemory

      console.log(`内存使用统计:`)
      console.log(`  最小: ${(minMemory / 1024 / 1024).toFixed(2)} MB`)
      console.log(`  最大: ${(maxMemory / 1024 / 1024).toFixed(2)} MB`)
      console.log(`  平均: ${(avgMemory / 1024 / 1024).toFixed(2)} MB`)
      console.log(`  增加: ${(memoryIncrease / 1024 / 1024).toFixed(2)} MB`)

      // 内存增加应该有限
      expect(memoryIncrease).toBeLessThan(300 * 1024 * 1024) // 增加小于300MB

      await cleanupTempDir(tempDir)
    }, 20000)
  })

  describe('并发分析', () => {
    it('应该支持并发分析多个项目', async () => {
      const projects = await Promise.all(
        Array.from({ length: 3 }, async (_, i) => {
          const dir = await createTempDir(`perf-concurrent-${i}-`)
          await createComplexProject(dir, 1)
          return dir
        }),
      )

      const startTime = Date.now()

      // 并发分析多个项目
      const results = await Promise.all(projects.map((dir) => analyze(dir)))

      const totalTime = Date.now() - startTime

      // 验证所有结果
      results.forEach((result, i) => {
        expect(result.typedef.typeDefinitions).toBeDefined()
        console.log(`项目 ${i}: ${Object.keys(result.typedef.typeDefinitions).length} 类型`)
      })

      console.log(`并发分析 ${projects.length} 个项目耗时: ${totalTime}ms`)

      // 清理
      await Promise.all(projects.map(cleanupTempDir))
    }, 30000)
  })

  describe('增量分析性能', () => {
    it('应该比完整重新分析更快', async () => {
      tempDir = await createTempDir('perf-incremental-')
      await createComplexProject(tempDir, 5)

      // 第一次完整分析
      const fullStart = Date.now()
      const analyzer = new CoreAnalyzer()

      await analyzer.analyze(tempDir)
      const fullTime = Date.now() - fullStart

      // 修改一个文件
      const fileToModify = path.join(tempDir, 'src/module0/types.ts')
      const originalContent = await fs.readFile(fileToModify, 'utf-8')
      const modifiedContent = originalContent + '\n// 添加一行注释\n'
      await fs.writeFile(fileToModify, modifiedContent)

      // 等待文件系统稳定
      await new Promise((resolve) => setTimeout(resolve, 100))

      // 第二次分析（应该是增量的）
      const incrementalStart = Date.now()
      await analyzer.analyze(tempDir)
      const incrementalTime = Date.now() - incrementalStart

      analyzer.dispose()

      console.log(`增量分析性能:`)
      console.log(`  完整分析: ${fullTime}ms`)
      console.log(`  增量分析: ${incrementalTime}ms`)
      console.log(`  性能提升: ${(((fullTime - incrementalTime) / fullTime) * 100).toFixed(1)}%`)

      // 增量分析应该更快
      expect(incrementalTime).toBeLessThan(fullTime * 0.7) // 应该快至少30%

      await cleanupTempDir(tempDir)
    }, 30000)
  })
})
