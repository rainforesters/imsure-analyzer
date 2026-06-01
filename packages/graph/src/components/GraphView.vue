<template>
  <div class="graph-view" ref="graphViewRef">
    <div class="floating-actions">
      <a-dropdown :getPopupContainer="() => graphViewRef">
        <div class="action-btn lang-btn">
          <Languages class="action-icon" />
          <span class="action-text">{{ currentLangText }}</span>
          <ChevronDown class="dropdown-icon" />
        </div>
        <template #overlay>
          <a-menu @click="handleLangMenuClick">
            <a-menu-item v-for="option in languageOptions" :key="option.value">
              <span>{{ option.label }}</span>
            </a-menu-item>
          </a-menu>
        </template>
      </a-dropdown>

      <a-tooltip
        :title="currentTheme === 'light' ? t('theme.light') : t('theme.dark')"
        placement="bottom"
        :get-popup-container="() => graphViewRef"
      >
        <div class="action-btn" @click="handleToggleTheme">
          <Sun v-if="currentTheme === 'light'" class="action-icon" />
          <Moon v-else class="action-icon" />
        </div>
      </a-tooltip>

      <a-tooltip
        v-if="graphData"
        :title="isPlaying ? t('graph.pause') : t('graph.play')"
        placement="bottom"
        :get-popup-container="() => graphViewRef"
      >
        <div class="action-btn" @click="onToggleSimulation">
          <PauseOutlined v-if="isPlaying" />
          <CaretRightOutlined v-else />
        </div>
      </a-tooltip>

      <a-tooltip
        v-if="graphData"
        :title="t('graph.resetLayout')"
        placement="bottom"
        :get-popup-container="() => graphViewRef"
      >
        <div class="action-btn" @click="onResetLayout">
          <SyncOutlined />
        </div>
      </a-tooltip>

      <a-tooltip
        v-if="graphData"
        :title="isFullscreen ? t('graph.exitFullscreen') : t('graph.fullscreen')"
        placement="bottom"
        :get-popup-container="() => graphViewRef"
      >
        <div class="action-btn" @click="onToggleFullscreen">
          <ExpandOutlined v-if="!isFullscreen" />
          <CompressOutlined v-else />
        </div>
      </a-tooltip>

      <a-tooltip
        v-if="graphData"
        :title="t('graph.exportImage')"
        placement="bottom"
        :get-popup-container="() => graphViewRef"
      >
        <div class="action-btn" @click="onShare">
          <ExportOutlined />
        </div>
      </a-tooltip>
    </div>

    <D3Renderer
      v-if="graphData"
      ref="d3Renderer"
      :graph-data="graphData"
      :nodes="allTypes"
      :edges="allEdges"
      :hidden-nodes="hiddenNodes"
      :hidden-edges="hiddenEdges"
      :highlighted-nodes="highlightedNodes"
      :highlighted-edges="highlightedEdges"
      v-model:playing="isPlaying"
      @node-click="onNodeClick"
      @edge-click="onEdgeClick"
      @field-click="onFieldClick"
      @update:layout="onLayoutUpdated"
      @clear-highlights="onClearHighlights"
      @update:alpha="onAlphaUpdated"
    />

    <StartupPage v-else />
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onBeforeUnmount, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import type { IDockviewPanelProps } from 'dockview-vue'
import {
  PauseOutlined,
  CaretRightOutlined,
  SyncOutlined,
  ExportOutlined,
  ExpandOutlined,
  CompressOutlined,
} from '@ant-design/icons-vue'
import { Languages, ChevronDown, Sun, Moon } from 'lucide-vue-next'
import { useGraphStore } from '@/stores/graph'
import type { TypeInfo, FieldInfo, GraphEdge } from '@/graph'
import D3Renderer from './D3Renderer.vue'
import StartupPage from './StartupPage.vue'
import { getTheme, toggleTheme, type ThemeMode } from '@/config/theme'

const { t, locale } = useI18n()

const props = defineProps<{
  params: IDockviewPanelProps
}>()

const graphStore = useGraphStore()

const d3Renderer = ref<InstanceType<typeof D3Renderer>>()
const graphViewRef = ref<HTMLDivElement>()

// 语言选项
const languageOptions = [
  { value: 'zh-CN', label: '中文' },
  { value: 'en-US', label: 'English' },
]

// 从 store 获取数据
const graphData = computed(() => graphStore.graphData)
const allTypes = computed(() => graphStore.allTypes)
const allEdges = computed(() => graphStore.allEdges)
const hiddenNodes = computed(() => graphStore.hiddenNodes)
const hiddenEdges = computed(() => graphStore.hiddenEdges)
const highlightedNodes = computed(() => graphStore.highlightedNodes)
const highlightedEdges = computed(() => graphStore.highlightedEdges)
const isPlaying = computed({
  get: () => graphStore.isPlaying,
  set: (value) => graphStore.togglePlaying(value),
})
const alpha = computed(() => graphStore.simulationAlpha)

