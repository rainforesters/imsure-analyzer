/**
 * 文件处理工具
 * 提供文件读取、路径处理、文件查找等功能
 */

import { createReadStream } from 'fs'
import fs from 'fs/promises'
import path from 'path'
import { createInterface } from 'readline'
import { pipeline } from 'stream'
import { promisify } from 'util'
import pm from 'picomatch'

const streamPipeline = promisify(pipeline)

/**
 * 文件信息
 */
export interface FileInfo {
  /** 文件路径 */
  path: string
  /** 文件大小（字节） */
  size: number
  /** 最后修改时间 */
  modifiedAt: Date
  /** 文件类型 */
  type: 'file' | 'directory' | 'symlink'
  /** 文件扩展名 */
  extension: string
}

/**
 * 文件读取选项
 */
export interface ReadFileOptions {
  /** 文件编码，默认 utf-8 */
  encoding?: BufferEncoding
  /** 是否缓存读取结果 */
  cache?: boolean
  /** 缓存键，默认使用文件路径 */
  cacheKey?: string
}

/**
 * 文件查找选项
 */
export interface FindFilesOptions {
  /** 要包含的文件扩展名 */
  extensions?: string[]
  /** 要排除的文件模式 */
  exclude?: string[]
  /** 最大递归深度，默认 Infinity */
  maxDepth?: number
  /** 是否包含隐藏文件，默认 false */
  includeHidden?: boolean
  /** 是否包含符号链接，默认 false */
  followSymlinks?: boolean
}

/**
 * 文件缓存管理器
 */
export class FileCache {
  private cache = new Map<string, { content: string; timestamp: Date }>()
  private maxSize: number
  private ttl: number // 生存时间（毫秒）

  constructor(maxSize: number = 100, ttl: number = 5 * 60 * 1000) {
    this.maxSize = maxSize
    this.ttl = ttl
  }

  /**
   * 获取缓存的文件内容
   */
  get(filePath: string): string | null {
    const cached = this.cache.get(filePath)

    if (!cached) {
      return null
    }

    // 检查是否过期
    const now = new Date()
    if (now.getTime() - cached.timestamp.getTime() > this.ttl) {
      this.cache.delete(filePath)
      return null
    }

    return cached.content
  }

  /**
   * 设置缓存
   */
  set(filePath: string, content: string): void {
    // 如果缓存已满，移除最旧的条目
    if (this.cache.size >= this.maxSize) {
      const oldestKey = this.cache.keys().next().value
      if (oldestKey) {
        this.cache.delete(oldestKey)
      }
    }

    this.cache.set(filePath, {
      content,
      timestamp: new Date(),
    })
  }

  /**
   * 清除缓存
   */
  clear(): void {
    this.cache.clear()
  }

  /**
   * 移除指定文件的缓存
   */
  invalidate(filePath: string): void {
    this.cache.delete(filePath)
  }

  /**
   * 获取缓存大小
   */
  get size(): number {
    return this.cache.size
  }

  /**
   * 清理过期缓存
   */
  cleanup(): void {
    const now = new Date()
    for (const [key, value] of this.cache.entries()) {
      if (now.getTime() - value.timestamp.getTime() > this.ttl) {
        this.cache.delete(key)
      }
    }
  }
}

/**
 * 文件工具类
 */
export class FileUtils {
  private static fileCache = new FileCache()

  /**
   * 读取文件内容
   */
  static async readFile(filePath: string, options: ReadFileOptions = {}): Promise<string> {
    const { encoding = 'utf-8', cache = true, cacheKey = filePath } = options

    // 尝试从缓存读取
    if (cache) {
      const cached = this.fileCache.get(cacheKey)
      if (cached) {
        return cached
      }
    }

    try {
      const content = await fs.readFile(filePath, { encoding })

      // 缓存结果
      if (cache) {
        this.fileCache.set(cacheKey, content)
      }

      return content
    } catch (error) {
      throw new Error(
        `Failed to read file ${filePath}: ${error instanceof Error ? error.message : String(error)}`,
      )
    }
  }

