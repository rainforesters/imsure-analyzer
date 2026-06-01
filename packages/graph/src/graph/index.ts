import {
  AnalysisResult,
  FieldDefinition,
  FieldDependency,
  Location,
  MetaSymbol,
  ObservedFieldNode,
  RuleDefinition,
  RuledefAnalysisResult,
  TypeDefinition,
} from './external-types'

/**
 * 坐标位置
 */
export interface Position {
  /** X坐标 */
  x: number
  /** Y坐标 */
  y: number
}

/**
 * 尺寸信息
 */
export interface Size {
  /** 宽度 */
  width: number
  /** 高度 */
  height: number
}

/**
 * 字段信息（包含坐标）
 * id格式: typeId.fieldName
 */
export interface FieldInfo {
  /** 字段唯一标识符：typeId.fieldName */
  id: string
  /** 字段名称 */
  name: string
  /** 所属类型ID */
  typeId: string
  /** 字段类型ID */
  fieldTypeId: string
  /** 位置信息 */
  location: Location
  /** 字段描述/注释 */
  description?: string
  /** 元符号列表 */
  metaSymbols?: MetaSymbol[]
  /** 是否为decorated类型的@type特殊字段 */
  isDecoratedTypeField?: boolean

  /** 布局坐标 */
  layout: {
    /** 字段在卡片中的位置 */
    position: Position
    /** 字段尺寸 */
    size: Size
    /** 连接点位置（用于边的连线） */
    connectionPoints: {
      /** 左侧连接点 */
      left: Position
      /** 右侧连接点 */
      right: Position
      /** 顶部连接点 */
      top: Position
      /** 底部连接点 */
      bottom: Position
    }
  }
}

/**
 * 图谱标签类型 - 用于过滤
 */
export type GraphTag =
  // 基础标签
  | 'leaf' // 叶子边：没有下游数据流
  | 'root' // 根边：没有上游数据流
  | 'data-flow' // 数据流边
  | 'type-definition' // 类型定义边
  | 'rule-related' // 规则相关边

  // 具体类型标签
  | 'decorated-reference'
  | 'field-reference'
  | 'field-to-field'
  | 'field-to-type'

  // 层级标签
  | 'direct' // 直接依赖
  | 'indirect' // 间接依赖
  | 'nested' // 嵌套类型引用

  // 业务标签
  | 'observation' // 观察字段
  | 'assignment' // 赋值字段
  | 'dependency' // 依赖关系

/**
 * 类型信息（包含坐标）
 * id格式: typeId (来自TypeDefinition.id)
 */
export interface TypeInfo {
  /** 类型唯一标识符 */
  id: string
  /** 类型名称 */
  name: string
  /** 类型种类 */
  kind: 'struct' | 'decorated'
  /** 原始类型ID（仅decorated类型有） */
  originalTypeId?: string
  /** 字段ID列表 */
  fieldIds: string[]
  /** 元符号列表 */
  metaSymbols?: MetaSymbol[]
  /** 图谱标签集合 */
  tags: Set<GraphTag>
  /** 位置信息 */
  location: Location
  /** 父类型ID（如果是嵌套类型） */
  parentTypeId?: string
  /** 是否为匿名类型 */
  isAnonymous?: boolean
  /** 是否在顶层定义 */
  isTopLevel?: boolean
  /** 是否导出 */
  isExported?: boolean

  /** 布局坐标 */
  layout: {
    /** 卡片位置 */
    position: Position
    /** 卡片尺寸 */
    size: Size
    /** 连接点位置（用于边的连线） */
    connectionPoints: {
      /** 左侧连接点 */
      left: Position
      /** 右侧连接点 */
      right: Position
      /** 顶部连接点 */
      top: Position
      /** 底部连接点 */
      bottom: Position
    }
  }
}

/**
 * 规则信息
 */
export interface RuleInfo {
  /** 规则ID */
  id: string
  /** 规则名称 */
  name: string
  /** 目标类型ID */
  targetTypeId: string
  /** 目标类型名称 */
  targetTypeName: string
  /** 位置信息 */
  location: Location
  /** 观察字段路径列表 */
  observedFieldPaths: string[]
  /** 赋值字段路径列表 */
  assignedFieldPaths: string[]
}

