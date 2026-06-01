<template>
  <div class="d3-container">
    <svg ref="svg" class="d3-renderer"></svg>
  </div>
</template>

<script setup lang="ts">
import { FieldInfo, GraphData, GraphEdge, Position, Size, TypeInfo } from '@/graph'
import * as d3 from 'd3'
import { nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { getTheme, type ThemeMode } from '@/config/theme'

const props = defineProps<{
  graphData: GraphData
  nodes: TypeInfo[] // 待绘制的类型节点列表
  edges: GraphEdge[] // 待绘制的边列表
  hiddenNodes?: string[] // 隐藏的节点ID列表，空数组表示全部显示
  hiddenEdges?: string[] // 隐藏的边ID列表，空数组表示全部显示
  highlightedNodes?: string[] // 高亮的节点ID列表
  highlightedEdges?: string[] // 高亮的边ID列表
  playing?: boolean // 播放状态（用于v-model）
}>()

const emit = defineEmits<{
  (e: 'node-click', node: TypeInfo | FieldInfo): void
  (e: 'edge-click', edge: GraphEdge): void
  (e: 'field-click', field: FieldInfo): void
  (e: 'update:layout'): void // 布局更新时触发
  (e: 'clear-highlights'): void // 清除高亮事件
  (e: 'update:playing', value: boolean): void // 同步播放状态
  (e: 'update:alpha', value: number): void // 同步活跃度
}>()

// ==================== 主题定义 ====================

interface ThemeColors {
  // 背景色
  bgPrimary: string

  // 文本色
  textPrimary: string
  textSecondary: string
  textTertiary: string

  // 边样式
  edge: {
    // 引用边颜色
    decoratedReference: string
    fieldReference: string
    selfReference: string

    // 数据流边渐变
    fieldToFieldGradient: { start: string; end: string }
    fieldToTypeGradient: { start: string; end: string }
    selfLoopGradient: { start: string; end: string }
  }

  // 节点样式
  node: {
    struct: { card: string; border: string; header: string }
    decorated: { card: string; border: string; header: string }
    anonymous: { card: string; border: string; header: string }
  }

  // 字段样式
  field: {
    bg: string
    bgHover: string
    borderHover: string
    name: string
    type: string
  }
}

const themes: Record<ThemeMode, ThemeColors> = {
  light: {
    bgPrimary: '#ffffff',

    textPrimary: '#1f1f1f',
    textSecondary: '#595959',
    textTertiary: '#8c8c8c',

    edge: {
      decoratedReference: '#ff4d4f',
      fieldReference: '#13c2c2',
      selfReference: '#eb2f96',

      fieldToFieldGradient: { start: '#73d13d', end: '#fa8c16' },
      fieldToTypeGradient: { start: '#4096ff', end: '#0958d9' },
      selfLoopGradient: { start: '#9254de', end: '#531dab' },
    },

    node: {
      struct: { card: '#e6f7ff', border: '#91d5ff', header: '#bae7ff' },
      decorated: { card: '#f9f0ff', border: '#d3adf7', header: '#e6d4f7' },
      anonymous: { card: '#fafafa', border: '#d9d9d9', header: '#f0f0f0' },
    },

    field: {
      bg: 'rgba(255, 255, 255, 0.6)',
      bgHover: 'rgba(255, 255, 255, 0.8)',
      borderHover: '#1890ff',
      name: '#1f1f1f',
      type: '#1890ff',
    },
  },
  dark: {
    bgPrimary: '#1a1a1a',

    textPrimary: '#f0f6fc',
    textSecondary: '#c9d1d9',
    textTertiary: '#8b949e',

    edge: {
      decoratedReference: '#ff7b72',
      fieldReference: '#79c0ff',
      selfReference: '#f778ba',

      fieldToFieldGradient: { start: '#3fb950', end: '#d29922' },
      fieldToTypeGradient: { start: '#58a6ff', end: '#1f6feb' },
      selfLoopGradient: { start: '#e56eff', end: '#c084fc' },
    },

    node: {
      struct: { card: '#0d2137', border: '#1f6feb', header: '#1a3b5c' },
      decorated: { card: '#1f1a3a', border: '#6e40c9', header: '#2a1a4a' },
      anonymous: { card: '#1f242e', border: '#3d444d', header: '#2d333b' },
    },

    field: {
      bg: 'rgba(255, 255, 255, 0.08)',
      bgHover: 'rgba(255, 255, 255, 0.15)',
      borderHover: '#2f81f7',
      name: '#f0f6fc',
      type: '#58a6ff',
    },
  },
}

const svg = ref<SVGSVGElement>()
let zoom: d3.ZoomBehavior<SVGSVGElement, unknown> | null = null
let g: d3.Selection<SVGGElement, unknown, null, undefined> | null = null
let edgesGroup: d3.Selection<SVGGElement, unknown, null, undefined> | null = null
let nodesGroup: d3.Selection<SVGGElement, unknown, null, undefined> | null = null
let defs: d3.Selection<SVGDefsElement, unknown, null, undefined> | null = null

// 力导向模拟相关
let simulation: d3.Simulation<d3.SimulationNodeDatum, undefined> | null = null
let simulationNodes: any[] = []
let simulationLinks: any[] = []
let animationFrame: number | null = null

// 存储节点和边的DOM元素引用
const nodeElements = new Map<string, d3.Selection<SVGGElement, unknown, null, undefined>>()
const edgeElements = new Map<string, d3.Selection<SVGGElement, unknown, null, undefined>>()

// 主题相关配置
let currentTheme: ThemeColors
let styleElement: d3.Selection<HTMLStyleElement, unknown, null, undefined> | null = null

// 渐变ID缓存
const gradientCache = new Map<string, string>()

// ResizeObserver 实例
let resizeObserver: ResizeObserver | null = null

// 布局配置
const layoutConfig = {
  containerWidth: 0,
  containerHeight: 0,
  cardWidth: 280,
  cardHeight: 50,
  fieldHeight: 24,
  fieldSpacing: 2,
  cardSpacing: 120,
  margin: 50,
  cardHeaderHeight: 30,
  cardFieldCountY: 50,
  cardFieldStartY: 62,
  cardBottomPadding: 10,
}

// ==================== 辅助函数 ====================

// 判断字段是否引用自身类型
const isFieldReferencingOwnType = (edge: GraphEdge): boolean => {
  if (edge.edgeType !== 'field-reference') return false

  const field = props.graphData.fields[edge.sourceId]
  if (!field) return false

  // 提取字段所属的类型ID
  const fieldTypeId = field.typeId

  return fieldTypeId === edge.targetId
}

// 判断边是否为叶子边
const isLeafEdge = (edge: GraphEdge): boolean => {
  return edge.tags?.has('leaf') || false
}

// ==================== 样式获取函数 ====================

// 获取边样式
const getEdgeStyle = (edge: GraphEdge) => {
  const isSelfLoop = edge.sourceId === edge.targetId

  let color: string
  let marker: string

  switch (edge.edgeType) {
    case 'decorated-reference':
      color = currentTheme.edge.decoratedReference
      marker = 'url(#arrow-dashed)'
      break
    case 'field-reference':
      if (isFieldReferencingOwnType(edge)) {
        color = currentTheme.edge.selfReference
      } else {
        color = currentTheme.edge.fieldReference
      }
      marker = 'url(#arrow-dashed)'
      break
    case 'field-to-field':
      color = currentTheme.edge.fieldToFieldGradient.end
      marker = isSelfLoop ? 'url(#arrow-flow-self-loop)' : 'url(#arrow-flow-field-to-field)'
      break
    case 'field-to-type':
      color = currentTheme.edge.fieldToTypeGradient.end
      marker = 'url(#arrow-flow-field-to-type)'
      break
    default:
      throw new Error(`Unknown edge type: ${edge.edgeType}`)
  }

  return { color, marker }
}

// 获取渐变颜色
const getGradientColors = (colorType: string) => {
  switch (colorType) {
    case 'fieldToField':
      return currentTheme.edge.fieldToFieldGradient
    case 'fieldToType':
      return currentTheme.edge.fieldToTypeGradient
    case 'selfLoop':
      return currentTheme.edge.selfLoopGradient
    default:
      return currentTheme.edge.fieldToFieldGradient
  }
}

// 获取类型样式
const getTypeStyle = (type: TypeInfo) => {
  if (type.isAnonymous) {
    return currentTheme.node.anonymous
  }
  if (type.kind === 'struct') {
    return currentTheme.node.struct
  }
  if (type.kind === 'decorated') {
    return currentTheme.node.decorated
  }
  return currentTheme.node.struct
}

// ==================== 可见性控制 ====================

// 判断节点是否可见（没有被隐藏）
const isNodeVisible = (nodeId: string): boolean => {
  if (!props.hiddenNodes || props.hiddenNodes.length === 0) {
    return true
  }
  return !props.hiddenNodes.includes(nodeId)
}

// 判断边是否可见（没有被隐藏）
const isEdgeVisible = (edgeId: string): boolean => {
  if (!props.hiddenEdges || props.hiddenEdges.length === 0) {
    return true
  }
  return !props.hiddenEdges.includes(edgeId)
}

// 更新所有节点的可见性
const updateNodesVisibility = () => {
  nodeElements.forEach((nodeGroup, nodeId) => {
    nodeGroup.style('display', isNodeVisible(nodeId) ? '' : 'none')
  })
}

// 更新所有边的可见性
const updateEdgesVisibility = () => {
  edgeElements.forEach((edgeGroup, edgeId) => {
    edgeGroup.style('display', isEdgeVisible(edgeId) ? '' : 'none')
  })
}

// ==================== 高亮控制 ====================

// 更新节点高亮状态
const updateNodesHighlight = () => {
  const hasNodesHighlight = !!props.highlightedNodes?.length

  nodeElements.forEach((nodeGroup, nodeId) => {
    const isHighlighted = props.highlightedNodes?.includes(nodeId) || false
    nodeGroup.classed('highlighted', isHighlighted)
    nodeGroup.classed('dimmed', !isHighlighted && hasNodesHighlight)
  })
}

// 更新边高亮状态
const updateEdgesHighlight = () => {
  const hasEdgesHighlight = !!props.highlightedEdges?.length
  const hasNodesHighlight = !!props.highlightedNodes?.length
  const hasAnyHighlight = hasEdgesHighlight || hasNodesHighlight

  edgeElements.forEach((edgeGroup, edgeId) => {
    const isHighlighted = props.highlightedEdges?.includes(edgeId) || false
    edgeGroup.classed('highlighted', isHighlighted)
    edgeGroup.classed('dimmed', !isHighlighted && hasAnyHighlight)
  })
}

// ==================== 监听器 ====================

// 监听隐藏节点变化
watch(
  () => props.hiddenNodes,
  () => {
    updateNodesVisibility()
  },
)

// 监听隐藏边变化
watch(
  () => props.hiddenEdges,
  () => {
    updateEdgesVisibility()
  },
)

// 监听节点高亮变化
watch(
  () => props.highlightedNodes,
  () => {
    updateNodesHighlight()
    updateEdgesHighlight()
  },
)

// 监听边高亮变化
watch(
  () => props.highlightedEdges,
  () => {
    updateEdgesHighlight()
  },
)

// 监听外部播放状态变化
watch(
  () => props.playing,
  (newVal) => {
    if (newVal !== undefined) {
      if (newVal) {
        startSimulation()
      } else {
        stopSimulation()
      }
    }
  },
)

// 重置模拟
const resetSimulation = () => {
  stopSimulation()
  initD3Graph()
}

// ==================== 智能居中功能 ====================

// 自动居中相关变量
let autoCenterTimer: number | null = null
let lastCenterTime: number = 0
let isCentering: boolean = false

const CENTERING_CONFIG = {
  PADDING: 100, // 边距
  MAX_SCALE: 0.85, // 最大缩放比例
  OFFSET_THRESHOLD_RATIO: 0.2, // 偏移阈值比例
  OUT_OF_BOUNDS_RATIO: 0.8, // 超出边界阈值比例
} as const

// 获取图形边界和中心点
const getGraphBounds = () => {
  if (!g) return null

  const bounds = g.node()!.getBBox()

  return {
    minX: bounds.x,
    minY: bounds.y,
    maxX: bounds.x + bounds.width,
    maxY: bounds.y + bounds.height,
    width: bounds.width,
    height: bounds.height,
    centerX: bounds.x + bounds.width / 2,
    centerY: bounds.y + bounds.height / 2,
  }
}

// 居中图形（可选项：是否带动画）
const centerGraph = (duration: number = 0) => {
  if (!svg.value || !g || !zoom || isCentering) return

  const { containerWidth, containerHeight } = layoutConfig

  if (containerWidth === 0 || containerHeight === 0) return

  const bounds = getGraphBounds()
  if (!bounds) return

  const { width, height, centerX, centerY } = bounds
  const { PADDING, MAX_SCALE } = CENTERING_CONFIG

  // 计算缩放比例，留出边距
  const scale = Math.min(
    MAX_SCALE,
    containerWidth / (width + PADDING * 2),
    containerHeight / (height + PADDING * 2),
  )

  // 计算平移量，使图形居中
  const translateX = containerWidth / 2 - centerX * scale
  const translateY = containerHeight / 2 - centerY * scale

  const transform = d3.zoomIdentity.translate(translateX, translateY).scale(scale)

  const selection = d3.select(svg.value)

  // 动态调整最小缩放：允许用户缩到当前 fit 视图的 0.3 倍
  const newMinScale = scale * 0.3
  const currentExtent = zoom.scaleExtent()
  if (newMinScale < currentExtent[0]) {
    zoom.scaleExtent([newMinScale, currentExtent[1]])
  }

  if (duration > 0) {
    isCentering = true
    selection
      .transition()
      .duration(duration)
      .ease(d3.easeCubicOut)
      .call(zoom.transform, transform)
      .on('end', () => {
        isCentering = false
        lastCenterTime = Date.now()
      })
  } else {
    selection.call(zoom.transform, transform)
    lastCenterTime = Date.now()
  }
}

// 检查图形是否需要重新居中
const checkIfNeedsCentering = (): boolean => {
  if (!svg.value) return false

  const bounds = getGraphBounds()
  if (!bounds) return false

  const { containerWidth, containerHeight } = layoutConfig

  if (containerWidth === 0 || containerHeight === 0) return false

  const { minX, maxX, minY, maxY, centerX, centerY } = bounds
  const { OFFSET_THRESHOLD_RATIO, OUT_OF_BOUNDS_RATIO } = CENTERING_CONFIG

  // 获取当前视图变换
  const transform = d3.zoomTransform(svg.value)

  // 计算图形中心在屏幕上的位置
  const screenCenterX = transform.applyX(centerX)
  const screenCenterY = transform.applyY(centerY)

  const viewCenterX = containerWidth / 2
  const viewCenterY = containerHeight / 2

  // 计算偏移比例（相对于容器尺寸）
  const offsetXRatio = Math.abs(screenCenterX - viewCenterX) / containerWidth
  const offsetYRatio = Math.abs(screenCenterY - viewCenterY) / containerHeight

  // 检查图形边界是否超出可视区域过多
  const minX_screen = transform.applyX(minX)
  const maxX_screen = transform.applyX(maxX)
  const minY_screen = transform.applyY(minY)
  const maxY_screen = transform.applyY(maxY)

  const isOutOfBounds =
    minX_screen > containerWidth * OUT_OF_BOUNDS_RATIO ||
    maxX_screen < containerWidth * (1 - OUT_OF_BOUNDS_RATIO) ||
    minY_screen > containerHeight * OUT_OF_BOUNDS_RATIO ||
    maxY_screen < containerHeight * (1 - OUT_OF_BOUNDS_RATIO)

  return (
    offsetXRatio > OFFSET_THRESHOLD_RATIO || offsetYRatio > OFFSET_THRESHOLD_RATIO || isOutOfBounds
  )
}

// ==================== 力导向模拟 ====================

// 启动模拟
const startSimulation = () => {
  if (!simulation) return

  // 如果alpha值太小，适当增加一些活力
  if (simulation.alpha() < 0.1) {
    simulation.alpha(0.3)
  }

  // 重置居中计时器
  lastCenterTime = 0
  isCentering = false

  simulation.restart()

  // 使用requestAnimationFrame进行连续更新
  const tick = () => {
    if (!props.playing || !simulation) {
      animationFrame = null
      return
    }

    // 每帧演进多次，让动画更流畅
    const TICKS_PER_FRAME = 5 // 每帧演进5次
    simulation.tick(TICKS_PER_FRAME)

    updateNodePositionsFromSimulation()
    updateAllEdges()

    const currentAlpha = simulation.alpha()

    // 更新alpha值并同步到外部
    emit('update:alpha', currentAlpha)

    // === 智能视野跟随 ===
    // 只在模拟即将稳定时进行居中，避免频繁移动画面
    // alpha值越低，模拟越稳定
    if (currentAlpha <= 0.08) {
      // 防止在居中动画过程中重复触发
      if (!isCentering) {
        const now = Date.now()

        // 检查是否需要重新居中
        const timeSinceLastCenter = now - lastCenterTime

        if (timeSinceLastCenter > 3000) {
          // 检查图形是否偏离中心太多
          const needsCentering = checkIfNeedsCentering()

          if (needsCentering) {
            autoCenterTimer = now
            centerGraph(600)
          }
        }
      }
    }

    // 检查是否接近稳定状态
    if (currentAlpha <= 0.0001) {
      // 最终再居中一次
      if (!isCentering) {
        centerGraph(600)
      }
      // 停止模拟并同步播放状态
      stopSimulation()
      emit('update:playing', false)
      return
    }

    animationFrame = requestAnimationFrame(tick)
  }

  animationFrame = requestAnimationFrame(tick)
}

// 停止模拟
const stopSimulation = () => {
  if (simulation) {
    simulation.stop()
  }
  if (animationFrame) {
    cancelAnimationFrame(animationFrame)
    animationFrame = null
  }
}

// 从模拟更新节点位置
const updateNodePositionsFromSimulation = () => {
  if (!simulationNodes.length) return

  simulationNodes.forEach((node: any) => {
    const type = props.graphData.types[node.id]
    if (type && type.layout) {
      // 将中心点坐标转换为左上角坐标
      const x = node.x - node.width / 2
      const y = node.y - node.height / 2

      type.layout.position.x = x
      type.layout.position.y = y
    }
  })

  updateNodePositions()
  emit('update:layout')
}

// ==================== 节点绘制 ====================

// 初始化图谱
const initD3Graph = () => {
  if (!svg.value || !props.graphData) return

  // 停止现有模拟
  stopSimulation()
  if (simulation) {
    simulation.stop()
    simulation = null
  }

  // 清空SVG和缓存
  d3.select(svg.value).selectAll('*').remove()
  nodeElements.clear()
  edgeElements.clear()
  gradientCache.clear()

  // 重置居中相关状态
  autoCenterTimer = null
  lastCenterTime = 0
  isCentering = false

  // 创建主组
  g = d3.select(svg.value).append('g')

  // 创建 defs
  defs = g.append('defs')
  createFilters()
  createMarkers()

  // 创建容器组 - 先创建边组，再创建节点组（节点在上层）
  edgesGroup = g.append('g').attr('class', 'edges')
  nodesGroup = g.append('g').attr('class', 'nodes')

  // 添加SVG内部样式
  addInternalStyles()

  // 1. 首先绘制卡片计算尺寸（所有位置为0）
  drawAllNodesAndFields()

  // 2. 初始化力导向布局
  initForceLayout()

  // 3. 根据初始布局更新卡片位置
  updateNodePositionsFromSimulation()

  // 4. 绘制边
  drawEdges()

  // 5. 启动模拟
  if (props.playing) {
    startSimulation()
  }

  // 6. 初始化缩放
  initZoom()

  // 7. 初始化高亮和可见性
  nextTick(() => {
    updateNodesHighlight()
    updateEdgesHighlight()
    updateNodesVisibility()
    updateEdgesVisibility()
  })

  // 8. 初始化点击事件
  initClickHandlers()
}

// 绘制所有节点和字段（第一步：计算尺寸）
const drawAllNodesAndFields = () => {
  if (!nodesGroup) return

  // 绘制类型节点
  props.nodes.forEach((type: TypeInfo) => {
    drawTypeNode(type)
  })
}

// 绘制单个类型节点（包含字段）
const drawTypeNode = (type: TypeInfo) => {
  if (!nodesGroup) return

  const typeName = type.name || '(anonymous)'
  const typeLabel = `[${type.kind}]`
  const typeStyle = getTypeStyle(type)

  // 计算标题区域所需的宽度
  const minCardWidth = layoutConfig.cardWidth

  // 计算类型名称宽度（左侧）
  const typeNameWidth = calculateTextWidth(typeName, 13, 'Arial')

  // 计算类型标签宽度（右侧）
  const typeLabelWidth = calculateTextWidth(typeLabel, 10, 'Arial')

  // 标题区域总宽度（包含左右padding）
  const headerWidth = Math.max(
    minCardWidth,
    typeNameWidth + typeLabelWidth + 20, // 左右各10px padding
  )

  // 计算所有字段的最大宽度
  let maxFieldNameWidth = 0
  let maxTypeNameWidth = 0

  if (type.fieldIds && type.fieldIds.length > 0) {
    type.fieldIds.forEach((fieldId: string) => {
      const field = props.graphData.fields[fieldId]
      if (!field) return

      // 获取类型名称
      const typeInfo = props.graphData.types[field.fieldTypeId]
      const fieldTypeName =
        typeInfo?.name || field.fieldTypeId?.split(':').pop() || field.fieldTypeId || 'unknown'

      // 计算字段名宽度
      const fieldNameWidth = calculateTextWidth(field.name, 11)
      const typeNameWidth = calculateTextWidth(fieldTypeName, 11)

      maxFieldNameWidth = Math.max(maxFieldNameWidth, fieldNameWidth)
      maxTypeNameWidth = Math.max(maxTypeNameWidth, typeNameWidth)
    })
  }

  // 计算字段区域所需的宽度
  const fieldAreaWidth = Math.max(
    minCardWidth - 20, // 减去左右padding
    maxFieldNameWidth + maxTypeNameWidth + 30, // 字段名宽度 + 类型名宽度 + 间距
  )

  // 最终卡片宽度 = 字段区域宽度 + 左右padding（20px） 与 标题区域宽度的最大值
  const finalCardWidth = Math.max(headerWidth, fieldAreaWidth + 20)

  // 计算卡片总高度
  let fieldAreaHeight = 0
  if (type.fieldIds && type.fieldIds.length > 0) {
    const { fieldHeight, fieldSpacing, cardFieldStartY, cardBottomPadding } = layoutConfig
    fieldAreaHeight =
      cardFieldStartY + type.fieldIds.length * (fieldHeight + fieldSpacing) + cardBottomPadding
  } else {
    // 无字段时的最小高度：header高度 + 下边距 + 底部padding
    fieldAreaHeight = layoutConfig.cardHeaderHeight + 20 + layoutConfig.cardBottomPadding
  }

  const finalCardHeight = Math.max(type.layout?.size?.height || 0, fieldAreaHeight)

  // 更新type的layout信息
  if (!type.layout) {
    type.layout = {
      position: { x: 0, y: 0 },
      size: { width: 0, height: 0 },
      connectionPoints: {
        left: { x: 0, y: 0 },
        right: { x: 0, y: 0 },
        top: { x: 0, y: 0 },
        bottom: { x: 0, y: 0 },
      },
    }
  }

  type.layout.size.width = finalCardWidth
  type.layout.size.height = finalCardHeight

  // 创建类型节点组
  const nodeGroup = nodesGroup
    .append('g')
    .attr('class', `type-node ${type.kind} ${type.isAnonymous ? 'anonymous' : ''}`)
    .attr('data-id', type.id)
    .attr('data-type', 'type')
    .attr('transform', `translate(0, 0)`)
    .call(getTypeDragBehavior(type.id))

  // 保存节点引用
  nodeElements.set(type.id, nodeGroup)

  // 卡片背景
  nodeGroup
    .append('rect')
    .attr('class', 'type-card')
    .attr('width', finalCardWidth)
    .attr('height', finalCardHeight)
    .attr('rx', 6)
    .attr('ry', 6)

  // 卡片标题区域
  nodeGroup
    .append('rect')
    .attr('class', 'type-header')
    .attr('width', finalCardWidth)
    .attr('height', layoutConfig.cardHeaderHeight)
    .attr('rx', 6)
    .attr('ry', 6)

  // 卡片边框
  nodeGroup
    .append('rect')
    .attr('class', 'type-card-border')
    .attr('width', finalCardWidth)
    .attr('height', finalCardHeight)
    .attr('rx', 6)
    .attr('ry', 6)

  // 类型名称
  nodeGroup.append('text').attr('class', 'type-name').attr('x', 10).attr('y', 20).text(typeName)

  // 类型标签
  nodeGroup
    .append('text')
    .attr('class', 'type-label')
    .attr('x', finalCardWidth - 10)
    .attr('y', 20)
    .text(typeLabel)

  // 字段数量
  if (type.fieldIds && type.fieldIds.length > 0) {
    nodeGroup
      .append('text')
      .attr('class', 'field-count')
      .attr('x', 10)
      .attr('y', layoutConfig.cardFieldCountY)
      .text(`Fields (${type.fieldIds.length})`)
  }

  // 匿名标记
  if (type.isAnonymous) {
    nodeGroup
      .append('text')
      .attr('class', 'anonymous-mark')
      .attr('x', finalCardWidth / 2)
      .attr('y', finalCardHeight - 5)
      .text('Anonymous')
  }

  // 绘制字段
  if (type.fieldIds && type.fieldIds.length > 0) {
    const fieldsGroup = nodeGroup.append('g').attr('class', 'fields-group')
    const fieldAreaWidth = finalCardWidth - 20
    const { fieldHeight, fieldSpacing, cardFieldStartY } = layoutConfig

    type.fieldIds.forEach((fieldId: string, index: number) => {
      const field = props.graphData.fields[fieldId]
      if (!field) return

      // 计算字段的相对位置
      const fieldX = 10
      const fieldY = cardFieldStartY + index * (fieldHeight + fieldSpacing)

      // 更新字段的layout信息（position是相对于类型节点的位置）
      if (!field.layout) {
        field.layout = {
          position: { x: 0, y: 0 },
          size: { width: 0, height: fieldHeight },
          connectionPoints: {
            left: { x: 0, y: 0 },
            right: { x: 0, y: 0 },
            top: { x: 0, y: 0 },
            bottom: { x: 0, y: 0 },
          },
        }
      }

      field.layout.position = { x: fieldX, y: fieldY }
      field.layout.size = { width: fieldAreaWidth, height: fieldHeight }

      drawField(field, fieldsGroup, index, finalCardWidth, type.id, maxTypeNameWidth)
    })
  }

  // 绑定事件
  nodeGroup.on('click', (event) => {
    event.stopPropagation()
    emit('node-click', type)
  })
}

// 绘制单个字段
const drawField = (
  field: FieldInfo,
  fieldsGroup: d3.Selection<SVGGElement, unknown, null, undefined>,
  index: number,
  cardWidth: number,
  typeId: string,
  maxTypeNameWidth: number,
) => {
  const fieldLayout = field.layout!
  const { position, size: fieldSize } = fieldLayout
  const fieldX = position.x
  const fieldY = position.y
  const fieldWidth = fieldSize.width
  const fieldHeight = fieldSize.height

  const fieldGroup = fieldsGroup
    .append('g')
    .attr('class', 'field')
    .attr('data-id', field.id)
    .attr('data-type-id', typeId)
    .attr('transform', `translate(${fieldX}, ${fieldY})`)
    .on('click', (event) => {
      event.stopPropagation()
      emit('field-click', field)
    })

  // 字段行背景
  fieldGroup
    .append('rect')
    .attr('class', 'field-bg')
    .attr('width', fieldWidth)
    .attr('height', fieldHeight)
    .attr('rx', 3)
    .attr('ry', 3)

  // 字段名称
  fieldGroup
    .append('text')
    .attr('class', 'field-name')
    .attr('x', 5)
    .attr('y', fieldHeight / 2 + 4)
    .text(field.name)

  // 获取类型信息
  const typeInfo = props.graphData.types[field.fieldTypeId]
  const fieldTypeName =
    typeInfo?.name || field.fieldTypeId?.split(':').pop() || field.fieldTypeId || 'unknown'

  // 字段类型名称
  const typeX = fieldWidth - 5 - maxTypeNameWidth

  fieldGroup
    .append('text')
    .attr('class', 'field-type')
    .attr('x', typeX)
    .attr('y', fieldHeight / 2 + 4)
    .text(fieldTypeName)
}

// 计算文本宽度
const calculateTextWidth = (
  text: string,
  fontSize: number = 11,
  fontFamily: string = 'Arial',
): number => {
  // 简单估算，每个字符大约占 0.6 * fontSize 宽度
  const avgCharWidth = fontSize * 0.6
  return text.length * avgCharWidth
}

// 更新类型连接点
const updateTypeConnectionPoints = (type: TypeInfo) => {
  if (!type.layout) return
  updateConnectionPoints(type.layout.position, type.layout.size, type.layout.connectionPoints)
}

// 更新字段连接点
const updateFieldConnectionPoints = (field: FieldInfo, typePosition: Position) => {
  if (!field.layout) return

  const { position: relativePos, size } = field.layout
  const absoluteX = typePosition.x + relativePos.x
  const absoluteY = typePosition.y + relativePos.y

  updateConnectionPoints({ x: absoluteX, y: absoluteY }, size, field.layout.connectionPoints)
}

// 更新连接点
const updateConnectionPoints = (
  position: Position,
  size: Size,
  connectionPoints: {
    left: Position
    right: Position
    top: Position
    bottom: Position
  },
) => {
  const centerX = position.x + size.width / 2
  const centerY = position.y + size.height / 2

  connectionPoints.left = { x: position.x, y: centerY }
  connectionPoints.right = { x: position.x + size.width, y: centerY }
  connectionPoints.top = { x: centerX, y: position.y }
  connectionPoints.bottom = { x: centerX, y: position.y + size.height }
}

// 根据布局更新卡片位置
const updateNodePositions = () => {
  props.nodes.forEach((type: TypeInfo) => {
    const nodeGroup = nodeElements.get(type.id)
    if (!nodeGroup || !type.layout) return

    // 更新节点位置
    const { x, y } = type.layout.position
    nodeGroup.attr('transform', `translate(${x}, ${y})`)

    // 更新类型连接点
    updateTypeConnectionPoints(type)

    // 更新字段连接点
    if (type.fieldIds) {
      type.fieldIds.forEach((fieldId: string) => {
        const field = props.graphData.fields[fieldId]
        if (field && field.layout) {
          updateFieldConnectionPoints(field, { x, y })
        }
      })
    }
  })
}

// ==================== 边绘制 ====================

// 更新所有边
const updateAllEdges = () => {
  props.edges.forEach((edge) => {
    const edgeGroup = edgeElements.get(edge.id)
    if (edgeGroup) {
      updateEdgePosition(edge.id, edge)
    } else {
      drawSingleEdge(edge)
    }
  })
}

// 绘制边
const drawEdges = () => {
  if (!edgesGroup) return

  // 绘制所有边
  props.edges.forEach((edge) => {
    drawSingleEdge(edge)
  })
}

// 绘制单条边
const drawSingleEdge = (edge: GraphEdge) => {
  if (!edgesGroup) return

  const isDataFlowEdge = edge.edgeType === 'field-to-field' || edge.edgeType === 'field-to-type'
  const isSelfLoop = edge.sourceId === edge.targetId
  const edgeStyle = getEdgeStyle(edge)

  const edgeGroup = edgesGroup
    .append('g')
    .attr('class', 'edge')
    .attr('data-id', edge.id)
    .attr('data-edge-type', edge.edgeType)
    .attr('data-is-self-loop', isSelfLoop)
    .attr('data-is-leaf', isLeafEdge(edge))
    .on('click', (event) => {
      event.stopPropagation()
      emit('edge-click', edge)
    })

  let gradientId = ''
  let colorType = ''

  if (isDataFlowEdge) {
    const sourcePos = getNodeConnectionPoint(edge.sourceId, edge.connection.sourceDirection)
    const targetPos = getNodeConnectionPoint(edge.targetId, edge.connection.targetDirection)

    if (sourcePos && targetPos) {
      const extendDistance = isSelfLoop ? 40 : 30
      const sourceExtended = extendPoint(sourcePos, edge.connection.sourceDirection, extendDistance)
      const targetExtended = isSelfLoop
        ? sourceExtended
        : extendPoint(targetPos, edge.connection.targetDirection, extendDistance)

      if (isSelfLoop) {
        colorType = 'selfLoop'
      } else if (edge.edgeType === 'field-to-field') {
        colorType = 'fieldToField'
      } else if (edge.edgeType === 'field-to-type') {
        colorType = 'fieldToType'
      }

      gradientId = createEdgeGradient(sourceExtended, targetExtended, colorType)

      edgeGroup.attr('data-gradient-id', gradientId)
      edgeGroup.attr('data-color-type', colorType)
    }
  }

  // 创建热区路径 - 透明实线用于捕获鼠标
  const hotspotPath = edgeGroup.append('path').attr('class', 'edge-path-hotspot')

  // 创建实际显示的路径
  const edgePath = edgeGroup.append('path').attr('class', 'edge-path')

  if (isDataFlowEdge) {
    edgePath
      .attr('stroke', gradientId ? `url(#${gradientId})` : edgeStyle.color)
      .attr('marker-end', edgeStyle.marker)
  } else {
    edgePath.attr('stroke', edgeStyle.color).attr('marker-end', edgeStyle.marker)
  }

  edgeElements.set(edge.id, edgeGroup)

  // 存储路径引用以便更新
  ;(edgeGroup as any).__hotspotPath = hotspotPath
  ;(edgeGroup as any).__edgePath = edgePath

  updateEdgePosition(edge.id, edge)
}

// 更新边位置
const updateEdgePosition = (edgeId: string, edge: GraphEdge) => {
  const edgeGroup = edgeElements.get(edgeId)
  if (!edgeGroup) return

  const isSelfLoop = edge.sourceId === edge.targetId

  if (isSelfLoop) {
    updateSelfLoopPosition(edgeGroup, edge)
  } else {
    updateRegularEdgePosition(edgeGroup, edge)
  }
}

// 更新自循环位置
const updateSelfLoopPosition = (
  edgeGroup: d3.Selection<SVGGElement, unknown, null, undefined>,
  edge: GraphEdge,
) => {
  const sourcePos = getNodeConnectionPoint(edge.sourceId, edge.connection.sourceDirection)
  if (!sourcePos) return

  const extendDistance = 40
  const sourceExtended = extendPoint(sourcePos, edge.connection.sourceDirection, extendDistance)

  const loopSize = 60
  const loopDirection = edge.connection.sourceDirection

  let startX, startY, cp1X, cp1Y, cp2X, cp2Y, endX, endY

  switch (loopDirection) {
    case 'right':
      startX = sourceExtended.x
      startY = sourceExtended.y - 15
      cp1X = sourceExtended.x + loopSize
      cp1Y = sourceExtended.y - loopSize
      cp2X = sourceExtended.x + loopSize
      cp2Y = sourceExtended.y + loopSize
      endX = sourceExtended.x
      endY = sourceExtended.y + 15
      break
    case 'left':
      startX = sourceExtended.x
      startY = sourceExtended.y - 15
      cp1X = sourceExtended.x - loopSize
      cp1Y = sourceExtended.y - loopSize
      cp2X = sourceExtended.x - loopSize
      cp2Y = sourceExtended.y + loopSize
      endX = sourceExtended.x
      endY = sourceExtended.y + 15
      break
    case 'top':
      startX = sourceExtended.x - 15
      startY = sourceExtended.y
      cp1X = sourceExtended.x - loopSize
      cp1Y = sourceExtended.y - loopSize
      cp2X = sourceExtended.x + loopSize
      cp2Y = sourceExtended.y - loopSize
      endX = sourceExtended.x + 15
      endY = sourceExtended.y
      break
    case 'bottom':
      startX = sourceExtended.x - 15
      startY = sourceExtended.y
      cp1X = sourceExtended.x - loopSize
      cp1Y = sourceExtended.y + loopSize
      cp2X = sourceExtended.x + loopSize
      cp2Y = sourceExtended.y + loopSize
      endX = sourceExtended.x + 15
      endY = sourceExtended.y
      break
    default:
      startX = sourceExtended.x
      startY = sourceExtended.y - 15
      cp1X = sourceExtended.x + loopSize
      cp1Y = sourceExtended.y - loopSize
      cp2X = sourceExtended.x + loopSize
      cp2Y = sourceExtended.y + loopSize
      endX = sourceExtended.x
      endY = sourceExtended.y + 15
  }

  const pathData = `
    M ${startX} ${startY}
    C ${cp1X} ${cp1Y},
      ${cp2X} ${cp2Y},
      ${endX} ${endY}
  `

  edgeGroup.select('.edge-path-hotspot').attr('d', pathData)
  edgeGroup.select('.edge-path').attr('d', pathData)

  const gradientId = edgeGroup.attr('data-gradient-id')
  if (gradientId) {
    updateGradientDirection(gradientId, { x: startX, y: startY }, { x: endX, y: endY })
  }
}

// 更新普通边位置
const updateRegularEdgePosition = (
  edgeGroup: d3.Selection<SVGGElement, unknown, null, undefined>,
  edge: GraphEdge,
) => {
  const sourcePos = getNodeConnectionPoint(edge.sourceId, edge.connection.sourceDirection)
  const targetPos = getNodeConnectionPoint(edge.targetId, edge.connection.targetDirection)

  if (!sourcePos || !targetPos) return

  const extendDistance = 30
  const sourceExtended = extendPoint(sourcePos, edge.connection.sourceDirection, extendDistance)
  const targetExtended = extendPoint(targetPos, edge.connection.targetDirection, extendDistance)

  let curvatureFactor = 0.5
  const colorType = edgeGroup.attr('data-color-type')

  // 检查是否是字段引用自身类型
  const isFieldRefToOwnType = isFieldReferencingOwnType(edge)

  if (isFieldRefToOwnType) {
    curvatureFactor = 0.8
  } else if (colorType === 'fieldToType') {
    curvatureFactor = 0.8
  }

  const controlPoints = calculateControlPoints(
    sourceExtended,
    targetExtended,
    edge.connection.sourceDirection,
    edge.connection.targetDirection,
    curvatureFactor,
  )

  const pathData = `
    M ${sourceExtended.x} ${sourceExtended.y}
    C ${controlPoints[0].x} ${controlPoints[0].y},
      ${controlPoints[1].x} ${controlPoints[1].y},
      ${targetExtended.x} ${targetExtended.y}
  `

  edgeGroup.select('.edge-path-hotspot').attr('d', pathData)
  edgeGroup.select('.edge-path').attr('d', pathData)

  const gradientId = edgeGroup.attr('data-gradient-id')
  if (gradientId) {
    updateGradientDirection(gradientId, sourceExtended, targetExtended)
  }
}

// 计算控制点
const calculateControlPoints = (
  source: Position,
  target: Position,
  sourceDir: string,
  targetDir: string,
  curvature: number = 0.5,
): Position[] => {
  const dx = target.x - source.x
  const dy = target.y - source.y
  const distance = Math.sqrt(dx * dx + dy * dy) || 1

  let sourceOffsetX = 0
  let sourceOffsetY = 0
  let targetOffsetX = 0
  let targetOffsetY = 0

  switch (sourceDir) {
    case 'right':
      sourceOffsetX = distance * curvature
      break
    case 'left':
      sourceOffsetX = -distance * curvature
      break
    case 'top':
      sourceOffsetY = -distance * curvature
      break
    case 'bottom':
      sourceOffsetY = distance * curvature
      break
  }

  switch (targetDir) {
    case 'right':
      targetOffsetX = distance * curvature
      break
    case 'left':
      targetOffsetX = -distance * curvature
      break
    case 'top':
      targetOffsetY = -distance * curvature
      break
    case 'bottom':
      targetOffsetY = distance * curvature
      break
  }

  return [
    { x: source.x + sourceOffsetX, y: source.y + sourceOffsetY },
    { x: target.x + targetOffsetX, y: target.y + targetOffsetY },
  ]
}

// 延长点
const extendPoint = (point: Position, direction: string, distance: number): Position => {
  switch (direction) {
    case 'right':
      return { x: point.x + distance, y: point.y }
    case 'left':
      return { x: point.x - distance, y: point.y }
    case 'top':
      return { x: point.x, y: point.y - distance }
    case 'bottom':
      return { x: point.x, y: point.y + distance }
    default:
      return point
  }
}

// 获取节点的连接点绝对位置
const getNodeConnectionPoint = (
  nodeId: string,
  direction: 'left' | 'right' | 'top' | 'bottom',
): Position | null => {
  // 检查是否是字段
  const field = props.graphData.fields[nodeId]
  if (field) {
    if (!field.layout || !field.layout.connectionPoints) {
      return null
    }
    return field.layout.connectionPoints[direction]
  }

  // 检查是否是类型
  const type = props.graphData.types[nodeId]
  if (type) {
    if (!type.layout || !type.layout.connectionPoints) {
      return null
    }
    return type.layout.connectionPoints[direction]
  }

  return null
}

// 创建边渐变
const createEdgeGradient = (source: Position, target: Position, colorType: string): string => {
  if (!defs) return ''

  const cacheKey = `${source.x},${source.y}-${target.x},${target.y}-${colorType}`

  if (gradientCache.has(cacheKey)) {
    return gradientCache.get(cacheKey)!
  }

  const gradientId = `gradient-${colorType}-${Math.random().toString(36).substr(2, 9)}`

  const colors = getGradientColors(colorType)

  const gradient = defs
    .append('linearGradient')
    .attr('id', gradientId)
    .attr('gradientUnits', 'userSpaceOnUse')
    .attr('x1', source.x)
    .attr('y1', source.y)
    .attr('x2', target.x)
    .attr('y2', target.y)

  gradient
    .append('stop')
    .attr('offset', '0%')
    .attr('stop-color', colors.start)
    .attr('stop-opacity', 0.9)

  gradient
    .append('stop')
    .attr('offset', '40%')
    .attr('stop-color', colors.start)
    .attr('stop-opacity', 0.9)

  gradient
    .append('stop')
    .attr('offset', '60%')
    .attr('stop-color', colors.end)
    .attr('stop-opacity', 0.9)

  gradient
    .append('stop')
    .attr('offset', '100%')
    .attr('stop-color', colors.end)
    .attr('stop-opacity', 0.9)

  gradientCache.set(cacheKey, gradientId)

  return gradientId
}

// 更新渐变方向
const updateGradientDirection = (gradientId: string, source: Position, target: Position) => {
  if (!g) return

  const gradient = g.select(`#${gradientId}`)
  if (!gradient.empty()) {
    gradient.attr('x1', source.x).attr('y1', source.y).attr('x2', target.x).attr('y2', target.y)
  }
}

// ==================== 滤镜 ====================

const createFilters = () => {
  if (!defs) return

  // 基础发光滤镜
  const baseGlow = defs
    .append('filter')
    .attr('id', 'edgeGlow')
    .attr('x', '-1000%')
    .attr('y', '-1000%')
    .attr('width', '2100%')
    .attr('height', '2100%')

  baseGlow.append('feGaussianBlur').attr('stdDeviation', '3').attr('result', 'blur')

  baseGlow
    .append('feComposite')
    .attr('in', 'SourceGraphic')
    .attr('in2', 'blur')
    .attr('operator', 'over')

  // 超强发光滤镜
  const superGlow = defs
    .append('filter')
    .attr('id', 'edgeGlowSuper')
    .attr('x', '-1000%')
    .attr('y', '-1000%')
    .attr('width', '2100%')
    .attr('height', '2100%')

  superGlow.append('feGaussianBlur').attr('stdDeviation', '5').attr('result', 'blur1')

  superGlow.append('feGaussianBlur').attr('stdDeviation', '2').attr('result', 'blur2')

  superGlow
    .append('feMerge')
    .selectAll('feMergeNode')
    .data(['blur1', 'blur2', 'SourceGraphic'])
    .enter()
    .append('feMergeNode')
    .attr('in', (d: string) => d)
}

// ==================== 箭头 ====================

const createMarkers = () => {
  const arrowIds = [
    'arrow-dashed',
    'arrow-flow-field-to-field',
    'arrow-flow-field-to-type',
    'arrow-flow-self-loop',
  ]

  const createMarker = (id: string, className: string) => {
    if (!defs) return

    defs
      .append('marker')
      .attr('id', id)
      .attr('viewBox', '0 -50 100 100')
      .attr('refX', 8)
      .attr('refY', 0)
      .attr('markerWidth', 60)
      .attr('markerHeight', 60)
      .attr('orient', 'auto')
      .append('path')
      .attr('class', className)
      .attr('d', 'M0,-5L10,0L0,5')
  }

  arrowIds.forEach((id) => {
    createMarker(id, id)
    createMarker(`${id}-hover`, `${id} edge-marker`)
  })
}

// ==================== 拖拽行为 ====================

// 获取类型节点的拖拽行为
const getTypeDragBehavior = (typeId: string) => {
  let dragStartTarget: EventTarget | null = null

  return d3
    .drag<SVGGElement, unknown>()
    .on('start', function (event: any) {
      event.sourceEvent.stopPropagation()
      dragStartTarget = event.sourceEvent.target
      d3.select(this).raise()

      // 拖拽时暂停模拟
      if (props.playing) {
        stopSimulation()
      }
    })
    .on('drag', function (event: any) {
      const dx = event.dx
      const dy = event.dy

      let currentX = 0
      let currentY = 0
      const currentTransform = d3.select(this).attr('transform')
      if (currentTransform) {
        const match = currentTransform.match(/translate\(([^,]+),([^)]+)\)/)
        if (match && match[1] && match[2]) {
          currentX = parseFloat(match[1])
          currentY = parseFloat(match[2])
        }
      }

      const newX = currentX + dx
      const newY = currentY + dy
      d3.select(this).attr('transform', `translate(${newX}, ${newY})`)

      const type = props.graphData.types[typeId]
      if (type && type.layout) {
        type.layout.position = { x: newX, y: newY }

        // 更新模拟节点位置
        const simNode = simulationNodes.find((n: any) => n.id === typeId)
        if (simNode) {
          simNode.x = newX + type.layout.size.width / 2
          simNode.y = newY + type.layout.size.height / 2
          simNode.vx = 0
          simNode.vy = 0
        }

        updateTypeConnectionPoints(type)

        if (type.fieldIds) {
          type.fieldIds.forEach((fieldId: string) => {
            const field = props.graphData.fields[fieldId]
            if (field && field.layout) {
              updateFieldConnectionPoints(field, { x: newX, y: newY })
            }
          })
        }

        updateAllConnectedEdges(typeId)
      }
    })
    .on('end', function (event: any) {
      // 拖拽结束后如果之前是播放状态，重新启动模拟
      if (props.playing) {
        startSimulation()
      }

      // 模拟原生鼠标事件，恢复点击功能
      if (dragStartTarget) {
        // 检查拖拽距离，只有移动距离小于阈值时才触发点击
        const dragDistance = Math.sqrt(event.dx * event.dx + event.dy * event.dy)
        const CLICK_THRESHOLD = 5

        if (dragDistance < CLICK_THRESHOLD) {
          // 获取原始事件类型
          const originalEvent = event.sourceEvent

          // 创建模拟的鼠标事件
          const simulatedEvent = new MouseEvent('click', {
            bubbles: true,
            cancelable: true,
            view: originalEvent.view,
            clientX: originalEvent.clientX,
            clientY: originalEvent.clientY,
            screenX: originalEvent.screenX,
            screenY: originalEvent.screenY,
            button: originalEvent.button,
            buttons: originalEvent.buttons,
            ctrlKey: originalEvent.ctrlKey,
            shiftKey: originalEvent.shiftKey,
            altKey: originalEvent.altKey,
            metaKey: originalEvent.metaKey,
          })

          dragStartTarget.dispatchEvent(simulatedEvent)
        }
      }

      dragStartTarget = null
    })
}

