<template>
  <div class="startup-page">
    <div class="startup-content">
      <!-- Hero 区域 -->
      <div class="hero-section">
        <div class="logo-wrapper">
          <div class="logo-container">
            <img src="@/assets/logo.svg" alt="Logo" class="logo-img" />
          </div>
        </div>
        <h1 class="title">
          {{ t('startup.title') }}
        </h1>
        <p class="subtitle">{{ t('startup.subtitle') }}</p>
      </div>

      <!-- 网格布局 -->
      <div class="content-grid">
        <!-- 左侧：导入区域 -->
        <div class="column import-column">
          <div class="section-header">
            <div class="section-icon">
              <Upload class="icon" />
            </div>
            <h3 class="section-title">{{ t('startup.importTitle') }}</h3>
            <p class="section-desc">{{ t('startup.importDesc') }}</p>
          </div>

          <!-- 拖拽导入区域 -->
          <div
            class="drag-area"
            :class="{ 'drag-over': isDragOver }"
            @dragover.prevent="onDragOver"
            @dragleave.prevent="onDragLeave"
            @drop.prevent="onDrop"
            @click="triggerFileInput"
          >
            <div class="drag-content">
              <div class="drag-icon">
                <FolderOpen class="icon" />
              </div>
              <p class="drag-text">{{ t('startup.dragText') }}</p>
              <p class="drag-hint">{{ t('startup.dragHint') }}</p>
              <button class="import-btn">
                <Upload class="icon" />
                {{ t('startup.selectFile') }}
              </button>
            </div>
          </div>

          <!-- 命令行使用说明 -->
          <div class="cli-hint">
            <div class="cli-header">
              <Terminal class="icon" />
              <span>{{ t('startup.cliTitle') }}</span>
            </div>

            <!-- 动态渲染命令行步骤 -->
            <div v-for="(step, index) in cliSteps" :key="index" class="cli-step">
              <div class="step-label">{{ step.step }}</div>
              <div class="step-content">
                <code class="cli-command">{{ step.command }}</code>
                <button
                  class="copy-btn"
                  @click="copyCommand(step.command, step.id)"
                  :title="t('startup.copy')"
                >
                  <Copy v-if="!(copyTarget === step.id && copySuccess)" class="icon" />
                  <Check v-else class="icon" />
                </button>
              </div>
            </div>

            <p class="cli-desc">{{ t('startup.cliDesc') }}</p>
          </div>
        </div>

        <!-- 右侧：示例数据 -->
        <div class="column examples-column">
          <div class="section-header">
            <div class="section-icon">
              <Rocket class="icon" />
            </div>
            <h3 class="section-title">{{ t('startup.examplesTitle') }}</h3>
            <p class="section-desc">{{ t('startup.examplesDesc') }}</p>
          </div>

          <div class="example-cards">
            <div
              v-for="(example, index) in examples"
              :key="index"
              class="example-card"
              @click="loadExampleData(example.data)"
            >
              <div class="card-gradient" :class="`gradient-${index % 4}`"></div>
              <div class="card-content">
                <div class="card-icon" :class="`icon-${index % 4}`">
                  <component :is="getExampleIcon(index)" class="icon" />
                </div>
                <div class="card-info">
                  <h4 class="card-title">
                    {{ example.nameKey ? t(example.nameKey) : example.name }}
                  </h4>
                  <p class="card-desc">
                    {{ example.descriptionKey ? t(example.descriptionKey) : example.description }}
                  </p>
                </div>
                <div class="card-arrow">
                  <ArrowRight class="icon" />
                </div>
              </div>
              <div class="card-source" v-if="example.sourceUrl || example.demoUrl" @click.stop>
                <a
                  v-if="example.sourceUrl"
                  :href="example.sourceUrl"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <Github class="icon" />
                  <span>{{ t('startup.viewSource') }}</span>
                </a>
                <a
                  v-if="example.demoUrl"
                  :href="example.demoUrl"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <Monitor class="icon" />
                  <span>{{ t('startup.viewDemo') }}</span>
                </a>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- 功能特性 -->
      <div class="features-section">
        <div class="features-grid">
          <div class="feature-item" v-for="feature in features" :key="feature.key">
            <div class="feature-icon">
              <component :is="feature.icon" class="icon" />
            </div>
            <div class="feature-info">
              <h4 class="feature-title">{{ t(`startup.${feature.key}`) }}</h4>
              <p class="feature-desc">{{ t(`startup.${feature.key}Desc`) }}</p>
            </div>
          </div>
        </div>
      </div>

      <input
        ref="fileInput"
        type="file"
        accept=".json,.yaml,.yml"
        style="display: none"
        @change="onFileSelected"
      />
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { message } from 'ant-design-vue'
import { parse } from 'yaml'
import {
  Upload,
  Rocket,
  Eye,
  Network,
  Filter,
  Search,
  FolderOpen,
  ArrowRight,
  Github,
  Zap,
  GitBranch,
  Layers,
  Compass,
  Terminal,
  Copy,
  Check,
  Monitor,
} from 'lucide-vue-next'
import { useGraphStore } from '@/stores/graph'
import { GraphTransformer } from '@/graph'
import { examples } from '@/examples'

