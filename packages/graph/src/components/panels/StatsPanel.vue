<template>
  <div class="stats-panel">
    <!-- 1. 概览卡片 -->
    <div class="stats-section">
      <div class="section-header">
        <DashboardOutlined class="section-icon" />
        <h4>{{ t('stats.overview') }}</h4>
      </div>

      <div class="stats-grid overview">
        <div class="stat-card">
          <div class="stat-icon types">
            <AppstoreOutlined />
          </div>
          <div class="stat-content">
            <div class="stat-value">{{ typeStats.total }}</div>
            <div class="stat-label">{{ t('stats.totalTypes') }}</div>
          </div>
        </div>

        <div class="stat-card">
          <div class="stat-icon fields">
            <FieldStringOutlined />
          </div>
          <div class="stat-content">
            <div class="stat-value">{{ fieldStats.total }}</div>
            <div class="stat-label">{{ t('stats.totalFields') }}</div>
          </div>
        </div>

        <div class="stat-card">
          <div class="stat-icon edges">
            <ShareAltOutlined />
          </div>
          <div class="stat-content">
            <div class="stat-value">{{ totalEdgeCount }}</div>
            <div class="stat-label">{{ t('stats.totalEdges') }}</div>
          </div>
        </div>

        <div class="stat-card">
          <div class="stat-icon rules">
            <ExperimentOutlined />
          </div>
          <div class="stat-content">
            <div class="stat-value">{{ ruleStats.total }}</div>
            <div class="stat-label">{{ t('stats.totalRules') }}</div>
          </div>
        </div>
      </div>
    </div>

    <!-- 2. 类型统计 -->
    <div class="stats-section">
      <div class="section-header">
        <PieChartOutlined class="section-icon" />
        <h4>{{ t('stats.typeStats') }}</h4>
      </div>

      <!-- 类型分布数值 -->
      <div class="stats-grid two-col">
        <div class="stat-card compact">
          <div class="stat-icon struct">
            <AppstoreOutlined />
          </div>
          <div class="stat-content">
            <div class="stat-value">{{ typeStats.struct }}</div>
            <div class="stat-label">{{ t('stats.struct') }}</div>
            <div class="stat-percent">{{ structPercent }}%</div>
          </div>
        </div>

        <div class="stat-card compact">
          <div class="stat-icon decorated">
            <TagOutlined />
          </div>
          <div class="stat-content">
            <div class="stat-value">{{ typeStats.decorated }}</div>
            <div class="stat-label">{{ t('stats.decorated') }}</div>
            <div class="stat-percent">{{ decoratedPercent }}%</div>
          </div>
        </div>
      </div>

      <!-- 类型比例进度条 -->
      <div class="type-progress">
        <div class="progress-bar">
          <div
            class="progress-struct"
            :style="{ width: structPercent + '%' }"
            :title="`${t('stats.struct')}: ${typeStats.struct}`"
          ></div>
          <div
            class="progress-decorated"
            :style="{ width: decoratedPercent + '%' }"
            :title="`${t('stats.decorated')}: ${typeStats.decorated}`"
          ></div>
        </div>
      </div>

      <!-- 类型属性 -->
      <div class="stats-grid two-col" style="margin-top: 12px">
        <div class="stat-card compact">
          <div class="stat-icon exported">
            <ExportOutlined />
          </div>
          <div class="stat-content">
            <div class="stat-value">{{ typeStats.exported }}</div>
            <div class="stat-label">{{ t('stats.exported') }}</div>
          </div>
        </div>

        <div class="stat-card compact">
          <div class="stat-icon top-level">
            <StarOutlined />
          </div>
          <div class="stat-content">
            <div class="stat-value">{{ typeStats.topLevel }}</div>
            <div class="stat-label">{{ t('stats.topLevel') }}</div>
          </div>
        </div>

        <div class="stat-card compact">
          <div class="stat-icon anonymous">
            <EyeInvisibleOutlined />
          </div>
          <div class="stat-content">
            <div class="stat-value">{{ typeStats.anonymous }}</div>
            <div class="stat-label">{{ t('stats.anonymous') }}</div>
          </div>
        </div>
      </div>
    </div>

    <!-- 3. 关系统计 -->
    <div class="stats-section">
      <div class="section-header">
        <ShareAltOutlined class="section-icon" />
        <h4>{{ t('stats.relationStats') }}</h4>
      </div>

      <!-- 各类关系统计卡片 -->
      <div class="relation-stats">
        <div class="relation-card" v-for="edge in edgeStats" :key="edge.type">
          <div class="relation-icon" :class="`edge-type-${edge.type}`">
            <component :is="edge.icon" />
          </div>
          <div class="relation-info">
            <div class="relation-name">{{ edge.name }}</div>
          </div>
          <div class="relation-numbers">
            <div class="relation-count">{{ edge.count }}</div>
            <div class="relation-percent">{{ edge.percent }}%</div>
          </div>
        </div>
      </div>

      <!-- 数据流边统计（叶子边 + 非叶子边） -->
      <div class="relation-stats leaf-section">
        <!-- 叶子边 -->
        <div class="relation-card leaf-card">
          <div class="relation-icon leaf-icon">
            <ScissorOutlined />
          </div>
          <div class="relation-info">
            <div class="relation-name">{{ t('stats.leafEdges') }}</div>
            <div class="relation-desc">{{ t('filter.leafDesc') }}</div>
          </div>
          <div class="relation-numbers">
            <div class="relation-count">{{ leafEdgeCount }}</div>
            <div class="relation-percent">
              {{ totalEdgeCount > 0 ? Math.round((leafEdgeCount / totalEdgeCount) * 100) : 0 }}%
            </div>
          </div>
        </div>

        <!-- 非叶子边 -->
        <div class="relation-card non-leaf-card">
          <div class="relation-icon non-leaf-icon">
            <ScissorOutlined />
          </div>
          <div class="relation-info">
            <div class="relation-name">{{ t('stats.nonLeafEdges') }}</div>
            <div class="relation-desc">{{ t('filter.nonLeafDesc') }}</div>
          </div>
          <div class="relation-numbers">
            <div class="relation-count">{{ nonLeafEdgeCount }}</div>
            <div class="relation-percent">
              {{ totalEdgeCount > 0 ? Math.round((nonLeafEdgeCount / totalEdgeCount) * 100) : 0 }}%
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- 4. 规则统计 -->
    <div class="stats-section">
      <div class="section-header">
        <ExperimentOutlined class="section-icon" />
        <h4>{{ t('stats.ruleStats') }}</h4>
      </div>

      <!-- 规则字段总数 -->
      <div class="stats-grid two-col">
        <div class="stat-card compact">
          <div class="stat-icon rule-observe">
            <EyeOutlined />
          </div>
          <div class="stat-content">
            <div class="stat-value">{{ ruleStats.totalObservedFields }}</div>
            <div class="stat-label">{{ t('stats.observedFields') }}</div>
          </div>
        </div>

        <div class="stat-card compact">
          <div class="stat-icon rule-assign">
            <EditOutlined />
          </div>
          <div class="stat-content">
            <div class="stat-value">{{ ruleStats.totalAssignedFields }}</div>
            <div class="stat-label">{{ t('stats.assignedFields') }}</div>
          </div>
        </div>
      </div>

      <!-- 平均值统计（数值在上，标签在下） -->
      <div class="rule-avg-stats">
        <div class="avg-item">
          <div class="avg-value">{{ ruleStats.avgObservedPerRule.toFixed(1) }}</div>
          <div class="avg-label">{{ t('stats.avgObservedPerRule') }}</div>
        </div>
        <div class="avg-item">
          <div class="avg-value">{{ ruleStats.avgAssignedPerRule.toFixed(1) }}</div>
          <div class="avg-label">{{ t('stats.avgAssignedPerRule') }}</div>
        </div>
      </div>
    </div>

    <!-- 5. 字段统计 -->
    <div class="stats-section">
      <div class="section-header">
        <FieldStringOutlined class="section-icon" />
        <h4>{{ t('stats.fieldStats') }}</h4>
      </div>

      <div class="field-stats">
        <div class="field-card compact">
          <div class="field-icon avg">
            <FieldStringOutlined />
          </div>
          <div class="field-content">
            <div class="field-value">{{ fieldStats.avgPerType.toFixed(1) }}</div>
            <div class="field-label">{{ t('stats.avgFieldsPerType') }}</div>
          </div>
        </div>

        <div class="field-card compact">
          <div class="field-icon max">
            <AppstoreOutlined />
          </div>
          <div class="field-content">
            <div class="field-value">{{ fieldStats.maxInType.count }}</div>
            <div class="field-label">{{ t('stats.maxFields') }}</div>
            <div class="field-sub" v-if="fieldStats.maxInType.typeName">
              {{ t('stats.fromType') }} {{ fieldStats.maxInType.typeName }}
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  DashboardOutlined,
  PieChartOutlined,
  AppstoreOutlined,
  FieldStringOutlined,
  ShareAltOutlined,
  ExperimentOutlined,
  TagOutlined,
  ExportOutlined,
  StarOutlined,
  EyeInvisibleOutlined,
  EyeOutlined,
  EditOutlined,
  ScissorOutlined,
  LinkOutlined,
  ArrowRightOutlined,
} from '@ant-design/icons-vue'
import { useGraphStore } from '@/stores/graph'
import type { EdgeType } from '@/graph'

