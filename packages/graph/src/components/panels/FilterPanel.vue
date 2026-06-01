<template>
  <div class="filter-panel">
    <!-- 类型过滤 -->
    <div class="section">
      <div class="section-header">
        <h4>{{ t('filter.typeFilter') }}</h4>
        <a-tooltip :title="t('filter.visibleTotal')" overlay-class-name="tooltip-pointer-none">
          <span class="filter-stats">{{ visibleTypeCount }}/{{ totalTypeCount }}</span>
        </a-tooltip>
      </div>

      <div class="filter-list">
        <div class="filter-item" @click="toggleKind('struct')">
          <div
            class="filter-icon"
            :class="{ active: typeKinds.includes('struct'), 'icon-struct': true }"
          >
            <AppstoreOutlined />
          </div>
          <div class="filter-info">
            <span class="filter-name">{{ t('filter.struct') }}</span>
            <span class="filter-count">{{ structCount }}</span>
          </div>
          <CheckOutlined v-if="typeKinds.includes('struct')" class="filter-check" />
        </div>

        <div class="filter-item" @click="toggleKind('decorated')">
          <div
            class="filter-icon"
            :class="{ active: typeKinds.includes('decorated'), 'icon-decorated': true }"
          >
            <TagOutlined />
          </div>
          <div class="filter-info">
            <span class="filter-name">{{ t('filter.decorated') }}</span>
            <span class="filter-count">{{ decoratedCount }}</span>
          </div>
          <CheckOutlined v-if="typeKinds.includes('decorated')" class="filter-check" />
        </div>
      </div>

      <div class="filter-divider" />

      <div class="filter-list">
        <div class="filter-item" @click="toggleExported">
          <div class="filter-icon" :class="{ active: showExportedTypes, 'icon-exported': true }">
            <ExportOutlined />
          </div>
          <div class="filter-info">
            <span class="filter-name">{{ t('filter.exported') }}</span>
            <span class="filter-count">{{ exportedCount }}</span>
          </div>
          <CheckOutlined v-if="showExportedTypes" class="filter-check" />
        </div>

        <div class="filter-item" @click="toggleTopLevel">
          <div class="filter-icon" :class="{ active: showTopLevelTypes, 'icon-top-level': true }">
            <StarOutlined />
          </div>
          <div class="filter-info">
            <span class="filter-name">{{ t('filter.topLevel') }}</span>
            <span class="filter-count">{{ topLevelCount }}</span>
          </div>
          <CheckOutlined v-if="showTopLevelTypes" class="filter-check" />
        </div>

        <div class="filter-item" @click="toggleAnonymous">
          <div class="filter-icon" :class="{ active: showAnonymousTypes, 'icon-anonymous': true }">
            <EyeInvisibleOutlined />
          </div>
          <div class="filter-info">
            <span class="filter-name">{{ t('filter.anonymous') }}</span>
            <span class="filter-count">{{ anonymousCount }}</span>
          </div>
          <CheckOutlined v-if="showAnonymousTypes" class="filter-check" />
        </div>
      </div>
    </div>

    <a-divider />

    <!-- 关系过滤 -->
    <div class="section">
      <div class="section-header">
        <h4>{{ t('filter.relationFilter') }}</h4>
        <a-tooltip :title="getEdgeStatsTooltip()" overlay-class-name="tooltip-pointer-none">
          <span class="filter-stats">{{ edgeStatsDisplay }}</span>
        </a-tooltip>
      </div>

      <div class="filter-list">
        <div class="filter-item" @click="toggleEdgeType('decorated-reference')">
          <div
            class="filter-icon"
            :class="{
              active: edgeTypeVisibility['decorated-reference'],
              'icon-decorated-ref': true,
            }"
          >
            <ShareAltOutlined />
          </div>
          <div class="filter-info">
            <span class="filter-name">{{ t('filter.decoratedReference') }}</span>
            <a-tooltip
              :title="getEdgeCountTooltip('decorated-reference')"
              overlay-class-name="tooltip-pointer-none"
            >
              <span class="filter-count">{{ getEdgeCountDisplay('decorated-reference') }}</span>
            </a-tooltip>
          </div>
          <CheckOutlined v-if="edgeTypeVisibility['decorated-reference']" class="filter-check" />
        </div>

        <div class="filter-item" @click="toggleEdgeType('field-reference')">
          <div
            class="filter-icon"
            :class="{ active: edgeTypeVisibility['field-reference'], 'icon-field-ref': true }"
          >
            <LinkOutlined />
          </div>
          <div class="filter-info">
            <span class="filter-name">{{ t('filter.fieldReference') }}</span>
            <a-tooltip
              :title="getEdgeCountTooltip('field-reference')"
              overlay-class-name="tooltip-pointer-none"
            >
              <span class="filter-count">{{ getEdgeCountDisplay('field-reference') }}</span>
            </a-tooltip>
          </div>
          <CheckOutlined v-if="edgeTypeVisibility['field-reference']" class="filter-check" />
        </div>

        <div class="filter-item" @click="toggleEdgeType('field-to-type')">
          <div
            class="filter-icon"
            :class="{
              active: edgeTypeVisibility['field-to-type'],
              'icon-dataflow-field-to-type': true,
            }"
          >
            <ArrowRightOutlined />
          </div>
          <div class="filter-info">
            <span class="filter-name">{{ t('filter.dataFlowToType') }}</span>
            <a-tooltip
              :title="getEdgeCountTooltip('field-to-type')"
              overlay-class-name="tooltip-pointer-none"
            >
              <span class="filter-count">{{ getEdgeCountDisplay('field-to-type') }}</span>
            </a-tooltip>
          </div>
          <CheckOutlined v-if="edgeTypeVisibility['field-to-type']" class="filter-check" />
        </div>

        <div class="filter-item" @click="toggleEdgeType('field-to-field')">
          <div
            class="filter-icon"
            :class="{
              active: edgeTypeVisibility['field-to-field'],
              'icon-dataflow-field-to-field': true,
            }"
          >
            <ArrowRightOutlined />
          </div>
          <div class="filter-info">
            <span class="filter-name">{{ t('filter.dataFlowToField') }}</span>
            <a-tooltip
              :title="getEdgeCountTooltip('field-to-field')"
              overlay-class-name="tooltip-pointer-none"
            >
              <span class="filter-count">{{ getEdgeCountDisplay('field-to-field') }}</span>
            </a-tooltip>
          </div>
          <CheckOutlined v-if="edgeTypeVisibility['field-to-field']" class="filter-check" />
        </div>
      </div>

      <div class="filter-divider" />

      <!-- 叶子边控制组 -->
      <div class="filter-list">
        <div class="filter-item" @click="toggleShowLeafEdges">
          <div class="filter-icon" :class="{ active: showLeafEdges, 'icon-leaf': true }">
            <ScissorOutlined />
          </div>
          <div class="filter-info">
            <div class="filter-name-wrapper">
              <span class="filter-name">{{ t('filter.leafEdges') }}</span>
              <span class="filter-desc">{{ t('filter.leafDesc') }}</span>
            </div>
            <span class="filter-count">{{ leafEdgeCount }}</span>
          </div>
          <CheckOutlined v-if="showLeafEdges" class="filter-check" />
        </div>

        <div class="filter-item" @click="toggleHideNonLeafEdges">
          <div class="filter-icon" :class="{ active: hideNonLeafEdges, 'icon-non-leaf': true }">
            <ScissorOutlined />
          </div>
          <div class="filter-info">
            <div class="filter-name-wrapper">
              <span class="filter-name">{{ t('filter.hideNonLeafEdges') }}</span>
              <span class="filter-desc">{{ t('filter.nonLeafDesc') }}</span>
            </div>
            <span class="filter-count">{{ nonLeafEdgeCount }}</span>
          </div>
          <CheckOutlined v-if="hideNonLeafEdges" class="filter-check" />
        </div>
      </div>
    </div>

    <a-divider />

    <!-- 重置过滤 -->
    <div class="reset-section">
      <a-badge :count="activeFilterCount" :overflow-count="99">
        <a-button shape="round" danger @click="resetAllFilters">
          <template #icon><ReloadOutlined /></template>
          {{ t('filter.resetFilters') }}
        </a-button>
      </a-badge>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  ReloadOutlined,
  AppstoreOutlined,
  TagOutlined,
  ExportOutlined,
  StarOutlined,
  EyeInvisibleOutlined,
  ShareAltOutlined,
  LinkOutlined,
  ArrowRightOutlined,
  CheckOutlined,
  ScissorOutlined,
} from '@ant-design/icons-vue'
import { useGraphStore } from '@/stores/graph'
import type { EdgeType } from '@/graph'