const { t } = useI18n()
const graphStore = useGraphStore()

const fileInput = ref<HTMLInputElement>()
const isDragOver = ref(false)
const copySuccess = ref(false)
const copyTarget = ref<string>('')
let copyTimeout: number | null = null

// CLI 命令步骤配置
const cliSteps = [
  {
    step: '1',
    id: 'clone',
    command: `git clone ${import.meta.env.VITE_REPO_URL}`,
  },
  {
    step: '2',
    id: 'install',
    command: `cd ${import.meta.env.VITE_REPO_NAME} && pnpm install`,
  },
  {
    step: '3',
    id: 'analyze',
    command: 'pnpm cli analyze [project-path] -o output.json',
  },
]

const features = [
  { key: 'feature1', icon: Eye },
  { key: 'feature2', icon: Network },
  { key: 'feature3', icon: GitBranch },
  { key: 'feature4', icon: Zap },
  { key: 'feature5', icon: Filter },
  { key: 'feature6', icon: Search },
]

const getExampleIcon = (index: number) => {
  const icons = [Rocket, Layers, Compass, GitBranch]
  return icons[index % icons.length]
}

const isValidAnalysisResult = (data: any): boolean => {
  return (
    data &&
    data.typedef &&
    data.ruledef &&
    data.meta &&
    typeof data.typedef.typeDefinitions === 'object' &&
    typeof data.ruledef.ruleDefinitions === 'object'
  )
}

/**
 * 解析文件内容（支持 JSON 和 YAML）
 */
const parseFileContent = async (file: File): Promise<any> => {
  const text = await file.text()
  const fileName = file.name.toLowerCase()

  // 判断文件类型
  if (fileName.endsWith('.json')) {
    return JSON.parse(text)
  } else if (fileName.endsWith('.yaml') || fileName.endsWith('.yml')) {
    return parse(text)
  } else {
    throw new Error(t('startup.invalidFileType'))
  }
}

/**
 * 加载并转换数据到图谱
 */
const loadAndTransformData = async (jsonData: any): Promise<boolean> => {
  if (!isValidAnalysisResult(jsonData)) {
    message.error(t('startup.invalidFormat'))
    return false
  }

  try {
    const transformer = new GraphTransformer()
    const transformedData = transformer.transform(jsonData)

    graphStore.setGraphData(transformedData)

    console.log('数据加载完成:', {
      types: Object.keys(transformedData.types).length,
      fields: Object.keys(transformedData.fields).length,
      edges: Object.keys(transformedData.edges).length,
      rules: Object.keys(transformedData.rules).length,
    })

    return true
  } catch (error) {
    console.error('数据转换失败:', error)
    message.error(t('startup.loadError'))
    return false
  }
}

/**
 * 从文件对象加载数据
 */