  /**
   * 读取文件为行数组
   */
  static async readFileLines(filePath: string, maxLines?: number): Promise<string[]> {
    const lines: string[] = []
    const fileStream = createReadStream(filePath, { encoding: 'utf-8' })
    const rl = createInterface({
      input: fileStream,
      crlfDelay: Infinity,
    })

    try {
      for await (const line of rl) {
        lines.push(line)
        if (maxLines && lines.length >= maxLines) {
          break
        }
      }
    } finally {
      rl.close()
    }

    return lines
  }

  /**
   * 获取文件信息
   */
  static async getFileInfo(filePath: string): Promise<FileInfo> {
    try {
      const stats = await fs.stat(filePath)
      const ext = path.extname(filePath).toLowerCase()

      return {
        path: filePath,
        size: stats.size,
        modifiedAt: stats.mtime,
        type: stats.isDirectory() ? 'directory' : stats.isSymbolicLink() ? 'symlink' : 'file',
        extension: ext,
      }
    } catch (error) {
      throw new Error(
        `Failed to get file info for ${filePath}: ${error instanceof Error ? error.message : String(error)}`,
      )
    }
  }

  /**
   * 检查文件是否存在
   */
  static async exists(filePath: string): Promise<boolean> {
    try {
      await fs.access(filePath)
      return true
    } catch {
      return false
    }
  }

  /**
   * 查找文件
   */
  static async findFiles(startDir: string, options: FindFilesOptions = {}): Promise<string[]> {
    const {
      extensions = ['.ts', '.js', '.tsx', '.jsx'],
      exclude = [],
      maxDepth = Infinity,
      includeHidden = false,
      followSymlinks = false,
    } = options

    const results: string[] = []

    const search = async (currentDir: string, depth: number): Promise<void> => {
      if (depth > maxDepth) {
        return
      }

      try {
        const entries = await fs.readdir(currentDir, { withFileTypes: true })

        for (const entry of entries) {
          const entryPath = path.join(currentDir, entry.name)

          // 检查是否排除隐藏文件
          if (!includeHidden && entry.name.startsWith('.')) {
            continue
          }

          // 检查是否排除特定模式
          const shouldExclude = exclude.some((pattern) => {
            const relativePath = path.relative(startDir, entryPath)
            return this.matchesPattern(relativePath, pattern)
          })

          if (shouldExclude) {
            continue
          }

          if (entry.isDirectory()) {
            await search(entryPath, depth + 1)
          } else if (entry.isFile()) {
            const ext = path.extname(entry.name).toLowerCase()
            if (extensions.includes(ext)) {
              results.push(entryPath)
            }
          } else if (entry.isSymbolicLink() && followSymlinks) {
            try {
              const stats = await fs.stat(entryPath)
              if (stats.isDirectory()) {
                await search(entryPath, depth + 1)
              } else if (stats.isFile()) {
                const ext = path.extname(entry.name).toLowerCase()
                if (extensions.includes(ext)) {
                  results.push(entryPath)
                }
              }
            } catch (error) {
              // 忽略无法访问的符号链接
              continue
            }
          }
        }
      } catch (error) {
        // 忽略无法访问的目录
        return
      }
    }

    await search(startDir, 0)
    return results
  }

  /**
   * 将相对路径解析为绝对路径
   */
  static resolvePath(filePath: string, baseDir?: string): string {
    if (path.isAbsolute(filePath)) {
      return path.normalize(filePath)
    }

    const base = baseDir || process.cwd()
    return path.resolve(base, filePath)
  }

  /**
   * 获取相对路径
   */
  static relativePath(from: string, to: string): string {
    return path.relative(from, to)
  }

  /**
   * 规范化路径
   */
  static normalizePath(filePath: string): string {
    return path.normalize(filePath)
  }

  /**
   * 获取目录中的所有 TypeScript/JavaScript 文件
   */
  static async getSourceFiles(dirPath: string, options: FindFilesOptions = {}): Promise<string[]> {
    const defaultOptions: FindFilesOptions = {
      extensions: ['.ts', '.js', '.tsx', '.jsx'],
      exclude: ['node_modules/**', 'dist/**', '**/*.test.*', '**/*.spec.*'],
      maxDepth: Infinity,
      includeHidden: false,
      followSymlinks: false,
    }

    const finalOptions = { ...defaultOptions, ...options }
    return this.findFiles(dirPath, finalOptions)
  }

