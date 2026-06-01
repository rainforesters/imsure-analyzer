<template>
  <div class="search-panel">
    <!-- 搜索类型切换 -->
    <a-radio-group
      v-model:value="searchType"
      button-style="solid"
      size="small"
      class="search-type-switch"
    >
      <a-radio-button value="type"> <AppstoreOutlined /> {{ t('search.type') }} </a-radio-button>
      <a-radio-button value="field">
        <FieldStringOutlined /> {{ t('search.field') }}
      </a-radio-button>
      <a-radio-button value="rule"> <ExperimentOutlined /> {{ t('search.rule') }} </a-radio-button>
      <a-radio-button value="file"> <FileOutlined /> {{ t('search.file') }} </a-radio-button>
    </a-radio-group>

    <!-- 搜索输入框 - 实时搜索 -->
    <a-input-search
      v-model:value="searchKeyword"
      :placeholder="searchPlaceholder"
      allow-clear
      size="middle"
      class="search-input"
      @input="handleSearch"
      @clear="handleClear"
    >
      <template #enterButton>
        <a-button type="primary">
          <SearchOutlined />
        </a-button>
      </template>
    </a-input-search>

    <!-- 搜索结果 -->
    <div class="search-results">
      <div class="results-header">
        <div class="results-stats">
          <span class="result-count">{{ resultCount }}</span>
          <span class="result-label">{{ t('search.results') }}</span>
        </div>
      </div>

      <div v-if="searching" class="loading-state">
        <a-spin size="small" />
        <span>{{ t('search.searching') }}</span>
      </div>

      <div v-else-if="resultCount === 0 && searchKeyword" class="empty-state">
        <SearchOutlined class="empty-icon" />
        <span>{{ t('search.noResults', { type: currentTypeLabel }) }}</span>
      </div>

      <div v-else-if="resultCount === 0" class="empty-state">
        <SearchOutlined class="empty-icon" />
        <span>{{ t('search.inputKeyword') }}</span>
      </div>

      <div v-else class="results-list">
        <div
          v-for="item in searchResults"
          :key="item.id"
          class="result-item"
          @click="handleResultClick(item)"
          @mouseenter="handleResultHover(item, true)"
          @mouseleave="handleResultHover(item, false)"
        >
          <div class="result-item-content">
            <!-- 左侧图标 -->
            <div class="result-icon" :class="getIconClass(item)">
              <component :is="getResultIcon(item)" />
            </div>

            <!-- 主要内容 -->
            <div class="result-main">
              <div class="result-title">
                <span class="result-name" v-html="highlightMatch(item.name)" />
                <a-tag :color="getTagColor(item)" size="small" class="result-type-tag">
                  {{ item.displayType }}
                </a-tag>
                <a-tag v-if="item.kind === 'decorated'" color="purple" size="small">
                  {{ t('filter.decorated') }}
                </a-tag>
                <a-tag v-if="item.isExported" color="green" size="small">
                  {{ t('filter.exported') }}
                </a-tag>
              </div>

              <div class="result-meta">
                <!-- 所属类型（字段和规则显示） -->
                <div v-if="item.parentType" class="meta-item">
                  <a-tooltip :title="item.parentType.fullPath || item.parentType.name">
                    <span class="meta-parent-type">
                      <AppstoreOutlined class="meta-icon" />
                      {{ item.parentType.name }}
                    </span>
                  </a-tooltip>
                </div>

                <!-- 路径信息（文件类型显示） -->
                <div v-else-if="item.path" class="meta-item">
                  <a-tooltip :title="item.path">
                    <span class="meta-path">
                      <FolderOpenOutlined class="meta-icon" />
                      {{ truncatePath(item.path, 40) }}
                    </span>
                  </a-tooltip>
                </div>

                <!-- 位置信息 -->
                <div v-if="item.location" class="meta-item">
                  <a-tooltip :title="getFullLocation(item.location)">
                    <span class="meta-location">
                      <EnvironmentOutlined class="meta-icon" />
                      {{ getFileName(item.location.filePath || item.location.file) }}
                      <span v-if="item.location.startLine">:{{ item.location.startLine }}</span>
                    </span>
                  </a-tooltip>
                </div>

                <!-- 额外统计信息 -->
                <div class="meta-stats-group">
                  <span v-if="item.fieldCount" class="meta-stats">
                    <FieldStringOutlined class="meta-icon" />
                    {{ item.fieldCount }} {{ t('detail.fields') }}
                  </span>

                  <span v-if="item.ruleCount" class="meta-stats">
                    <ExperimentOutlined class="meta-icon" />
                    {{ item.ruleCount }} {{ t('detail.relatedRules') }}
                  </span>

                  <span v-if="item.fileCount" class="meta-stats">
                    <FileOutlined class="meta-icon" />
                    {{ item.fileCount }} {{ t('stats.totalTypes') }}
                  </span>

                  <span v-if="item.inboundCount !== undefined" class="meta-stats">
                    <ArrowDownOutlined class="meta-icon" />
                    {{ item.inboundCount }}
                  </span>

                  <span v-if="item.outboundCount !== undefined" class="meta-stats">
                    <ArrowUpOutlined class="meta-icon" />
                    {{ item.outboundCount }}
                  </span>
                </div>
              </div>

              <!-- 预览信息 -->
              <div v-if="item.preview" class="result-preview">
                <span class="preview-text">{{ item.preview }}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { IDockviewPanelProps } from 'dockview-vue'