const loadFromFile = async (file: File): Promise<void> => {
  const validExtensions = ['.json', '.yaml', '.yml']
  const isValid = validExtensions.some((ext) => file.name.toLowerCase().endsWith(ext))

  if (!isValid) {
    message.error(t('startup.invalidFileType'))
    return
  }

  try {
    const parsedData = await parseFileContent(file)
    await loadAndTransformData(parsedData)
  } catch (error) {
    console.error('文件读取失败:', error)
    message.error(t('startup.fileReadError'))
  }
}

/**
 * 触发文件选择
 */
const triggerFileInput = () => {
  fileInput.value?.click()
}

/**
 * 文件选择处理
 */
const onFileSelected = async (event: Event) => {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]

  if (!file) return

  await loadFromFile(file)

  if (input) input.value = ''
}

/**
 * 拖拽悬停
 */
const onDragOver = (event: DragEvent) => {
  event.preventDefault()
  isDragOver.value = true
}

/**
 * 拖拽离开
 */
const onDragLeave = () => {
  isDragOver.value = false
}

/**
 * 拖拽放下
 */
const onDrop = async (event: DragEvent) => {
  event.preventDefault()
  isDragOver.value = false

  const file = event.dataTransfer?.files[0]
  if (!file) {
    message.warning(t('startup.noFile'))
    return
  }

  await loadFromFile(file)
}

/**
 * 加载示例数据
 */
const loadExampleData = async (data: any) => {
  await loadAndTransformData(data)
}

/**
 * 复制命令
 */
const copyCommand = async (command: string, target: string) => {
  try {
    await navigator.clipboard.writeText(command)
    copySuccess.value = true
    copyTarget.value = target
    if (copyTimeout) clearTimeout(copyTimeout)
    copyTimeout = window.setTimeout(() => {
      copySuccess.value = false
      copyTarget.value = ''
    }, 2000)
  } catch (error) {
    message.error(t('startup.copyFailed'))
  }
}
</script>

<style scoped lang="scss">
.startup-page {
  width: 100%;
  height: 100%;
  position: relative;
  overflow: auto;
  padding: 40px 32px;
  background: var(--theme-bg-panel);
}

.startup-content {
  max-width: 1400px;
  width: 100%;
  margin: 0 auto;
  position: relative;
  z-index: 1;
}

/* Hero 区域 */
.hero-section {
  text-align: center;
  margin-bottom: 48px;

  .logo-wrapper {
    display: flex;
    justify-content: center;
    align-items: center;
    margin-bottom: 20px;
  }

  .logo-container {
    display: flex;
    justify-content: center;
    align-items: center;
    width: 80px;
    height: 80px;
    background: linear-gradient(135deg, rgba(59, 130, 246, 0.12) 0%, rgba(37, 99, 235, 0.08) 100%);
    border-radius: 24px;

    .logo-img {
      width: 52px;
      height: 52px;
      object-fit: contain;
    }
  }

  .title {
    font-size: 40px;
    font-weight: 700;
    margin: 0 0 12px 0;
    background: linear-gradient(135deg, var(--theme-text-primary) 0%, var(--theme-highlight) 100%);
    background-clip: text;
    -webkit-background-clip: text;
    -webkit-text-fill-color: transparent;
    display: inline-flex;
    align-items: center;
    gap: 12px;
    flex-wrap: wrap;
    justify-content: center;
  }

  .subtitle {
    font-size: 16px;
    color: var(--theme-text-secondary);
    max-width: 600px;
    margin: 0 auto;
    line-height: 1.5;
  }
}

/* 网格布局 */
.content-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(380px, 1fr));
  gap: 28px;
  margin-bottom: 48px;
}

.column {
  background: var(--theme-bg-panel);
  border-radius: 20px;
  padding: 24px;
  border: 1px solid var(--theme-border-light);
}

