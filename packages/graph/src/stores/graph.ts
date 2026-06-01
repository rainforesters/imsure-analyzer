import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import type { TypeInfo, FieldInfo, GraphEdge, GraphData, EdgeType, RuleInfo } from '@/graph'
import { GraphQuery } from '@/graph/query/graph-query'

// 过滤偏好接口
export interface GraphFilters {
  // 类型过滤
  typeKinds: ('struct' | 'decorated')[]
  showExportedTypes: boolean // 显示导出类型
  showTopLevelTypes: boolean // 显示顶层类型
  showAnonymousTypes: boolean // 显示匿名类型

  // 边类型过滤
  edgeTypeVisibility: Record<EdgeType, boolean>

  // 数据流边过滤 - 叶子边控制
  showLeafEdges: boolean
  hideNonLeafEdges: boolean
}

// 默认过滤配置
const DEFAULT_FILTERS: GraphFilters = {
  typeKinds: ['struct', 'decorated'],
  showExportedTypes: true,
  showTopLevelTypes: true,
  showAnonymousTypes: true,
  edgeTypeVisibility: {
    'decorated-reference': true,
    'field-reference': true,
    'field-to-type': true,
    'field-to-field': true,
  },
  showLeafEdges: true,
  hideNonLeafEdges: true,
}

// 深拷贝默认过滤配置
const getDefaultFilters = (): GraphFilters => ({
  ...DEFAULT_FILTERS,
  typeKinds: [...DEFAULT_FILTERS.typeKinds],
  edgeTypeVisibility: { ...DEFAULT_FILTERS.edgeTypeVisibility },
})

// 文件树节点接口
export interface FileTreeNode {
  key: string
  title: string
  fullPath: string
  isLeaf: boolean
  children?: FileTreeNode[]
  fileCount?: number // 文件数量（仅目录）
  typeCount?: number // 类型数量
  filePath?: string // 完整文件路径
  typeIds?: string[] // 该文件下的所有类型ID
}