import {
  SearchOutlined,
  FileOutlined,
  AppstoreOutlined,
  FieldStringOutlined,
  ExperimentOutlined,
  FolderOpenOutlined,
  EnvironmentOutlined,
  ArrowDownOutlined,
  ArrowUpOutlined,
} from '@ant-design/icons-vue'
import { useGraphStore } from '@/stores/graph'
import type { TypeInfo, FieldInfo, RuleInfo } from '@/graph'

const props = defineProps<{
  params: IDockviewPanelProps
}>()

const { t } = useI18n()
const graphStore = useGraphStore()

// 搜索类型
const searchType = ref<'type' | 'field' | 'rule' | 'file'>('type')
const searchKeyword = ref('')
const searching = ref(false)

// 搜索结果
interface SearchResult {
  id: string
  name: string
  displayType: string // 前端显示的文本，如 "结构体"、"字段" 等
  type: string // 内部类型键，如 'struct', 'field', 'rule', 'file'
  kind?: string
  parentType?: {
    id: string
    name: string
    fullPath?: string
  }
  path?: string
  location?: any
  fieldCount?: number
  ruleCount?: number
  fileCount?: number
  inboundCount?: number
  outboundCount?: number
  isExported?: boolean
  preview?: string
  data: any
}

const searchResults = ref<SearchResult[]>([])

// 搜索占位符
const searchPlaceholder = computed(() => {
  const map: Record<string, string> = {
    type: t('search.placeholder.type'),
    field: t('search.placeholder.field'),
    rule: t('search.placeholder.rule'),
    file: t('search.placeholder.file'),
  }
  return map[searchType.value]
})

// 当前类型标签
const currentTypeLabel = computed(() => {
  const map: Record<string, string> = {
    type: t('search.type'),
    field: t('search.field'),
    rule: t('search.rule'),
    file: t('search.file'),
  }
  return map[searchType.value]
})

// 结果数量
const resultCount = computed(() => searchResults.value.length)

// 使用 store 中的工具函数
const getFullLocation = (location: any) => graphStore.getFullLocation(location)
const getTypeName = (typeId: string) => graphStore.getTypeName(typeId)
const getNodeName = (nodeId: string) => graphStore.getNodeName(nodeId)

// 执行搜索（实时）
const handleSearch = () => {
  if (!searchKeyword.value) {
    searchResults.value = []
    return
  }

  searching.value = true

  setTimeout(() => {
    performSearch()
    searching.value = false
  }, 50)
}

// 清除搜索
const handleClear = () => {
  searchResults.value = []
}

