import { theme as antdTheme } from 'ant-design-vue'
import type { ThemeMode } from './theme'

/**
 * 获取 ant-design-vue 主题配置
 */
export const getAntdTheme = (mode: ThemeMode) => ({
  algorithm: mode === 'dark' ? antdTheme.darkAlgorithm : antdTheme.defaultAlgorithm,

  components: {
    Tree: {
      colorBgContainer: 'transparent',
      controlItemBgHover: 'var(--theme-tree-node-selected-hover-bg)',
      controlItemBgActive: 'var(--theme-tree-node-selected-bg)',
    },
  },
})