/**
 * 边类型
 */
export type EdgeType =
  | 'decorated-reference' // 修饰引用类型：decorated类型指向原始类型
  | 'field-reference' // 字段引用类型：字段指向其类型
  | 'field-to-type' // 字段指向整个类型：字段到类型的数据流
  | 'field-to-field' // 字段指向字段：字段间数据流

/**
 * 图谱边（包含连接点信息）
 */
export interface GraphEdge {
  /** 边ID：sourceId->targetId */
  id: string
  /** 源节点ID（类型ID或字段ID） */
  sourceId: string
  /** 目标节点ID（类型ID或字段ID） */
  targetId: string
  /** 边类型 */
  edgeType: EdgeType
  /** 图谱标签集合 - 用于过滤 */
  tags: Set<GraphTag>
  /** 标签/显示名称 */
  label?: string
  /** 标识边的源节点和目标节点是否属于同一类型 */
  isSameType?: boolean
  /** 元符号列表 */
  metaSymbols?: MetaSymbol[]
  /** 字段依赖 */
  fieldDep?: FieldDependency

  /** 连接点信息 */
  connection: {
    /** 源连接点位置 */
    sourcePoint: Position
    /** 目标连接点位置 */
    targetPoint: Position
    /** 源连接点方向：'left' | 'right' | 'top' | 'bottom' */
    sourceDirection: 'left' | 'right' | 'top' | 'bottom'
    /** 目标连接点方向：'left' | 'right' | 'top' | 'bottom' */
    targetDirection: 'left' | 'right' | 'top' | 'bottom'
  }
}

/**
 * 图谱数据
 */
export interface GraphData {
  /** 类型信息集合 [类型ID -> 类型信息] */
  types: Record<string, TypeInfo>
  /** 字段信息集合 [字段ID -> 字段信息] */
  fields: Record<string, FieldInfo>
  /** 规则信息集合 [规则ID -> 规则信息] */
  rules: Record<string, RuleInfo>
  /** 边集合 [边ID -> 边] */
  edges: Record<string, GraphEdge>
  /** 文件到类型的映射 [文件路径 -> 类型ID[]] */
  fileToTypes: Record<string, string[]>
  /** 类型到规则的映射 [类型ID -> 规则ID[]] */
  typeToRules: Record<string, string[]>
  /** 字段到边的映射 [字段ID -> 关联边ID[]] */
  fieldToEdges: Record<string, string[]>
  /** 数据流边索引 [字段ID -> 流入边ID[]] */
  inboundDataFlow: Record<string, string[]>
  /** 数据流边索引 [字段ID -> 流出边ID[]] */
  outboundDataFlow: Record<string, string[]>
}

/**
 * 图谱转换器 - 将类型定义和规则定义转换为图谱数据
 */
export class GraphTransformer {
  private allTypes: Array<TypeDefinition> = []
  private allRules: Array<RuleDefinition> = []

  constructor() {}

  /**
   * 转换类型分析和规则分析结果为图谱数据
   */
  transform(analysisResult: AnalysisResult): GraphData {
    const graphData: GraphData = {
      types: {},
      fields: {},
      rules: {},
      edges: {},
      fileToTypes: {},
      typeToRules: {},
      fieldToEdges: {},
      inboundDataFlow: {},
      outboundDataFlow: {},
    }

    const { typeDefinitions, fileToTypes } = analysisResult.typedef

    // 1. 收集所有类型（包括嵌套类型）
    this.collectAllTypes(typeDefinitions)

    // 2. 收集所有规则
    this.collectAllRules(analysisResult.ruledef.ruleDefinitions)

    // 3. 创建类型和字段信息
    for (const typeDef of this.allTypes) {
      const { id: typeId } = typeDef
      const typeInfo = this.createTypeInfo(typeId, typeDef)
      graphData.types[typeId] = typeInfo

      // 创建字段信息
      const fieldInfos = this.createFieldInfos(typeId, typeDef.fields || [], typeInfo)
      fieldInfos.forEach((fieldInfo) => {
        graphData.fields[fieldInfo.id] = fieldInfo
      })
    }

    // 4. 创建规则信息
    for (const ruleDef of this.allRules) {
      const ruleInfo = this.createRuleInfo(ruleDef)
      graphData.rules[ruleDef.id] = ruleInfo

      // 更新类型到规则的映射
      if (!graphData.typeToRules[ruleDef.targetTypeId]) {
        graphData.typeToRules[ruleDef.targetTypeId] = []
      }
      graphData.typeToRules[ruleDef.targetTypeId].push(ruleDef.id)
    }

    // 5. 创建类型定义边
    this.createTypeDefinitionEdges(graphData)

    // 6. 创建数据流边（基于规则）
    this.createDataFlowEdges(graphData, analysisResult.ruledef)

    // 7. 处理文件映射
    graphData.fileToTypes = { ...fileToTypes }

    return graphData
  }

