<template>
  <div class="graph-container">
    <!-- Dockview 布局容器 -->
    <DockviewVue
      ref="dockviewRef"
      :theme="currentDockviewTheme"
      :hide-tab-header-on-single-panel="false"
      :disableDnd="true"
      class="dockview-container"
      @ready="onReady"
    />
  </div>
</template>

<script lang="ts">
import GraphView from './GraphView.vue'
import FilesPanel from './panels/FilesPanel.vue'
import FilterPanel from './panels/FilterPanel.vue'
import StatsPanel from './panels/StatsPanel.vue'
import SearchPanel from './panels/SearchPanel.vue'
import DetailPanel from './panels/DetailPanel.vue'

// 注册面板组件
const components = {
  graphView: GraphView,
  filesPanel: FilesPanel,
  filterPanel: FilterPanel,
  statsPanel: StatsPanel,
  searchPanel: SearchPanel,
  detailPanel: DetailPanel,
}

export default {
  components,
}
</script>

<script setup lang="ts">
import 'dockview-vue/dist/styles/dockview.css'
import {
  DockviewVue,
  type DockviewApi,
  type DockviewReadyEvent,
  themeLight,
  themeDark,
} from 'dockview-vue'
import { ref, onMounted, onUnmounted, computed, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { getTheme, type ThemeMode } from '@/config/theme'
import { useGraphStore } from '@/stores/graph'

const { t } = useI18n()
const graphStore = useGraphStore()

// 状态
const dockviewRef = ref<InstanceType<typeof DockviewVue>>()
let dockviewApi: DockviewApi | null = null
let currentThemeMode = ref<ThemeMode>(getTheme())

// 根据当前主题获取 dockview 主题对象
const currentDockviewTheme = computed(() => {
  return currentThemeMode.value === 'light' ? themeLight : themeDark
})

// 面板 ID 到标题 key 的映射
const panelTitleKeys: Record<string, string> = {
  files: 'panels.files',
  search: 'panels.search',
  filter: 'panels.filter',
  'graph-view': 'panels.graph',
  detail: 'panels.detail',
  stats: 'panels.stats',
}

/**
 * 获取面板标题
 */
const getPanelTitle = (panelId: string): string => {
  const key = panelTitleKeys[panelId]
  return key ? t(key) : panelId
}

/**
 * 更新所有面板的标题
 */
const updateAllPanelTitles = () => {
  if (!dockviewApi) return

  // 获取所有面板
  const panels = dockviewApi.panels
  panels.forEach((panel) => {
    const newTitle = getPanelTitle(panel.id)
    if (panel.api.title !== newTitle) {
      panel.api.setTitle(newTitle)
    }
  })
}

/**
 * 语言变化时更新面板标题
 */
const handleLocaleChange = () => {
  updateAllPanelTitles()
}

/**
 * 主题变化时更新外观
 */
const handleThemeChange = (event: CustomEvent) => {
  const mode = event.detail.theme
  currentThemeMode.value = mode
}

// ==================== Dockview 布局初始化 ====================
const onReady = ({ api }: DockviewReadyEvent) => {
  dockviewApi = api

  // 从 localStorage 读取保存的布局状态，若无则创建默认布局
  const savedLayout = localStorage.getItem('dockview_layout')
  if (savedLayout) {
    try {
      api.fromJSON(JSON.parse(savedLayout))
      // 恢复布局后更新标题（因为 JSON 中的标题是旧的）
      updateAllPanelTitles()
    } catch (e) {
      console.error('Failed to restore layout:', e)
      createDefaultLayout(api)
    }
  } else {
    createDefaultLayout(api)
  }

  // 监听布局变化，自动保存
  api.onDidLayoutChange(() => {
    // const layout = api.toJSON()
    // localStorage.setItem('dockview_layout', JSON.stringify(layout))
  })
}

/**
 * 创建默认三栏布局
 */
const createDefaultLayout = (api: DockviewApi) => {
  // 添加左侧边缘组
  api.addEdgeGroup('left', {
    id: 'left-group',
    initialSize: 360,
    minimumSize: 200,
    collapsed: true,
  })

  // 添加右侧边缘组
  api.addEdgeGroup('right', {
    id: 'right-group',
    initialSize: 380,
    minimumSize: 250,
    collapsed: true,
  })

  // 左侧面板组 - 添加面板并引用左侧边缘组
  api.addPanel({
    id: 'files',
    component: 'filesPanel',
    title: getPanelTitle('files'),
    position: { referenceGroup: 'left-group' },
  })

  api.addPanel({
    id: 'search',
    component: 'searchPanel',
    title: getPanelTitle('search'),
    position: { referenceGroup: 'left-group' },
  })

  api.addPanel({
    id: 'filter',
    component: 'filterPanel',
    title: getPanelTitle('filter'),
    position: { referenceGroup: 'left-group' },
  })

  // 右侧面板组 - 添加面板并引用右侧边缘组
  api.addPanel({
    id: 'detail',
    component: 'detailPanel',
    title: getPanelTitle('detail'),
    position: { referenceGroup: 'right-group' },
  })

  api.addPanel({
    id: 'stats',
    component: 'statsPanel',
    title: getPanelTitle('stats'),
    position: { referenceGroup: 'right-group' },
  })

  // 中间主视图
  const centerGroup = api.addGroup({
    id: 'center-group',
    direction: 'right',
    locked: true,
    hideHeader: true,
  })

  api.addPanel({
    id: 'graph-view',
    component: 'graphView',
    title: getPanelTitle('graph-view'),
    position: { referenceGroup: centerGroup.id },
  })

  // 激活文件面板
  api.getPanel('files')?.focus()

  // 激活中间面板
  api.getPanel('graph-view')?.focus()
}

/**
 * 展开所有 edgeGroup
 */
const expandAllEdgeGroups = () => {
  if (!dockviewApi) return

  dockviewApi.getEdgeGroup('left')?.expand()
  dockviewApi.getEdgeGroup('right')?.expand()
}

// 监听 graphData 变化，当首次导入 JSON 时展开 edgeGroup
watch(
  () => graphStore.graphData,
  (newData, oldData) => {
    if (newData && !oldData) {
      setTimeout(() => {
        expandAllEdgeGroups()
      })
    }
  },
  { immediate: true },
)

// 监听语言变化
const setupLocaleListener = () => {
  window.addEventListener('locale-changed', handleLocaleChange)
}

// 监听主题变化
const setupThemeListener = () => {
  window.addEventListener('theme-changed', handleThemeChange as EventListener)
}

onMounted(() => {
  setupLocaleListener()
  setupThemeListener()
})

onUnmounted(() => {
  window.removeEventListener('locale-changed', handleLocaleChange)
  window.removeEventListener('theme-changed', handleThemeChange as EventListener)
})
</script>

<style scoped lang="scss">
:global(.dv-content-container) {
  overflow: hidden;
}

// 隐藏所有标签页的关闭按钮
:global(.dv-default-tab-action) {
  display: none !important;
}

:deep(.dv-shell) {
  --dv-tab-divider-color: var(--theme-bg-panel);
  --dv-group-view-background-color: var(--theme-bg-panel);
  --dv-activegroup-visiblepanel-tab-background-color: var(--theme-bg-panel);
  --dv-activegroup-hiddenpanel-tab-background-color: var(--theme-bg-secondary);
  --dv-inactivegroup-visiblepanel-tab-background-color: var(--theme-bg-panel);
  --dv-inactivegroup-hiddenpanel-tab-background-color: var(--theme-bg-secondary);
}

.graph-container {
  position: relative;
  width: 100vw;
  height: 100vh;
  overflow: hidden;
  background-color: #f5f5f5;
}

.dockview-container {
  width: 100%;
  height: 100%;
}
</style>