.section-header {
  text-align: center;
  margin-bottom: 24px;

  .section-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 48px;
    height: 48px;
    background: var(--theme-highlight);
    border-radius: 14px;
    margin-bottom: 12px;

    .icon {
      width: 24px;
      height: 24px;
      color: white;
    }
  }

  .section-title {
    font-size: 20px;
    font-weight: 600;
    margin: 0 0 6px 0;
    color: var(--theme-text-primary);
  }

  .section-desc {
    font-size: 13px;
    color: var(--theme-text-tertiary);
    margin: 0;
  }
}

/* 导入区域 */
.drag-area {
  border: 2px dashed var(--theme-border-base);
  border-radius: 16px;
  background: var(--theme-bg-secondary);
  padding: 32px 20px;
  transition: all 0.3s ease;
  cursor: pointer;
  margin-bottom: 20px;

  &:hover {
    border-color: var(--theme-highlight);
    background: var(--theme-bg-secondary-hover);
  }

  &.drag-over {
    border-color: var(--theme-highlight);
    background: var(--theme-filter-item-active-bg);
    border-style: solid;
  }

  .drag-content {
    text-align: center;

    .drag-icon {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 64px;
      height: 64px;
      background: var(--theme-bg-panel);
      border-radius: 20px;
      margin-bottom: 16px;

      .icon {
        width: 36px;
        height: 36px;
        color: var(--theme-highlight);
      }
    }

    .drag-text {
      font-size: 16px;
      font-weight: 500;
      color: var(--theme-text-primary);
      margin: 0 0 6px 0;
    }

    .drag-hint {
      font-size: 13px;
      color: var(--theme-text-tertiary);
      margin: 0 0 20px 0;
    }

    .import-btn {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding: 8px 20px;
      background: var(--theme-highlight);
      color: white;
      border: none;
      border-radius: 40px;
      font-size: 13px;
      font-weight: 500;
      cursor: pointer;
      transition: all 0.2s ease;

      &:hover {
        transform: translateY(-2px);
        box-shadow: 0 4px 12px rgba(99, 102, 241, 0.4);
      }

      .icon {
        width: 14px;
        height: 14px;
      }
    }
  }
}

/* CLI 提示样式 */
.cli-hint {
  margin-top: 20px;
  padding: 14px 16px;
  background: var(--theme-bg-secondary);
  border-radius: 12px;
  border: 1px solid var(--theme-border-light);
  transition: all 0.2s ease;

  &:hover {
    border-color: var(--theme-highlight);
  }

  .cli-header {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-bottom: 12px;
    font-size: 13px;
    font-weight: 600;
    color: var(--theme-text-primary);

    .icon {
      width: 16px;
      height: 16px;
      color: var(--theme-highlight);
    }
  }

  .cli-step {
    display: flex;
    align-items: center;
    gap: 10px;
    margin-bottom: 10px;

    &:last-of-type {
      margin-bottom: 12px;
    }

    .step-label {
      width: 20px;
      height: 20px;
      background: var(--theme-highlight);
      color: white;
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 11px;
      font-weight: 600;
      flex-shrink: 0;
    }

    .step-content {
      flex: 1;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      background: var(--theme-bg-primary);
      border-radius: 8px;
      padding: 6px 10px;
    }
  }

  .cli-command {
    flex: 1;
    font-size: 11px;
    line-height: 1.5;
    color: var(--theme-text-primary);
    background: transparent;
    border: none;
    font-family: 'SF Mono', 'Fira Code', monospace;
    white-space: normal;
    word-break: break-all;
    word-wrap: break-word;
  }

  .copy-btn {
    display: flex;
    align-items: center;
    justify-content: center;
    background: transparent;
    border: none;
    cursor: pointer;
    padding: 4px;
    border-radius: 6px;
    transition: all 0.2s ease;
    color: var(--theme-text-tertiary);
    flex-shrink: 0;
    align-self: flex-start;

    &:hover {
      background: var(--theme-bg-secondary-hover);
      color: var(--theme-highlight);
    }

    .icon {
      width: 14px;
      height: 14px;
    }
  }

  .cli-desc {
    font-size: 11px;
    color: var(--theme-text-tertiary);
    margin: 8px 0 0 0;
    line-height: 1.4;
    padding-left: 30px;
  }
}