// 更新所有连接到该节点的边
const updateAllConnectedEdges = (nodeId: string) => {
  props.edges.forEach((edge) => {
    if (edge.sourceId === nodeId || edge.targetId === nodeId) {
      updateEdgePosition(edge.id, edge)
    }

    const type = props.graphData.types[nodeId]
    if (type && type.fieldIds) {
      type.fieldIds.forEach((fieldId) => {
        const field = props.graphData.fields[fieldId]
        if (field && (edge.sourceId === fieldId || edge.targetId === fieldId)) {
          updateEdgePosition(edge.id, edge)
        }
      })
    }
  })
}

// ==================== 力导向布局初始化 ====================

// 初始化力导向布局
const initForceLayout = () => {
  const types = props.nodes
  if (types.length === 0) return

  const { containerWidth, containerHeight, cardSpacing, margin } = layoutConfig

  const centerX = containerWidth / 2
  const centerY = containerHeight / 2
  const maxX = containerWidth - margin
  const maxY = containerHeight - margin
  const minX = margin
  const minY = margin

  // 黄金比例种子 - 确保确定性且不同节点数布局不同
  const random = d3.randomLcg((types.length * 0.618033988749895) % 1)

  // 统计每个节点的边数量
  const nodeDegree = new Map<string, number>()

  props.edges.forEach((edge) => {
    let sourceType: string | undefined
    let targetType: string | undefined

    if (edge.edgeType === 'field-to-field' || edge.edgeType === 'field-to-type') {
      const sourceField = props.graphData.fields[edge.sourceId]
      const targetField = props.graphData.fields[edge.targetId]
      sourceType = sourceField?.typeId || edge.sourceId
      targetType = targetField?.typeId || edge.targetId
    } else if (edge.edgeType === 'decorated-reference' || edge.edgeType === 'field-reference') {
      const sourceField = props.graphData.fields[edge.sourceId]
      sourceType = sourceField?.typeId
      targetType = edge.targetId
    }

    if (sourceType && targetType && sourceType !== targetType) {
      nodeDegree.set(sourceType, (nodeDegree.get(sourceType) || 0) + 1)
      nodeDegree.set(targetType, (nodeDegree.get(targetType) || 0) + 1)
    }
  })

  // 找出最大度用于归一化
  let maxDegree = 0
  nodeDegree.forEach((degree) => {
    maxDegree = Math.max(maxDegree, degree)
  })
  maxDegree = Math.max(maxDegree, 1)

  // 构建节点数据
  simulationNodes = types.map((type, index) => {
    const width = type.layout?.size?.width || layoutConfig.cardWidth
    const height = type.layout?.size?.height || 60

    // 均匀初始分布 - 使用环形布局减少初始重叠
    const angleStep = (Math.PI * 2) / types.length
    const radius = Math.min(containerWidth, containerHeight) * 0.35
    const angle = index * angleStep

    let x = centerX + Math.cos(angle) * radius + random() * 10 - 5
    let y = centerY + Math.sin(angle) * radius + random() * 10 - 5

    x = Math.min(maxX - width / 2, Math.max(minX + width / 2, x))
    y = Math.min(maxY - height / 2, Math.max(minY + height / 2, y))

    return {
      id: type.id,
      width,
      height,
      index,
      x,
      y,
      vx: 0,
      vy: 0,
      fx: null as number | null,
      fy: null as number | null,
      degree: nodeDegree.get(type.id) || 0,
    }
  })

  // 构建链接数据并计算权重
  simulationLinks = []

  // 统计节点之间的连接强度
  const dataFlowStrength = new Map<string, number>()
  const referenceStrength = new Map<string, number>()

  props.edges.forEach((edge) => {
    if (edge.edgeType === 'field-to-field' || edge.edgeType === 'field-to-type') {
      const sourceField = props.graphData.fields[edge.sourceId]
      const targetField = props.graphData.fields[edge.targetId]
      const sourceType = sourceField?.typeId || edge.sourceId
      const targetType = targetField?.typeId || edge.targetId

      if (sourceType && targetType && sourceType !== targetType) {
        const sourceNode = simulationNodes.find((n: any) => n.id === sourceType)
        const targetNode = simulationNodes.find((n: any) => n.id === targetType)
        if (sourceNode && targetNode) {
          const key = `${sourceNode.index}-${targetNode.index}`
          dataFlowStrength.set(key, (dataFlowStrength.get(key) || 0) + (isLeafEdge(edge) ? 1 : 0.3))
        }
      }
    } else if (edge.edgeType === 'decorated-reference' || edge.edgeType === 'field-reference') {
      const sourceField = props.graphData.fields[edge.sourceId]
      const sourceType = sourceField?.typeId
      const targetType = edge.targetId

      if (sourceType && targetType && sourceType !== targetType) {
        const sourceNode = simulationNodes.find((n: any) => n.id === sourceType)
        const targetNode = simulationNodes.find((n: any) => n.id === targetType)
        if (sourceNode && targetNode) {
          const key = `${sourceNode.index}-${targetNode.index}`
          referenceStrength.set(key, (referenceStrength.get(key) || 0) + 0.3)
        }
      }
    }
  })

  // 构建数据流链接
  dataFlowStrength.forEach((weight, key) => {
    const [sourceIndex, targetIndex] = key.split('-').map(Number)
    const sourceNode = simulationNodes[sourceIndex]
    const targetNode = simulationNodes[targetIndex]

    // 计算平均度数
    const avgDegree = (sourceNode.degree + targetNode.degree) / 2

    // 1. strength 动态计算
    // 基础强度 0.6，每个额外边增加 0.15
    let strength = Math.min(0.6 + weight * 0.15, 1)

    // 度数因子：高度数节点之间需要更强的连接力才能靠近
    // 度数越高，strength 应该越大（克服更强的斥力）
    const degreeStrengthFactor = 1 + (avgDegree / maxDegree) * 0.4 // 最大增加 40%
    strength = Math.min(strength * degreeStrengthFactor, 1)

    // 2. distance 动态计算
    const sourceSize = Math.max(sourceNode.width, sourceNode.height)
    const targetSize = Math.max(targetNode.width, targetNode.height)
    const avgSize = (sourceSize + targetSize) / 2

    // 基础距离：基于节点大小
    let distance = 80 + avgSize / 2

    // 度数因子：高度数节点需要更大距离（避免拥挤）
    const degreeDistanceFactor = 1 + (avgDegree / maxDegree) * 0.5 // 最大增加 50%
    distance = distance * degreeDistanceFactor

    // 连接强度因子：连接越强，距离越近
    const strengthFactor = 1 - Math.min(weight * 0.12, 0.35)
    distance = distance * strengthFactor

    // 限制范围
    distance = Math.min(Math.max(distance, 100), 320)

    simulationLinks.push({
      source: sourceIndex,
      target: targetIndex,
      strength,
      distance,
    })
  })

  // 构建引用链接
  referenceStrength.forEach((weight, key) => {
    if (!dataFlowStrength.has(key)) {
      const [sourceIndex, targetIndex] = key.split('-').map(Number)
      const sourceNode = simulationNodes[sourceIndex]
      const targetNode = simulationNodes[targetIndex]

      // 计算平均度数
      const avgDegree = (sourceNode.degree + targetNode.degree) / 2

      // 1. strength 动态计算
      // 引用边基础强度较低
      let strength = Math.min(0.2 + weight * 0.3, 0.5)

      // 度数因子：高度数节点同样需要更强的引用力
      const degreeStrengthFactor = 1 + (avgDegree / maxDegree) * 0.3 // 最大增加 30%
      strength = Math.min(strength * degreeStrengthFactor, 0.6)

      // 2. distance 动态计算
      const sourceSize = Math.max(sourceNode.width, sourceNode.height)
      const targetSize = Math.max(targetNode.width, targetNode.height)
      const avgSize = (sourceSize + targetSize) / 2

      // 引用边基础距离更大
      let distance = 120 + avgSize / 2

      // 度数因子：高度数节点需要更大距离
      const degreeDistanceFactor = 1 + (avgDegree / maxDegree) * 0.7 // 最大增加 70%
      distance = distance * degreeDistanceFactor

      // 限制范围
      distance = Math.min(Math.max(distance, 160), 450)

      simulationLinks.push({
        source: sourceIndex,
        target: targetIndex,
        strength,
        distance,
      })
    }
  })

  // 计算合适的力导向参数
  const nodeCount = types.length
  // 根据节点数量动态调整基础强度
  const baseStrength = nodeCount > 50 ? -180 : nodeCount > 30 ? -220 : nodeCount > 15 ? -280 : -350

  // 创建力导向模拟
  simulation = d3
    .forceSimulation(simulationNodes as any)
    // 电荷力 - 根据节点度调整排斥强度
    .force(
      'charge',
      d3
        .forceManyBody()
        .strength((d: any) => {
          const degree = d.degree || 0
          const size = Math.max(d.width, d.height)
          // 尺寸因子：大节点需要更强斥力
          const sizeFactor = Math.min(size / 150, 1.5)

          // 度数因子：度数越高，斥力越大
          // 使用 baseStrength 作为基础，根据 degree 和 size 调整
          if (degree === 0) {
            // 孤立节点：很弱的排斥力
            return baseStrength * 0.2 * sizeFactor
          } else if (degree <= 2) {
            // 弱连接节点：中等排斥力
            return baseStrength * 0.5 * sizeFactor
          } else {
            // 强连接节点：强排斥力，度数越高越强
            const degreeFactor = 1 + (degree / maxDegree) * 1.2
            return baseStrength * degreeFactor * sizeFactor
          }
        })
        .theta(0.7), // 降低 theta 值提高精度
    )

    // 中心引力 - 根据节点数量调整强度
    .force('center', d3.forceCenter(centerX, centerY).strength(nodeCount > 30 ? 0.02 : 0.04))

    // X轴约束 - 防止过度横向扩散
    .force(
      'x',
      d3.forceX(centerX).strength((d: any) => {
        const degree = d.degree || 0
        if (degree === 0) return 0.08
        if (degree <= 2) return 0.04
        return 0.015
      }),
    )

    // Y轴约束 - 防止过度纵向扩散
    .force(
      'y',
      d3.forceY(centerY).strength((d: any) => {
        const degree = d.degree || 0
        if (degree === 0) return 0.08
        if (degree <= 2) return 0.04
        return 0.015
      }),
    )

    // 碰撞力 - 避免重叠
    .force(
      'collide',
      d3
        .forceCollide()
        .radius((d: any) => {
          // 使用更大的碰撞半径，根据度数调整
          const baseRadius = Math.max(d.width, d.height) / 2
          // 度数越高，需要的空间越大
          const degreeFactor = 1 + ((d.degree || 0) / maxDegree) * 0.6
          // 孤立节点可以更紧凑
          const compactFactor = (d.degree || 0) === 0 ? 0.8 : 1
          return baseRadius * degreeFactor + (cardSpacing / 2) * compactFactor
        })
        .strength(0.6) // 稍弱的碰撞力，允许一些重叠然后弹开
        .iterations(3), // 增加迭代次数提高碰撞检测精度
    )

    .alpha(1) // 初始alpha值设为最大
    .alphaMin(0.001) // 最小alpha值，让模拟更充分
    .alphaDecay(Math.max(0.0015, 0.02 / (1 + nodeCount / 30))) // 节点越多衰减越慢，模拟越持久
    .velocityDecay(0.25) // 稍低的速度衰减，让运动更持久

  // 添加链接力
  if (simulationLinks.length > 0) {
    simulation.force(
      'link',
      d3
        .forceLink(simulationLinks)
        .id((d: any) => d.index)
        .distance((d: any) => d.distance || 220)
        .strength((d: any) => d.strength || 0.5),
    )
  }

  // 初始静默演算，获得更好的起始布局
  const INITIAL_TICKS = Math.min(5000, 100 + nodeCount * 3)
  simulation.tick(INITIAL_TICKS)

  // 默认暂停模拟
  simulation.stop()
  emit('update:alpha', simulation.alpha())
}