// 实际搜索逻辑
const performSearch = () => {
  const keyword = searchKeyword.value.toLowerCase().trim()
  if (!keyword) {
    searchResults.value = []
    return
  }

  let results: SearchResult[] = []

  switch (searchType.value) {
    case 'type':
      results = graphStore.allTypes
        .filter((type) => type.name.toLowerCase().includes(keyword))
        .map((type) => ({
          id: type.id,
          name: type.name || '(anonymous)',
          displayType: type.kind === 'struct' ? t('filter.struct') : t('filter.decorated'),
          type: type.kind === 'struct' ? 'struct' : 'decorated',
          kind: type.kind,
          location: type.location,
          fieldCount: type.fieldIds?.length || 0,
          ruleCount: graphStore.graphData?.typeToRules[type.id]?.length || 0,
          isExported: type.isExported,
          data: type,
        }))
      break

    case 'field':
      results = graphStore.allFields
        .filter((field) => field.name.toLowerCase().includes(keyword))
        .map((field) => {
          const inboundCount = graphStore.getInboundDataFlowCount(field.id)
          const outboundCount = graphStore.getOutboundDataFlowCount(field.id)

          // 获取所属类型信息
          const parentType = graphStore.graphData?.types[field.typeId]

          return {
            id: field.id,
            name: field.name,
            displayType: t('search.field'),
            type: 'field',
            parentType: parentType
              ? {
                  id: parentType.id,
                  name: parentType.name || '(anonymous)',
                  fullPath: parentType.id,
                }
              : undefined,
            location: field.location,
            inboundCount,
            outboundCount,
            preview: field.description ? truncateText(field.description, 60) : undefined,
            data: field,
          }
        })
      break

    case 'rule':
      results = graphStore.allRules
        .filter((rule) => rule.name.toLowerCase().includes(keyword))
        .map((rule) => {
          // 获取目标类型信息
          const targetType = graphStore.graphData?.types[rule.targetTypeId]

          return {
            id: rule.id,
            name: rule.name,
            displayType: t('search.rule'),
            type: 'rule',
            parentType: targetType
              ? {
                  id: targetType.id,
                  name: targetType.name || '(anonymous)',
                  fullPath: targetType.id,
                }
              : undefined,
            location: rule.location,
            fieldCount: rule.observedFieldPaths.length + rule.assignedFieldPaths.length,
            preview: `${t('stats.observedFields')} ${rule.observedFieldPaths.length}，${t('stats.assignedFields')} ${rule.assignedFieldPaths.length}`,
            data: rule,
          }
        })
      break

    case 'file':
      const fileTree = graphStore.fileTree
      const filesMap = new Map<
        string,
        {
          file: string
          types: TypeInfo[]
          count: number
          location?: any
        }
      >()

      const extractFileNodes = (nodes: any[]) => {
        nodes.forEach((node) => {
          if (node.isLeaf) {
            if (!filesMap.has(node.key)) {
              const typesList = (node.typeIds || [])
                .map((id: string) => graphStore.graphData?.types[id])
                .filter(Boolean) as TypeInfo[]

              filesMap.set(node.key, {
                file: node.key,
                types: typesList,
                count: typesList.length,
                location: typesList[0]?.location,
              })
            }
          } else if (node.children) {
            extractFileNodes(node.children)
          }
        })
      }

      extractFileNodes(fileTree)

      results = Array.from(filesMap.values())
        .filter((f) => {
          const fileName = f.file.split('/').pop() || f.file
          return fileName.toLowerCase().includes(keyword) || f.file.toLowerCase().includes(keyword)
        })
        .map((f) => ({
          id: f.file,
          name: f.file.split('/').pop() || f.file,
          displayType: t('search.file'),
          type: 'file',
          path: f.file,
          fileCount: f.count,
          location: { filePath: f.file },
          preview:
            f.types
              .slice(0, 3)
              .map((t) => t.name)
              .join(', ') + (f.types.length > 3 ? '...' : ''),
          data: {
            file: f.file,
            types: f.types,
            count: f.count,
          },
        }))
        .sort((a, b) => (b.fileCount || 0) - (a.fileCount || 0))
      break
  }

  searchResults.value = results
}

