<template>
  <div id="app">
    <a-config-provider :theme="antdTheme">
      <DockviewLayout />
    </a-config-provider>
  </div>
</template>

<script setup lang="ts">
import DockviewLayout from './components/DockviewLayout.vue'
import { ref, onMounted, onUnmounted } from 'vue'
import { getAntdTheme } from '@/config/antd-theme'
import { getTheme } from '@/config/theme'

const antdTheme = ref(getAntdTheme(getTheme()))

// 监听主题变化
const handleThemeChange = (event: CustomEvent) => {
  antdTheme.value = getAntdTheme(event.detail.theme)
}

onMounted(() => {
  window.addEventListener('theme-changed', handleThemeChange as EventListener)
})

onUnmounted(() => {
  window.removeEventListener('theme-changed', handleThemeChange as EventListener)
})
</script>

<style lang="scss">
#app {
  font-family: Avenir, Helvetica, Arial, sans-serif;
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
  margin: 0;
  padding: 0;
}
</style>
