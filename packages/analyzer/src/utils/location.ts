/**
 * 位置处理工具
 * 用于处理源码位置信息、生成唯一ID、计算位置关系等
 */

import type { Location } from '@/types'
import path from 'path'
import { Node } from 'ts-morph'

/**
 * 位置工具配置
 */
export interface LocationHelperConfig {
  /** 项目根目录，用于计算相对路径 */
  projectRoot?: string
  /** 是否在ID中使用相对路径 */
  useRelativePaths?: boolean
}

/**
 * 位置信息类
 */
export class LocationHelper {
  private config: LocationHelperConfig

  constructor(config: LocationHelperConfig = {}) {
    this.config = {
      useRelativePaths: true,
      ...config,
    }
  }

  /**
   * 从 ts-morph 节点位置创建 Location 对象
   */
  fromNode(node: Node): Location {
    const sourceFile = node.getSourceFile()
    const startPos = node.getStart()
    const endPos = node.getEnd()

    const startLinePos = sourceFile.getLineAndColumnAtPos(startPos)
    const endLinePos = sourceFile.getLineAndColumnAtPos(endPos)

    return {
      filePath: this.normalizeFilePath(sourceFile.getFilePath()),
      startLine: startLinePos.line,
      startColumn: startLinePos.column,
      endLine: endLinePos.line,
      endColumn: endLinePos.column,
    }
  }

  /**
   * 从原始位置信息创建 Location 对象
   */
  fromRaw(
    filePath: string,
    startLine: number,
    startColumn: number,
    endLine: number,
    endColumn: number,
  ): Location {
    return {
      filePath: this.normalizeFilePath(filePath),
      startLine,
      startColumn,
      endLine,
      endColumn,
    }
  }

  /**
   * 规范化文件路径（转换为相对路径）
   */
  normalizeFilePath(filePath: string): string {
    if (!this.config.useRelativePaths || !this.config.projectRoot) {
      return filePath
    }

    try {
      // 计算相对于项目根目录的路径
      const relativePath = path.relative(this.config.projectRoot, filePath)

      // 如果路径已经在项目根目录内，使用相对路径
      if (!relativePath.startsWith('..') && !path.isAbsolute(relativePath)) {
        return relativePath
      }

      // 否则返回原始路径
      return filePath
    } catch {
      // 如果计算相对路径失败，返回原始路径
      return filePath
    }
  }

  /**
   * 将相对路径转换为绝对路径
   */
  resolveFilePath(relativePath: string): string {
    if (path.isAbsolute(relativePath) || !this.config.projectRoot) {
      return relativePath
    }

    return path.resolve(this.config.projectRoot, relativePath)
  }

  /**
   * 创建合并的位置（包含所有给定位置的最小边界）
   */
  merge(...locations: Location[]): Location | null {
    if (locations.length === 0) return null
    if (locations.length === 1) return locations[0]

    const firstLocation = locations[0]
    let result: Location = { ...firstLocation }

    for (let i = 1; i < locations.length; i++) {
      const loc = locations[i]

      // 确保所有位置来自同一个文件
      if (loc.filePath !== result.filePath) {
        throw new Error('Cannot merge locations from different files')
      }

      // 扩展起始位置（取最小的行和列）
      if (loc.startLine < result.startLine) {
        result.startLine = loc.startLine
        result.startColumn = loc.startColumn
      } else if (loc.startLine === result.startLine && loc.startColumn < result.startColumn) {
        result.startColumn = loc.startColumn
      }

      // 扩展结束位置（取最大的行和列）
      if (loc.endLine > result.endLine) {
        result.endLine = loc.endLine
        result.endColumn = loc.endColumn
      } else if (loc.endLine === result.endLine && loc.endColumn > result.endColumn) {
        result.endColumn = loc.endColumn
      }
    }

    return result
  }

  /**
   * 检查位置是否包含另一个位置
   */
  contains(outer: Location, inner: Location): boolean {
    if (outer.filePath !== inner.filePath) return false

    // 检查起始位置
    if (inner.startLine < outer.startLine) return false
    if (inner.startLine === outer.startLine && inner.startColumn < outer.startColumn) return false

    // 检查结束位置
    if (inner.endLine > outer.endLine) return false
    if (inner.endLine === outer.endLine && inner.endColumn > outer.endColumn) return false

    return true
  }

