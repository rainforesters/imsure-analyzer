import { GraphData } from '../index'
import { QueryBuilder } from './query-builder'

/**
 * 图谱查询入口
 */
export class GraphQuery {
  constructor(private context: GraphData) {}

  /**
   * 查询类型
   */
  get types() {
    return QueryBuilder.from(Object.values(this.context.types))
  }

  /**
   * 查询字段
   */
  get fields() {
    return QueryBuilder.from(Object.values(this.context.fields))
  }

  /**
   * 查询边
   */
  get edges() {
    return QueryBuilder.from(Object.values(this.context.edges))
  }

  /**
   * 查询规则
   */
  get rules() {
    return QueryBuilder.from(Object.values(this.context.rules))
  }

  /**
   * 从任意集合开始查询
   */
  from<T>(items: T[]) {
    return QueryBuilder.from(items)
  }

  /**
   * 获取原始数据上下文
   */
  getContext(): GraphData {
    return this.context
  }
}