/* 示例卡片 */
.example-cards {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.example-card {
  position: relative;
  border-radius: 14px;
  overflow: hidden;
  cursor: pointer;
  transition: all 0.3s ease;
  background: var(--theme-bg-secondary);
  border: 1px solid var(--theme-border-light);

  &:hover {
    transform: translateX(4px);
    border-color: var(--theme-highlight);

    .card-arrow {
      transform: translateX(4px);
      opacity: 1;
    }

    .card-gradient {
      opacity: 0.15;
    }
  }

  .card-gradient {
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    bottom: 0;
    opacity: 0;
    transition: opacity 0.3s ease;
    pointer-events: none;

    &.gradient-0 {
      background: linear-gradient(135deg, #6366f1, #8b5cf6);
    }
    &.gradient-1 {
      background: linear-gradient(135deg, #ec4899, #f43f5e);
    }
    &.gradient-2 {
      background: linear-gradient(135deg, #10b981, #34d399);
    }
    &.gradient-3 {
      background: linear-gradient(135deg, #f59e0b, #fbbf24);
    }
  }

  .card-content {
    position: relative;
    z-index: 1;
    display: flex;
    align-items: center;
    gap: 14px;
    padding: 14px 16px;
  }

  .card-icon {
    width: 40px;
    height: 40px;
    border-radius: 12px;
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;

    .icon {
      width: 20px;
      height: 20px;
      color: white;
    }

    &.icon-0 {
      background: linear-gradient(135deg, #6366f1, #8b5cf6);
    }
    &.icon-1 {
      background: linear-gradient(135deg, #ec4899, #f43f5e);
    }
    &.icon-2 {
      background: linear-gradient(135deg, #10b981, #34d399);
    }
    &.icon-3 {
      background: linear-gradient(135deg, #f59e0b, #fbbf24);
    }
  }

  .card-info {
    flex: 1;
    min-width: 0;

    .card-title {
      font-size: 14px;
      font-weight: 600;
      margin: 0 0 3px 0;
      color: var(--theme-text-primary);
    }

    .card-desc {
      font-size: 12px;
      color: var(--theme-text-tertiary);
      margin: 0;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
  }

  .card-arrow {
    flex-shrink: 0;
    opacity: 0.5;
    transition: all 0.3s ease;

    .icon {
      width: 18px;
      height: 18px;
      color: var(--theme-text-secondary);
    }
  }

  .card-source {
    position: relative;
    z-index: 1;
    display: flex;
    gap: 16px;
    padding: 8px 16px;
    border-top: 1px solid var(--theme-border-light);
    background: var(--theme-bg-secondary);

    a {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 11px;
      color: var(--theme-text-tertiary);
      text-decoration: none;
      transition: color 0.2s ease;

      &:hover {
        color: var(--theme-highlight);
      }

      .icon {
        width: 12px;
        height: 12px;
      }
    }
  }
}

/* 功能特性 */
.features-section {
  .features-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
    gap: 16px;
  }

  .feature-item {
    display: flex;
    align-items: flex-start;
    gap: 12px;
    padding: 14px 12px;
    background: var(--theme-bg-panel);
    border-radius: 16px;
    border: 1px solid var(--theme-border-light);
    transition: all 0.3s ease;

    &:hover {
      transform: translateY(-2px);
      border-color: var(--theme-highlight);
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.06);
    }

    .feature-icon {
      width: 36px;
      height: 36px;
      background: var(--theme-bg-secondary);
      border-radius: 10px;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;

      .icon {
        width: 18px;
        height: 18px;
        color: var(--theme-highlight);
      }
    }

    .feature-info {
      flex: 1;

      .feature-title {
        font-size: 13px;
        font-weight: 600;
        margin: 0 0 3px 0;
        color: var(--theme-text-primary);
      }

      .feature-desc {
        font-size: 11px;
        color: var(--theme-text-tertiary);
        margin: 0;
        line-height: 1.3;
      }
    }
  }
}
</style>
