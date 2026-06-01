export type ThemeMode = 'light' | 'dark'

let currentTheme: ThemeMode = 'light'
let mediaQueryListener: ((e: MediaQueryListEvent) => void) | null = null

/**
 * 应用主题到 DOM
 */
const applyTheme = (theme: ThemeMode) => {
  if (typeof document !== 'undefined') {
    document.documentElement.setAttribute('data-theme', theme)
  }
}

/**
 * 保存主题到 localStorage
 */
const saveTheme = (theme: ThemeMode) => {
  if (typeof window !== 'undefined') {
    localStorage.setItem('app_theme', theme)
  }
}

/**
 * 触发主题变更事件
 */
const emitThemeChange = (theme: ThemeMode) => {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('theme-changed', { detail: { theme } }))
  }
}

/**
 * 从 localStorage 或系统偏好读取主题
 */
const loadTheme = (): ThemeMode => {
  if (typeof window !== 'undefined') {
    const saved = localStorage.getItem('app_theme') as ThemeMode
    if (saved && (saved === 'light' || saved === 'dark')) {
      return saved
    }
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
  }
  return 'light'
}

/**
 * 设置主题
 */
const setTheme = (theme: ThemeMode) => {
  currentTheme = theme
  saveTheme(theme)
  applyTheme(theme)
  emitThemeChange(theme)
}

/**
 * 获取当前主题
 */
export const getTheme = (): ThemeMode => {
  return currentTheme
}

/**
 * 切换主题
 */
export const toggleTheme = (): ThemeMode => {
  const newTheme = currentTheme === 'light' ? 'dark' : 'light'
  setTheme(newTheme)
  return newTheme
}

/**
 * 初始化主题系统
 */
export const initTheme = () => {
  const theme = loadTheme()
  currentTheme = theme
  applyTheme(theme)

  // 监听系统主题变化
  if (typeof window !== 'undefined') {
    const darkModeMedia = window.matchMedia('(prefers-color-scheme: dark)')
    mediaQueryListener = (e: MediaQueryListEvent) => {
      if (!localStorage.getItem('app_theme')) {
        setTheme(e.matches ? 'dark' : 'light')
      }
    }
    darkModeMedia.addEventListener('change', mediaQueryListener)
  }
}