// ==================== 缩放控制 ====================

// 初始化缩放
const initZoom = () => {
  if (!svg.value || !g) return

  zoom = d3
    .zoom<SVGSVGElement, unknown>()
    .scaleExtent([0.1, 4])
    .on('zoom', (event) => {
      g!.attr('transform', event.transform)
    })

  d3.select(svg.value).call(zoom)

  // 使用自动居中
  nextTick(() => {
    centerGraph()
  })
}

// 初始化 ResizeObserver 监听容器尺寸变化
const initResizeObserver = () => {
  if (!svg.value) return

  if (resizeObserver) {
    resizeObserver.disconnect()
  }

  resizeObserver = new ResizeObserver(() => {
    if (!svg.value) return

    const { width, height } = svg.value.getBoundingClientRect()

    if (width === 0 || height === 0) return

    const changed = layoutConfig.containerWidth !== width || layoutConfig.containerHeight !== height

    if (changed) {
      layoutConfig.containerWidth = width
      layoutConfig.containerHeight = height

      // 如果已经初始化完成，尺寸变化时重新居中
      if (g) {
        centerGraph()
      }
    }
  })

  resizeObserver.observe(svg.value)
}

// ==================== 主题相关 ====================

// 添加内部样式（首次初始化）
const addInternalStyles = () => {
  if (!g) return

  styleElement = g
    .append('style')
    //.attr('type', 'text/css')
    .text(generateStyleContent(currentTheme))
}

