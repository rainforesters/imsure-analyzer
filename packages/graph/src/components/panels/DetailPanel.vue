<template>
  <div class="detail-panel">
    <!-- 无选中项 -->
    <div v-if="!selectedNode && !selectedField && !selectedEdge" class="empty-state">
      <div class="empty-icon-wrapper">
        <InfoCircleOutlined class="empty-icon" />
      </div>
      <p class="empty-text">{{ t('detail.empty') }}</p>
    </div>

    <!-- 类型详情 -->
    <template v-else-if="selectedNode">
      <div class="detail-header">
        <div class="header-left">
          <div class="type-icon" :class="selectedNode.kind">
            <FileTextOutlined />
          </div>
          <div class="header-info">
            <h3 class="detail-title">{{ selectedNode.name || '(anonymous)' }}</h3>
            <div class="header-tags">
              <a-tag :color="selectedNode.kind === 'struct' ? 'blue' : 'purple'">
                {{
                  selectedNode.kind === 'struct'
                    ? t('detail.typeKind.struct')
                    : t('detail.typeKind.decorated')
                }}
              </a-tag>
              <a-tag v-if="selectedNode.isExported" color="green">{{ t('detail.exported') }}</a-tag>
              <a-tag v-if="selectedNode.isAnonymous" color="orange">{{
                t('detail.anonymous')
              }}</a-tag>
              <a-tag v-if="selectedNode.isTopLevel" color="geekblue">{{
                t('detail.topLevel')
              }}</a-tag>
            </div>
          </div>
        </div>
        <div class="header-actions">
          <a-dropdown :trigger="['hover']" placement="bottomRight">
            <a-button v-if="showHighlightBtn" type="text" size="small" class="highlight-btn">
              <template #icon><HighlightOutlined /></template>
            </a-button>
            <template #overlay>
              <a-menu>
                <a-menu-item
                  key="self"
                  @mouseenter="highlightNodeWithMode(selectedNode.id, 'self')"
                >
                  <HighlightOutlined /> {{ t('detail.highlightMenu.self') }}
                </a-menu-item>
                <a-menu-item
                  key="self-with-edges"
                  @mouseenter="highlightNodeWithMode(selectedNode.id, 'self-with-edges')"
                >
                  <BranchesOutlined /> {{ t('detail.highlightMenu.selfWithEdges') }}
                </a-menu-item>
                <a-menu-item
                  key="full"
                  @mouseenter="highlightNodeWithMode(selectedNode.id, 'full')"
                >
                  <ExpandOutlined /> {{ t('detail.highlightMenu.full') }}
                </a-menu-item>
                <a-menu-item
                  key="full-with-dataflow"
                  @mouseenter="highlightNodeWithMode(selectedNode.id, 'full-with-dataflow')"
                >
                  <ShareAltOutlined /> {{ t('detail.highlightMenu.fullWithDataflow') }}
                </a-menu-item>
              </a-menu>
            </template>
          </a-dropdown>
        </div>
      </div>

      <!-- 基本信息卡片 -->
      <div class="info-card">
        <div class="info-row">
          <span class="info-label">{{ t('detail.id') }}</span>
          <span class="info-value">
            <a-typography-text copyable class="mono-text">{{ selectedNode.id }}</a-typography-text>
          </span>
        </div>
        <div class="info-row">
          <span class="info-label">{{ t('detail.location') }}</span>
          <span class="info-value location">
            <a-tooltip :title="getFullLocation(selectedNode.location)">
              <a @click="jumpToLocation(selectedNode.location)" class="location-link">
                <EnvironmentOutlined class="location-icon" />
                {{ getLocationDisplay(selectedNode.location) }}
              </a>
            </a-tooltip>
          </span>
        </div>
        <div class="info-row">
          <span class="info-label">{{ t('detail.fieldCount') }}</span>
          <span class="info-value">
            <a-badge
              :count="selectedNode.fieldIds?.length || 0"
              :number-style="{ backgroundColor: 'var(--theme-detail-badge-field-color, #1890ff)' }"
            />
          </span>
        </div>
        <div class="info-row">
          <span class="info-label">{{ t('detail.ruleCount') }}</span>
          <span class="info-value">
            <a-badge
              :count="nodeRules.length"
              :number-style="{ backgroundColor: 'var(--theme-detail-badge-rule-color, #fa8c16)' }"
            />
          </span>
        </div>
      </div>

      <!-- 依赖统计卡片 -->
      <div class="stats-grid">
        <div class="stat-card-compact" @mouseenter="highlightDataFlowByDirection('outbound')">
          <div class="stat-icon outbound">
            <ArrowUpOutlined />
          </div>
          <div class="stat-content">
            <div class="stat-value">{{ nodeDegree.outbound }}</div>
            <div class="stat-label">{{ t('detail.outboundEdges') }}</div>
          </div>
        </div>
        <div class="stat-card-compact" @mouseenter="highlightDataFlowByDirection('inbound')">
          <div class="stat-icon inbound">
            <ArrowDownOutlined />
          </div>
          <div class="stat-content">
            <div class="stat-value">{{ nodeDegree.inbound }}</div>
            <div class="stat-label">{{ t('detail.inboundEdges') }}</div>
          </div>
        </div>
      </div>

      <!-- 字段列表 -->
      <div v-if="selectedNode.fieldIds?.length" class="section">
        <div class="section-header">
          <FieldStringOutlined class="section-icon" />
          <h4 class="section-title">{{ t('detail.fields') }}</h4>
          <span class="section-count">{{ selectedNode.fieldIds.length }}</span>
        </div>
        <div class="field-list">
          <div
            v-for="field in nodeFields"
            :key="field.id"
            class="field-item"
            @mouseenter="highlightFieldWithMode(field.id, 'full')"
          >
            <div class="field-icon">
              <FieldStringOutlined />
            </div>
            <div class="field-info">
              <div class="field-name">{{ field.name }}</div>
              <div class="field-type">
                <a-button type="link" size="small" @click.stop="jumpToType(field.fieldTypeId)">
                  {{ getTypeName(field.fieldTypeId) }}
                </a-button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- 关联规则 -->
      <div v-if="nodeRules.length" class="section">
        <div class="section-header">
          <ExperimentOutlined class="section-icon" />
          <h4 class="section-title">{{ t('detail.relatedRules') }}</h4>
          <span class="section-count">{{ nodeRules.length }}</span>
        </div>
        <div class="rule-list">
          <div
            v-for="rule in nodeRules"
            :key="rule.id"
            class="rule-item"
            @mouseenter="highlightRuleEdgesWithNode(rule.id, selectedNode.id)"
          >
            <div class="rule-icon">
              <ExperimentOutlined />
            </div>
            <div class="rule-info">
              <div class="rule-name">{{ rule.name }}</div>
              <div class="rule-stats">
                <span class="stat-badge observe">
                  <EyeOutlined /> {{ rule.observedFieldPaths.length }}
                </span>
                <span class="stat-badge assign">
                  <EditOutlined /> {{ rule.assignedFieldPaths.length }}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </template>

    <!-- 字段详情 -->
    <template v-else-if="selectedField">
      <div class="detail-header">
        <div class="header-left">
          <div class="field-icon-large">
            <FieldStringOutlined />
          </div>
          <div class="header-info">
            <h3 class="detail-title">{{ selectedField.name }}</h3>
            <div class="header-tags">
              <a-tag color="cyan">{{ t('detail.field') }}</a-tag>
              <a-tag v-if="selectedField.isDecoratedTypeField" color="purple">@type</a-tag>
            </div>
          </div>
        </div>
        <div class="header-actions">
          <a-dropdown :trigger="['hover']" placement="bottomRight">
            <a-button v-if="showHighlightBtn" type="text" size="small" class="highlight-btn">
              <template #icon><HighlightOutlined /></template>
            </a-button>
            <template #overlay>
              <a-menu>
                <a-menu-item
                  key="self"
                  @mouseenter="highlightFieldWithMode(selectedField.id, 'self')"
                >
                  <HighlightOutlined /> {{ t('detail.highlightMenu.self') }}
                </a-menu-item>
                <a-menu-item
                  key="self-with-edges"
                  @mouseenter="highlightFieldWithMode(selectedField.id, 'self-with-edges')"
                >
                  <BranchesOutlined /> {{ t('detail.highlightMenu.selfWithEdges') }}
                </a-menu-item>
                <a-menu-item
                  key="full"
                  @mouseenter="highlightFieldWithMode(selectedField.id, 'full')"
                >
                  <ExpandOutlined /> {{ t('detail.highlightMenu.full') }}
                </a-menu-item>
                <a-menu-item
                  key="full-with-dataflow"
                  @mouseenter="highlightFieldWithMode(selectedField.id, 'full-with-dataflow')"
                >
                  <ShareAltOutlined /> {{ t('detail.highlightMenu.fullWithDataflow') }}
                </a-menu-item>
              </a-menu>
            </template>
          </a-dropdown>
        </div>
      </div>

      <!-- 基本信息卡片 -->
      <div class="info-card">
        <div class="info-row">
          <span class="info-label">{{ t('detail.id') }}</span>
          <span class="info-value">
            <a-typography-text copyable class="mono-text">{{ selectedField.id }}</a-typography-text>
          </span>
        </div>
        <div class="info-row">
          <span class="info-label">{{ t('detail.location') }}</span>
          <span class="info-value location">
            <a-tooltip :title="getFullLocation(selectedField.location)">
              <a @click="jumpToLocation(selectedField.location)" class="location-link">
                <EnvironmentOutlined class="location-icon" />
                {{ getLocationDisplay(selectedField.location) }}
              </a>
            </a-tooltip>
          </span>
        </div>
        <div class="info-row">
          <span class="info-label">{{ t('detail.belongsToType') }}</span>
          <span class="info-value">
            <a-button
              type="link"
              size="small"
              @click="jumpToType(selectedField.typeId)"
              class="link-button"
            >
              {{ getTypeName(selectedField.typeId) }}
            </a-button>
          </span>
        </div>
        <div class="info-row">
          <span class="info-label">{{ t('detail.fieldType') }}</span>
          <span class="info-value">
            <a-button
              type="link"
              size="small"
              @click="jumpToType(selectedField.fieldTypeId)"
              class="link-button"
            >
              {{ getTypeName(selectedField.fieldTypeId) }}
            </a-button>
          </span>
        </div>
      </div>

      <!-- 数据流统计 -->
      <div class="stats-grid">
        <div class="stat-card-compact" @mouseenter="highlightDataFlowByDirection('inbound')">
          <div class="stat-icon inbound">
            <ArrowDownOutlined />
          </div>
          <div class="stat-content">
            <div class="stat-value">{{ inboundDataFlowCount }}</div>
            <div class="stat-label">{{ t('detail.inboundEdges') }}</div>
          </div>
        </div>
        <div class="stat-card-compact" @mouseenter="highlightDataFlowByDirection('outbound')">
          <div class="stat-icon outbound">
            <ArrowUpOutlined />
          </div>
          <div class="stat-content">
            <div class="stat-value">{{ outboundDataFlowCount }}</div>
            <div class="stat-label">{{ t('detail.outboundEdges') }}</div>
          </div>
        </div>
      </div>

      <!-- 关联规则 -->
      <div v-if="fieldRules.length" class="section">
        <div class="section-header">
          <ExperimentOutlined class="section-icon" />
          <h4 class="section-title">{{ t('detail.relatedRules') }}</h4>
          <span class="section-count">{{ fieldRules.length }}</span>
        </div>
        <div class="rule-list">
          <div
            v-for="rule in fieldRules"
            :key="rule.id"
            class="rule-item"
            @mouseenter="highlightRuleEdgesWithNode(rule.id, selectedField.typeId)"
          >
            <div class="rule-icon">
              <ExperimentOutlined />
            </div>
            <div class="rule-info">
              <div class="rule-name">{{ rule.name }}</div>
              <div class="rule-target-type">
                <span class="target-label">{{ t('detail.belongsToType') }}:</span>
                <a-button type="link" size="small" @click.stop="jumpToType(rule.targetTypeId)">
                  {{ getTypeName(rule.targetTypeId) }}
                </a-button>
              </div>
              <div class="rule-stats">
                <span class="stat-badge observe">
                  <EyeOutlined /> {{ rule.observedFieldPaths.length }}
                </span>
                <span class="stat-badge assign">
                  <EditOutlined /> {{ rule.assignedFieldPaths.length }}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </template>

    <!-- 边详情 -->
    <template v-else-if="selectedEdge">
      <div class="detail-header">
        <div class="header-left">
          <div class="edge-icon" :class="selectedEdge.edgeType">
            <ShareAltOutlined />
          </div>
          <div class="header-info">
            <h3 class="detail-title">{{ getEdgeTypeName(selectedEdge.edgeType) }}</h3>
            <div class="header-tags">
              <a-tag :color="getEdgeTypeColor(selectedEdge.edgeType)">
                {{ getEdgeTypeTagName(selectedEdge.edgeType) }}
              </a-tag>
              <a-tag v-if="selectedEdge.tags?.has('leaf')" color="green">{{
                t('detail.leafEdges')
              }}</a-tag>
              <a-tag v-if="selectedEdge.isSameType" color="default">{{
                t('detail.sameType')
              }}</a-tag>
            </div>
          </div>
        </div>
        <div class="header-actions">
          <a-button
            v-if="showHighlightBtn"
            type="text"
            size="small"
            class="highlight-btn"
            @mouseenter="highlightEdge(selectedEdge.id)"
          >
            <template #icon><HighlightOutlined /></template>
          </a-button>
        </div>
      </div>

      <!-- 连接信息卡片 -->
      <div class="connection-card">
        <div
          class="connection-node source"
          @mouseenter="highlightNodeWithMode(selectedEdge.sourceId, 'full')"
        >
          <div class="node-icon">
            <ExportOutlined />
          </div>
          <div class="node-info">
            <div class="node-label">{{ t('detail.source') }}</div>
            <a-tooltip :title="getFullNodeName(selectedEdge.sourceId)">
              <a-button
                type="link"
                size="small"
                @click="jumpToNode(selectedEdge.sourceId)"
                class="node-link"
              >
                {{ truncateNodeName(getNodeName(selectedEdge.sourceId)) }}
              </a-button>
            </a-tooltip>
          </div>
        </div>
        <div
          class="connection-node target"
          @mouseenter="highlightNodeWithMode(selectedEdge.targetId, 'full')"
        >
          <div class="node-icon">
            <ImportOutlined />
          </div>
          <div class="node-info">
            <div class="node-label">{{ t('detail.target') }}</div>
            <a-tooltip :title="getFullNodeName(selectedEdge.targetId)">
              <a-button
                type="link"
                size="small"
                @click="jumpToNode(selectedEdge.targetId)"
                class="node-link"
              >
                {{ truncateNodeName(getNodeName(selectedEdge.targetId)) }}
              </a-button>
            </a-tooltip>
          </div>
        </div>
      </div>

      <div class="info-card">
        <div class="info-row">
          <span class="info-label">{{ t('detail.id') }}</span>
          <span class="info-value">
            <a-typography-text copyable class="mono-text">{{ selectedEdge.id }}</a-typography-text>
          </span>
        </div>
        <div class="info-row" v-if="selectedEdge.label">
          <span class="info-label">{{ t('detail.label') }}</span>
          <span class="info-value">{{ selectedEdge.label }}</span>
        </div>
      </div>

      <!-- 元符号 -->
      <div v-if="selectedEdge.metaSymbols?.length" class="section">
        <div class="section-header">
          <TagOutlined class="section-icon" />
          <h4 class="section-title">{{ t('detail.metaSymbols') }}</h4>
          <span class="section-count">{{ selectedEdge.metaSymbols.length }}</span>
        </div>
        <div class="meta-tags">
          <a-tag
            v-for="symbol in selectedEdge.metaSymbols"
            :key="symbol.name"
            color="purple"
            class="meta-tag"
          >
            {{ symbol.name }}
          </a-tag>
        </div>
      </div>

      <!-- 关联规则 -->
      <div v-if="selectedEdge.fieldDep?.ruleId" class="section">
        <div class="section-header">
          <ExperimentOutlined class="section-icon" />
          <h4 class="section-title">{{ t('detail.relatedRules') }}</h4>
        </div>
        <div class="rule-list">
          <div
            class="rule-item"
            @mouseenter="highlightRuleEdgesWithNode(selectedEdge.fieldDep.ruleId, null)"
          >
            <div class="rule-icon">
              <ExperimentOutlined />
            </div>
            <div class="rule-info">
              <div class="rule-name">{{ getRuleName(selectedEdge.fieldDep.ruleId) }}</div>
              <div class="rule-target-type">
                <span class="target-label">{{ t('detail.belongsToType') }}:</span>
                <a-button
                  type="link"
                  size="small"
                  @click.stop="jumpToType(getRuleTargetTypeId(selectedEdge.fieldDep.ruleId))"
                >
                  {{ getTypeName(getRuleTargetTypeId(selectedEdge.fieldDep.ruleId)) }}
                </a-button>
              </div>
              <div class="rule-stats">
                <span class="stat-badge observe">
                  <EyeOutlined /> {{ getRuleObservedCount(selectedEdge.fieldDep.ruleId) }}
                </span>
                <span class="stat-badge assign">
                  <EditOutlined /> {{ getRuleAssignedCount(selectedEdge.fieldDep.ruleId) }}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch, nextTick } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  InfoCircleOutlined,
  FileTextOutlined,
  FieldStringOutlined,
  ShareAltOutlined,
  ExperimentOutlined,
  EnvironmentOutlined,
  ArrowUpOutlined,
  ArrowDownOutlined,
  EyeOutlined,
  EditOutlined,
  HighlightOutlined,
  ExportOutlined,
  ImportOutlined,
  TagOutlined,
  BranchesOutlined,
  ExpandOutlined,
} from '@ant-design/icons-vue'
import { useGraphStore } from '@/stores/graph'
import type { TypeInfo, FieldInfo, GraphEdge, EdgeType } from '@/graph'