// 获取结果图标
const getResultIcon = (result: SearchResult) => {
  const iconMap: Record<string, any> = {
    struct: AppstoreOutlined,
    decorated: AppstoreOutlined,
    field: FieldStringOutlined,
    rule: ExperimentOutlined,
    file: FileOutlined,
  }
  return iconMap[result.type] || FileOutlined
}

// 获取图标样式类
const getIconClass = (result: SearchResult) => {
  const classMap: Record<string, string> = {
    struct: 'icon-struct',
    decorated: 'icon-decorated',
    field: 'icon-field',
    rule: 'icon-rule',
    file: 'icon-file',
  }
  return classMap[result.type] || 'icon-default'
}

// 获取标签颜色
const getTagColor = (result: SearchResult) => {
  const colorMap: Record<string, string> = {
    struct: 'blue',
    decorated: 'purple',
    field: 'cyan',
    rule: 'orange',
    file: 'green',
  }
  return colorMap[result.type] || 'default'
}

// 高亮匹配文本
const highlightMatch = (text: string) => {
  if (!searchKeyword.value) return text
  const regex = new RegExp(`(${searchKeyword.value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi')
  return text.replace(regex, '<span class="highlight">$1</span>')
}

// 截断文本
const truncateText = (text: string, maxLength: number) => {
  if (text.length <= maxLength) return text
  return text.substring(0, maxLength) + '...'
}

// 截断路径
const truncatePath = (path: string, maxLength: number) => {
  if (path.length <= maxLength) return path
  const parts = path.split('/')
  if (parts.length <= 2) return path.substring(0, maxLength) + '...'
  return '.../' + parts.slice(-2).join('/')
}

// 获取文件名
const getFileName = (filePath: string) => {
  return filePath?.split('/').pop() || filePath
}

// 处理结果点击 - 直接调用 graphStore 方法
const handleResultClick = (result: SearchResult) => {
  if (result.data) {
    if (result.type === 'struct' || result.type === 'decorated') {
      graphStore.selectNode(result.data)
      graphStore.highlightNodeEdges(result.data.id)

      // 激活详情面板
      props.params.containerApi?.getPanel('detail')?.focus()
    } else if (result.type === 'field') {
      graphStore.selectField(result.data)
      graphStore.highlightFieldEdges(result.data.id)

      // 激活详情面板
      props.params.containerApi?.getPanel('detail')?.focus()
    } else if (result.type === 'rule') {
      graphStore.highlightRuleEdges(result.data.id)
    } else if (result.type === 'file') {
      graphStore.highlightByFiles([result.data.file])
    }
  }
}

// 处理结果悬停 - 直接调用 graphStore 方法
const handleResultHover = (result: SearchResult, isHover: boolean) => {
  if (!isHover) return

  if (result.data) {
    if (result.type === 'struct' || result.type === 'decorated') {
      graphStore.highlightNodeEdges(result.data.id)
    } else if (result.type === 'field') {
      graphStore.highlightFieldEdges(result.data.id)
    } else if (result.type === 'rule') {
      graphStore.highlightRuleEdges(result.data.id)
    } else if (result.type === 'file') {
      graphStore.highlightByFiles([result.data.file])
    }
  }
}

// 监听搜索类型变化时自动搜索
watch(searchType, () => {
  if (searchKeyword.value) {
    handleSearch()
  }
})
</script>

<style scoped lang="scss">
.search-panel {
  height: 100%;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  padding: 12px;
  background: var(--theme-bg-panel, rgba(255, 255, 255, 0.85));

  .search-type-switch {
    display: flex;
    margin-bottom: 12px;

    :deep(.ant-radio-button-wrapper) {
      flex: 1;
      text-align: center;
      font-size: 12px;
    }
  }

  .search-input {
    margin-bottom: 12px;
  }

  .search-results {
    flex: 1;
    overflow: hidden;
    display: flex;
    flex-direction: column;
    min-height: 0;

    .results-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 12px;
      padding: 0 4px;

      .results-stats {
        display: flex;
        align-items: baseline;
        gap: 4px;

        .result-count {
          font-size: 18px;
          font-weight: 600;
          color: var(--theme-highlight, #1890ff);
        }

        .result-label {
          font-size: 12px;
          color: var(--theme-text-tertiary, #999);
        }
      }
    }

    .loading-state,
    .empty-state {
      flex: 1;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 12px;
      color: var(--theme-text-tertiary, #999);

      .empty-icon {
        font-size: 48px;
        color: var(--theme-text-tertiary, #d9d9d9);
      }

      span {
        font-size: 13px;
        color: var(--theme-text-tertiary, #999);
      }
    }

    .results-list {
      flex: 1;
      overflow: auto;

      .result-item {
        cursor: pointer;
        transition: background-color 0.2s ease;
        padding: 12px;
        border-radius: 8px;
        margin-bottom: 4px;
        background: var(--theme-bg-secondary, #fff);
        border: 1px solid var(--theme-border-light, #f0f0f0);

        &:hover {
          background: var(--theme-bg-secondary-hover, #f5f5f5);
          border-color: var(--theme-border-base, #d9d9d9);
        }

        .result-item-content {
          display: flex;
          gap: 12px;
          width: 100%;
        }

        .result-icon {
          flex-shrink: 0;
          width: 36px;
          height: 36px;
          display: flex;
          align-items: center;
          justify-content: center;
          border-radius: 8px;
          font-size: 18px;
          background: var(--theme-bg-tertiary, #f5f5f5);
          color: var(--theme-text-tertiary, #666);

          &.icon-struct {
            background: var(--theme-icon-struct-bg);
            color: var(--theme-icon-struct-color);
          }

          &.icon-decorated {
            background: var(--theme-icon-decorated-bg);
            color: var(--theme-icon-decorated-color);
          }

          &.icon-field {
            background: var(--theme-icon-field-bg);
            color: var(--theme-icon-field-color);
          }

          &.icon-rule {
            background: var(--theme-icon-rule-bg);
            color: var(--theme-icon-rule-color);
          }

          &.icon-file {
            background: var(--theme-icon-file-bg);
            color: var(--theme-icon-file-color);
          }
        }

        .result-main {
          flex: 1;
          min-width: 0;
        }

        .result-title {
          display: flex;
          align-items: center;
          flex-wrap: wrap;
          gap: 8px;
          margin-bottom: 6px;

          .result-name {
            font-size: 14px;
            font-weight: 500;
            color: var(--theme-text-primary, #333);

            :deep(.highlight) {
              background: var(--theme-search-highlight, #ffd591);
              font-weight: 600;
              padding: 0 2px;
              border-radius: 2px;
            }
          }

          .result-type-tag {
            margin: 0;
            font-size: 10px;
          }
        }

        .result-meta {
          display: flex;
          flex-direction: column;
          gap: 6px;
          font-size: 11px;
          margin-bottom: 4px;

          .meta-item {
            display: flex;
            align-items: center;
          }

          .meta-parent-type,
          .meta-path,
          .meta-location {
            display: inline-flex;
            align-items: center;
            gap: 4px;
            cursor: default;

            .meta-icon {
              font-size: 11px;
            }
          }

          .meta-parent-type {
            color: var(--theme-highlight, #1890ff);
            font-weight: 500;
          }

          .meta-path {
            font-family: monospace;
            color: var(--theme-text-tertiary, #666);
          }

          .meta-location {
            color: var(--theme-highlight, #1890ff);
          }

          .meta-stats-group {
            display: flex;
            flex-wrap: wrap;
            align-items: center;
            gap: 12px;
            margin-top: 2px;
          }

          .meta-stats {
            display: inline-flex;
            align-items: center;
            gap: 4px;
            color: var(--theme-icon-file-color);

            .meta-icon {
              font-size: 11px;
            }
          }
        }

        .result-preview {
          font-size: 11px;
          color: var(--theme-text-tertiary, #999);
          line-height: 1.4;
          margin-top: 6px;
          padding-top: 6px;
          border-top: 1px dashed var(--theme-border-light, #f0f0f0);

          .preview-text {
            display: block;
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
