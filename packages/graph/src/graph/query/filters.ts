/**
 * 过滤条件 - 函数式定义
 */
export type Filter<T> = (item: T) => boolean

/**
 * 过滤条件组合器
 */
export const Filters = {
  /**
   * 组合多个过滤条件（AND）
   */
  and:
    <T>(...filters: Filter<T>[]): Filter<T> =>
    (item: T) =>
      filters.every((f) => f(item)),

  /**
   * 组合多个过滤条件（OR）
   */
  or:
    <T>(...filters: Filter<T>[]): Filter<T> =>
    (item: T) =>
      filters.some((f) => f(item)),

  /**
   * 取反
   */
  not:
    <T>(filter: Filter<T>): Filter<T> =>
    (item: T) =>
      !filter(item),
}