const { t } = useI18n()
const graphStore = useGraphStore()

// 高亮按钮显示控制（用于动画重放）
const showHighlightBtn = ref(true)

// 触发动画：先隐藏再显示，强制重新渲染
const triggerHighlightAnimation = () => {
  showHighlightBtn.value = false
  nextTick(() => {
    showHighlightBtn.value = true
  })
}

/**
 * 获取边类型的名称（用于标题）
 */
const getEdgeTypeName = (type: EdgeType | string): string => {
  const typeMap: Record<string, string> = {
    'decorated-reference': t('detail.edgeType.name.decoratedReference'),
    'field-reference': t('detail.edgeType.name.fieldReference'),
    'field-to-type': t('detail.edgeType.name.fieldToType'),
    'field-to-field': t('detail.edgeType.name.fieldToField'),
  }
  return typeMap[type] || type
}

/**
 * 获取边类型的标签名称（用于 tag 显示）
 */
const getEdgeTypeTagName = (type: EdgeType | string): string => {
  const typeMap: Record<string, string> = {
    'decorated-reference': t('detail.edgeType.tag.decoratedReference'),
    'field-reference': t('detail.edgeType.tag.fieldReference'),
    'field-to-type': t('detail.edgeType.tag.fieldToType'),
    'field-to-field': t('detail.edgeType.tag.fieldToField'),
  }
  return typeMap[type] || type
}