export const useGraphStore = defineStore('graph', () => {
  // ==================== 基础数据 ====================
  const graphData = ref<GraphData | null>(null)
  const graphQuery = ref<GraphQuery | null>(null)

  // ==================== 选中状态 ====================
  const selectedNode = ref<TypeInfo | null>(null)
  const selectedField = ref<FieldInfo | null>(null)
  const selectedEdge = ref<GraphEdge | null>(null)

  // ==================== 高亮状态 ====================
  const highlightedNodes = ref<string[]>([])
  const highlightedEdges = ref<string[]>([])

  // ==================== 可见性状态 ====================
  // 空数组表示没有隐藏项，即全部可见
  const hiddenNodes = ref<string[]>([])
  const hiddenEdges = ref<string[]>([])

  // ==================== 动画状态 ====================
  const isPlaying = ref(true)
  const simulationAlpha = ref(0)

  // ==================== 过滤偏好 ====================
  const filters = ref<GraphFilters>(getDefaultFilters())

  // ==================== 工具函数 ====================

  /**
   * 获取类型名称
   */
  const getTypeName = (typeId: string): string => {
    if (!graphData.value) return typeId
    const type = graphData.value.types[typeId]
    return type?.name || typeId.split(':').pop() || typeId
  }

  /**
   * 获取节点名称（支持类型和字段）
   */
  const getNodeName = (nodeId: string): string => {
    if (!graphData.value) return nodeId

    if (graphData.value.types[nodeId]) {
      return graphData.value.types[nodeId].name || '(anonymous)'
    }

    if (graphData.value.fields[nodeId]) {
      return graphData.value.fields[nodeId].name
    }

    return nodeId
  }

  /**
   * 获取规则名称
   */
  const getRuleName = (ruleId: string): string => {
    if (!graphData.value) return ruleId
    const rule = graphData.value.rules[ruleId]
    return rule?.name || ruleId
  }

  /**
   * 获取完整位置字符串
   */
  const getFullLocation = (location: any): string => {
    const file = location.filePath
    const line = location.startLine ? `:${location.startLine}` : ''
    return `${file}${line}`
  }

  /**
   * 获取简短位置显示
   */
  const getLocationDisplay = (location: any): string => {
    const file = location.filePath.split('/').pop()
    const line = location.startLine ? `:${location.startLine}` : ''
    return `${file}${line}`
  }

  // ==================== 计算属性 ====================

  /**
   * 所有类型列表
   */
  const allTypes = computed<TypeInfo[]>(() => {
    if (!graphData.value) return []
    return Object.values(graphData.value.types)
  })

  /**
   * 所有字段列表
   */
  const allFields = computed<FieldInfo[]>(() => {
    if (!graphData.value) return []
    return Object.values(graphData.value.fields)
  })

  /**
   * 所有边列表
   */
  const allEdges = computed<GraphEdge[]>(() => {
    if (!graphData.value) return []
    return Object.values(graphData.value.edges)
  })

  /**
   * 所有规则列表
   */
  const allRules = computed<RuleInfo[]>(() => {
    if (!graphData.value) return []
    return Object.values(graphData.value.rules)
  })

  /**
   * 按类型统计边数量
   */
  const edgeCountByType = computed<Record<string, number>>(() => {
    const counts: Record<string, number> = {}
    allEdges.value.forEach((edge) => {
      counts[edge.edgeType] = (counts[edge.edgeType] || 0) + 1
    })
    return counts
  })

  /**
   * 类型统计
   */
  const typeStats = computed(() => {
    const types = allTypes.value
    return {
      total: types.length,
      struct: types.filter((t) => t.kind === 'struct').length,
      decorated: types.filter((t) => t.kind === 'decorated').length,
      exported: types.filter((t) => t.isExported).length,
      topLevel: types.filter((t) => t.isTopLevel).length,
      anonymous: types.filter((t) => t.isAnonymous).length,
    }
  })

  /**
   * 字段统计
   */
  const fieldStats = computed(() => {
    const fields = allFields.value
    return {
      total: fields.length,
      avgPerType: allTypes.value.length > 0 ? fields.length / allTypes.value.length : 0,
      maxInType: (() => {
        let max = 0
        let maxType: TypeInfo = null!
        allTypes.value.forEach((type) => {
          const count = type.fieldIds.length
          if (count > max) {
            max = count
            maxType = type
          }
        })
        return { count: max, typeName: maxType?.name || null }
      })(),
    }
  })

  /**
   * 规则统计
   */
  const ruleStats = computed(() => {
    const rules = allRules.value
    const totalObserved = rules.reduce((sum, r) => sum + r.observedFieldPaths.length, 0)
    const totalAssigned = rules.reduce((sum, r) => sum + r.assignedFieldPaths.length, 0)
    return {
      total: rules.length,
      totalObservedFields: totalObserved,
      totalAssignedFields: totalAssigned,
      avgObservedPerRule: rules.length > 0 ? totalObserved / rules.length : 0,
      avgAssignedPerRule: rules.length > 0 ? totalAssigned / rules.length : 0,
    }
  })

  /**
   * 叶子边数量
   */
  const leafEdgeCount = computed(() => {
    return allEdges.value.filter((e) => e.tags.has('leaf')).length
  })

  /**
   * 非叶子边数量
   */
  const nonLeafEdgeCount = computed(() => {
    return allEdges.value.filter((e) => {
      const isDataFlowEdge = e.edgeType === 'field-to-field' || e.edgeType === 'field-to-type'
      return isDataFlowEdge && !e.tags.has('leaf')
    }).length
  })

  // ==================== 文件树构建 ====================

  /**
   * 获取文件到类型数量和类型ID列表的映射
   */
  const getFileTypeInfo = (): Map<string, { count: number; typeIds: string[] }> => {
    const fileInfo = new Map<string, { count: number; typeIds: string[] }>()

    if (!graphData.value?.types) return fileInfo

    // 从 types 中统计
    Object.values(graphData.value.types).forEach((type) => {
      if (type.location?.filePath) {
        const { filePath } = type.location
        if (!fileInfo.has(filePath)) {
          fileInfo.set(filePath, { count: 0, typeIds: [] })
        }
        const info = fileInfo.get(filePath)!
        info.count++
        info.typeIds.push(type.id)
      }
    })

    // 如果从 types 中没找到，尝试从 fileToTypes 获取
    if (fileInfo.size === 0 && graphData.value.fileToTypes) {
      Object.entries(graphData.value.fileToTypes).forEach(([filePath, typeIds]) => {
        fileInfo.set(filePath, { count: typeIds.length, typeIds })
      })
    }

    return fileInfo
  }

  /**
   * 递归计算目录统计信息
   */
  const calculateDirectoryStats = (
    node: FileTreeNode,
  ): { fileCount: number; typeCount: number; typeIds: string[] } => {
    if (node.isLeaf) {
      return {
        fileCount: 1,
        typeCount: node.typeCount || 0,
        typeIds: node.typeIds || [],
      }
    }

    if (node.children && node.children.length > 0) {
      let totalFiles = 0
      let totalTypes = 0
      const allTypeIds: string[] = []

      node.children.forEach((child) => {
        const stats = calculateDirectoryStats(child)
        totalFiles += stats.fileCount
        totalTypes += stats.typeCount
        allTypeIds.push(...stats.typeIds)
      })

      node.fileCount = totalFiles
      node.typeCount = totalTypes
      node.typeIds = [...new Set(allTypeIds)] // 去重

      return {
        fileCount: totalFiles,
        typeCount: totalTypes,
        typeIds: node.typeIds,
      }
    }

    node.fileCount = 0
    node.typeCount = 0
    node.typeIds = []
    return { fileCount: 0, typeCount: 0, typeIds: [] }
  }

  /**
   * 对树进行排序：目录在前，文件在后，按名称排序
   */
  const sortTree = (nodes: FileTreeNode[]) => {
    nodes.sort((a, b) => {
      // 目录优先于文件
      if (a.isLeaf !== b.isLeaf) {
        return a.isLeaf ? 1 : -1
      }
      // 按名称排序
      return a.title.localeCompare(b.title)
    })

    nodes.forEach((node) => {
      if (node.children && node.children.length > 0) {
        sortTree(node.children)
      }
    })
  }

  /**
   * 构建文件树
   */
  const buildFileTree = (
    fileInfoMap: Map<string, { count: number; typeIds: string[] }>,
  ): FileTreeNode[] => {
    const tree: FileTreeNode[] = []
    const nodeMap = new Map<string, FileTreeNode>()

    // 获取所有文件路径并排序（确保父目录优先）
    const filePaths = Array.from(fileInfoMap.keys()).sort()

    filePaths.forEach((filePath) => {
      // 标准化路径（统一使用 / 分隔符）
      const normalizedPath = filePath.replace(/\\/g, '/')
      const parts = normalizedPath.split('/')

      // 逐层构建
      for (let i = 0; i < parts.length; i++) {
        const currentPath = parts.slice(0, i + 1).join('/')
        const isLeaf = i === parts.length - 1
        const nodeName = parts[i]

        if (!nodeMap.has(currentPath)) {
          const newNode: FileTreeNode = {
            key: currentPath,
            title: nodeName,
            fullPath: currentPath,
            isLeaf: isLeaf,
            children: [],
          }

          // 如果是文件节点，添加类型信息
          if (isLeaf) {
            const info = fileInfoMap.get(normalizedPath)
            newNode.typeCount = info?.count || 0
            newNode.filePath = normalizedPath
            newNode.typeIds = info?.typeIds || []
          }

          nodeMap.set(currentPath, newNode)

          // 添加到父节点或根节点
          if (i === 0) {
            tree.push(newNode)
          } else {
            const parentPath = parts.slice(0, i).join('/')
            const parentNode = nodeMap.get(parentPath)
            if (parentNode && parentNode.children) {
              parentNode.children.push(newNode)
            }
          }
        }
      }
    })

    // 计算目录统计
    tree.forEach((node) => calculateDirectoryStats(node))

    // 排序
    sortTree(tree)

    return tree
  }

  /**
   * 文件树数据（computed）
   */
  const fileTree = computed((): FileTreeNode[] => {
    if (!graphData.value) return []
    const fileInfoMap = getFileTypeInfo()
    return buildFileTree(fileInfoMap)
  })

  /**
   * 文件到类型的映射
   */
  const fileToTypesMap = computed(() => graphData.value?.fileToTypes || {})

  /**
   * 总文件数量
   */
  const totalFileCount = computed(() => {
    return getFileTypeInfo().size
  })

  // ==================== 数据流辅助方法 ====================

  /**
   * 获取字段的数据流入边数量
   */
  const getInboundDataFlowCount = (fieldId: string): number => {
    return graphData.value?.inboundDataFlow[fieldId]?.length || 0
  }

  /**
   * 获取字段的数据流出边数量
   */
  const getOutboundDataFlowCount = (fieldId: string): number => {
    return graphData.value?.outboundDataFlow[fieldId]?.length || 0
  }

  /**
   * 获取字段的数据流入边
   */
  const getInboundDataFlowEdges = (fieldId: string): GraphEdge[] => {
    if (!graphData.value) return []
    const edgeIds = graphData.value.inboundDataFlow[fieldId] || []
    return edgeIds.map((id) => graphData.value!.edges[id]).filter(Boolean)
  }

  /**
   * 获取字段的数据流出边
   */
  const getOutboundDataFlowEdges = (fieldId: string): GraphEdge[] => {
    if (!graphData.value) return []
    const edgeIds = graphData.value.outboundDataFlow[fieldId] || []
    return edgeIds.map((id) => graphData.value!.edges[id]).filter(Boolean)
  }

  /**
   * 获取节点的出入度统计
   */
  const getNodeDegree = (nodeId: string): { inbound: number; outbound: number } => {
    if (!graphData.value) return { inbound: 0, outbound: 0 }

    let inbound = 0
    let outbound = 0

    Object.values(graphData.value.edges).forEach((edge) => {
      // 出度：源节点是当前节点或其字段
      if (edge.sourceId === nodeId) {
        outbound++
      }
      // 检查字段
      const type = graphData.value!.types[nodeId]
      if (type?.fieldIds?.some((fid) => edge.sourceId === fid)) {
        outbound++
      }

      // 入度：目标节点是当前节点或其字段
      if (edge.targetId === nodeId) {
        inbound++
      }
      if (type?.fieldIds?.some((fid) => edge.targetId === fid)) {
        inbound++
      }
    })

    return { inbound, outbound }
  }

  /**
   * 获取与字段相关的规则
   */
  const getFieldRules = (fieldId: string): RuleInfo[] => {
    if (!graphData.value) return []

    const ruleIds = new Set<string>()

    // 收集流出边关联的规则
    const outboundEdges = graphData.value.outboundDataFlow[fieldId] || []
    outboundEdges.forEach((edgeId) => {
      const edge = graphData.value!.edges[edgeId]
      if (edge?.fieldDep?.ruleId) {
        ruleIds.add(edge.fieldDep.ruleId)
      }
    })

    // 收集流入边关联的规则
    const inboundEdges = graphData.value.inboundDataFlow[fieldId] || []
    inboundEdges.forEach((edgeId) => {
      const edge = graphData.value!.edges[edgeId]
      if (edge?.fieldDep?.ruleId) {
        ruleIds.add(edge.fieldDep.ruleId)
      }
    })

    return allRules.value.filter((r) => ruleIds.has(r.id))
  }

  /**
   * 获取与类型相关的规则
   */
  const getTypeRules = (typeId: string): RuleInfo[] => {
    if (!graphData.value) return []
    const ruleIds = graphData.value.typeToRules[typeId] || []
    return allRules.value.filter((r) => ruleIds.includes(r.id))
  }

  /**
   * 获取类型的字段列表
   */
  const getTypeFields = (typeId: string): FieldInfo[] => {
    if (!graphData.value) return []
    const type = graphData.value.types[typeId]
    if (!type) return []
    return type.fieldIds.map((id) => graphData.value!.fields[id]).filter(Boolean)
  }

  // ==================== 高亮辅助方法 ====================

  /**
   * 高亮节点及其相关的所有边
   */
  const highlightNodeEdges = (nodeId: string) => {
    if (!graphData.value) return

    const nodeEdges: string[] = []
    const type = graphData.value.types[nodeId]

    Object.values(graphData.value.edges).forEach((edge) => {
      if (edge.sourceId === nodeId || edge.targetId === nodeId) {
        nodeEdges.push(edge.id)
      }

      if (type?.fieldIds) {
        type.fieldIds.forEach((fieldId) => {
          if (edge.sourceId === fieldId || edge.targetId === fieldId) {
            nodeEdges.push(edge.id)
          }
        })
      }
    })

    highlightedNodes.value = [nodeId]
    highlightedEdges.value = nodeEdges
  }

  /**
   * 高亮字段及其相关的所有边
   */
  const highlightFieldEdges = (fieldId: string) => {
    if (!graphData.value) return

    const fieldEdges: string[] = []

    Object.values(graphData.value.edges).forEach((edge) => {
      if (edge.sourceId === fieldId || edge.targetId === fieldId) {
        fieldEdges.push(edge.id)
      }
    })

    highlightedNodes.value = []
    highlightedEdges.value = fieldEdges
  }

  /**
   * 高亮规则相关的所有边
   */
  const highlightRuleEdges = (ruleId: string | null) => {
    if (!ruleId || !graphData.value) {
      clearHighlights()
      return
    }

    const edgeIds: string[] = []
    Object.values(graphData.value.edges).forEach((edge) => {
      if (edge.fieldDep?.ruleId === ruleId) {
        edgeIds.push(edge.id)
      }
    })

    highlightedNodes.value = []
    highlightedEdges.value = edgeIds
  }

  /**
   * 根据文件列表高亮节点和边
   */
  const highlightByFiles = (filePaths: string[]) => {
    if (!graphData.value || filePaths.length === 0) {
      clearHighlights()
      return
    }

    const nodeIds: string[] = []
    const edgeIds: string[] = []

    // 收集文件下的所有类型ID
    filePaths.forEach((filePath) => {
      const types = fileToTypesMap.value[filePath] || []
      nodeIds.push(...types)
    })

    const nodeIdSet = new Set(nodeIds)

    // 收集这些类型相关的边
    if (nodeIdSet.size > 0) {
      Object.values(graphData.value.edges).forEach((edge) => {
        let sourceInSelected = false
        let targetInSelected = false

        if (graphData.value!.types[edge.sourceId]) {
          sourceInSelected = nodeIdSet.has(edge.sourceId)
        } else if (graphData.value!.fields[edge.sourceId]) {
          const field = graphData.value!.fields[edge.sourceId]
          sourceInSelected = nodeIdSet.has(field.typeId)
        }

        if (graphData.value!.types[edge.targetId]) {
          targetInSelected = nodeIdSet.has(edge.targetId)
        } else if (graphData.value!.fields[edge.targetId]) {
          const field = graphData.value!.fields[edge.targetId]
          targetInSelected = nodeIdSet.has(field.typeId)
        }

        if (sourceInSelected || targetInSelected) {
          edgeIds.push(edge.id)
        }
      })
    }

    highlightedNodes.value = nodeIds
    highlightedEdges.value = edgeIds
  }

  // ==================== 活跃过滤条件数量 ====================
  const activeFilterCount = computed(() => {
    let count = 0
    const f = filters.value

    // 类型种类：默认是两个都选中，每少选一个种类算1个过滤
    const defaultTypeKinds = DEFAULT_FILTERS.typeKinds
    const missingKinds = defaultTypeKinds.filter((kind) => !f.typeKinds.includes(kind))
    count += missingKinds.length

    // 导出类型：默认为 true，如果改为 false 算1个过滤
    if (f.showExportedTypes !== DEFAULT_FILTERS.showExportedTypes) count++

    // 顶层类型：默认为 true，如果改为 false 算1个过滤
    if (f.showTopLevelTypes !== DEFAULT_FILTERS.showTopLevelTypes) count++

    // 匿名类型：默认为 true，如果改为 false 算1个过滤
    if (f.showAnonymousTypes !== DEFAULT_FILTERS.showAnonymousTypes) count++

    // 边类型：默认全部显示，每隐藏一个边类型算1个过滤
    Object.entries(f.edgeTypeVisibility).forEach(([type, visible]) => {
      if (visible !== DEFAULT_FILTERS.edgeTypeVisibility[type as EdgeType]) {
        count++
      }
    })

    // 叶子边显示：默认为 true，如果改为 false 算1个过滤
    if (f.showLeafEdges !== DEFAULT_FILTERS.showLeafEdges) count++

    // 隐藏非叶子边：默认为 true，如果改为 false 算1个过滤
    if (f.hideNonLeafEdges !== DEFAULT_FILTERS.hideNonLeafEdges) count++

    return count
  })

  // ==================== 辅助方法：判断节点/边是否可见 ====================
  const isNodeVisible = (nodeId: string): boolean => {
    return !hiddenNodes.value.includes(nodeId)
  }

  const isEdgeVisible = (edgeId: string): boolean => {
    return !hiddenEdges.value.includes(edgeId)
  }

  // ==================== 核心方法：更新隐藏集 ====================
  const updateHiddenFromFilters = () => {
    if (!graphQuery.value || !graphData.value) return

    const f = filters.value
    const query = graphQuery.value
    const data = graphData.value

    // ==================== 1. 确定节点隐藏集 ====================
    // 节点隐藏由类型过滤条件决定

    // 先获取所有类型
    let allTypes = query.types.get()

    // 1.1 类型种类过滤（必须满足）
    if (f.typeKinds.length > 0) {
      allTypes = allTypes.filter((type) => f.typeKinds.includes(type.kind))
    } else {
      // 没有选中任何种类，隐藏所有节点
      hiddenNodes.value = Object.keys(data.types)
      hiddenEdges.value = Object.keys(data.edges)
      return
    }

    // 1.2 类型属性过滤（分别筛选，满足任一选中条件即可）
    // 如果所有属性都选中，则不过滤任何类型
    // 如果某个属性未选中，则过滤掉该属性的类型
    const filteredTypes = allTypes.filter((type) => {
      // 导出类型过滤
      if (!f.showExportedTypes && type.isExported) {
        return false
      }

      // 顶层类型过滤
      if (!f.showTopLevelTypes && type.isTopLevel) {
        return false
      }

      // 匿名类型过滤
      if (!f.showAnonymousTypes && type.isAnonymous) {
        return false
      }

      return true
    })

    const visibleTypeIds = new Set(filteredTypes.map((t) => t.id))

    // 计算节点隐藏集
    const allNodeIds = Object.keys(data.types)
    hiddenNodes.value = allNodeIds.filter((id) => !visibleTypeIds.has(id))

    // ==================== 2. 确定边隐藏集 ====================
    // 边隐藏由以下因素决定：
    // a) 边类型过滤
    // b) 叶子边/非叶子边过滤（仅对数据流边生效）
    // c) 如果边的源节点或目标节点被隐藏，则该边也必须隐藏

    // 2.1 获取所有边
    let allEdges = Object.values(data.edges)

    // 2.2 边类型过滤
    const visibleEdgeTypes = Object.entries(f.edgeTypeVisibility)
      .filter(([_, visible]) => visible)
      .map(([type]) => type as EdgeType)

    if (visibleEdgeTypes.length === 0) {
      hiddenEdges.value = Object.keys(data.edges)
      return
    }

    allEdges = allEdges.filter((edge) => visibleEdgeTypes.includes(edge.edgeType))

    // 2.3 叶子边/非叶子边过滤（仅对数据流边生效）
    allEdges = allEdges.filter((edge) => {
      const isDataFlowEdge = edge.edgeType === 'field-to-field' || edge.edgeType === 'field-to-type'

      if (!isDataFlowEdge) {
        // 非数据流边保持可见
        return true
      }

      const isLeaf = edge.tags.has('leaf')

      if (isLeaf) {
        // 叶子边：由 showLeafEdges 控制
        return f.showLeafEdges
      } else {
        // 非叶子边：由 hideNonLeafEdges 控制（true = 隐藏，false = 显示）
        return !f.hideNonLeafEdges
      }
    })

    // 2.4 根据节点可见性过滤边
    const finalVisibleEdges = new Set<string>()
    allEdges.forEach((edge) => {
      // 检查源节点是否可见
      let sourceVisible = false
      if (data.types[edge.sourceId]) {
        sourceVisible = visibleTypeIds.has(edge.sourceId)
      } else if (data.fields[edge.sourceId]) {
        const sourceField = data.fields[edge.sourceId]
        sourceVisible = visibleTypeIds.has(sourceField.typeId)
      }

      // 检查目标节点是否可见
      let targetVisible = false
      if (data.types[edge.targetId]) {
        targetVisible = visibleTypeIds.has(edge.targetId)
      } else if (data.fields[edge.targetId]) {
        const targetField = data.fields[edge.targetId]
        targetVisible = visibleTypeIds.has(targetField.typeId)
      }

      // 只有两端节点都可见时，边才可见
      if (sourceVisible && targetVisible) {
        finalVisibleEdges.add(edge.id)
      }
    })

    // 计算边隐藏集
    const allEdgeIds = Object.keys(data.edges)
    hiddenEdges.value = allEdgeIds.filter((id) => !finalVisibleEdges.has(id))
  }

  // ==================== 过滤偏好设置方法 ====================
  const setTypeKinds = (kinds: ('struct' | 'decorated')[]) => {
    filters.value.typeKinds = kinds
    updateHiddenFromFilters()
  }

  const setShowExportedTypes = (value: boolean) => {
    filters.value.showExportedTypes = value
    updateHiddenFromFilters()
  }

  const setShowTopLevelTypes = (value: boolean) => {
    filters.value.showTopLevelTypes = value
    updateHiddenFromFilters()
  }

  const setShowAnonymousTypes = (value: boolean) => {
    filters.value.showAnonymousTypes = value
    updateHiddenFromFilters()
  }

  const setEdgeTypeVisibility = (type: EdgeType, visible: boolean) => {
    filters.value.edgeTypeVisibility[type] = visible
    updateHiddenFromFilters()
  }

  const setAllEdgeTypesVisible = (visible: boolean) => {
    Object.keys(filters.value.edgeTypeVisibility).forEach((key) => {
      filters.value.edgeTypeVisibility[key as EdgeType] = visible
    })
    updateHiddenFromFilters()
  }

  const setShowLeafEdges = (value: boolean) => {
    filters.value.showLeafEdges = value
    updateHiddenFromFilters()
  }

  const setHideNonLeafEdges = (value: boolean) => {
    filters.value.hideNonLeafEdges = value
    updateHiddenFromFilters()
  }

  const resetFilters = () => {
    filters.value = getDefaultFilters()
    updateHiddenFromFilters()
  }

  // ==================== 其他 setter ====================
  const setGraphData = (data: GraphData) => {
    graphData.value = data
    graphQuery.value = new GraphQuery(data)

    // 初始化隐藏集
    updateHiddenFromFilters()
  }

  const selectNode = (node: TypeInfo | null) => {
    selectedNode.value = node
    selectedField.value = null
    selectedEdge.value = null
  }

  const selectField = (field: FieldInfo | null) => {
    selectedField.value = field
    selectedNode.value = null
    selectedEdge.value = null
  }

  const selectEdge = (edge: GraphEdge | null) => {
    selectedEdge.value = edge
    selectedNode.value = null
    selectedField.value = null
  }

  const clearSelection = () => {
    selectedNode.value = null
    selectedField.value = null
    selectedEdge.value = null
  }

  const highlightNodes = (nodeIds: string[]) => {
    highlightedNodes.value = nodeIds
  }

  const highlightEdges = (edgeIds: string[]) => {
    highlightedEdges.value = edgeIds
  }

  const clearHighlights = () => {
    highlightedNodes.value = []
    highlightedEdges.value = []
  }

  const togglePlaying = (value?: boolean) => {
    if (value !== undefined) {
      isPlaying.value = value
    } else {
      isPlaying.value = !isPlaying.value
    }
  }

  const setSimulationAlpha = (alpha: number) => {
    simulationAlpha.value = alpha
  }

  return {
    // 数据
    graphData,
    graphQuery,
    // 选中状态
    selectedNode,
    selectedField,
    selectedEdge,
    // 高亮状态
    highlightedNodes,
    highlightedEdges,
    // 可见性状态
    hiddenNodes,
    hiddenEdges,
    // 辅助方法
    isNodeVisible,
    isEdgeVisible,
    // 动画状态
    isPlaying,
    simulationAlpha,
    // 过滤偏好
    filters,
    activeFilterCount,
    // 过滤方法
    setTypeKinds,
    setShowExportedTypes,
    setShowTopLevelTypes,
    setShowAnonymousTypes,
    setEdgeTypeVisibility,
    setAllEdgeTypesVisible,
    setShowLeafEdges,
    setHideNonLeafEdges,
    resetFilters,
    // 其他方法
    setGraphData,
    selectNode,
    selectField,
    selectEdge,
    clearSelection,
    highlightNodes,
    highlightEdges,
    clearHighlights,
    togglePlaying,
    setSimulationAlpha,
    updateHiddenFromFilters,
    // 高亮辅助方法
    highlightNodeEdges,
    highlightFieldEdges,
    highlightRuleEdges,
    highlightByFiles,
    // 文件树相关
    fileTree,
    fileToTypesMap,
    totalFileCount,
    // 数据流辅助方法
    getInboundDataFlowCount,
    getOutboundDataFlowCount,
    getInboundDataFlowEdges,
    getOutboundDataFlowEdges,
    getNodeDegree,
    // 工具函数
    getTypeName,
    getNodeName,
    getRuleName,
    getFullLocation,
    getLocationDisplay,
    // 计算属性
    allTypes,
    allFields,
    allEdges,
    allRules,
    edgeCountByType,
    typeStats,
    fieldStats,
    ruleStats,
    leafEdgeCount,
    nonLeafEdgeCount,
    // 辅助方法
    getFieldRules,
    getTypeRules,
    getTypeFields,
  }
})
