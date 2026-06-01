import { createApp, watch } from 'vue'
import { createPinia } from 'pinia'
import Antd from 'ant-design-vue'
import 'ant-design-vue/dist/reset.css'
import App from './App.vue'
import i18n from './locales'
import { initTheme } from './config/theme'
import './styles/theme.scss'

initTheme()

watch(
  i18n.global.locale,
  () => {
    document.title = i18n.global.t('app.title')
  },
  { immediate: true },
)

const app = createApp(App)

app.use(createPinia())
app.use(i18n)
app.use(Antd)

app.mount('#app')