/**
 * 获取边类型的颜色（用于 tag）
 */
const getEdgeTypeColor = (type: EdgeType | string): string => {
  const typeMap: Record<string, string> = {
    'decorated-reference': 'red',
    'field-reference': 'cyan',
    'field-to-type': 'green',
    'field-to-field': 'blue',
  }
  return typeMap[type] || 'default'
}

// ==================== 使用 store 中的工具函数 ====================

const getTypeName = (typeId: string) => graphStore.getTypeName(typeId)
const getNodeName = (nodeId: string) => graphStore.getNodeName(nodeId)
const getRuleName = (ruleId: string) => graphStore.getRuleName(ruleId)
const getFullLocation = (location: any) => graphStore.getFullLocation(location)
const getLocationDisplay = (location: any) => graphStore.getLocationDisplay(location)

// ==================== Store 状态 ====================

const selectedNode = computed(() => graphStore.selectedNode)
const selectedField = computed(() => graphStore.selectedField)
const selectedEdge = computed(() => graphStore.selectedEdge)

const nodeDegree = computed(() => {
  if (!selectedNode.value) return { inbound: 0, outbound: 0 }
  return graphStore.getNodeDegree(selectedNode.value.id)
})

const inboundDataFlowCount = computed(() => {
  if (!selectedField.value) return 0
  return graphStore.getInboundDataFlowCount(selectedField.value.id)
})

