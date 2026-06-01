import i18next from 'i18next'

// 支持的语言
export type SupportedLocale = 'zh' | 'en'

// 当前语言
let currentLocale: SupportedLocale = 'en'

// 直接导入 JSON 文件
import zhJson from './zh.json'
import enJson from './en.json'

/**
 * 初始化 i18n
 */
export async function initI18n(locale?: SupportedLocale): Promise<void> {
  // 确定使用的语言
  if (locale) {
    currentLocale = locale
  } else {
    // 从环境变量获取
    const envLang = process.env.LANG || process.env.LANGUAGE || ''
    if (envLang.startsWith('zh')) {
      currentLocale = 'zh'
    } else {
      currentLocale = 'en'
    }
  }

  // 加载语言文件
  const resources = {
    zh: { translation: zhJson },
    en: { translation: enJson },
  }

  await i18next.init({
    resources,
    lng: currentLocale,
    fallbackLng: 'en',
    interpolation: {
      prefix: '{{',
      suffix: '}}',
      escapeValue: false,
    },
  })
}

/**
 * 翻译函数 - 支持 {{variable}} 插值
 */
export function t(key: string, options?: Record<string, any>): string {
  return i18next.t(key, options)
}

/**
 * 设置语言
 */
export function setLocale(locale: SupportedLocale): void {
  currentLocale = locale
  i18next.changeLanguage(locale)
}

/**
 * 获取当前语言
 */
export function getLocale(): SupportedLocale {
  return currentLocale
}