  /**
   * 创建目录（如果不存在）
   */
  static async ensureDirectory(dirPath: string): Promise<void> {
    try {
      await fs.mkdir(dirPath, { recursive: true })
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') {
        throw error
      }
    }
  }

  /**
   * 写入文件
   */
  static async writeFile(
    filePath: string,
    content: string,
    options: { encoding?: BufferEncoding } = {},
  ): Promise<void> {
    const { encoding = 'utf-8' } = options

    // 确保目录存在
    const dirPath = path.dirname(filePath)
    await this.ensureDirectory(dirPath)

    try {
      await fs.writeFile(filePath, content, { encoding })
      // 使缓存失效
      this.fileCache.invalidate(filePath)
    } catch (error) {
      throw new Error(
        `Failed to write file ${filePath}: ${error instanceof Error ? error.message : String(error)}`,
      )
    }
  }

  /**
   * 复制文件
   */
  static async copyFile(source: string, destination: string): Promise<void> {
    try {
      await this.ensureDirectory(path.dirname(destination))
      await fs.copyFile(source, destination)
      // 使缓存失效
      this.fileCache.invalidate(destination)
    } catch (error) {
      throw new Error(
        `Failed to copy file from ${source} to ${destination}: ${error instanceof Error ? error.message : String(error)}`,
      )
    }
  }

  /**
   * 删除文件
   */
  static async deleteFile(filePath: string): Promise<void> {
    try {
      await fs.unlink(filePath)
      // 使缓存失效
      this.fileCache.invalidate(filePath)
    } catch (error) {
      throw new Error(
        `Failed to delete file ${filePath}: ${error instanceof Error ? error.message : String(error)}`,
      )
    }
  }

  /**
   * 清理目录中的旧文件
   */
  static async cleanupOldFiles(dirPath: string, maxAgeMs: number): Promise<void> {
    try {
      const files = await fs.readdir(dirPath, { withFileTypes: true })
      const now = Date.now()

      for (const file of files) {
        if (file.isFile()) {
          const filePath = path.join(dirPath, file.name)
          const stats = await fs.stat(filePath)
          const age = now - stats.mtime.getTime()

          if (age > maxAgeMs) {
            await this.deleteFile(filePath)
          }
        }
      }
    } catch (error) {
      // 忽略清理错误
    }
  }

  /**
   * 模式匹配辅助函数
   * 支持的通配符：
   * - * 匹配任意字符（除了路径分隔符）
   * - ** 匹配任意字符（包括路径分隔符）
   * - ? 匹配单个字符
   * - {a,b} 匹配多个选项
   * - [abc] 匹配字符集
   */
  private static matchesPattern(filePath: string, pattern: string): boolean {
    // 统一使用正斜杠，兼容 Windows
    const normalizedPath = filePath.replace(/\\/g, '/')
    const normalizedPattern = pattern.replace(/\\/g, '/')

    // 使用 picomatch 进行 glob 模式匹配
    return pm(normalizedPattern, {
      contains: true, // 允许部分匹配
      dot: true, // 允许匹配隐藏文件
    })(normalizedPath)
  }

  /**
   * 获取文件内容的哈希值（用于变化检测）
   */
  static async getFileHash(filePath: string): Promise<string> {
    const { createHash } = await import('crypto')
    const content = await this.readFile(filePath, { cache: false })
    return createHash('md5').update(content).digest('hex')
  }
}

/**
 * 路径工具类
 */
export class PathUtils {
  /**
   * 检查路径是否是 TypeScript/JavaScript 源文件
   */
  static isSourceFile(filePath: string): boolean {
    const ext = path.extname(filePath).toLowerCase()
    return ['.ts', '.js', '.tsx', '.jsx'].includes(ext)
  }

  /**
   * 检查路径是否是测试文件
   */
  static isTestFile(filePath: string): boolean {
    const name = path.basename(filePath)
    return name.includes('.test.') || name.includes('.spec.')
  }