const { t } = useI18n()
const graphStore = useGraphStore()

// 类型过滤状态
const typeKinds = computed(() => graphStore.filters.typeKinds)
const showExportedTypes = computed(() => graphStore.filters.showExportedTypes)
const showTopLevelTypes = computed(() => graphStore.filters.showTopLevelTypes)
const showAnonymousTypes = computed(() => graphStore.filters.showAnonymousTypes)

// 边类型过滤状态
const edgeTypeVisibility = computed(() => graphStore.filters.edgeTypeVisibility)

// 叶子边控制状态
const showLeafEdges = computed(() => graphStore.filters.showLeafEdges)
const hideNonLeafEdges = computed(() => graphStore.filters.hideNonLeafEdges)

// 统计数量
const totalTypeCount = computed(() => graphStore.typeStats.total)
const visibleTypeCount = computed(() => {
  const visibleTypes = graphStore.allTypes.filter((t) => {
    if (!typeKinds.value.includes(t.kind)) return false
    if (!showExportedTypes.value && t.isExported) return false
    if (!showTopLevelTypes.value && t.isTopLevel) return false
    if (!showAnonymousTypes.value && t.isAnonymous) return false
    return true
  })
  return visibleTypes.length
})

const structCount = computed(() => graphStore.typeStats.struct)
const decoratedCount = computed(() => graphStore.typeStats.decorated)
const exportedCount = computed(() => graphStore.typeStats.exported)
const topLevelCount = computed(() => graphStore.typeStats.topLevel)
const anonymousCount = computed(() => graphStore.typeStats.anonymous)