const outboundDataFlowCount = computed(() => {
  if (!selectedField.value) return 0
  return graphStore.getOutboundDataFlowCount(selectedField.value.id)
})

const nodeFields = computed(() => {
  if (!selectedNode.value) return []
  return graphStore.getTypeFields(selectedNode.value.id)
})

const nodeRules = computed(() => {
  if (!selectedNode.value) return []
  return graphStore.getTypeRules(selectedNode.value.id)
})

const fieldRules = computed(() => {
  if (!selectedField.value) return []
  return graphStore.getFieldRules(selectedField.value.id)
})

// ==================== 辅助函数 ====================

const getFullNodeName = (nodeId: string): string => {
  return getNodeName(nodeId)
}

const truncateNodeName = (name: string, maxLength: number = 30): string => {
  if (name.length <= maxLength) return name
  return name.substring(0, maxLength - 3) + '...'
}

/**
 * 获取规则的观察字段数量
 */
const getRuleObservedCount = (ruleId: string): number => {
  const rule = graphStore.allRules.find((r) => r.id === ruleId)
  return rule?.observedFieldPaths.length || 0
}

/**
 * 获取规则的赋值字段数量
 */
const getRuleAssignedCount = (ruleId: string): number => {
  const rule = graphStore.allRules.find((r) => r.id === ruleId)
  return rule?.assignedFieldPaths.length || 0
}

/**
 * 获取规则的目标类型ID
 */
const getRuleTargetTypeId = (ruleId: string): string => {
  const rule = graphStore.allRules.find((r) => r.id === ruleId)
  return rule?.targetTypeId || ''
}