// 更新样式内容
const updateStyleElement = (theme: ThemeColors) => {
  if (!styleElement) return

  styleElement.text(generateStyleContent(theme))
}

// 生成样式内容
const generateStyleContent = (theme: ThemeColors): string => {
  // 边样式常量定义
  const EDGE_STYLES = {
    reference: {
      dash: 5,
      gap: 5,
      offset: 0,
      stroke: 2,
      hotspot: 8,
    },
    referenceHighlight: {
      dash: 8,
      gap: 5,
      offset: 0,
      stroke: 3.5,
      hotspot: 11,
    },
    dataFlow: {
      dash: 10,
      gap: 5,
      offset: 15,
      stroke: 3,
      hotspot: 9,
    },
    dataFlowHighlight: {
      dash: 15,
      gap: 7,
      offset: 22,
      stroke: 5,
      hotspot: 13,
    },
    nonLeaf: {
      dash: 2,
      gap: 8,
      offset: 10,
      stroke: 2,
      hotspot: 8,
    },
    nonLeafHighlight: {
      dash: 3,
      gap: 12,
      offset: 15,
      stroke: 3.5,
      hotspot: 11,
    },
  }

  const scale = (value: number) => value * 1.8

  return `
    @namespace svg url(http://www.w3.org/2000/svg);
    
    .d3-renderer {
      background-color: ${theme.bgPrimary};
      font-family: 'Monaco', 'Menlo', 'Ubuntu Mono', 'Consolas', 'source-code-pro', monospace;
    }
    
    /* 基础路径样式 */
    .edge-path-hotspot {
      fill: none;
      stroke: transparent;
      cursor: pointer;
      transition: all 0.2s ease;
    }
    
    .edge-path {
      fill: none;
      pointer-events: none;
      transition: all 0.2s ease;
    }

    /* 引用边 */
    .edge[data-edge-type="decorated-reference"],
    .edge[data-edge-type="field-reference"] {
      --dash: ${EDGE_STYLES.reference.dash};
      --gap: ${EDGE_STYLES.reference.gap};
      --offset: ${EDGE_STYLES.reference.offset};
      --stroke: ${EDGE_STYLES.reference.stroke};
      --hotspot: ${EDGE_STYLES.reference.hotspot};
      
      --hover-dash: ${scale(EDGE_STYLES.reference.dash)};
      --hover-gap: ${scale(EDGE_STYLES.reference.gap)};
      --hover-offset: ${EDGE_STYLES.reference.offset};
      --hover-stroke: ${scale(EDGE_STYLES.reference.stroke)};
      --hover-hotspot: ${scale(EDGE_STYLES.reference.hotspot)};
      
      --highlight-dash: ${EDGE_STYLES.referenceHighlight.dash};
      --highlight-gap: ${EDGE_STYLES.referenceHighlight.gap};
      --highlight-offset: ${EDGE_STYLES.referenceHighlight.offset};
      --highlight-stroke: ${EDGE_STYLES.referenceHighlight.stroke};
      --highlight-hotspot: ${EDGE_STYLES.referenceHighlight.hotspot};
      
      --highlight-hover-dash: ${scale(EDGE_STYLES.referenceHighlight.dash)};
      --highlight-hover-gap: ${scale(EDGE_STYLES.referenceHighlight.gap)};
      --highlight-hover-offset: ${EDGE_STYLES.referenceHighlight.offset};
      --highlight-hover-stroke: ${scale(EDGE_STYLES.referenceHighlight.stroke)};
      --highlight-hover-hotspot: ${scale(EDGE_STYLES.referenceHighlight.hotspot)};
    }
    
    /* 数据流边 */
    .edge[data-edge-type="field-to-field"],
    .edge[data-edge-type="field-to-type"] {
      --dash: ${EDGE_STYLES.dataFlow.dash};
      --gap: ${EDGE_STYLES.dataFlow.gap};
      --offset: ${EDGE_STYLES.dataFlow.offset};
      --stroke: ${EDGE_STYLES.dataFlow.stroke};
      --hotspot: ${EDGE_STYLES.dataFlow.hotspot};
      
      --hover-dash: ${scale(EDGE_STYLES.dataFlow.dash)};
      --hover-gap: ${scale(EDGE_STYLES.dataFlow.gap)};
      --hover-offset: ${scale(EDGE_STYLES.dataFlow.offset)};
      --hover-stroke: ${scale(EDGE_STYLES.dataFlow.stroke)};
      --hover-hotspot: ${scale(EDGE_STYLES.dataFlow.hotspot)};
      
      --highlight-dash: ${EDGE_STYLES.dataFlowHighlight.dash};
      --highlight-gap: ${EDGE_STYLES.dataFlowHighlight.gap};
      --highlight-offset: ${EDGE_STYLES.dataFlowHighlight.offset};
      --highlight-stroke: ${EDGE_STYLES.dataFlowHighlight.stroke};
      --highlight-hotspot: ${EDGE_STYLES.dataFlowHighlight.hotspot};
      
      --highlight-hover-dash: ${scale(EDGE_STYLES.dataFlowHighlight.dash)};
      --highlight-hover-gap: ${scale(EDGE_STYLES.dataFlowHighlight.gap)};
      --highlight-hover-offset: ${scale(EDGE_STYLES.dataFlowHighlight.offset)};
      --highlight-hover-stroke: ${scale(EDGE_STYLES.dataFlowHighlight.stroke)};
      --highlight-hover-hotspot: ${scale(EDGE_STYLES.dataFlowHighlight.hotspot)};
    }

    /* 数据流边（非叶子） */
    .edge[data-edge-type="field-to-field"][data-is-leaf="false"],
    .edge[data-edge-type="field-to-type"][data-is-leaf="false"] {
      --dash: ${EDGE_STYLES.nonLeaf.dash};
      --gap: ${EDGE_STYLES.nonLeaf.gap};
      --offset: ${EDGE_STYLES.nonLeaf.offset};
      --stroke: ${EDGE_STYLES.nonLeaf.stroke};
      --hotspot: ${EDGE_STYLES.nonLeaf.hotspot};
      
      --hover-dash: ${scale(EDGE_STYLES.nonLeaf.dash)};
      --hover-gap: ${scale(EDGE_STYLES.nonLeaf.gap)};
      --hover-offset: ${scale(EDGE_STYLES.nonLeaf.offset)};
      --hover-stroke: ${scale(EDGE_STYLES.nonLeaf.stroke)};
      --hover-hotspot: ${scale(EDGE_STYLES.nonLeaf.hotspot)};
      
      --highlight-dash: ${EDGE_STYLES.nonLeafHighlight.dash};
      --highlight-gap: ${EDGE_STYLES.nonLeafHighlight.gap};
      --highlight-offset: ${EDGE_STYLES.nonLeafHighlight.offset};
      --highlight-stroke: ${EDGE_STYLES.nonLeafHighlight.stroke};
      --highlight-hotspot: ${EDGE_STYLES.nonLeafHighlight.hotspot};
      
      --highlight-hover-dash: ${scale(EDGE_STYLES.nonLeafHighlight.dash)};
      --highlight-hover-gap: ${scale(EDGE_STYLES.nonLeafHighlight.gap)};
      --highlight-hover-offset: ${scale(EDGE_STYLES.nonLeafHighlight.offset)};
      --highlight-hover-stroke: ${scale(EDGE_STYLES.nonLeafHighlight.stroke)};
      --highlight-hover-hotspot: ${scale(EDGE_STYLES.nonLeafHighlight.hotspot)};
    }

    /* 数据流边动画 */
    .edge[data-edge-type="field-to-field"] .edge-path,
    .edge[data-edge-type="field-to-type"] .edge-path {
      stroke-linecap: round;
      animation: flowMove 2s linear infinite;
    }
    
    /* 普通状态 */
    .edge .edge-path-hotspot {
      stroke-width: var(--hotspot);
    }
    
    .edge .edge-path {
      stroke-width: var(--stroke);
      stroke-dasharray: var(--dash), var(--gap);
    }
    
    /* hover 状态 */
    .edge:hover .edge-path-hotspot {
      stroke-width: var(--hover-hotspot);
    }
    
    .edge:hover .edge-path {
      stroke-width: var(--hover-stroke);
      stroke-dasharray: var(--hover-dash), var(--hover-gap);
      --offset: var(--hover-offset);
      filter: url(#edgeGlow);
    }
    
    /* 高亮状态 */
    .edge.highlighted .edge-path-hotspot {
      stroke-width: var(--highlight-hotspot);
    }
    
    .edge.highlighted .edge-path {
      stroke-width: var(--highlight-stroke);
      stroke-dasharray: var(--highlight-dash), var(--highlight-gap);
      --offset: var(--highlight-offset);
    }
    
    /* 高亮 + hover 状态 */
    .edge.highlighted:hover .edge-path-hotspot {
      stroke-width: var(--highlight-hover-hotspot);
    }
    
    .edge.highlighted:hover .edge-path {
      stroke-width: var(--highlight-hover-stroke);
      stroke-dasharray: var(--highlight-hover-dash), var(--highlight-hover-gap);
      --offset: var(--highlight-hover-offset);
      filter: url(#edgeGlowSuper);
    }
    
    /* Marker 动画 - hover 时箭头有动画 */
    .edge[data-edge-type="decorated-reference"]:hover .edge-path,
    .edge[data-edge-type="field-reference"]:hover .edge-path {
      marker-end: url(#arrow-dashed-hover);
    }

    .edge[data-edge-type="field-to-field"]:hover .edge-path {
      marker-end: url(#arrow-flow-field-to-field-hover);
    }
    
    .edge[data-edge-type="field-to-type"]:hover .edge-path {
      marker-end: url(#arrow-flow-field-to-type-hover);
    }
    
    .edge[data-is-self-loop="true"]:hover .edge-path {
      marker-end: url(#arrow-flow-self-loop-hover);
    }
    
    /* Marker 动画效果 */
    .edge-marker {
      animation: flowArrow 1s ease-in-out infinite;
      transform-origin: center;
      transform-box: fill-box;
    }
    
    /* 箭头颜色 */
    .arrow-dashed {
      fill: ${theme.edge.decoratedReference};
    }
    
    .arrow-flow-field-to-field {
      fill: ${theme.edge.fieldToFieldGradient.end};
    }
    
    .arrow-flow-field-to-type {
      fill: ${theme.edge.fieldToTypeGradient.end};
    }
    
    .arrow-flow-self-loop {
      fill: ${theme.edge.selfLoopGradient.end};
    }
    
    /* 节点样式 */
    .type-node {
      cursor: grab;
      transition: all 0.2s ease;
    }
    
    .type-node:active {
      cursor: grabbing;
    }
    
    .type-node:hover {
      filter: url(#edgeGlowSuper);
    }
    
    .type-node.struct {
      --card-fill: ${theme.node.struct.card};
      --card-stroke: ${theme.node.struct.border};
      --header-fill: ${theme.node.struct.header};
    }
    
    .type-node.decorated {
      --card-fill: ${theme.node.decorated.card};
      --card-stroke: ${theme.node.decorated.border};
      --header-fill: ${theme.node.decorated.header};
    }
    
    .type-node.anonymous {
      --card-fill: ${theme.node.anonymous.card};
      --card-stroke: ${theme.node.anonymous.border};
      --header-fill: ${theme.node.anonymous.header};
    }
    
    .type-card {
      fill: var(--card-fill);
    }
    
    .type-header {
      fill: var(--header-fill);
    }
    
    .type-card-border {
      fill: none;
      stroke: var(--card-stroke);
      transition: all 0.3s ease;
      pointer-events: none;
    }
    
    .type-node:hover .type-card-border {
      stroke-width: 3;
    }
    
    .type-name {
      fill: ${theme.textPrimary};
      font-size: 13px;
      font-weight: bold;
      pointer-events: none;
    }
    
    .type-label {
      fill: ${theme.textTertiary};
      font-size: 10px;
      font-weight: bold;
      text-anchor: end;
      pointer-events: none;
    }
    
    .field-count {
      fill: ${theme.textTertiary};
      font-size: 11px;
      pointer-events: none;
    }
    
    .anonymous-mark {
      fill: ${theme.textTertiary};
      font-size: 10px;
      font-weight: bold;
      text-anchor: middle;
      pointer-events: none;
    }
    
    .field {
      cursor: pointer;
      transition: all 0.2s ease;
    }
    
    .field:hover .field-bg {
      fill: ${theme.field.bgHover};
      stroke: ${theme.field.borderHover};
    }
    
    .field-bg {
      fill: ${theme.field.bg};
      stroke: transparent;
      stroke-width: 1.5;
      transition: all 0.2s ease;
    }
    
    .field-name {
      fill: ${theme.field.name};
      font-size: 11px;
      pointer-events: none;
    }
    
    .field-type {
      fill: ${theme.field.type};
      font-size: 11px;
      font-weight: bold;
      text-anchor: start;
      pointer-events: none;
    }
    
    /* 节点高亮样式 */
    .nodes .highlighted {
      opacity: 1;
      z-index: 100;
    }
    
    .nodes .highlighted .type-card {
      stroke-width: 3;
    }
    
    .nodes .dimmed {
      opacity: 0.3;
      transition: all 0.3s ease;
      pointer-events: none;
    }
    
    /* 边高亮和淡化样式 */
    .edges .highlighted {
      opacity: 1;
      z-index: 100;
    }
    
    .edges .dimmed {
      opacity: 0.2;
      transition: all 0.3s ease;
      pointer-events: none;
    }
    
    /* 动画 */
    @keyframes flowMove {
      0% {
        stroke-dashoffset: var(--offset);
      }
      100% {
        stroke-dashoffset: 0;
      }
    }
    
    @keyframes flowArrow {
      0% {
        opacity: 0.5;
        transform: translateX(-2px) scale(0.8);
      }
      50% {
        opacity: 1;
        transform: translateX(6px) scale(1);
      }
      100% {
        opacity: 0.5;
        transform: translateX(-2px) scale(0.8);
      }
    }
  `
}