// 叶子边统计
const leafEdgeCount = computed(() => graphStore.leafEdgeCount)
const nonLeafEdgeCount = computed(() => graphStore.nonLeafEdgeCount)

const activeFilterCount = computed(() => graphStore.activeFilterCount)

/**
 * 检查边是否可绘制
 */
const isEdgeDrawable = (edge: any, graphData: any): boolean => {
  const sourceExists = graphData.types[edge.sourceId] || graphData.fields[edge.sourceId]
  const targetExists = graphData.types[edge.targetId] || graphData.fields[edge.targetId]
  return !!(sourceExists && targetExists)
}

/**
 * 获取边类型的显示文本
 */
const getEdgeCountDisplay = (edgeType: EdgeType): string => {
  const graphData = graphStore.graphData
  if (!graphData) return '0'

  const edges = Object.values(graphData.edges).filter((e) => e.edgeType === edgeType)
  const total = edges.length
  const drawable = edges.filter((e) => isEdgeDrawable(e, graphData)).length

  if (drawable === total) return `${drawable}`
  return `${drawable}/${total}`
}

/**
 * 获取边数量 tooltip
 */
const getEdgeCountTooltip = (edgeType: EdgeType): string => {
  const graphData = graphStore.graphData
  if (!graphData) return ''

  const edges = Object.values(graphData.edges).filter((e) => e.edgeType === edgeType)
  const total = edges.length
  const drawable = edges.filter((e) => isEdgeDrawable(e, graphData)).length

  if (drawable !== total) {
    return t('filter.drawableTotal')
  }
  return ''
}

/**
 * 获取边统计 tooltip
 */