  /**
   * 检查两个位置是否重叠
   */
  overlaps(loc1: Location, loc2: Location): boolean {
    if (loc1.filePath !== loc2.filePath) return false

    // 检查是否完全不相交
    if (loc1.endLine < loc2.startLine) return false
    if (loc1.startLine > loc2.endLine) return false

    // 在同一行时检查列
    if (loc1.endLine === loc2.startLine && loc1.endColumn < loc2.startColumn) return false
    if (loc1.startLine === loc2.endLine && loc1.startColumn > loc2.endColumn) return false

    return true
  }

  /**
   * 获取位置的范围（行数）
   */
  getLineRange(location: Location): number {
    return location.endLine - location.startLine + 1
  }

  /**
   * 格式化位置信息为可读字符串
   */
  format(location: Location, includeFile: boolean = true): string {
    const filePart = includeFile ? `${location.filePath}:` : ''

    if (location.startLine === location.endLine) {
      if (location.startColumn === location.endColumn) {
        return `${filePart}${location.startLine}:${location.startColumn}`
      }
      return `${filePart}${location.startLine}:${location.startColumn}-${location.endColumn}`
    }

    return `${filePart}${location.startLine}:${location.startColumn}-${location.endLine}:${location.endColumn}`
  }

  /**
   * 获取配置
   */
  getConfig(): LocationHelperConfig {
    return { ...this.config }
  }

  /**
   * 更新配置
   */
  updateConfig(config: Partial<LocationHelperConfig>): void {
    this.config = { ...this.config, ...config }
  }
}

/**
 * ID 生成器配置
 */
export interface IdGeneratorConfig {
  /** 项目根目录，用于计算相对路径 */
  projectRoot?: string
  /** 是否在ID中使用相对路径 */
  useRelativePaths?: boolean
}

/**
 * ID 生成器
 */
export class IdGenerator {
  private config: IdGeneratorConfig
  private locationHelper: LocationHelper

  constructor(config: IdGeneratorConfig = {}) {
    this.config = {
      useRelativePaths: true,
      ...config,
    }

    this.locationHelper = new LocationHelper({
      projectRoot: this.config.projectRoot,
      useRelativePaths: this.config.useRelativePaths,
    })
  }

  /**
   * 生成类型唯一标识符
   * 格式: [文件路径]:[起始行]:[起始列]:[类型名|@anonymous]
   */
  generateTypeId(filePath: string, location: Location, typeName: string): string {
    const normalizedName = typeName.trim() || '@anonymous'
    const normalizedFilePath = this.locationHelper.normalizeFilePath(filePath)

    return `${normalizedFilePath}:${location.startLine}:${location.startColumn}:${normalizedName}`
  }

  /**
   * 从节点生成类型ID
   */
  generateTypeIdFromNode(node: Node, typeName: string): string {
    const location = this.locationHelper.fromNode(node)
    const filePath = node.getSourceFile().getFilePath()
    return this.generateTypeId(filePath, location, typeName)
  }

  /**
   * 生成规则唯一标识符
   * 格式: [文件路径]:[起始行]:[起始列]:[规则名]
   */
  generateRuleId(filePath: string, location: Location, ruleName: string): string {
    const normalizedName = ruleName.trim()
    if (!normalizedName) {
      throw new Error('Rule name cannot be empty')
    }

    const normalizedFilePath = this.locationHelper.normalizeFilePath(filePath)

    return `${normalizedFilePath}:${location.startLine}:${location.startColumn}:${normalizedName}`
  }

  /**
   * 从节点生成规则ID
   */
  generateRuleIdFromNode(node: Node, ruleName: string): string {
    const location = this.locationHelper.fromNode(node)
    const filePath = node.getSourceFile().getFilePath()
    return this.generateRuleId(filePath, location, ruleName)
  }