  /**
   * 收集所有类型
   */
  private collectAllTypes(typeDefinitions: Record<string, TypeDefinition>): void {
    this.allTypes = Object.values(typeDefinitions)
  }

  /**
   * 收集所有规则
   */
  private collectAllRules(ruleDefinitions: Record<string, RuleDefinition>): void {
    this.allRules = Object.values(ruleDefinitions)
  }

  /**
   * 创建类型信息
   */
  private createTypeInfo(typeId: string, typeDef: TypeDefinition): TypeInfo {
    // 初始化布局信息（全部为0）
    const position = { x: 0, y: 0 }
    const size = { width: 0, height: 0 }

    // 初始化连接点
    const connectionPoints = {
      left: { x: 0, y: 0 },
      right: { x: 0, y: 0 },
      top: { x: 0, y: 0 },
      bottom: { x: 0, y: 0 },
    }

    // 计算类型标签
    const tags = new Set<GraphTag>()
    if (typeDef.isTopLevel) {
      tags.add('root')
    }
    if (typeDef.isAnonymous) {
      tags.add('nested')
    }

    return {
      id: typeId,
      name: typeDef.name,
      kind: typeDef.kind,
      originalTypeId: typeDef.originalTypeId,
      fieldIds: [],
      metaSymbols: typeDef.metaSymbols,
      tags,
      location: typeDef.location,
      parentTypeId: typeDef.parentTypeId,
      isAnonymous: typeDef.isAnonymous,
      isTopLevel: typeDef.isTopLevel,
      isExported: typeDef.isExported,
      layout: {
        position,
        size,
        connectionPoints,
      },
    }
  }

  /**
   * 创建字段信息
   */
  private createFieldInfos(
    typeId: string,
    fields: FieldDefinition[],
    typeInfo: TypeInfo,
  ): FieldInfo[] {
    const fieldInfos: FieldInfo[] = []

    // 为decorated类型添加@type字段
    if (typeInfo.kind === 'decorated' && typeInfo.originalTypeId) {
      fields.push({
        name: '@type',
        typeId: typeInfo.originalTypeId,
        location: typeInfo.metaSymbols!.find((ms) => ms.name === '@type')!.location,
      })
    }

    fields.forEach((field) => {
      const fieldId = `${typeId}.${field.name}`

      // 初始化字段布局信息（全部为0）
      const fieldPosition = { x: 0, y: 0 }
      const fieldSize = { width: 0, height: 0 }

      // 初始化字段连接点
      const fieldConnectionPoints = {
        left: { x: 0, y: 0 },
        right: { x: 0, y: 0 },
        top: { x: 0, y: 0 },
        bottom: { x: 0, y: 0 },
      }

      const fieldInfo: FieldInfo = {
        id: fieldId,
        name: field.name,
        typeId: typeId,
        fieldTypeId: field.typeId,
        location: field.location,
        description: field.description,
        isDecoratedTypeField: field.name === '@type',
        // metaSymbols: field['metaSymbols'],
        layout: {
          position: fieldPosition,
          size: fieldSize,
          connectionPoints: fieldConnectionPoints,
        },
      }

      fieldInfos.push(fieldInfo)
      typeInfo.fieldIds.push(fieldId)
    })

    return fieldInfos
  }

