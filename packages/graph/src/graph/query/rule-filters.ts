import { RuleInfo } from '../index'
import { Filter } from './filters'

/**
 * 规则过滤条件工厂
 */
export const RuleFilters = {
  /**
   * 按名称精确匹配
   */
  named:
    (name: string): Filter<RuleInfo> =>
    (r) =>
      r.name === name,

  /**
   * 按名称模式匹配
   */
  nameMatches: (pattern: RegExp | string): Filter<RuleInfo> => {
    const regex = typeof pattern === 'string' ? new RegExp(pattern) : pattern
    return (r) => regex.test(r.name)
  },

  /**
   * 目标类型
   */
  targetsType:
    (typeId: string): Filter<RuleInfo> =>
    (r) =>
      r.targetTypeId === typeId,

  /**
   * 目标类型名称
   */
  targetsTypeNamed:
    (typeName: string): Filter<RuleInfo> =>
    (r) =>
      r.targetTypeName === typeName,

  /**
   * 包含观察字段
   */
  observesField:
    (fieldPath: string): Filter<RuleInfo> =>
    (r) =>
      r.observedFieldPaths.includes(fieldPath),

  /**
   * 包含赋值字段
   */
  assignsField:
    (fieldPath: string): Filter<RuleInfo> =>
    (r) =>
      r.assignedFieldPaths.includes(fieldPath),

  /**
   * 观察字段数量条件
   */
  observedFieldCount:
    (predicate: (count: number) => boolean): Filter<RuleInfo> =>
    (r) =>
      predicate(r.observedFieldPaths.length),

  /**
   * 赋值字段数量条件
   */
  assignedFieldCount:
    (predicate: (count: number) => boolean): Filter<RuleInfo> =>
    (r) =>
      predicate(r.assignedFieldPaths.length),

  /**
   * 在指定文件中
   */
  inFile:
    (fileName: string): Filter<RuleInfo> =>
    (r) =>
      r.location.filePath.includes(fileName),
}