  /**
   * 解析 ID 获取基本信息
   */
  parseId(id: string): {
    filePath: string
    startLine: number
    startColumn: number
    name: string
    isRelativePath: boolean
  } {
    const parts = id.split(':')
    if (parts.length < 4) {
      throw new Error(`Invalid ID format: ${id}`)
    }

    // 重建文件路径（可能包含冒号）
    const name = parts.pop()!
    const startColumn = parseInt(parts.pop()!, 10)
    const startLine = parseInt(parts.pop()!, 10)
    const filePath = parts.join(':')

    // 判断是否为相对路径
    const isRelativePath = !path.isAbsolute(filePath) && !filePath.startsWith('..')

    return {
      filePath,
      startLine,
      startColumn,
      name,
      isRelativePath,
    }
  }

  /**
   * 从 ID 创建位置信息
   */
  locationFromId(id: string): Location {
    const { filePath, startLine, startColumn, name } = this.parseId(id)

    // 简单估计结束位置
    const endLine = startLine
    const endColumn = startColumn + name.length

    return this.locationHelper.fromRaw(filePath, startLine, startColumn, endLine, endColumn)
  }

  /**
   * 检查 ID 是否匹配模式
   */
  matchesPattern(id: string, pattern: string | RegExp): boolean {
    const { name } = this.parseId(id)

    if (typeof pattern === 'string') {
      return name === pattern
    }

    return pattern.test(name)
  }

  /**
   * 生成匿名类型 ID
   */
  generateAnonymousTypeId(filePath: string, location: Location): string {
    return this.generateTypeId(filePath, location, '')
  }

  /**
   * 生成外部类型 ID
   */
  generateExternalTypeId(moduleName: string, typeName: string): string {
    const normalizedModuleName = this.normalizeModuleName(moduleName)
    return `${normalizedModuleName}:0:0:${typeName}`
  }

  /**
   * 判断 ID 是否为外部类型
   */
  isExternalTypeId(id: string): boolean {
    return id.includes(':0:0:')
  }

  /**
   * 判断 ID 是否为匿名类型
   */
  isAnonymousTypeId(id: string): boolean {
    const { name } = this.parseId(id)
    return name === '@anonymous'
  }

  /**
   * 判断 ID 是否使用相对路径
   */
  isRelativePathId(id: string): boolean {
    const { isRelativePath } = this.parseId(id)
    return isRelativePath
  }

  /**
   * 获取 ID 的完整文件路径（如果可能）
   */
  resolveIdFilePath(id: string): string | null {
    const { filePath, isRelativePath } = this.parseId(id)

    if (isRelativePath && this.config.projectRoot) {
      return path.resolve(this.config.projectRoot, filePath)
    }

    return filePath
  }

  /**
   * 标准化模块名称
   */
  private normalizeModuleName(moduleName: string): string {
    return this.locationHelper.normalizeFilePath(moduleName)
  }

  /**
   * 获取配置
   */
  getConfig(): IdGeneratorConfig {
    return { ...this.config }
  }

  /**
   * 更新配置
   */
  updateConfig(config: Partial<IdGeneratorConfig>): void {
    this.config = { ...this.config, ...config }
    this.locationHelper.updateConfig({
      projectRoot: this.config.projectRoot,
      useRelativePaths: this.config.useRelativePaths,
    })
  }
}

/**
 * 位置缓存管理器
 */
export class LocationCache {
  private cache = new Map<string, Location>()
  private reverseCache = new Map<string, string>() // location string -> id
  private idGenerator: IdGenerator

  constructor(idGenerator?: IdGenerator) {
    this.idGenerator = idGenerator || new IdGenerator()
  }

  /**
   * 添加位置到缓存
   */
  set(id: string, location: Location): void {
    const key = this.getCacheKey(location)
    this.cache.set(id, location)
    this.reverseCache.set(key, id)
  }

  /**
   * 从缓存获取位置
   */
  get(id: string): Location | undefined {
    return this.cache.get(id)
  }

  /**
   * 根据位置查找 ID
   */
  findIdByLocation(location: Location): string | undefined {
    const key = this.getCacheKey(location)
    return this.reverseCache.get(key)
  }

