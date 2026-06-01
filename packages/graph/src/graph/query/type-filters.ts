import { TypeInfo, GraphTag, GraphData } from '../index'
import { Filter } from './filters'

/**
 * 类型过滤条件工厂
 */
export const TypeFilters = {
  /**
   * 按名称精确匹配
   */
  named:
    (name: string): Filter<TypeInfo> =>
    (t) =>
      t.name === name,

  /**
   * 按名称模式匹配
   */
  nameMatches: (pattern: RegExp | string): Filter<TypeInfo> => {
    const regex = typeof pattern === 'string' ? new RegExp(pattern) : pattern
    return (t) => regex.test(t.name)
  },

  /**
   * 按种类过滤（支持单个或多个）
   */
  kinds:
    (...kinds: ('struct' | 'decorated')[]): Filter<TypeInfo> =>
    (t) =>
      kinds.includes(t.kind),

  /**
   * 按标签包含过滤（AND）
   */
  hasTags:
    (...tags: GraphTag[]): Filter<TypeInfo> =>
    (t) =>
      tags.every((tag) => t.tags.has(tag)),

  /**
   * 按任意标签包含过滤（OR）
   */
  hasAnyTag:
    (...tags: GraphTag[]): Filter<TypeInfo> =>
    (t) =>
      tags.some((tag) => t.tags.has(tag)),

  /**
   * 匿名类型过滤
   */
  anonymous:
    (value: boolean = true): Filter<TypeInfo> =>
    (t) =>
      t.isAnonymous === value,

  /**
   * 顶层类型过滤
   */
  topLevel:
    (value: boolean = true): Filter<TypeInfo> =>
    (t) =>
      t.isTopLevel === value,

  /**
   * 导出类型过滤
   */
  exported:
    (value: boolean = true): Filter<TypeInfo> =>
    (t) =>
      t.isExported === value,

  /**
   * 有规则的类型
   */
  hasRules:
    (context: GraphData): Filter<TypeInfo> =>
    (t) =>
      !!context.typeToRules?.[t.id]?.length,

  /**
   * 在指定文件中
   */
  inFile:
    (fileName: string, context: GraphData): Filter<TypeInfo> =>
    (t) => {
      const filePath = Object.entries(context.fileToTypes || {}).find(([_, typeIds]) =>
        typeIds.includes(t.id),
      )?.[0]
      return filePath?.includes(fileName) || false
    },

  /**
   * 在指定文件列表中
   */
  inFiles:
    (fileNames: string[], context: GraphData): Filter<TypeInfo> =>
    (t) => {
      const filePath = Object.entries(context.fileToTypes || {}).find(([_, typeIds]) =>
        typeIds.includes(t.id),
      )?.[0]
      return filePath ? fileNames.some((f) => filePath.includes(f)) : false
    },

  /**
   * 父类型为指定ID
   */
  parentIs:
    (parentTypeId: string): Filter<TypeInfo> =>
    (t) =>
      t.parentTypeId === parentTypeId,

  /**
   * 有指定名称的字段
   */
  hasField:
    (fieldName: string, context: GraphData): Filter<TypeInfo> =>
    (t) => {
      const fields = t.fieldIds.map((id) => context.fields?.[id])
      return fields.some((f) => f?.name === fieldName)
    },

  /**
   * 有指定类型的字段
   */
  hasFieldOfType:
    (fieldTypeId: string, context: GraphData): Filter<TypeInfo> =>
    (t) => {
      const fields = t.fieldIds.map((id) => context.fields?.[id])
      return fields.some((f) => f?.fieldTypeId === fieldTypeId)
    },

  /**
   * 字段数量条件
   */
  fieldCount:
    (predicate: (count: number) => boolean): Filter<TypeInfo> =>
    (t) =>
      predicate(t.fieldIds.length),
}