/**
 * 获取节点或字段的根类型ID
 */
const getNodeRootTypeId = (nodeId: string): string | null => {
  const graphData = graphStore.graphData
  if (!graphData) return null

  // 如果是类型节点，直接返回
  if (graphData.types[nodeId]) {
    return nodeId
  }

  // 如果是字段，返回其所属类型
  if (graphData.fields[nodeId]) {
    return graphData.fields[nodeId].typeId
  }

  return null
}

/**
 * 高亮规则相关的边，同时高亮关联的类型节点
 */
const highlightRuleEdgesWithNode = (ruleId: string, hostTypeId: string | null) => {
  const graphData = graphStore.graphData
  if (!graphData) return

  const nodeIds: Set<string> = new Set()
  const edgeIds: Set<string> = new Set()

  // 添加宿主类型节点
  if (hostTypeId) {
    nodeIds.add(hostTypeId)
  }

  // 获取规则相关的边
  const rule = graphData.rules[ruleId]
  if (rule) {
    // 添加目标类型节点
    nodeIds.add(rule.targetTypeId)

    // 查找所有与该规则相关的边
    Object.values(graphData.edges).forEach((edge) => {
      if (edge.fieldDep?.ruleId === ruleId) {
        edgeIds.add(edge.id)

        // 添加边连接的源节点和目标节点的根类型
        const sourceRoot = getNodeRootTypeId(edge.sourceId)
        const targetRoot = getNodeRootTypeId(edge.targetId)
        if (sourceRoot) nodeIds.add(sourceRoot)
        if (targetRoot) nodeIds.add(targetRoot)
      }
    })
  }

  // 应用高亮
  graphStore.highlightNodes(Array.from(nodeIds))
  graphStore.highlightEdges(Array.from(edgeIds))
}

/**
 * 高亮数据流（按方向）
 * @param direction 'inbound' - 流入边, 'outbound' - 流出边
 */
const highlightDataFlowByDirection = (direction: 'inbound' | 'outbound') => {
  const graphData = graphStore.graphData
  if (!graphData) return

  const edgeIds: string[] = []
  const nodeIds: Set<string> = new Set()

  // 处理字段详情页面的数据流统计卡片
  if (selectedField.value) {
    const fieldId = selectedField.value.id
    const parentTypeId = selectedField.value.typeId
    nodeIds.add(parentTypeId)

    const edges =
      direction === 'inbound'
        ? graphStore.getInboundDataFlowEdges(fieldId)
        : graphStore.getOutboundDataFlowEdges(fieldId)

    edges.forEach((edge) => {
      edgeIds.push(edge.id)
      const relatedNodeId =
        direction === 'inbound'
          ? getNodeRootTypeId(edge.sourceId)
          : getNodeRootTypeId(edge.targetId)
      if (relatedNodeId) nodeIds.add(relatedNodeId)
    })
  }
  // 处理类型详情页面的流入/流出统计卡片
  else if (selectedNode.value) {
    const nodeId = selectedNode.value.id
    nodeIds.add(nodeId)
    const type = graphData.types[nodeId]
    const fieldIds = type?.fieldIds || []

    Object.values(graphData.edges).forEach((edge) => {
      let isRelated = false

      if (direction === 'outbound') {
        // 流出边：源节点是当前类型或其字段
        if (edge.sourceId === nodeId) {
          isRelated = true
          const targetRoot = getNodeRootTypeId(edge.targetId)
          if (targetRoot) nodeIds.add(targetRoot)
        } else if (fieldIds.includes(edge.sourceId)) {
          isRelated = true
          const targetRoot = getNodeRootTypeId(edge.targetId)
          if (targetRoot) nodeIds.add(targetRoot)
        }
      } else {
        // 流入边：目标节点是当前类型或其字段
        if (edge.targetId === nodeId) {
          isRelated = true
          const sourceRoot = getNodeRootTypeId(edge.sourceId)
          if (sourceRoot) nodeIds.add(sourceRoot)
        } else if (fieldIds.includes(edge.targetId)) {
          isRelated = true
          const sourceRoot = getNodeRootTypeId(edge.sourceId)
          if (sourceRoot) nodeIds.add(sourceRoot)
        }
      }

      if (isRelated) edgeIds.push(edge.id)
    })
  }

  graphStore.highlightNodes(Array.from(nodeIds))
  graphStore.highlightEdges(edgeIds)
}

/**
 * 高亮节点
 */