  /**
   * 检查位置是否已缓存
   */
  hasLocation(location: Location): boolean {
    const key = this.getCacheKey(location)
    return this.reverseCache.has(key)
  }

  /**
   * 清除缓存
   */
  clear(): void {
    this.cache.clear()
    this.reverseCache.clear()
  }

  /**
   * 获取缓存大小
   */
  get size(): number {
    return this.cache.size
  }

  /**
   * 获取所有缓存的 ID
   */
  get ids(): string[] {
    return Array.from(this.cache.keys())
  }

  /**
   * 获取所有缓存的位置
   */
  get locations(): Location[] {
    return Array.from(this.cache.values())
  }

  private getCacheKey(location: Location): string {
    return `${location.filePath}:${location.startLine}:${location.startColumn}:${location.endLine}:${location.endColumn}`
  }

  /**
   * 设置 ID 生成器
   */
  setIdGenerator(idGenerator: IdGenerator): void {
    this.idGenerator = idGenerator
  }
}

/**
 * 位置验证器
 */
export class LocationValidator {
  /**
   * 验证位置信息是否有效
   */
  static validate(location: Location): string[] {
    const errors: string[] = []

    if (!location.filePath || typeof location.filePath !== 'string') {
      errors.push('filePath must be a non-empty string')
    }

    if (!Number.isInteger(location.startLine) || location.startLine < 1) {
      errors.push('startLine must be a positive integer')
    }

    if (!Number.isInteger(location.startColumn) || location.startColumn < 1) {
      errors.push('startColumn must be a positive integer')
    }

    if (!Number.isInteger(location.endLine) || location.endLine < 1) {
      errors.push('endLine must be a positive integer')
    }

    if (!Number.isInteger(location.endColumn) || location.endColumn < 1) {
      errors.push('endColumn must be a positive integer')
    }

    if (location.endLine < location.startLine) {
      errors.push('endLine cannot be less than startLine')
    }

    if (location.endLine === location.startLine && location.endColumn < location.startColumn) {
      errors.push('endColumn cannot be less than startColumn on the same line')
    }

    return errors
  }

  /**
   * 检查位置信息是否完整
   */
  static isComplete(location: Location): boolean {
    return this.validate(location).length === 0
  }

  /**
   * 规范化位置信息（确保正确的值范围）
   */
  static normalize(location: Location): Location {
    const normalized = { ...location }

    // 确保结束位置不小于起始位置
    if (normalized.endLine < normalized.startLine) {
      normalized.endLine = normalized.startLine
    }

    if (
      normalized.endLine === normalized.startLine &&
      normalized.endColumn < normalized.startColumn
    ) {
      normalized.endColumn = normalized.startColumn
    }

    return normalized
  }
}

/**
 * 工具类工厂，用于创建配置一致的工具实例
 */
export class LocationToolsFactory {
  private projectRoot: string
  private useRelativePaths: boolean

  constructor(projectRoot: string, useRelativePaths: boolean = true) {
    this.projectRoot = projectRoot
    this.useRelativePaths = useRelativePaths
  }

  /**
   * 创建位置帮助器
   */
  createLocationHelper(): LocationHelper {
    return new LocationHelper({
      projectRoot: this.projectRoot,
      useRelativePaths: this.useRelativePaths,
    })
  }

  /**
   * 创建ID生成器
   */
  createIdGenerator(): IdGenerator {
    return new IdGenerator({
      projectRoot: this.projectRoot,
      useRelativePaths: this.useRelativePaths,
    })
  }

  /**
   * 创建位置缓存
   */
  createLocationCache(): LocationCache {
    const idGenerator = this.createIdGenerator()
    return new LocationCache(idGenerator)
  }

  /**
   * 获取项目根目录
   */
  getProjectRoot(): string {
    return this.projectRoot
  }

  /**
   * 更新配置
   */
  updateConfig(projectRoot?: string, useRelativePaths?: boolean): void {
    if (projectRoot !== undefined) {
      this.projectRoot = projectRoot
    }
    if (useRelativePaths !== undefined) {
      this.useRelativePaths = useRelativePaths
    }
  }
}