  /**
   * 创建规则信息
   */
  private createRuleInfo(ruleDef: RuleDefinition): RuleInfo {
    // 提取观察字段路径
    const observedFieldPaths: string[] = []
    const extractFieldPaths = (node: ObservedFieldNode) => {
      const currentPath = node.fullPath
      if (currentPath && currentPath !== '') {
        observedFieldPaths.push(currentPath)
      }
      if (node.children) {
        for (const child of node.children) {
          extractFieldPaths(child)
        }
      }
    }
    extractFieldPaths(ruleDef.observedFieldTree)

    // 提取赋值字段路径
    const assignedFieldPaths = ruleDef.assignedFields.map((field) => field.fullPath)

    return {
      id: ruleDef.id,
      name: ruleDef.name,
      targetTypeId: ruleDef.targetTypeId,
      targetTypeName: ruleDef.targetTypeName,
      location: ruleDef.location,
      observedFieldPaths,
      assignedFieldPaths,
    }
  }

  /**
   * 创建类型定义边
   */
  private createTypeDefinitionEdges(graphData: GraphData): void {
    for (const [fieldId, fieldInfo] of Object.entries(graphData.fields)) {
      // 字段引用类型边（字段指向其类型）
      this.createFieldReferenceEdge(fieldId, fieldInfo.fieldTypeId, fieldInfo, graphData)
    }
  }

  /**
   * 创建字段引用类型边
   */
  private createFieldReferenceEdge(
    sourceFieldId: string,
    targetTypeId: string,
    sourceFieldInfo: FieldInfo,
    graphData: GraphData,
  ): void {
    const { isDecoratedTypeField } = sourceFieldInfo

    const edgeId = `${sourceFieldId}->${targetTypeId}:reference`

    const isSameType = sourceFieldInfo.typeId === targetTypeId

    // 源连接点：字段的右侧
    const sourcePoint = sourceFieldInfo.layout.connectionPoints.right

    // 目标连接点：目标类型的顶部
    const targetTypeInfo = graphData.types[targetTypeId]
    const targetPoint = targetTypeInfo?.layout.connectionPoints.top || {
      x: 0,
      y: 0,
    }

    // 基础标签集合
    const tags = new Set<GraphTag>([
      isDecoratedTypeField ? 'decorated-reference' : 'field-reference',
      'type-definition',
    ])

    const edge: GraphEdge = {
      id: edgeId,
      sourceId: sourceFieldId,
      targetId: targetTypeId,
      edgeType: isDecoratedTypeField ? 'decorated-reference' : 'field-reference',
      tags,
      label: isDecoratedTypeField ? 'decorates' : 'references',
      isSameType,
      connection: {
        sourcePoint,
        targetPoint,
        sourceDirection: 'right',
        targetDirection: 'top',
      },
    }

    graphData.edges[edgeId] = edge
  }

  /**
   * 创建数据流边（基于规则）
   */
  private createDataFlowEdges(graphData: GraphData, ruledefResult: RuledefAnalysisResult): void {
    const { fieldDependencies } = ruledefResult

    // 创建字段间的数据流边
    for (const fieldDep of fieldDependencies) {
      this.createDataFlowEdge(fieldDep, graphData)
    }
  }

  /**
   * 创建字段间的数据流边
   */
  private createDataFlowEdge(fieldDep: FieldDependency, graphData: GraphData): void {
    const sourceFieldId = this.findFieldId(fieldDep.targetTypeId, fieldDep.observedField, graphData)

    if (!sourceFieldId) return

    // 处理通配符情况
    if (fieldDep.affectedField.endsWith('*')) {
      // 提取类型ID（去掉通配符）
      const typePath = fieldDep.affectedField.replace(/\.?\*$/, '')

      // 尝试从路径解析类型ID
      const targetTypeId = this.resolveTypeIdFromPath(fieldDep.targetTypeId, typePath, graphData)

      if (!targetTypeId) return

      // 创建字段指向类型的边
      this.createFieldToTypeDataFlowEdge(sourceFieldId, targetTypeId, fieldDep, graphData)
    } else {
      // 正常的字段到字段边
      const targetFieldId = this.findFieldId(
        fieldDep.targetTypeId,
        fieldDep.affectedField,
        graphData,
      )

      if (!targetFieldId) return

      this.createFieldToFieldDataFlowEdge(sourceFieldId, targetFieldId, fieldDep, graphData)
    }
  }