// 初始化点击事件
const initClickHandlers = () => {
  if (!svg.value) return

  d3.select(svg.value).on('click', (event) => {
    // 只有当点击的是空白区域（不是节点或边）时才取消高亮
    if (event.target === svg.value || event.target.classList.contains('d3-renderer')) {
      emit('clear-highlights')
    }
  })
}

// ==================== 主题更新 ====================

// 更新主题颜色
const updateThemeColors = (theme: ThemeColors) => {
  currentTheme = theme

  if (!svg.value) return

  // 1. 更新样式元素内容
  updateStyleElement(theme)

  // 2. 更新所有边的颜色和渐变
  updateAllEdgesColors(theme)
}

// 更新所有边的颜色
const updateAllEdgesColors = (theme: ThemeColors) => {
  // 更新普通边的颜色
  props.edges.forEach((edge) => {
    const edgeGroup = edgeElements.get(edge.id)
    if (!edgeGroup) return

    const edgeStyle = getEdgeStyle(edge)
    const isDataFlowEdge = edge.edgeType === 'field-to-field' || edge.edgeType === 'field-to-type'
    const colorType = edgeGroup.attr('data-color-type')

    if (isDataFlowEdge) {
      // 数据流边使用渐变，需要更新渐变
      const gradientId = edgeGroup.attr('data-gradient-id')
      if (gradientId) {
        const colors = getGradientColors(colorType)
        updateGradientColors(gradientId, colors)
      }
      edgeGroup.select('.edge-path').attr('marker-end', edgeStyle.marker)
    } else {
      // 非数据流边直接更新颜色
      edgeGroup
        .select('.edge-path')
        .attr('stroke', edgeStyle.color)
        .attr('marker-end', edgeStyle.marker)
    }
  })
}

