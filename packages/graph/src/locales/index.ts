import { createI18n } from 'vue-i18n'
import zhCN from './zh-CN.json'
import enUS from './en-US.json'

// 获取浏览器语言或 localStorage 中保存的语言
const getDefaultLocale = (): string => {
  const saved = localStorage.getItem('locale')
  if (saved && (saved === 'zh-CN' || saved === 'en-US')) {
    return saved
  }
  // 检测浏览器语言
  const browserLang = navigator.language
  if (browserLang.startsWith('zh')) {
    return 'zh-CN'
  }
  return 'en-US'
}

const i18n = createI18n({
  legacy: false,
  locale: getDefaultLocale(),
  fallbackLocale: 'en-US',
  messages: {
    'zh-CN': zhCN,
    'en-US': enUS,
  },
})

export default i18n