  /**
   * 获取导入的模块路径（处理相对路径和包导入）
   */
  static resolveImportPath(
    importPath: string,
    fromFilePath: string,
    pathResolver?: {
      resolve: (importPath: string, fromFilePath: string) => string | null
    },
  ): string | null {
    // 如果有路径解析器，使用它
    if (pathResolver) {
      return pathResolver.resolve(importPath, fromFilePath)
    }

    // 原始逻辑（保持向后兼容）
    const cleanPath = importPath.replace(/^['"]|['"]$/g, '')

    // 如果是相对路径
    if (cleanPath.startsWith('.')) {
      return path.resolve(path.dirname(fromFilePath), cleanPath)
    }

    // 如果是绝对路径
    if (path.isAbsolute(cleanPath)) {
      return cleanPath
    }

    // 包导入，返回 null 表示由模块解析器处理
    return null
  }

  /**
   * 将文件路径转换为模块名
   */
  static filePathToModuleName(
    filePath: string,
    baseDir?: string,
    pathResolver?: {
      getBaseUrl: () => string | null
      getPathAliases: () => Record<string, string[]>
    },
  ): string {
    let relativePath: string

    if (baseDir) {
      relativePath = path.relative(baseDir, filePath)
    } else {
      relativePath = filePath
    }

    // 移除扩展名
    const withoutExt = relativePath.replace(/\.[^/.]+$/, '')

    // 将路径分隔符转换为斜杠
    const normalized = withoutExt.replace(/\\/g, '/')

    // 尝试转换为路径别名形式
    if (pathResolver) {
      const baseUrl = pathResolver.getBaseUrl()
      const aliases = pathResolver.getPathAliases()

      if (baseUrl) {
        const relativeToBase = path.relative(baseUrl, filePath)
        const withoutExtRelative = relativeToBase.replace(/\.[^/.]+$/, '').replace(/\\/g, '/')

        // 检查是否匹配任何路径别名
        for (const [alias, patterns] of Object.entries(aliases)) {
          for (const pattern of patterns) {
            const regexPattern = pattern.replace(/\*/g, '([^/]*)')
            const regex = new RegExp(`^${regexPattern}$`)

            if (regex.test(withoutExtRelative)) {
              // 反向转换：将匹配的部分替换回别名
              const aliasWithoutWildcard = alias.replace(/\*$/, '')
              return `${aliasWithoutWildcard}${withoutExtRelative}`
            }
          }
        }
      }
    }

    return normalized
  }

  /**
   * 获取共同前缀路径
   */
  static getCommonPrefix(paths: string[]): string {
    if (paths.length === 0) return ''
    if (paths.length === 1) return path.dirname(paths[0])

    const normalizedPaths = paths.map((p) => path.normalize(p))
    const parts = normalizedPaths.map((p) => p.split(path.sep))

    let commonParts: string[] = []
    const minLength = Math.min(...parts.map((p) => p.length))

    for (let i = 0; i < minLength; i++) {
      const segment = parts[0][i]
      if (parts.every((p) => p[i] === segment)) {
        commonParts.push(segment)
      } else {
        break
      }
    }

    return commonParts.join(path.sep)
  }

  /**
   * 获取相对路径
   */
  static relativePath(from: string, to: string): string {
    return path.relative(from, to)
  }

  /**
   * 查找 tsconfig.json 文件
   */
  static async findTsConfig(startDir: string, maxDepth: number = 5): Promise<string | null> {
    let currentDir = startDir
    let depth = 0

    while (depth < maxDepth) {
      const tsconfigPath = path.join(currentDir, 'tsconfig.json')

      if (await FileUtils.exists(tsconfigPath)) {
        return tsconfigPath
      }

      const parentDir = path.dirname(currentDir)
      if (parentDir === currentDir) {
        break // 到达根目录
      }

      currentDir = parentDir
      depth++
    }

    return null
  }

  /**
   * 从 tsconfig 中提取路径别名
   */
  static async extractPathAliases(tsconfigPath: string): Promise<Record<string, string[]> | null> {
    try {
      const content = await FileUtils.readFile(tsconfigPath)
      const config = JSON.parse(content)

      return config.compilerOptions?.paths || null
    } catch {
      return null
    }
  }

  /**
   * 规范化路径别名
   */
  static normalizePathAlias(alias: string, baseUrl?: string): string {
    // 移除开头的斜杠（如果有）
    const cleanAlias = alias.replace(/^\/+/, '')

    // 如果别名以 @ 开头，保持不变
    if (cleanAlias.startsWith('@')) {
      return cleanAlias
    }

    // 否则，确保有合适的格式
    return cleanAlias
  }
}
