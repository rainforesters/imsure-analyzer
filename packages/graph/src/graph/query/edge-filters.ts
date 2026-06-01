import { EdgeType, GraphEdge, GraphTag, GraphData } from '../index'
import { Filter } from './filters'

/**
 * 边过滤条件工厂
 */
export const EdgeFilters = {
  /**
   * 按边类型
   */
  ofType:
    (...types: EdgeType[]): Filter<GraphEdge> =>
    (e) =>
      types.includes(e.edgeType),

  /**
   * 有标签（AND）
   */
  hasTags:
    (...tags: GraphTag[]): Filter<GraphEdge> =>
    (e) =>
      tags.every((tag) => e.tags.has(tag)),

  /**
   * 有任意标签（OR）
   */
  hasAnyTag:
    (...tags: GraphTag[]): Filter<GraphEdge> =>
    (e) =>
      tags.some((tag) => e.tags.has(tag)),

  /**
   * 源节点
   */
  from:
    (sourceId: string): Filter<GraphEdge> =>
    (e) =>
      e.sourceId === sourceId,

  /**
   * 目标节点
   */
  to:
    (targetId: string): Filter<GraphEdge> =>
    (e) =>
      e.targetId === targetId,

  /**
   * 源节点类型
   */
  fromType:
    (typeId: string, context: GraphData): Filter<GraphEdge> =>
    (e) => {
      const sourceField = context.fields?.[e.sourceId]
      const sourceType = context.types?.[e.sourceId]
      return sourceField?.typeId === typeId || sourceType?.id === typeId
    },

  /**
   * 目标节点类型
   */
  toType:
    (typeId: string, context: GraphData): Filter<GraphEdge> =>
    (e) => {
      const targetField = context.fields?.[e.targetId]
      const targetType = context.types?.[e.targetId]
      return targetField?.typeId === typeId || targetType?.id === typeId
    },

  /**
   * 同类型
   */
  sameType:
    (value: boolean = true): Filter<GraphEdge> =>
    (e) =>
      e.isSameType === value,

  /**
   * 属于指定规则
   */
  fromRule:
    (ruleId: string): Filter<GraphEdge> =>
    (e) =>
      e.fieldDep?.ruleId === ruleId,

  /**
   * 有元符号
   */
  hasMetaSymbols:
    (value: boolean = true): Filter<GraphEdge> =>
    (e) =>
      value ? !!e.metaSymbols?.length : !e.metaSymbols?.length,

  /**
   * 标签数量条件
   */
  tagCount:
    (predicate: (count: number) => boolean): Filter<GraphEdge> =>
    (e) =>
      predicate(e.tags.size),
}