const highlightNodeWithMode = (nodeId: string, mode: string) => {
  const graphData = graphStore.graphData
  if (!graphData) return

  const nodeIds: Set<string> = new Set()
  const edgeIds: Set<string> = new Set()

  // 添加自身节点
  nodeIds.add(nodeId)

  // 获取所有与当前节点相关的边
  const relatedEdges: GraphEdge[] = []
  Object.values(graphData.edges).forEach((edge) => {
    // 检查边是否与当前节点相关
    let isRelated = false

    // 源或目标是节点本身
    if (edge.sourceId === nodeId || edge.targetId === nodeId) {
      isRelated = true
    }

    // 检查是否是节点内的字段
    const type = graphData.types[nodeId]
    if (type?.fieldIds) {
      if (edge.sourceId.startsWith(nodeId + '.') || edge.targetId.startsWith(nodeId + '.')) {
        isRelated = true
      }
    }

    if (isRelated) {
      relatedEdges.push(edge)
    }
  })

  if (mode === 'self-with-edges' || mode === 'full' || mode === 'full-with-dataflow') {
    // 根据模式决定添加哪些边
    if (mode === 'full-with-dataflow') {
      // 只添加数据流类型的边
      relatedEdges.forEach((edge) => {
        if (edge.edgeType === 'field-to-field' || edge.edgeType === 'field-to-type') {
          edgeIds.add(edge.id)
        }
      })
    } else {
      // 添加所有相关边
      relatedEdges.forEach((edge) => edgeIds.add(edge.id))
    }
  }

  if (mode === 'full' || mode === 'full-with-dataflow') {
    // 添加关联节点：收集所有边连接的源节点和目标节点
    relatedEdges.forEach((edge) => {
      // 对于 full-with-dataflow 模式，只处理数据流边
      if (
        mode === 'full-with-dataflow' &&
        edge.edgeType !== 'field-to-field' &&
        edge.edgeType !== 'field-to-type'
      ) {
        return
      }

      // 获取源节点（如果是字段，找到其所属类型）
      if (edge.sourceId !== nodeId) {
        const sourceNodeId = getNodeRootTypeId(edge.sourceId)
        if (sourceNodeId) nodeIds.add(sourceNodeId)
      }
      // 获取目标节点
      if (edge.targetId !== nodeId) {
        const targetNodeId = getNodeRootTypeId(edge.targetId)
        if (targetNodeId) nodeIds.add(targetNodeId)
      }
    })
  }

  // 应用高亮
  graphStore.highlightNodes(Array.from(nodeIds))
  graphStore.highlightEdges(Array.from(edgeIds))
}

/**
 * 高亮字段
 */
const highlightFieldWithMode = (fieldId: string, mode: string) => {
  const graphData = graphStore.graphData
  if (!graphData) return

  const nodeIds: Set<string> = new Set()
  const edgeIds: Set<string> = new Set()
  const field = graphData.fields[fieldId]

  if (!field) return

  // 添加所属类型节点
  const parentTypeId = field.typeId
  nodeIds.add(parentTypeId)

  // 获取所有与当前字段相关的边
  const relatedEdges: GraphEdge[] = []
  Object.values(graphData.edges).forEach((edge) => {
    if (edge.sourceId === fieldId || edge.targetId === fieldId) {
      relatedEdges.push(edge)
    }
  })

  if (mode === 'self-with-edges' || mode === 'full' || mode === 'full-with-dataflow') {
    // 根据模式决定添加哪些边
    if (mode === 'full-with-dataflow') {
      // 只添加数据流类型的边
      relatedEdges.forEach((edge) => {
        if (edge.edgeType === 'field-to-field' || edge.edgeType === 'field-to-type') {
          edgeIds.add(edge.id)
        }
      })
    } else {
      // 添加所有相关边
      relatedEdges.forEach((edge) => edgeIds.add(edge.id))
    }
  }

  if (mode === 'full' || mode === 'full-with-dataflow') {
    // 添加关联节点
    relatedEdges.forEach((edge) => {
      // 对于 full-with-dataflow 模式，只处理数据流边
      if (
        mode === 'full-with-dataflow' &&
        edge.edgeType !== 'field-to-field' &&
        edge.edgeType !== 'field-to-type'
      ) {
        return
      }

      // 获取源节点根类型
      if (edge.sourceId !== fieldId) {
        const sourceNodeId = getNodeRootTypeId(edge.sourceId)
        if (sourceNodeId && sourceNodeId !== parentTypeId) {
          nodeIds.add(sourceNodeId)
        }
      }
      // 获取目标节点根类型
      if (edge.targetId !== fieldId) {
        const targetNodeId = getNodeRootTypeId(edge.targetId)
        if (targetNodeId && targetNodeId !== parentTypeId) {
          nodeIds.add(targetNodeId)
        }
      }
    })
  }

  // 应用高亮
  graphStore.highlightNodes(Array.from(nodeIds))
  graphStore.highlightEdges(Array.from(edgeIds))
}

/**
 * 高亮边
 */
const highlightEdge = (edgeId: string) => {
  const graphData = graphStore.graphData
  if (!graphData) return

  const edge = graphData.edges[edgeId]

  if (!edge) return

  const nodeIds: Set<string> = new Set()
  const edgeIds: Set<string> = new Set()

  // 添加边
  edgeIds.add(edgeId)

  // 获取源节点和目标节点的根类型
  const sourceNodeId = getNodeRootTypeId(edge.sourceId)
  const targetNodeId = getNodeRootTypeId(edge.targetId)

  // 添加源节点和目标节点
  if (sourceNodeId) nodeIds.add(sourceNodeId)
  if (targetNodeId) nodeIds.add(targetNodeId)

  // 应用高亮
  graphStore.highlightNodes(Array.from(nodeIds))
  graphStore.highlightEdges(Array.from(edgeIds))
}

/**
 * 跳转到类型
 */
const jumpToType = (typeId: string) => {
  const type = graphStore.graphData?.types[typeId]
  if (type) {
    graphStore.selectNode(type)
    graphStore.highlightNodeEdges(typeId)
  }
}

/**
 * 跳转到字段
 */
const jumpToField = (fieldId: string) => {
  const field = graphStore.graphData?.fields[fieldId]
  if (field) {
    graphStore.selectField(field)
    graphStore.highlightFieldEdges(fieldId)
  }
}

/**
 * 跳转到节点（支持字段或类型）
 */
const jumpToNode = (nodeId: string) => {
  const type = graphStore.graphData?.types[nodeId]
  if (type) {
    graphStore.selectNode(type)
    graphStore.highlightNodeEdges(nodeId)
    return
  }

  const field = graphStore.graphData?.fields[nodeId]
  if (field) {
    graphStore.selectField(field)
    graphStore.highlightFieldEdges(nodeId)
  }
}

/**
 * 跳转到位置
 */
