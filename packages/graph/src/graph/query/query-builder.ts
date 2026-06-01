import { Filter, Filters } from './filters'

/**
 * 查询构建器 - 支持链式调用
 */
export class QueryBuilder<T> {
  private items: T[]

  constructor(items: T[]) {
    this.items = [...items]
  }

  /**
   * 从数组创建查询构建器
   */
  static from<T>(items: T[]): QueryBuilder<T> {
    return new QueryBuilder<T>(items)
  }

  /**
   * 应用过滤条件
   */
  filter(filter: Filter<T>): this {
    this.items = this.items.filter(filter)
    return this
  }

  /**
   * 应用多个过滤条件（AND）
   */
  where(...filters: Filter<T>[]): this {
    this.items = this.items.filter(Filters.and(...filters))
    return this
  }

  /**
   * 应用多个过滤条件（OR）
   */
  whereAny(...filters: Filter<T>[]): this {
    this.items = this.items.filter(Filters.or(...filters))
    return this
  }

  /**
   * 排除满足条件的项
   */
  exclude(filter: Filter<T>): this {
    this.items = this.items.filter(Filters.not(filter))
    return this
  }

  /**
   * 排序
   */
  sort(comparator: (a: T, b: T) => number): this {
    this.items.sort(comparator)
    return this
  }

  /**
   * 切片
   */
  slice(start: number, end?: number): this {
    this.items = this.items.slice(start, end)
    return this
  }

  /**
   * 获取结果
   */
  get(): T[] {
    return this.items
  }

  /**
   * 获取第一个结果
   */
  first(): T | undefined {
    return this.items[0]
  }

  /**
   * 获取结果数量
   */
  count(): number {
    return this.items.length
  }

  /**
   * 是否存在满足条件的项
   */
  exists(filter?: Filter<T>): boolean {
    if (filter) {
      return this.items.some(filter)
    }
    return this.items.length > 0
  }

  /**
   * 克隆构建器
   */
  clone(): QueryBuilder<T> {
    return new QueryBuilder<T>(this.items)
  }

  /**
   * 转换为其他类型的查询构建器
   */
  transform<R>(transformer: (items: T[]) => R[]): QueryBuilder<R> {
    return new QueryBuilder<R>(transformer(this.items))
  }
}