// 全屏状态
const isFullscreen = ref(false)

// 主题状态
const currentTheme = ref<ThemeMode>(getTheme())

// 语言显示文本
const currentLangText = computed(() => {
  const option = languageOptions.find((opt) => opt.value === locale.value)
  return option?.label || 'English'
})

// 重置布局
const onResetLayout = () => {
  if (d3Renderer.value) {
    d3Renderer.value.resetLayout()
    graphStore.togglePlaying(true)
  }
}

// 分享
const onShare = () => {
  if (d3Renderer.value) {
    d3Renderer.value.exportImage()
  }
}

// 切换模拟状态
const onToggleSimulation = () => {
  graphStore.togglePlaying()
}

// 切换全屏
const onToggleFullscreen = async () => {
  if (!graphViewRef.value) return

  try {
    if (!isFullscreen.value) {
      await graphViewRef.value.requestFullscreen()
    } else {
      await document.exitFullscreen()
    }
  } catch (error) {
    console.error('全屏操作失败:', error)
  }
}

// 切换主题
const handleToggleTheme = () => {
  const newTheme = toggleTheme()
  currentTheme.value = newTheme
}

// 语言切换
const handleLangMenuClick = ({ key }: { key: string }) => {
  locale.value = key
  localStorage.setItem('locale', key)
  window.dispatchEvent(new CustomEvent('locale-changed', { detail: { locale: key } }))
}

// 监听全屏变化事件
const handleFullscreenChange = () => {
  isFullscreen.value = !!document.fullscreenElement
}

// 监听主题变化
const handleThemeChanged = (event: CustomEvent) => {
  currentTheme.value = event.detail.theme
}

// 激活详情面板
const showDetailPanel = () => {
  props.params.containerApi?.getPanel('detail')?.focus()
}

// 事件处理
const onNodeClick = (node: TypeInfo | FieldInfo) => {
  if ('fieldIds' in node) {
    graphStore.selectNode(node as TypeInfo)
  } else {
    graphStore.selectField(node as FieldInfo)
  }
  showDetailPanel()
}

const onEdgeClick = (edge: GraphEdge) => {
  graphStore.selectEdge(edge)
  showDetailPanel()
}

const onFieldClick = (field: FieldInfo) => {
  graphStore.selectField(field)
  showDetailPanel()
}

const onLayoutUpdated = () => {
  console.log('布局已更新')
}

const onClearHighlights = () => {
  graphStore.clearHighlights()
}

const onAlphaUpdated = (value: number) => {
  graphStore.setSimulationAlpha(value)
}

// 注册事件监听
onMounted(() => {
  document.addEventListener('fullscreenchange', handleFullscreenChange)
  window.addEventListener('theme-changed', handleThemeChanged as EventListener)
})

// 组件卸载时移除监听
onBeforeUnmount(() => {
  document.removeEventListener('fullscreenchange', handleFullscreenChange)
  window.removeEventListener('theme-changed', handleThemeChanged as EventListener)
})
</script>

<style scoped lang="scss">
.graph-view {
  width: 100%;
  height: 100%;
  position: relative;
}

.floating-actions {
  position: absolute;
  top: 16px;
  right: 16px;
  z-index: 100;
  display: flex;
  flex-direction: row;
  gap: 8px;

  .action-btn {
    width: 32px;
    height: 32px;
    border-radius: 16px;
    background: var(--theme-bg-panel, rgba(255, 255, 255, 0.95));
    backdrop-filter: blur(8px);
    box-shadow: 0 2px 8px rgba(0, 0, 0, 0.08);
    display: flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    transition: all 0.2s ease;
    color: var(--theme-text-secondary, #666);
    font-size: 14px;
    border: 1px solid var(--theme-border-light, rgba(0, 0, 0, 0.04));

    .action-icon {
      width: 14px;
      height: 14px;
    }

    &:hover {
      background: var(--theme-highlight, #1890ff);
      color: #fff;
      box-shadow: 0 2px 8px rgba(24, 144, 255, 0.3);
    }
  }

  .lang-btn {
    width: auto;
    padding: 0 12px;
    gap: 6px;

    .action-text {
      font-size: 13px;
    }

    .dropdown-icon {
      width: 10px;
      height: 10px;
      transition: transform 0.2s;
    }
  }
}

:deep(.ant-dropdown-menu) {
  .ant-dropdown-menu-item {
    transition: all 0.2s ease;

    &:hover {
      background-color: var(--theme-highlight, #1890ff) !important;
      color: #fff;
    }
  }
}
</style>
