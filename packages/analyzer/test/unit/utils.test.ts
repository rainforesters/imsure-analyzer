/**
 * 工具函数单元测试
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import fs from 'fs/promises'
import path from 'path'
import os from 'os'

// 导入要测试的工具
import { LocationHelper, IdGenerator, LocationCache, LocationValidator } from '@/utils/location'
import {
  Logger,
  LogLevel,
  ConsoleFormatter,
  JsonFormatter,
  MemoryHandler,
  LogManager,
} from '@/utils/logger'
import { FileUtils, PathUtils, FileCache } from '@/utils/file'

import type { Location } from '@/types'

describe('工具函数', () => {
  describe('位置处理工具 (location.ts)', () => {
    const testLocation: Location = {
      filePath: '/src/test.ts',
      startLine: 10,
      startColumn: 5,
      endLine: 12,
      endColumn: 20,
    }

    const testLocation2: Location = {
      filePath: '/src/test.ts',
      startLine: 11,
      startColumn: 1,
      endLine: 13,
      endColumn: 10,
    }

    describe('LocationHelper', () => {
      let locationHelper: LocationHelper

      beforeEach(() => {
        locationHelper = new LocationHelper({
          projectRoot: '/src',
          useRelativePaths: false,
        })
      })

      it('应该正确创建位置对象', () => {
        const location = locationHelper.fromRaw('/src/test.ts', 10, 5, 12, 20)

        expect(location).toEqual(testLocation)
      })

      it('应该正确合并位置', () => {
        const merged = locationHelper.merge(testLocation, testLocation2)

        expect(merged).toEqual({
          filePath: '/src/test.ts',
          startLine: 10,
          startColumn: 5,
          endLine: 13,
          endColumn: 10,
        })
      })

      it('合并不同文件的位置应该抛出错误', () => {
        const location3: Location = {
          filePath: '/src/other.ts',
          startLine: 1,
          startColumn: 1,
          endLine: 1,
          endColumn: 10,
        }

        expect(() => locationHelper.merge(testLocation, location3)).toThrow()
      })

      it('应该正确检查包含关系', () => {
        const outer: Location = {
          filePath: '/src/test.ts',
          startLine: 1,
          startColumn: 1,
          endLine: 20,
          endColumn: 50,
        }

        const inner: Location = {
          filePath: '/src/test.ts',
          startLine: 10,
          startColumn: 5,
          endLine: 12,
          endColumn: 20,
        }

        expect(locationHelper.contains(outer, inner)).toBe(true)
        expect(locationHelper.contains(inner, outer)).toBe(false)
      })

      it('应该正确检查重叠关系', () => {
        expect(locationHelper.overlaps(testLocation, testLocation2)).toBe(true)

        const nonOverlapping: Location = {
          filePath: '/src/test.ts',
          startLine: 20,
          startColumn: 1,
          endLine: 25,
          endColumn: 10,
        }

        expect(locationHelper.overlaps(testLocation, nonOverlapping)).toBe(false)
      })

      it('应该正确格式化位置', () => {
        expect(locationHelper.format(testLocation)).toBe('/src/test.ts:10:5-12:20')
        expect(locationHelper.format(testLocation, false)).toBe('10:5-12:20')

        const singleLine: Location = {
          filePath: '/src/test.ts',
          startLine: 10,
          startColumn: 5,
          endLine: 10,
          endColumn: 20,
        }

        expect(locationHelper.format(singleLine)).toBe('/src/test.ts:10:5-20')
      })

      it('应该正确获取行范围', () => {
        const lineRange = locationHelper.getLineRange(testLocation)
        expect(lineRange).toBe(3)
      })

      it('应该获取配置', () => {
        const config = locationHelper.getConfig()
        expect(config.useRelativePaths).toBe(false)
      })
    })

    describe('IdGenerator', () => {
      let idGenerator: IdGenerator
      let locationHelper: LocationHelper

      beforeEach(() => {
        idGenerator = new IdGenerator({
          projectRoot: '/src',
          useRelativePaths: false,
        })
        locationHelper = new LocationHelper()
      })

      it('应该正确生成类型ID', () => {
        const id = idGenerator.generateTypeId('/src/test.ts', testLocation, 'User')

        expect(id).toBe('/src/test.ts:10:5:User')
      })

      it('应该正确生成匿名类型ID', () => {
        const id = idGenerator.generateAnonymousTypeId('/src/test.ts', testLocation)
        expect(id).toBe('/src/test.ts:10:5:@anonymous')
      })

      it('应该正确生成规则ID', () => {
        const id = idGenerator.generateRuleId('/src/test.ts', testLocation, 'calcTotal')

        expect(id).toBe('/src/test.ts:10:5:calcTotal')
      })

      it('应该正确生成外部类型ID', () => {
        const id = idGenerator.generateExternalTypeId('__builtin__', 'string')
        expect(id).toBe('__builtin__:0:0:string')
      })

      it('应该正确解析ID', () => {
        const parsed = idGenerator.parseId('/src/test.ts:10:5:User')

        expect(parsed).toEqual({
          filePath: '/src/test.ts',
          startLine: 10,
          startColumn: 5,
          name: 'User',
          isRelativePath: false,
        })
      })

      it('应该正确判断外部类型ID', () => {
        expect(idGenerator.isExternalTypeId('__builtin__:0:0:string')).toBe(true)
        expect(idGenerator.isExternalTypeId('/src/test.ts:10:5:User')).toBe(false)
      })

      it('应该正确判断匿名类型ID', () => {
        expect(idGenerator.isAnonymousTypeId('/src/test.ts:10:5:@anonymous')).toBe(true)
        expect(idGenerator.isAnonymousTypeId('/src/test.ts:10:5:User')).toBe(false)
      })

      it('应该从ID创建位置', () => {
        const location = idGenerator.locationFromId('/src/test.ts:10:5:User')
        expect(location.filePath).toBe('/src/test.ts')
        expect(location.startLine).toBe(10)
        expect(location.startColumn).toBe(5)
      })
    })

    describe('LocationCache', () => {
      let cache: LocationCache
      let idGenerator: IdGenerator

      beforeEach(() => {
        idGenerator = new IdGenerator()
        cache = new LocationCache(idGenerator)
      })

      it('应该正确缓存和获取位置', () => {
        cache.set('test-id', testLocation)

        expect(cache.get('test-id')).toEqual(testLocation)
        expect(cache.size).toBe(1)
      })

      it('应该根据位置查找ID', () => {
        cache.set('test-id', testLocation)

        const foundId = cache.findIdByLocation(testLocation)
        expect(foundId).toBe('test-id')
      })

      it('应该检查位置是否已缓存', () => {
        cache.set('test-id', testLocation)

        expect(cache.hasLocation(testLocation)).toBe(true)

        const otherLocation: Location = {
          filePath: '/src/other.ts',
          startLine: 1,
          startColumn: 1,
          endLine: 1,
          endColumn: 10,
        }

        expect(cache.hasLocation(otherLocation)).toBe(false)
      })

      it('应该正确清除缓存', () => {
        cache.set('test-id1', testLocation)
        cache.set('test-id2', testLocation2)

        expect(cache.size).toBe(2)

        cache.clear()
        expect(cache.size).toBe(0)
      })

      it('应该获取所有ID', () => {
        cache.set('id1', testLocation)
        cache.set('id2', testLocation2)

        const ids = cache.ids
        expect(ids).toContain('id1')
        expect(ids).toContain('id2')
      })
    })

    describe('LocationValidator', () => {
      it('应该验证有效的位置', () => {
        const errors = LocationValidator.validate(testLocation)
        expect(errors).toHaveLength(0)
        expect(LocationValidator.isComplete(testLocation)).toBe(true)
      })

      it('应该检测无效的位置', () => {
        const invalidLocation: Location = {
          filePath: '',
          startLine: 0,
          startColumn: 0,
          endLine: -1,
          endColumn: -1,
        }

        const errors = LocationValidator.validate(invalidLocation)
        expect(errors.length).toBeGreaterThan(0)
        expect(LocationValidator.isComplete(invalidLocation)).toBe(false)
      })

      it('应该规范化位置', () => {
        const reversedLocation: Location = {
          filePath: '/src/test.ts',
          startLine: 20,
          startColumn: 30,
          endLine: 10,
          endColumn: 5,
        }

        const normalized = LocationValidator.normalize(reversedLocation)

        expect(normalized.startLine).toBeLessThanOrEqual(normalized.endLine)
        if (normalized.startLine === normalized.endLine) {
          expect(normalized.startColumn).toBeLessThanOrEqual(normalized.endColumn)
        }
      })
    })
  })

  describe('日志工具 (logger.ts)', () => {
    describe('ConsoleFormatter', () => {
      let formatter: ConsoleFormatter

      beforeEach(() => {
        formatter = new ConsoleFormatter()
      })

      it('应该正确格式化日志条目', () => {
        const entry = {
          timestamp: new Date('2023-01-01T00:00:00Z'),
          level: LogLevel.INFO,
          message: 'Test message',
          source: 'test',
        }

        const formatted = formatter.format(entry)
        expect(formatted).toContain('[2023-01-01 00:00:00]')
        expect(formatted).toContain('INFO')
        expect(formatted).toContain('[test]')
        expect(formatted).toContain('Test message')
      })

      it('应该包含位置信息', () => {
        const entry = {
          timestamp: new Date('2023-01-01T00:00:00Z'),
          level: LogLevel.ERROR,
          message: 'Test error',
          location: {
            filePath: '/src/test.ts',
            startLine: 10,
            startColumn: 5,
            endLine: 10,
            endColumn: 20,
          },
        }

        const formatted = formatter.format(entry)
        expect(formatted).toContain('at test.ts:10:5')
      })
    })

    describe('JsonFormatter', () => {
      let formatter: JsonFormatter

      beforeEach(() => {
        formatter = new JsonFormatter()
      })

      it('应该正确格式化为 JSON', () => {
        const entry = {
          timestamp: new Date('2023-01-01T00:00:00Z'),
          level: LogLevel.WARN,
          message: 'Test warning',
          data: { foo: 'bar' },
        }

        const formatted = formatter.format(entry)
        const parsed = JSON.parse(formatted)

        expect(parsed.timestamp).toBe('2023-01-01T00:00:00.000Z')
        expect(parsed.level).toBe('WARN')
        expect(parsed.message).toBe('Test warning')
        expect(parsed.data).toEqual({ foo: 'bar' })
      })
    })

    describe('MemoryHandler', () => {
      let handler: MemoryHandler

      beforeEach(() => {
        handler = new MemoryHandler()
      })

      it('应该存储日志条目', () => {
        const entry = {
          timestamp: new Date(),
          level: LogLevel.INFO,
          message: 'Test message',
        }

        handler.handle(entry)

        expect(handler.entries).toHaveLength(1)
        expect(handler.entries[0]).toEqual(entry)
      })

      it('应该根据级别过滤', () => {
        handler.handle({ timestamp: new Date(), level: LogLevel.INFO, message: 'Info' })
        handler.handle({ timestamp: new Date(), level: LogLevel.DEBUG, message: 'Debug' })
        handler.handle({ timestamp: new Date(), level: LogLevel.WARN, message: 'Warn' })

        const infoEntries = handler.filterByLevel(LogLevel.INFO)
        expect(infoEntries).toHaveLength(1)
        expect(infoEntries[0].message).toBe('Info')
      })

      it('应该清除条目', () => {
        handler.handle({ timestamp: new Date(), level: LogLevel.INFO, message: 'Test' })
        expect(handler.entries).toHaveLength(1)

        handler.clear()
        expect(handler.entries).toHaveLength(0)
      })

      it('应该获取消息列表', () => {
        handler.handle({ timestamp: new Date(), level: LogLevel.INFO, message: 'Msg1' })
        handler.handle({ timestamp: new Date(), level: LogLevel.INFO, message: 'Msg2' })

        const messages = handler.getMessages()
        expect(messages).toEqual(['Msg1', 'Msg2'])
      })
    })

    describe('Logger', () => {
      let logger: Logger
      let memoryHandler: MemoryHandler

      beforeEach(() => {
        logger = new Logger('test', { level: LogLevel.TRACE })
        memoryHandler = new MemoryHandler(LogLevel.TRACE)
        logger.addHandler(memoryHandler)
      })

      it('应该记录不同级别的日志', () => {
        logger.error('Error message')
        logger.warn('Warning message')
        logger.info('Info message')
        logger.debug('Debug message')
        logger.trace('Trace message')

        expect(memoryHandler.entries).toHaveLength(5)
        expect(memoryHandler.entries[0].level).toBe(LogLevel.ERROR)
        expect(memoryHandler.entries[1].level).toBe(LogLevel.WARN)
        expect(memoryHandler.entries[2].level).toBe(LogLevel.INFO)
        expect(memoryHandler.entries[3].level).toBe(LogLevel.DEBUG)
        expect(memoryHandler.entries[4].level).toBe(LogLevel.TRACE)
      })

      it('应该尊重最小日志级别', () => {
        logger.setLevel(LogLevel.WARN)

        logger.error('Error message')
        logger.warn('Warning message')
        logger.info('Info message')

        expect(memoryHandler.entries).toHaveLength(2)
        const levels = memoryHandler.entries.map((e) => e.level)
        expect(levels).not.toContain(LogLevel.INFO)
      })

      it('应该创建子日志器', () => {
        const childLogger = logger.createChild('child')
        childLogger.info('Child message')

        expect(memoryHandler.entries).toHaveLength(1)
        expect(memoryHandler.entries[0].source).toBe('child')
      })
    })

    describe('LogManager', () => {
      let manager: LogManager

      beforeEach(() => {
        manager = LogManager.getInstance()
      })

      afterEach(() => {
        manager.closeAll()
      })

      it('应该是单例', () => {
        const instance1 = LogManager.getInstance()
        const instance2 = LogManager.getInstance()

        expect(instance1).toBe(instance2)
      })

      it('应该获取或创建日志器', () => {
        const logger1 = manager.getLogger('test')
        const logger2 = manager.getLogger('test')

        expect(logger1).toBe(logger2)

        const logger3 = manager.getLogger('other')
        expect(logger3).not.toBe(logger1)
      })

      it('应该设置全局日志级别', () => {
        const logger = manager.getLogger('test')
        const memoryHandler = new MemoryHandler(LogLevel.TRACE)
        logger.addHandler(memoryHandler)

        manager.setGlobalLevel(LogLevel.ERROR)

        logger.error('Error message')
        logger.warn('Warning message')
        logger.info('Info message')

        expect(memoryHandler.entries).toHaveLength(1)
        expect(memoryHandler.entries[0].level).toBe(LogLevel.ERROR)
      })
    })
  })

  describe('文件处理工具 (file.ts)', () => {
    let tempDir: string

    beforeEach(async () => {
      tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'analyzer-test-'))
    })

    afterEach(async () => {
      await fs.rm(tempDir, { recursive: true, force: true })
    })

    describe('FileCache', () => {
      let cache: FileCache

      beforeEach(() => {
        cache = new FileCache(2, 1000)
      })

      it('应该缓存和获取内容', () => {
        cache.set('key1', 'content1')
        cache.set('key2', 'content2')

        expect(cache.get('key1')).toBe('content1')
        expect(cache.get('key2')).toBe('content2')
        expect(cache.size).toBe(2)
      })

      it('应该移除最旧的条目当缓存满时', () => {
        cache.set('key1', 'content1')
        cache.set('key2', 'content2')
        cache.set('key3', 'content3')

        expect(cache.get('key1')).toBeNull()
        expect(cache.get('key2')).toBe('content2')
        expect(cache.get('key3')).toBe('content3')
        expect(cache.size).toBe(2)
      })

      it('应该使缓存条目过期', async () => {
        cache.set('key1', 'content1')

        await new Promise((resolve) => setTimeout(resolve, 1100))

        expect(cache.get('key1')).toBeNull()
      })

      it('应该清理过期缓存', async () => {
        cache.set('key1', 'content1')

        await new Promise((resolve) => setTimeout(resolve, 1100))

        cache.set('key2', 'content2')
        cache.cleanup()

        expect(cache.get('key1')).toBeNull()
        expect(cache.get('key2')).toBe('content2')
        expect(cache.size).toBe(1)
      })
    })

    describe('FileUtils', () => {
      it('应该读取和写入文件', async () => {
        const testFilePath = path.join(tempDir, 'test.txt')
        const testContent = 'Hello, World!'

        await FileUtils.writeFile(testFilePath, testContent)

        const content = await FileUtils.readFile(testFilePath)
        expect(content).toBe(testContent)
      })

      it('应该读取文件为行数组', async () => {
        const testFilePath = path.join(tempDir, 'test.txt')
        const testContent = 'Line 1\nLine 2\nLine 3'

        await FileUtils.writeFile(testFilePath, testContent)

        const lines = await FileUtils.readFileLines(testFilePath)
        expect(lines).toEqual(['Line 1', 'Line 2', 'Line 3'])
      })

      it('应该获取文件信息', async () => {
        const testFilePath = path.join(tempDir, 'test.txt')
        await FileUtils.writeFile(testFilePath, 'test')

        const info = await FileUtils.getFileInfo(testFilePath)

        expect(info.path).toBe(testFilePath)
        expect(info.size).toBeGreaterThan(0)
        expect(info.type).toBe('file')
        expect(info.extension).toBe('.txt')
      })

      it('应该检查文件是否存在', async () => {
        const existingFile = path.join(tempDir, 'exists.txt')
        await FileUtils.writeFile(existingFile, 'test')

        const nonExistingFile = path.join(tempDir, 'not-exists.txt')

        expect(await FileUtils.exists(existingFile)).toBe(true)
        expect(await FileUtils.exists(nonExistingFile)).toBe(false)
      })

      it('应该查找文件', async () => {
        const subDir = path.join(tempDir, 'subdir')
        await fs.mkdir(subDir)

        await FileUtils.writeFile(path.join(tempDir, 'file1.ts'), '// file1')
        await FileUtils.writeFile(path.join(tempDir, 'file2.js'), '// file2')
        await FileUtils.writeFile(path.join(tempDir, 'file3.txt'), 'text file')
        await FileUtils.writeFile(path.join(subDir, 'file4.ts'), '// file4')

        const files = await FileUtils.findFiles(tempDir, {
          extensions: ['.ts', '.js'],
          exclude: [],
        })

        expect(files).toHaveLength(3)
        expect(files.some((f) => f.endsWith('file1.ts'))).toBe(true)
        expect(files.some((f) => f.endsWith('file2.js'))).toBe(true)
        expect(files.some((f) => f.endsWith('file4.ts'))).toBe(true)
        expect(files.some((f) => f.endsWith('file3.txt'))).toBe(false)
      })

      it('应该获取源文件', async () => {
        await FileUtils.writeFile(path.join(tempDir, 'source.ts'), '// source')
        await FileUtils.writeFile(path.join(tempDir, 'test.spec.ts'), '// test')

        const sourceFiles = await FileUtils.getSourceFiles(tempDir)

        expect(sourceFiles).toHaveLength(1)
        expect(sourceFiles[0]).toMatch(/source\.ts$/)
      })

      it('应该确保目录存在', async () => {
        const nestedDir = path.join(tempDir, 'a', 'b', 'c')

        await FileUtils.ensureDirectory(nestedDir)

        const exists = await FileUtils.exists(nestedDir)
        expect(exists).toBe(true)
      })

      it('应该获取文件哈希', async () => {
        const testFilePath = path.join(tempDir, 'test.txt')
        const content = 'Hello, World!'

        await FileUtils.writeFile(testFilePath, content)

        const hash1 = await FileUtils.getFileHash(testFilePath)
        const hash2 = await FileUtils.getFileHash(testFilePath)

        expect(hash1).toBe(hash2)
        expect(hash1).toMatch(/^[a-f0-9]{32}$/)
      })
    })

    describe('PathUtils', () => {
      it('应该检查源文件', () => {
        expect(PathUtils.isSourceFile('/path/to/file.ts')).toBe(true)
        expect(PathUtils.isSourceFile('/path/to/file.js')).toBe(true)
        expect(PathUtils.isSourceFile('/path/to/file.tsx')).toBe(true)
        expect(PathUtils.isSourceFile('/path/to/file.jsx')).toBe(true)
        expect(PathUtils.isSourceFile('/path/to/file.txt')).toBe(false)
      })

      it('应该检查测试文件', () => {
        expect(PathUtils.isTestFile('/path/to/file.test.ts')).toBe(true)
        expect(PathUtils.isTestFile('/path/to/file.spec.js')).toBe(true)
        expect(PathUtils.isTestFile('/path/to/file.ts')).toBe(false)
        expect(PathUtils.isTestFile('/path/to/component.test.tsx')).toBe(true)
      })

      it('应该解析导入路径', () => {
        const fromFile = '/src/components/Button.ts'

        expect(PathUtils.resolveImportPath('./types', fromFile)).toBe(
          path.join('/src/components', 'types'),
        )

        expect(PathUtils.resolveImportPath('../utils', fromFile)).toBe(path.join('/src', 'utils'))

        expect(PathUtils.resolveImportPath('/src/types', fromFile)).toBe('/src/types')

        expect(PathUtils.resolveImportPath('react', fromFile)).toBeNull()
      })

      it('应该将文件路径转换为模块名', () => {
        const moduleName = PathUtils.filePathToModuleName('/src/components/Button.ts')
        expect(moduleName).toContain('src/components/Button')

        const relativeName = PathUtils.filePathToModuleName(
          '/project/src/components/Button.tsx',
          '/project',
        )
        expect(relativeName).toContain('src/components/Button')
      })

      it('应该获取共同前缀路径', () => {
        const paths = [
          '/src/components/Button.ts',
          '/src/components/Input.ts',
          '/src/utils/helpers.ts',
        ]

        const commonPrefix = PathUtils.getCommonPrefix(paths)
        expect(commonPrefix).toBe('/src')
      })

      it('应该获取相对路径', () => {
        const relative = PathUtils.relativePath('/src/components', '/src/components/Button.ts')
        expect(relative).toBe('Button.ts')
      })
    })
  })
})