// 更新渐变颜色
const updateGradientColors = (gradientId: string, colors: { start: string; end: string }) => {
  if (!g) return

  const gradient = g.select(`#${gradientId}`)
  if (gradient.empty()) return

  gradient.selectAll('stop').remove()

  gradient
    .append('stop')
    .attr('offset', '0%')
    .attr('stop-color', colors.start)
    .attr('stop-opacity', 0.9)

  gradient
    .append('stop')
    .attr('offset', '40%')
    .attr('stop-color', colors.start)
    .attr('stop-opacity', 0.9)

  gradient
    .append('stop')
    .attr('offset', '60%')
    .attr('stop-color', colors.end)
    .attr('stop-opacity', 0.9)

  gradient
    .append('stop')
    .attr('offset', '100%')
    .attr('stop-color', colors.end)
    .attr('stop-opacity', 0.9)
}

// 监听主题变化
const handleThemeChange = (event: CustomEvent) => {
  const mode = event.detail.theme as ThemeMode
  const theme = themes[mode]
  updateThemeColors(theme)
}

// ==================== 公共方法 ====================

// 重置布局
const resetLayout = () => {
  initD3Graph()
}

// 导出图片
const exportImage = () => {
  if (!svg.value || !g) return

  // 1. 获取 g 元素的边界框
  const bounds = g.node()!.getBBox()

  const padding = 50
  const viewBoxWidth = bounds.width + padding * 2
  const viewBoxHeight = bounds.height + padding * 2
  const viewBoxX = bounds.x - padding
  const viewBoxY = bounds.y - padding

  // 2. 克隆 SVG 节点
  const clonedSvg = svg.value.cloneNode(true) as SVGSVGElement

  // 3. 设置 viewBox
  clonedSvg.setAttribute('viewBox', `${viewBoxX} ${viewBoxY} ${viewBoxWidth} ${viewBoxHeight}`)

  // 4. 移除 g 上的 transform
  const clonedG = clonedSvg.querySelector('g')
  if (clonedG) {
    clonedG.removeAttribute('transform')
  }

  // 5. 导出
  const serializer = new XMLSerializer()
  let source = serializer.serializeToString(clonedSvg)

  if (!source.includes('xmlns="http://www.w3.org/2000/svg"')) {
    source = source.replace(/^<svg/, '<svg xmlns="http://www.w3.org/2000/svg"')
  }

  source = '<?xml version="1.0" standalone="no"?>\r\n' + source

  const blob = new Blob([source], { type: 'image/svg+xml;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = 'dataflow-graph.svg'
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}

// ==================== 生命周期 ====================

onMounted(() => {
  // 获取当前主题模式
  currentTheme = themes[getTheme()]

  window.addEventListener('theme-changed', handleThemeChange as EventListener)

  nextTick(() => {
    // 先初始化 ResizeObserver，确保能监听到容器尺寸
    initResizeObserver()

    // 延迟初始化图表，等待 ResizeObserver 首次触发
    setTimeout(() => {
      initD3Graph()
    }, 100)
  })
})

onUnmounted(() => {
  window.removeEventListener('theme-changed', handleThemeChange as EventListener)
  if (resizeObserver) {
    resizeObserver.disconnect()
    resizeObserver = null
  }
  stopSimulation()
})

defineExpose({
  resetLayout,
  exportImage,
})
</script>

<style scoped lang="scss">
.d3-container {
  width: 100%;
  height: 100%;
  overflow: hidden;
  position: relative;

  .d3-renderer {
    width: 100%;
    height: 100%;
  }
}
</style>