const { t } = useI18n()
const graphStore = useGraphStore()

// ==================== 概览统计 ====================
const typeStats = computed(() => graphStore.typeStats)
const fieldStats = computed(() => graphStore.fieldStats)
const totalEdgeCount = computed(() => graphStore.allEdges.length)
const ruleStats = computed(() => graphStore.ruleStats)

// ==================== 类型统计 ====================
const structPercent = computed(() => {
  if (typeStats.value.total === 0) return 0
  return Math.round((typeStats.value.struct / typeStats.value.total) * 100)
})

const decoratedPercent = computed(() => {
  if (typeStats.value.total === 0) return 0
  return Math.round((typeStats.value.decorated / typeStats.value.total) * 100)
})

// ==================== 关系统计 ====================
// 边类型显示顺序（与过滤面板保持一致）
const edgeOrder: EdgeType[] = [
  'decorated-reference',
  'field-reference',
  'field-to-type',
  'field-to-field',
]

// 边类型配置（名称、描述、图标）
const edgeConfig: Record<EdgeType, { nameKey: string; icon: any }> = {
  'decorated-reference': {
    nameKey: 'stats.decoratedReference',
    icon: ShareAltOutlined,
  },
  'field-reference': {
    nameKey: 'stats.fieldReference',
    icon: LinkOutlined,
  },
  'field-to-type': {
    nameKey: 'stats.dataFlowToType',
    icon: ArrowRightOutlined,
  },
  'field-to-field': {
    nameKey: 'stats.dataFlowToField',
    icon: ArrowRightOutlined,
  },
}