const jumpToLocation = (location: any) => {
  console.log('Jump to location:', location)
}

// 监听选中项变化，触发高亮按钮动画
watch([selectedNode, selectedField, selectedEdge], () => {
  if (selectedNode.value || selectedField.value || selectedEdge.value) {
    triggerHighlightAnimation()
  }
})
</script>

<style scoped lang="scss">
.detail-panel {
  height: 100%;
  overflow: auto;
  padding: 16px;
  background: var(--theme-bg-panel, rgba(255, 255, 255, 0.85));
  color: var(--theme-text-primary, #333);

  // 空状态
  .empty-state {
    height: 100%;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    text-align: center;
    padding: 32px 20px;

    .empty-icon-wrapper {
      width: 80px;
      height: 80px;
      background: var(--theme-bg-secondary, #f5f5f5);
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      margin-bottom: 20px;

      .empty-icon {
        font-size: 40px;
        color: var(--theme-text-tertiary, #bfbfbf);
      }
    }

    .empty-text {
      color: var(--theme-text-tertiary, #999);
      margin-bottom: 16px;
      font-size: 14px;
    }
  }

  // 详情头部
  .detail-header {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    margin-bottom: 20px;
    padding-bottom: 12px;
    border-bottom: 1px solid var(--theme-border-light, #f0f0f0);

    .header-left {
      display: flex;
      align-items: flex-start;
      gap: 12px;
      flex: 1;

      .type-icon,
      .field-icon-large,
      .edge-icon {
        width: 48px;
        height: 48px;
        border-radius: 12px;
        display: flex;
        align-items: center;
        justify-content: center;
        font-size: 24px;

        &.struct {
          background: var(--theme-icon-struct-bg);
          color: var(--theme-icon-struct-color);
        }

        &.decorated {
          background: var(--theme-icon-decorated-bg);
          color: var(--theme-icon-decorated-color);
        }

        &.decorated-reference {
          background: var(--theme-icon-edge-decorated-reference-bg);
          color: var(--theme-icon-edge-decorated-reference);
        }

        &.field-reference {
          background: var(--theme-icon-edge-field-reference-bg);
          color: var(--theme-icon-edge-field-reference);
        }

        &.field-to-field,
        &.field-to-type {
          background: var(--theme-detail-dataflow-edge-bg);
          color: var(--theme-detail-dataflow-edge-color);
        }
      }

      .field-icon-large {
        background: var(--theme-icon-field-bg);
        color: var(--theme-icon-field-color);
      }

      .edge-icon {
        background: var(--theme-bg-tertiary, #f0f0f0);
        color: var(--theme-text-tertiary, #666);
      }

      .header-info {
        flex: 1;

        .detail-title {
          margin: 0 0 6px 0;
          font-size: 18px;
          font-weight: 600;
          color: var(--theme-text-primary, #1f1f1f);
          word-break: break-all;
        }

        .header-tags {
          display: flex;
          flex-wrap: wrap;
          gap: 6px;
        }
      }
    }

    .header-actions {
      flex-shrink: 0;

      .highlight-btn {
        transition: all 0.2s ease;
        animation: highlightBtnPopIn 0.6s ease-out forwards;
        color: var(--theme-text-secondary, #666);

        &:hover {
          background: var(--theme-bg-secondary-hover, #f0f0f0);
          color: var(--theme-detail-highlight-btn-hover-color);
        }
      }
    }
  }

  // 信息卡片
  .info-card {
    background: var(--theme-bg-secondary, #fafafa);
    border-radius: 12px;
    padding: 12px 16px;
    margin-bottom: 16px;

    .info-row {
      display: flex;
      align-items: center;
      margin-bottom: 10px;

      &:last-child {
        margin-bottom: 0;
      }

      .info-label {
        width: 70px;
        flex-shrink: 0;
        font-size: 13px;
        color: var(--theme-text-tertiary, #8c8c8c);
      }

      .info-value {
        flex: 1;
        font-size: 13px;
        color: var(--theme-text-primary, #262626);
        word-break: break-all;

        &.location {
          .location-link {
            color: var(--theme-detail-link-color);
            cursor: pointer;
            display: inline-flex;
            align-items: center;
            gap: 4px;

            &:hover {
              color: var(--theme-highlight);
            }
          }
        }

        .mono-text {
          font-family: monospace;
          font-size: 12px;
          color: var(--theme-text-primary, #262626);
        }

        .link-button {
          padding: 0;
          height: auto;
          font-size: 13px;
          color: var(--theme-detail-link-color);
        }
      }

      &.description {
        .info-value {
          color: var(--theme-text-secondary, #595959);
          line-height: 1.5;
        }
      }
    }
  }

  // 统计卡片网格
  .stats-grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 12px;
    margin-bottom: 20px;

    .stat-card-compact {
      background: var(--theme-bg-secondary, #fafafa);
      border-radius: 12px;
      padding: 12px;
      display: flex;
      align-items: center;
      gap: 12px;
      transition: all 0.2s;
      cursor: pointer;

      &:hover {
        background: var(--theme-bg-secondary-hover, #f0f0f0);
        transform: translateY(-2px);
      }

      .stat-icon {
        width: 40px;
        height: 40px;
        border-radius: 10px;
        display: flex;
        align-items: center;
        justify-content: center;
        font-size: 20px;

        &.outbound {
          background: var(--theme-detail-outbound-bg);
          color: var(--theme-detail-outbound-color);
        }

        &.inbound {
          background: var(--theme-detail-inbound-bg);
          color: var(--theme-detail-inbound-color);
        }
      }

      .stat-content {
        flex: 1;

        .stat-value {
          font-size: 24px;
          font-weight: 600;
          color: var(--theme-text-primary, #262626);
          line-height: 1.2;
        }

        .stat-label {
          font-size: 12px;
          color: var(--theme-text-tertiary, #8c8c8c);
        }
      }
    }
  }

  // 通用区块
  .section {
    margin-bottom: 20px;

    .section-header {
      display: flex;
      align-items: center;
      gap: 8px;
      margin-bottom: 12px;

      .section-icon {
        font-size: 16px;
        color: var(--theme-detail-section-icon-color);
      }

      .section-title {
        margin: 0;
        font-size: 14px;
        font-weight: 500;
        color: var(--theme-text-primary, #262626);
      }

      .section-count {
        margin-left: auto;
        font-size: 12px;
        color: var(--theme-text-tertiary, #999);
        background: var(--theme-bg-secondary, #f5f5f5);
        padding: 2px 8px;
        border-radius: 12px;
      }
    }
  }

  // 字段列表
  .field-list {
    background: var(--theme-bg-secondary, #fafafa);
    border-radius: 12px;
    overflow: hidden;

    .field-item {
      display: flex;
      align-items: center;
      padding: 10px 12px;
      border-bottom: 1px solid var(--theme-border-light, #f0f0f0);
      cursor: pointer;
      transition: background 0.2s;

      &:last-child {
        border-bottom: none;
      }

      &:hover {
        background: var(--theme-bg-secondary-hover, #f5f5f5);
      }

      .field-icon {
        width: 28px;
        height: 28px;
        background: var(--theme-icon-field-bg);
        border-radius: 8px;
        display: flex;
        align-items: center;
        justify-content: center;
        color: var(--theme-icon-field-color);
        margin-right: 12px;
      }

      .field-info {
        flex: 1;

        .field-name {
          font-size: 13px;
          font-weight: 500;
          color: var(--theme-text-primary, #262626);
          margin-bottom: 2px;
        }

        .field-type {
          font-size: 11px;

          :deep(.ant-btn-link) {
            padding: 0;
            height: auto;
            font-size: 11px;
            color: var(--theme-detail-link-color);
          }
        }
      }
    }
  }

  // 规则列表
  .rule-list {
    background: var(--theme-bg-secondary, #fafafa);
    border-radius: 12px;
    overflow: hidden;

    .rule-item {
      display: flex;
      align-items: flex-start;
      padding: 10px 12px;
      border-bottom: 1px solid var(--theme-border-light, #f0f0f0);
      cursor: pointer;
      transition: background 0.2s;

      &:last-child {
        border-bottom: none;
      }

      &:hover {
        background: var(--theme-bg-secondary-hover, #f5f5f5);
      }

      .rule-icon {
        width: 28px;
        height: 28px;
        border-radius: 8px;
        display: flex;
        align-items: center;
        justify-content: center;
        background: var(--theme-icon-rule-bg);
        color: var(--theme-icon-rule-color);
        margin-right: 12px;
        flex-shrink: 0;
      }

      .rule-info {
        flex: 1;

        .rule-name {
          font-size: 13px;
          font-weight: 500;
          color: var(--theme-text-primary, #262626);
          margin-bottom: 4px;
        }

        .rule-target-type {
          font-size: 11px;
          margin-bottom: 6px;
          display: flex;
          align-items: center;
          gap: 4px;

          .target-label {
            color: var(--theme-text-tertiary, #8c8c8c);
          }

          :deep(.ant-btn-link) {
            padding: 0;
            height: auto;
            font-size: 11px;
            color: var(--theme-detail-link-color);
          }
        }

        .rule-stats {
          display: flex;
          gap: 12px;

          .stat-badge {
            font-size: 11px;
            display: inline-flex;
            align-items: center;
            gap: 4px;

            &.observe {
              color: var(--theme-detail-observe-badge-color);
            }

            &.assign {
              color: var(--theme-detail-assign-badge-color);
            }
          }
        }
      }
    }
  }

  // 连接卡片
  .connection-card {
    display: flex;
    flex-wrap: wrap;
    background: var(--theme-bg-secondary, #fafafa);
    border-radius: 12px;
    padding: 16px;
    margin-bottom: 16px;

    .connection-node {
      flex: 1;
      display: flex;
      align-items: center;
      gap: 12px;
      cursor: pointer;
      padding: 8px;
      border-radius: 8px;
      transition: background 0.2s;

      &:hover {
        background: var(--theme-bg-secondary-hover, #f0f0f0);
      }

      .node-icon {
        width: 36px;
        height: 36px;
        border-radius: 10px;
        display: flex;
        align-items: center;
        justify-content: center;
        font-size: 18px;
      }

      .node-info {
        flex: 1;
        min-width: 0;

        .node-label {
          font-size: 11px;
          color: var(--theme-text-tertiary, #8c8c8c);
          margin-bottom: 2px;
        }

        .node-link {
          padding: 0;
          height: auto;
          font-size: 13px;
          font-weight: 500;
          display: block;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
          color: var(--theme-detail-link-color);
        }
      }

      &.source .node-icon {
        background: var(--theme-detail-source-bg);
        color: var(--theme-detail-source-color);
      }

      &.target .node-icon {
        background: var(--theme-detail-target-bg);
        color: var(--theme-detail-target-color);
      }
    }
  }

  // 元符号
  .meta-tags {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;

    .meta-tag {
      margin: 0;
    }
  }
}

@keyframes highlightBtnPopIn {
  0% {
    transform: scale(4);
    opacity: 0;
  }
  40% {
    transform: scale(1.1);
    opacity: 1;
  }
  70% {
    transform: scale(0.96);
    opacity: 1;
  }
  100% {
    transform: scale(1);
    opacity: 1;
  }
}
</style>