  /**
   * 解析路径获取类型ID
   */
  private resolveTypeIdFromPath(
    startTypeId: string,
    path: string,
    graphData: GraphData,
  ): string | null {
    if (!path) return startTypeId

    const pathSegments = path.split('.')
    let currentTypeId = startTypeId

    for (let i = 0; i < pathSegments.length; i++) {
      const segment = pathSegments[i]
      const potentialFieldId = `${currentTypeId}.${segment}`

      if (graphData.fields[potentialFieldId]) {
        // 获取字段的类型ID
        const fieldInfo = graphData.fields[potentialFieldId]
        currentTypeId = fieldInfo.fieldTypeId

        // 如果是最后一个段，返回当前类型ID
        if (i === pathSegments.length - 1) {
          return currentTypeId
        }
      } else {
        // 可能字段不存在，检查是否是类型
        if (graphData.types[segment]) {
          return segment // 直接是类型ID
        } else {
          // 尝试在类型中查找字段
          const typeInfo = graphData.types[currentTypeId]
          if (typeInfo) {
            // 在类型的所有字段中查找
            const field = typeInfo.fieldIds
              .map((id) => graphData.fields[id])
              .find((f) => f?.name === segment)

            if (field) {
              currentTypeId = field.fieldTypeId

              if (i === pathSegments.length - 1) {
                return currentTypeId
              }
            } else {
              // 未找到字段或类型
              return null
            }
          } else {
            return null
          }
        }
      }
    }

    return currentTypeId
  }

  /**
   * 创建字段到类型的数据流边（用于通配符情况）
   */
  private createFieldToTypeDataFlowEdge(
    sourceFieldId: string,
    targetTypeId: string,
    fieldDep: FieldDependency,
    graphData: GraphData,
  ): void {
    const edgeId = `${sourceFieldId}->${targetTypeId}:wildcard-dataflow-${fieldDep.ruleId}`

    const sourceField = graphData.fields[sourceFieldId]
    const targetType = graphData.types[targetTypeId]

    if (!sourceField || !targetType) return

    const isSameType = sourceField.typeId === targetType.id

    // 源连接点：字段的左侧
    const sourcePoint = sourceField.layout.connectionPoints.left
    // 目标连接点：类型的顶部
    const targetPoint = targetType.layout.connectionPoints.top

    // 构建标签集合
    const tags = new Set<GraphTag>(['field-to-type', 'data-flow', 'dependency'])

    if (fieldDep.observedFieldIsLeaf) {
      tags.add('leaf')
    }

    const edge: GraphEdge = {
      id: edgeId,
      sourceId: sourceFieldId,
      targetId: targetTypeId,
      edgeType: 'field-to-type',
      tags,
      label: 'influences-all-fields',
      fieldDep,
      metaSymbols: fieldDep.metaSymbols,
      isSameType,
      connection: {
        sourcePoint,
        targetPoint,
        sourceDirection: 'left',
        targetDirection: 'top',
      },
    }

    graphData.edges[edgeId] = edge

    // 更新边映射
    this.updateFieldEdgesMapping(sourceFieldId, edgeId, graphData)

    // 更新数据流索引
    this.updateDataFlowIndex(sourceFieldId, edgeId, 'outbound', graphData)
  }