const edgeStats = computed(() => {
  // 统计各类型边的数量
  const counts: Record<EdgeType, number> = {
    'decorated-reference': 0,
    'field-reference': 0,
    'field-to-type': 0,
    'field-to-field': 0,
  }

  graphStore.allEdges.forEach((edge) => {
    counts[edge.edgeType]++
  })

  const total = totalEdgeCount.value

  // 按固定顺序返回统计结果
  return edgeOrder.map((type) => ({
    type,
    name: t(edgeConfig[type].nameKey),
    icon: edgeConfig[type].icon,
    count: counts[type],
    percent: total === 0 ? 0 : Math.round((counts[type] / total) * 100),
  }))
})

// 叶子边统计（数据流终点，无下游依赖）
const leafEdgeCount = computed(() => graphStore.leafEdgeCount)

// 非叶子边统计（有下游依赖的数据流边）
const nonLeafEdgeCount = computed(() => graphStore.nonLeafEdgeCount)
</script>

<style scoped lang="scss">
.stats-panel {
  height: 100%;
  overflow: auto;
  padding: 12px;
  background: var(--theme-bg-panel, rgba(255, 255, 255, 0.85));
  color: var(--theme-text-primary, #333);

  // 统计区块
  .stats-section {
    margin-bottom: 20px;

    .section-header {
      display: flex;
      align-items: center;
      gap: 8px;
      margin-bottom: 12px;

      .section-icon {
        font-size: 14px;
        color: var(--theme-detail-section-icon-color, #1890ff);
      }

      h4 {
        margin: 0;
        font-size: 13px;
        font-weight: 500;
        color: var(--theme-text-primary, #333);
      }
    }
  }

  // 统计卡片网格布局
  .stats-grid {
    display: grid;
    gap: 12px;

    &.overview {
      grid-template-columns: repeat(2, 1fr);
    }

    &.two-col {
      grid-template-columns: repeat(2, 1fr);
    }
  }

  // 统计卡片通用样式
  .stat-card {
    background: var(--theme-bg-secondary, #fafafa);
    border-radius: 10px;
    padding: 12px;
    display: flex;
    align-items: center;
    gap: 12px;
    transition: all 0.2s;

    &:hover {
      background: var(--theme-bg-secondary-hover, #f5f5f5);
      transform: translateY(-1px);
    }

    .stat-icon {
      width: 44px;
      height: 44px;
      border-radius: 12px;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 20px;

      // 概览卡片图标
      &.types {
        background: var(--theme-icon-types-bg, #e6f7ff);
        color: var(--theme-icon-types-color, #1890ff);
      }
      &.fields {
        background: var(--theme-icon-field-bg, #e6fffa);
        color: var(--theme-icon-field-color, #13c2c2);
      }
      &.edges {
        background: var(--theme-icon-edges-bg, #f9f0ff);
        color: var(--theme-icon-edges-color, #722ed1);
      }
      &.rules {
        background: var(--theme-icon-rules-bg, #fff7e6);
        color: var(--theme-icon-rules-color, #fa8c16);
      }

      // 类型统计图标
      &.struct {
        background: var(--theme-icon-struct-bg, #e6f7ff);
        color: var(--theme-icon-struct-color, #1890ff);
      }
      &.decorated {
        background: var(--theme-icon-decorated-bg, #f9f0ff);
        color: var(--theme-icon-decorated-color, #722ed1);
      }
      &.exported {
        background: var(--theme-icon-exported-bg, #f6ffed);
        color: var(--theme-icon-exported-color, #52c41a);
      }
      &.top-level {
        background: var(--theme-icon-top-level-bg, #fff7e6);
        color: var(--theme-icon-top-level-color, #fa8c16);
      }
      &.anonymous {
        background: var(--theme-icon-anonymous-bg, #f5f5f5);
        color: var(--theme-icon-anonymous-color, #8c8c8c);
      }

      // 规则统计图标
      &.rule-observe {
        background: var(--theme-icon-rule-observe-bg, #fff7e6);
        color: var(--theme-icon-rule-observe-color, #fa8c16);
      }
      &.rule-assign {
        background: var(--theme-icon-rule-assign-bg, #fff7e6);
        color: var(--theme-icon-rule-assign-color, #fa8c16);
      }
    }

    .stat-content {
      flex: 1;

      .stat-value {
        font-size: 22px;
        font-weight: 600;
        color: var(--theme-text-primary, #262626);
        line-height: 1.2;
      }

      .stat-label {
        font-size: 11px;
        color: var(--theme-text-tertiary, #8c8c8c);
        margin-top: 2px;
      }

      .stat-percent {
        font-size: 10px;
        color: var(--theme-highlight, #1890ff);
        margin-top: 2px;
      }
    }

    // 紧凑型卡片（用于类型属性、规则统计等）
    &.compact {
      padding: 10px;

      .stat-icon {
        width: 36px;
        height: 36px;
        font-size: 16px;
      }
      .stat-value {
        font-size: 18px;
      }
    }
  }

  // 类型比例进度条
  .type-progress {
    margin-top: 8px;

    .progress-bar {
      display: flex;
      height: 8px;
      border-radius: 4px;
      overflow: hidden;
      background: var(--theme-bg-tertiary, #f0f0f0);

      .progress-struct {
        background: var(--theme-icon-struct-color, #1890ff);
        transition: width 0.3s;
      }
      .progress-decorated {
        background: var(--theme-icon-decorated-color, #722ed1);
        transition: width 0.3s;
      }
    }
  }

  // 关系统计卡片样式
  .relation-stats {
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin-bottom: 0;

    .relation-card {
      background: var(--theme-bg-secondary, #fafafa);
      border-radius: 10px;
      padding: 12px;
      display: flex;
      align-items: center;
      gap: 14px;
      transition: all 0.2s;

      &:hover {
        background: var(--theme-bg-secondary-hover, #f5f5f5);
        transform: translateX(2px);
      }

      .relation-icon {
        width: 40px;
        height: 40px;
        border-radius: 10px;
        display: flex;
        align-items: center;
        justify-content: center;
        font-size: 18px;
        flex-shrink: 0;

        // 边类型特定样式 - 使用 CSS 变量
        &.edge-type-decorated-reference {
          background: var(--theme-icon-edge-decorated-reference-bg);
          color: var(--theme-icon-edge-decorated-reference);
        }
        &.edge-type-field-reference {
          background: var(--theme-icon-edge-field-reference-bg);
          color: var(--theme-icon-edge-field-reference);
        }
        &.edge-type-field-to-type {
          background: var(--theme-icon-edge-field-to-type-bg);
          color: var(--theme-icon-edge-field-to-type);
        }
        &.edge-type-field-to-field {
          background: var(--theme-icon-edge-field-to-field-bg);
          color: var(--theme-icon-edge-field-to-field);
        }
      }

      .leaf-icon {
        background: var(--theme-icon-leaf-bg, #f6ffed);
        color: var(--theme-icon-leaf-color, #52c41a);
      }

      .non-leaf-icon {
        background: var(--theme-icon-non-leaf-bg, #fff7e6);
        color: var(--theme-icon-non-leaf-color, #f59e0b);
      }

      .relation-info {
        flex: 1;
        min-width: 0;

        .relation-name {
          font-size: 13px;
          font-weight: 500;
          color: var(--theme-text-primary, #262626);
        }

        .relation-desc {
          font-size: 10px;
          color: var(--theme-text-tertiary, #8c8c8c);
          margin-top: 2px;
        }
      }

      .relation-numbers {
        text-align: right;
        flex-shrink: 0;

        .relation-count {
          font-size: 20px;
          font-weight: 600;
          color: var(--theme-text-primary, #262626);
          line-height: 1.2;
        }

        .relation-percent {
          font-size: 11px;
          color: var(--theme-text-tertiary, #8c8c8c);
          margin-top: 2px;
        }
      }
    }
  }

  // 数据流边区域分隔线
  .leaf-section {
    margin-top: 16px;
    padding-top: 16px;
    border-top: 1px solid var(--theme-border-light, #f0f0f0);
  }

  // 规则平均值统计（数值在上，标签在下）
  .rule-avg-stats {
    display: flex;
    gap: 12px;
    margin-top: 12px;

    .avg-item {
      flex: 1;
      background: var(--theme-bg-secondary, #fafafa);
      border-radius: 10px;
      padding: 10px 12px;
      display: flex;
      flex-direction: column;
      align-items: center;
      text-align: center;
      gap: 6px;

      &:hover {
        background: var(--theme-bg-secondary-hover, #f5f5f5);
      }

      .avg-value {
        font-size: 20px;
        font-weight: 600;
        color: var(--theme-highlight, #1890ff);
        line-height: 1.2;
      }

      .avg-label {
        font-size: 11px;
        color: var(--theme-text-tertiary, #8c8c8c);
      }
    }
  }

  // 字段统计卡片
  .field-stats {
    display: flex;
    gap: 12px;

    .field-card {
      flex: 1;
      background: var(--theme-bg-secondary, #fafafa);
      border-radius: 10px;
      transition: all 0.2s;

      &:hover {
        background: var(--theme-bg-secondary-hover, #f5f5f5);
        transform: translateY(-1px);
      }

      &.compact {
        padding: 12px;
        display: flex;
        align-items: center;
        gap: 12px;

        .field-icon {
          width: 36px;
          height: 36px;
          border-radius: 10px;
          display: flex;
          align-items: center;
          justify-content: center;
          font-size: 18px;

          &.avg {
            background: var(--theme-icon-avg-bg);
            color: var(--theme-icon-avg-color);
          }
          &.max {
            background: var(--theme-icon-max-bg);
            color: var(--theme-icon-max-color);
          }
        }

        .field-content {
          flex: 1;

          .field-value {
            font-size: 18px;
            font-weight: 600;
            color: var(--theme-text-primary, #262626);
            line-height: 1.2;
          }
          .field-label {
            font-size: 11px;
            color: var(--theme-text-tertiary, #8c8c8c);
            margin-top: 2px;
          }
          .field-sub {
            font-size: 10px;
            color: var(--theme-highlight, #1890ff);
            margin-top: 2px;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
          }
        }
      }
    }
  }
}
</style>
