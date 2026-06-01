import { FieldInfo, GraphData } from '../index'
import { Filter } from './filters'

/**
 * 字段过滤条件工厂
 */
export const FieldFilters = {
  /**
   * 按名称精确匹配
   */
  named:
    (name: string): Filter<FieldInfo> =>
    (f) =>
      f.name === name,

  /**
   * 按名称模式匹配
   */
  nameMatches: (pattern: RegExp | string): Filter<FieldInfo> => {
    const regex = typeof pattern === 'string' ? new RegExp(pattern) : pattern
    return (f) => regex.test(f.name)
  },

  /**
   * 所属类型
   */
  inType:
    (typeId: string): Filter<FieldInfo> =>
    (f) =>
      f.typeId === typeId,

  /**
   * 字段类型
   */
  ofType:
    (fieldTypeId: string): Filter<FieldInfo> =>
    (f) =>
      f.fieldTypeId === fieldTypeId,

  /**
   * 是否为decorated类型的@type字段
   */
  isDecoratedTypeField:
    (value: boolean = true): Filter<FieldInfo> =>
    (f) =>
      f.isDecoratedTypeField === value,

  /**
   * 是否有描述
   */
  hasDescription:
    (value: boolean = true): Filter<FieldInfo> =>
    (f) =>
      value ? !!f.description : !f.description,

  /**
   * 是否有元符号
   */
  hasMetaSymbols:
    (value: boolean = true): Filter<FieldInfo> =>
    (f) =>
      value ? !!f.metaSymbols?.length : !f.metaSymbols?.length,

  /**
   * 有数据流入
   */
  hasIncomingDataFlow:
    (context: GraphData): Filter<FieldInfo> =>
    (f) =>
      !!context.inboundDataFlow?.[f.id]?.length,

  /**
   * 有数据流出
   */
  hasOutgoingDataFlow:
    (context: GraphData): Filter<FieldInfo> =>
    (f) =>
      !!context.outboundDataFlow?.[f.id]?.length,

  /**
   * 被指定规则影响
   */
  affectedByRule:
    (ruleId: string, context: GraphData): Filter<FieldInfo> =>
    (f) => {
      const inboundEdges = context.inboundDataFlow?.[f.id] || []
      return inboundEdges.some((edgeId) => context.edges?.[edgeId]?.fieldDep?.ruleId === ruleId)
    },

  /**
   * 流入边数量条件
   */
  incomingEdgeCount:
    (predicate: (count: number) => boolean, context: GraphData): Filter<FieldInfo> =>
    (f) =>
      predicate(context.inboundDataFlow?.[f.id]?.length || 0),

  /**
   * 流出边数量条件
   */
  outgoingEdgeCount:
    (predicate: (count: number) => boolean, context: GraphData): Filter<FieldInfo> =>
    (f) =>
      predicate(context.outboundDataFlow?.[f.id]?.length || 0),
}