  /**
   * 创建字段到字段的数据流边
   */
  private createFieldToFieldDataFlowEdge(
    sourceFieldId: string,
    targetFieldId: string,
    fieldDep: FieldDependency,
    graphData: GraphData,
  ): void {
    const edgeId = `${sourceFieldId}->${targetFieldId}:dataflow-${fieldDep.ruleId}`

    const sourceField = graphData.fields[sourceFieldId]
    const targetField = graphData.fields[targetFieldId]

    if (!sourceField || !targetField) return

    const isSameType = sourceField.typeId === targetField.typeId

    // 源连接点：字段的左侧
    const sourcePoint = sourceField.layout.connectionPoints.left
    // 目标连接点：字段的左侧
    const targetPoint = targetField.layout.connectionPoints.left

    // 构建标签集合
    const tags = new Set<GraphTag>(['field-to-field', 'data-flow', 'dependency'])

    if (fieldDep.observedFieldIsLeaf) {
      tags.add('leaf')
    }

    const edge: GraphEdge = {
      id: edgeId,
      sourceId: sourceFieldId,
      targetId: targetFieldId,
      edgeType: 'field-to-field',
      tags,
      label: 'influences',
      fieldDep,
      metaSymbols: fieldDep.metaSymbols,
      isSameType,
      connection: {
        sourcePoint,
        targetPoint,
        sourceDirection: 'left',
        targetDirection: 'left',
      },
    }

    graphData.edges[edgeId] = edge

    // 更新边映射
    this.updateFieldEdgesMapping(sourceFieldId, edgeId, graphData)
    this.updateFieldEdgesMapping(targetFieldId, edgeId, graphData)

    // 更新数据流索引
    this.updateDataFlowIndex(sourceFieldId, edgeId, 'outbound', graphData)
    this.updateDataFlowIndex(targetFieldId, edgeId, 'inbound', graphData)
  }

  /**
   * 根据类型ID和字段路径查找字段ID
   */
  private findFieldId(typeId: string, fieldPath: string, graphData: GraphData): string | null {
    if (!fieldPath) return null

    const pathSegments = fieldPath.split('.')
    let currentTypeId = typeId

    // 处理嵌套字段路径
    for (let i = 0; i < pathSegments.length; i++) {
      const segment = pathSegments[i]
      const potentialFieldId = `${currentTypeId}.${segment}`

      if (graphData.fields[potentialFieldId]) {
        // 如果是最后一个段，返回字段ID
        if (i === pathSegments.length - 1) {
          return potentialFieldId
        }
        // 否则继续深入
        const fieldInfo = graphData.fields[potentialFieldId]
        currentTypeId = fieldInfo.fieldTypeId
      } else {
        // 可能字段不存在于当前graphData中（可能是外部类型）
        // 检查类型是否存在于graphData中
        if (graphData.types[potentialFieldId]) {
          // 这是一个类型节点，不是字段
          return null
        }
      }
    }

    return null
  }

  /**
   * 更新字段到边的映射
   */
  private updateFieldEdgesMapping(fieldId: string, edgeId: string, graphData: GraphData): void {
    if (!graphData.fieldToEdges[fieldId]) {
      graphData.fieldToEdges[fieldId] = []
    }
    if (!graphData.fieldToEdges[fieldId].includes(edgeId)) {
      graphData.fieldToEdges[fieldId].push(edgeId)
    }
  }

  /**
   * 更新数据流索引
   */
  private updateDataFlowIndex(
    fieldId: string,
    edgeId: string,
    direction: 'inbound' | 'outbound',
    graphData: GraphData,
  ): void {
    const indexKey = direction === 'inbound' ? 'inboundDataFlow' : 'outboundDataFlow'

    if (!graphData[indexKey][fieldId]) {
      graphData[indexKey][fieldId] = []
    }

    if (!graphData[indexKey][fieldId].includes(edgeId)) {
      graphData[indexKey][fieldId].push(edgeId)
    }
  }
}

/**
 * 数据流分析工具
 */
export class DataFlowAnalyzer {
  constructor(private graphData: GraphData) {}

  /**
   * 获取字段的数据流入边
   */
  getIncomingDataFlow(fieldId: string): GraphEdge[] {
    const edgeIds = this.graphData.inboundDataFlow[fieldId] || []
    return edgeIds.map((id) => this.graphData.edges[id]).filter(Boolean)
  }