const getEdgeStatsTooltip = (): string => {
  const graphData = graphStore.graphData
  if (!graphData) return t('filter.visibleTotal')

  const total = totalEdgeCount.value
  const drawable = drawableEdgeCount.value

  if (drawable !== total) {
    return t('filter.visibleDrawableTotal')
  }
  return t('filter.visibleTotal')
}

// 总边数
const totalEdgeCount = computed(() => graphStore.allEdges.length)

// 可绘制边数
const drawableEdgeCount = computed(() => {
  const graphData = graphStore.graphData
  if (!graphData) return 0
  return graphStore.allEdges.filter((e) => isEdgeDrawable(e, graphData)).length
})

// 可见边数
const visibleEdgeCount = computed(() => {
  const graphData = graphStore.graphData
  if (!graphData) return 0

  const visibleEdges = graphStore.allEdges.filter((edge) => {
    // 边类型过滤
    if (!edgeTypeVisibility.value[edge.edgeType]) return false
    if (!isEdgeDrawable(edge, graphData)) return false

    // 叶子边/非叶子边过滤（仅对数据流边生效）
    const isDataFlowEdge = edge.edgeType === 'field-to-field' || edge.edgeType === 'field-to-type'
    if (isDataFlowEdge) {
      const isLeaf = edge.tags.has('leaf')
      if (isLeaf) {
        if (!showLeafEdges.value) return false
      } else {
        if (hideNonLeafEdges.value) return false
      }
    }

    return true
  })
  return visibleEdges.length
})

// 边统计显示
const edgeStatsDisplay = computed(() => {
  const visible = visibleEdgeCount.value
  const drawable = drawableEdgeCount.value
  const total = totalEdgeCount.value

  if (drawable !== total) return `${visible}/${drawable}/${total}`
  return `${visible}/${total}`
})

// 类型过滤操作
const toggleKind = (kind: 'struct' | 'decorated') => {
  const current = [...typeKinds.value]
  if (current.includes(kind)) {
    graphStore.setTypeKinds(current.filter((k) => k !== kind))
  } else {
    graphStore.setTypeKinds([...current, kind])
  }
}

const toggleExported = () => {
  graphStore.setShowExportedTypes(!showExportedTypes.value)
}

const toggleTopLevel = () => {
  graphStore.setShowTopLevelTypes(!showTopLevelTypes.value)
}

const toggleAnonymous = () => {
  graphStore.setShowAnonymousTypes(!showAnonymousTypes.value)
}

// 边类型过滤操作
const toggleEdgeType = (type: EdgeType) => {
  graphStore.setEdgeTypeVisibility(type, !edgeTypeVisibility.value[type])
}

// 叶子边控制操作
const toggleShowLeafEdges = () => {
  graphStore.setShowLeafEdges(!showLeafEdges.value)
}

const toggleHideNonLeafEdges = () => {
  graphStore.setHideNonLeafEdges(!hideNonLeafEdges.value)
}

// 重置所有过滤
const resetAllFilters = () => {
  graphStore.resetFilters()
}
</script>

<style scoped lang="scss">
// 全局样式：让指定 tooltip 鼠标穿透
:global(.tooltip-pointer-none) {
  pointer-events: none !important;

  .ant-tooltip-inner {
    pointer-events: none !important;
  }
}