  /**
   * 获取字段的数据流出边
   */
  getOutgoingDataFlow(fieldId: string): GraphEdge[] {
    const edgeIds = this.graphData.outboundDataFlow[fieldId] || []
    return edgeIds.map((id) => this.graphData.edges[id]).filter(Boolean)
  }

  /**
   * 获取字段的数据流路径（向上游追溯）
   */
  getUpstreamDataFlow(fieldId: string, maxDepth: number = 10): GraphEdge[] {
    return this.traceDataFlow(fieldId, 'inbound', maxDepth)
  }

  /**
   * 获取字段的数据流路径（向下游追溯）
   */
  getDownstreamDataFlow(fieldId: string, maxDepth: number = 10): GraphEdge[] {
    return this.traceDataFlow(fieldId, 'outbound', maxDepth)
  }

  /**
   * 追溯数据流
   */
  private traceDataFlow(
    startFieldId: string,
    direction: 'inbound' | 'outbound',
    maxDepth: number,
  ): GraphEdge[] {
    if (maxDepth <= 0) return []

    const result: GraphEdge[] = []
    const visited = new Set<string>([startFieldId])

    // 当前层级的字段集合
    let currentLevel: string[] = [startFieldId]
    let depth = 0

    while (currentLevel.length > 0 && depth < maxDepth) {
      const nextLevel: string[] = []

      // 处理当前层级的所有字段
      for (const fieldId of currentLevel) {
        const edges =
          direction === 'inbound'
            ? this.getIncomingDataFlow(fieldId)
            : this.getOutgoingDataFlow(fieldId)

        // 将当前层级的边加入结果
        result.push(...edges)

        // 收集下一层级的字段
        for (const edge of edges) {
          const nextFieldId = direction === 'inbound' ? edge.sourceId : edge.targetId
          if (this.graphData.fields[nextFieldId] && !visited.has(nextFieldId)) {
            visited.add(nextFieldId)
            nextLevel.push(nextFieldId)
          }
        }
      }

      // 进入下一层级
      currentLevel = nextLevel
      depth++
    }

    return result
  }

  /**
   * 获取影响指定字段的所有规则
   */
  getAffectingRules(fieldId: string): RuleInfo[] {
    const inboundEdges = this.getIncomingDataFlow(fieldId)
    const ruleIds = new Set<string>()

    for (const edge of inboundEdges) {
      if (edge.fieldDep?.ruleId) {
        ruleIds.add(edge.fieldDep.ruleId)
      }
    }

    return Array.from(ruleIds)
      .map((id) => this.graphData.rules[id])
      .filter(Boolean)
  }

  /**
   * 获取被指定字段影响的所有规则
   */
  getAffectedRules(fieldId: string): RuleInfo[] {
    const outboundEdges = this.getOutgoingDataFlow(fieldId)
    const ruleIds = new Set<string>()

    for (const edge of outboundEdges) {
      if (edge.fieldDep?.ruleId) {
        ruleIds.add(edge.fieldDep.ruleId)
      }
    }

    return Array.from(ruleIds)
      .map((id) => this.graphData.rules[id])
      .filter(Boolean)
  }

  /**
   * 获取字段间的数据流路径
   */
  getDataFlowPath(sourceFieldId: string, targetFieldId: string): GraphEdge[] | null {
    const visited = new Set<string>()
    const path = this.findDataFlowPath(sourceFieldId, targetFieldId, visited)

    return path ? path.reverse() : null
  }

  /**
   * 查找数据流路径（DFS）
   */
  private findDataFlowPath(
    currentFieldId: string,
    targetFieldId: string,
    visited: Set<string>,
  ): GraphEdge[] | null {
    if (currentFieldId === targetFieldId) {
      return []
    }

    if (visited.has(currentFieldId)) {
      return null
    }

    visited.add(currentFieldId)

    const outboundEdges = this.getOutgoingDataFlow(currentFieldId)

    for (const edge of outboundEdges) {
      const nextFieldId = edge.targetId
      if (this.graphData.fields[nextFieldId]) {
        const subPath = this.findDataFlowPath(nextFieldId, targetFieldId, visited)
        if (subPath !== null) {
          return [edge, ...subPath]
        }
      }
    }

    return null
  }
}