.filter-panel {
  height: 100%;
  overflow: auto;
  padding: 12px;
  background: var(--theme-bg-panel, rgba(255, 255, 255, 0.85));
  color: var(--theme-text-primary, #333);

  .section {
    margin-bottom: 16px;

    .section-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 12px;

      h4 {
        margin: 0;
        font-size: 14px;
        font-weight: 500;
        color: var(--theme-text-primary, #333);
      }

      .filter-stats {
        font-size: 12px;
        color: var(--theme-text-tertiary, #999);
        background: var(--theme-bg-secondary, #f5f5f5);
        padding: 2px 8px;
        border-radius: 12px;
        font-family: monospace;
        cursor: help;
      }
    }
  }

  .filter-list {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .filter-item {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 8px 12px;
    background: var(--theme-bg-secondary, #fafafa);
    border-radius: 8px;
    cursor: pointer;
    transition: all 0.2s;

    &:hover {
      background: var(--theme-bg-secondary-hover, #f0f0f0);
    }

    .filter-icon {
      width: 32px;
      height: 32px;
      border-radius: 8px;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 16px;
      background: var(--theme-bg-tertiary, #f0f0f0);
      color: var(--theme-text-tertiary, #bfbfbf);
      transition: all 0.2s;

      &.active {
        background: var(--theme-filter-item-active-bg, #e6f7ff);
        color: var(--theme-filter-item-active-color, #1890ff);
      }

      &.icon-struct.active {
        background: var(--theme-icon-struct-bg, #e6f7ff);
        color: var(--theme-icon-struct-color, #1890ff);
      }

      &.icon-decorated.active {
        background: var(--theme-icon-decorated-bg, #f9f0ff);
        color: var(--theme-icon-decorated-color, #722ed1);
      }

      &.icon-exported.active {
        background: var(--theme-icon-exported-bg, #f6ffed);
        color: var(--theme-icon-exported-color, #52c41a);
      }

      &.icon-top-level.active {
        background: var(--theme-icon-top-level-bg, #fff7e6);
        color: var(--theme-icon-top-level-color, #fa8c16);
      }

      &.icon-anonymous.active {
        background: var(--theme-icon-anonymous-bg, #f5f5f5);
        color: var(--theme-icon-anonymous-color, #8c8c8c);
      }

      &.icon-decorated-ref.active {
        background: var(--theme-icon-edge-decorated-reference-bg);
        color: var(--theme-icon-edge-decorated-reference);
      }

      &.icon-field-ref.active {
        background: var(--theme-icon-edge-field-reference-bg);
        color: var(--theme-icon-edge-field-reference);
      }

      &.icon-dataflow-field-to-type.active {
        background: var(--theme-icon-edge-field-to-type-bg);
        color: var(--theme-icon-edge-field-to-type);
      }

      &.icon-dataflow-field-to-field.active {
        background: var(--theme-icon-edge-field-to-field-bg);
        color: var(--theme-icon-edge-field-to-field);
      }

      &.icon-leaf.active {
        background: var(--theme-icon-leaf-bg, #f6ffed);
        color: var(--theme-icon-leaf-color, #52c41a);
      }

      &.icon-non-leaf.active {
        background: var(--theme-icon-non-leaf-bg, #fff7e6);
        color: var(--theme-icon-non-leaf-color, #fa8c16);
      }
    }

    .filter-info {
      flex: 1;
      display: flex;
      justify-content: space-between;
      align-items: center;

      .filter-name-wrapper {
        display: flex;
        flex-direction: column;
        gap: 2px;

        .filter-name {
          font-size: 13px;
          color: var(--theme-text-primary, #333);
        }

        .filter-desc {
          font-size: 10px;
          color: var(--theme-text-tertiary, #999);
        }
      }

      .filter-name {
        font-size: 13px;
        color: var(--theme-text-primary, #333);
      }

      .filter-count {
        font-size: 12px;
        font-weight: 500;
        color: var(--theme-text-tertiary, #999);
        background: var(--theme-bg-tertiary, #fff);
        padding: 2px 8px;
        border-radius: 12px;
        font-family: monospace;
      }
    }

    .filter-check {
      font-size: 14px;
      color: var(--theme-highlight, #1890ff);
    }
  }

  .filter-divider {
    height: 1px;
    background: var(--theme-border-light, #f0f0f0);
    margin: 12px 0;
  }

  // 重置过滤区域
  .reset-section {
    display: flex;
    justify-content: center;

    :deep(.ant-badge-count) {
      box-shadow: none;
      font-size: 11px;
      font-weight: 500;
      min-width: 18px;
      height: 18px;
      line-height: 18px;
      padding: 0 5px;
    }
  }
}
</style>
