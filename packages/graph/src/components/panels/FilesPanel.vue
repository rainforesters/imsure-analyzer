<template>
  <div class="files-panel">
    <!-- 无数据时显示空状态 -->
    <div v-if="!hasData" class="empty-state">
      <div class="empty-icon-wrapper">
        <FileOutlined class="empty-icon" />
      </div>
      <p class="empty-text">{{ t('files.noData') }}</p>
    </div>

    <!-- 有数据时显示文件树 -->
    <template v-else>
      <div class="stats-section">
        <div class="section-header">
          <span class="file-count-badge">{{ totalFileCount }} {{ t('files.files') }}</span>
          <a-button
            v-if="selectedFileKeys.length > 0"
            type="link"
            size="small"
            @click="clearSelection"
            class="clear-btn"
          >
            {{ t('files.clearSelection', { count: selectedFileCount }) }}
          </a-button>
        </div>

        <div class="file-tree-container">
          <div class="file-tree-wrapper">
            <a-tree
              :tree-data="fileTreeData"
              :default-expanded-keys="allDefaultExpandedKeys"
              :selected-keys="selectedFileKeys"
              :multiple="true"
              :show-icon="false"
              :block-node="true"
              :checkable="false"
              size="small"
              class="file-tree"
              @select="onFileSelect"
            >
              <template #title="{ title, fullPath, isLeaf, fileCount, typeCount }">
                <div class="tree-node-title" :title="fullPath || title">
                  <FolderOutlined v-if="!isLeaf" class="node-icon" />
                  <FileOutlined v-else class="node-icon" />
                  <span class="node-name">{{ title }}</span>

                  <span class="node-stats">
                    <span class="file-stat" v-if="!isLeaf">
                      <FileOutlined class="stat-icon" />
                      {{ fileCount || 0 }}
                    </span>
                    <span class="type-stat">
                      <PieChartOutlined class="stat-icon" />
                      {{ typeCount || 0 }}
                    </span>
                  </span>
                </div>
              </template>
            </a-tree>
          </div>
        </div>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { PieChartOutlined, FolderOutlined, FileOutlined } from '@ant-design/icons-vue'
import { useGraphStore } from '@/stores/graph'

const { t } = useI18n()
const graphStore = useGraphStore()

// 选中的文件 keys（本地状态，用于 UI）
const selectedFileKeys = ref<string[]>([])

// 使用 graphStore 的文件树数据
const fileTreeData = computed(() => graphStore.fileTree)

// 总文件数量
const totalFileCount = computed(() => graphStore.totalFileCount)

// 是否有数据（文件树非空且有文件）
const hasData = computed(() => {
  return fileTreeData.value.length > 0 && totalFileCount.value > 0
})

// 只计算选中的文件数量（不包括文件夹）
const selectedFileCount = computed(() => {
  if (!cachedNodeMap) return 0

  let count = 0
  for (const key of selectedFileKeys.value) {
    const node = cachedNodeMap.get(key)
    if (node && node.isLeaf) {
      count++
    }
  }
  return count
})

interface FileTreeNode {
  key: string
  title: string
  fullPath: string
  isLeaf: boolean
  children?: FileTreeNode[]
  fileCount?: number
  typeCount?: number
  filePath?: string
  typeIds?: string[]
}

// 获取所有节点的 keys（用于默认全部展开）
const allDefaultExpandedKeys = computed(() => {
  const keys: string[] = []

  const collectKeys = (nodes: FileTreeNode[]) => {
    nodes.forEach((node) => {
      if (!node.isLeaf) {
        keys.push(node.key)
        if (node.children && node.children.length > 0) {
          collectKeys(node.children)
        }
      }
    })
  }

  collectKeys(fileTreeData.value)
  return keys
})

// 存储树节点映射（每次选择时动态构建）
let cachedNodeMap: Map<string, FileTreeNode> | null = null

// 构建 key 到节点的映射
const buildNodeMap = (nodes: FileTreeNode[]): Map<string, FileTreeNode> => {
  const map = new Map<string, FileTreeNode>()
  const traverse = (nodeList: FileTreeNode[]) => {
    nodeList.forEach((node) => {
      map.set(node.key, node)
      if (node.children && node.children.length > 0) {
        traverse(node.children)
      }
    })
  }
  traverse(nodes)
  return map
}

// 获取节点的所有子节点 keys（包括自身）
const getAllDescendantKeys = (node: FileTreeNode): string[] => {
  const keys: string[] = [node.key]
  if (node.children) {
    node.children.forEach((child) => {
      keys.push(...getAllDescendantKeys(child))
    })
  }
  return keys
}

// 获取节点的所有祖先节点 keys
const getAllAncestorKeys = (key: string, nodeMap: Map<string, FileTreeNode>): string[] => {
  const ancestors: string[] = []
  let currentKey = key

  const findParent = (nodeKey: string): string | null => {
    for (const [nodeMapKey, node] of nodeMap.entries()) {
      if (node.children && node.children.some((child) => child.key === nodeKey)) {
        return nodeMapKey
      }
    }
    return null
  }

  while (true) {
    const parentKey = findParent(currentKey)
    if (!parentKey) break
    ancestors.push(parentKey)
    currentKey = parentKey
  }

  return ancestors
}

// 检查节点的所有子节点是否都被选中
const areAllChildrenSelected = (node: FileTreeNode, selectedSet: Set<string>): boolean => {
  if (!node.children || node.children.length === 0) {
    return false
  }

  return node.children.every((child) => {
    if (child.isLeaf) {
      return selectedSet.has(child.key)
    } else {
      return areAllChildrenSelected(child, selectedSet)
    }
  })
}

// 处理节点选中/取消选中（完整的父子节点联动）
const updateSelection = (
  clickedKey: string,
  currentSelection: Set<string>,
  nodeMap: Map<string, FileTreeNode>,
): Set<string> => {
  const clickedNode = nodeMap.get(clickedKey)
  if (!clickedNode) return currentSelection

  const newSelection = new Set(currentSelection)
  const isCurrentlySelected = currentSelection.has(clickedKey)

  if (!isCurrentlySelected) {
    // ========== 选中节点 ==========
    // 1. 选中当前节点及其所有子节点
    const descendantKeys = getAllDescendantKeys(clickedNode)
    descendantKeys.forEach((key) => newSelection.add(key))

    // 2. 更新祖先节点状态
    const ancestorKeys = getAllAncestorKeys(clickedKey, nodeMap)
    for (const ancestorKey of ancestorKeys) {
      const ancestorNode = nodeMap.get(ancestorKey)
      if (ancestorNode) {
        if (areAllChildrenSelected(ancestorNode, newSelection)) {
          newSelection.add(ancestorKey)
        }
      }
    }
  } else {
    // ========== 取消选中节点 ==========
    // 1. 取消当前节点及其所有子节点
    const descendantKeys = getAllDescendantKeys(clickedNode)
    descendantKeys.forEach((key) => newSelection.delete(key))

    // 2. 更新祖先节点状态
    const ancestorKeys = getAllAncestorKeys(clickedKey, nodeMap)
    for (const ancestorKey of ancestorKeys) {
      const ancestorNode = nodeMap.get(ancestorKey)
      if (ancestorNode) {
        if (areAllChildrenSelected(ancestorNode, newSelection)) {
          newSelection.add(ancestorKey)
        } else {
          newSelection.delete(ancestorKey)
        }
      }
    }
  }

  return newSelection
}

// 文件选中事件（支持按下 Ctrl/Command 时多选，并且保持父子节点联动）
const onFileSelect = (selectedKeys: any[], info: any) => {
  // 获取当前点击事件
  const event = info.nativeEvent

  // 判断是否按下了 Ctrl (Windows) 或 Command (Mac)
  const isMultiSelectModifierPressed = event.ctrlKey || event.metaKey

  // 构建节点映射
  cachedNodeMap = buildNodeMap(fileTreeData.value)
  const nodeMap = cachedNodeMap!

  // 获取当前点击的节点
  const clickedNode = info.node
  if (!clickedNode) return

  // 获取当前选中的集合
  let currentSelection = new Set(selectedFileKeys.value)

  // 判断当前节点是否已选中
  const isClickedNodeSelected = currentSelection.has(clickedNode.key)

  // 根据按键状态决定选择行为
  if (!isMultiSelectModifierPressed) {
    // 单选模式（没有按下 Ctrl/Command）
    if (
      isClickedNodeSelected &&
      currentSelection.size === getAllDescendantKeys(clickedNode).length
    ) {
      // 如果当前点击的节点已选中，且只选中了它及其子节点，则清空（取消选中）
      currentSelection.clear()
    } else {
      // 否则，只选中当前节点及其关联的父子节点
      // 先清空所有选中，再通过 updateSelection 选中当前节点及其关联节点
      currentSelection.clear()
      const newSelectionAfterClear = updateSelection(clickedNode.key, currentSelection, nodeMap)
      currentSelection = newSelectionAfterClear
    }
  } else {
    // 多选模式（按下了 Ctrl/Command）
    // 保留当前选中，只切换当前节点及其关联节点的状态
    currentSelection = updateSelection(clickedNode.key, currentSelection, nodeMap)
  }

  // 更新选中状态
  selectedFileKeys.value = Array.from(currentSelection)

  if (selectedFileKeys.value.length === 0) {
    // 清除所有高亮
    graphStore.clearHighlights()
    return
  }

  // 使用 graphStore 的高亮方法
  graphStore.highlightByFiles(selectedFileKeys.value)
}

// 清除选中
const clearSelection = () => {
  selectedFileKeys.value = []
  graphStore.clearHighlights()
}

// 监听 graphData 变化，清除选中状态
watch(
  () => graphStore.graphData,
  (newData, oldData) => {
    // 当数据变化时（包括首次加载），清除选中状态
    if (newData !== oldData) {
      selectedFileKeys.value = []
      cachedNodeMap = null
    }
  },
)

// 监听文件树数据变化，如果树结构变化，清除选中状态
watch(fileTreeData, () => {
  selectedFileKeys.value = []
  cachedNodeMap = null
})
</script>

<style scoped lang="scss">
.files-panel {
  height: 100%;
  display: flex;
  flex-direction: column;
  overflow: auto;
  padding: 12px;
  background: var(--theme-bg-panel, rgba(255, 255, 255, 0.85));

  // 空状态
  .empty-state {
    height: 100%;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    text-align: center;
    padding: 32px 20px;

    .empty-icon-wrapper {
      width: 80px;
      height: 80px;
      background: var(--theme-bg-secondary, #f5f5f5);
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      margin-bottom: 20px;

      .empty-icon {
        font-size: 40px;
        color: var(--theme-text-tertiary, #bfbfbf);
      }
    }

    .empty-text {
      color: var(--theme-text-tertiary, #999);
      margin-bottom: 0;
      font-size: 14px;
    }
  }

  // 有数据时显示正常内容
  .stats-section {
    flex: 1;
    display: flex;
    flex-direction: column;
    min-height: 0;
    margin-bottom: 0;

    .section-header {
      display: flex;
      align-items: center;
      gap: 12px;
      margin-bottom: 12px;
      padding: 0 0 8px 0;
      border-bottom: 1px solid var(--theme-border-light, #f0f0f0);
      flex-shrink: 0;

      .file-count-badge {
        font-size: 12px;
        font-weight: normal;
        color: var(--theme-text-tertiary, #999);
        background: var(--theme-bg-secondary, #f5f5f5);
        padding: 4px 8px;
        border-radius: 12px;
      }

      .clear-btn {
        font-size: 12px;
        padding: 0 8px;
        margin-left: auto;
        height: auto;
        color: var(--theme-highlight, #1890ff);
      }
    }

    .file-tree-container {
      flex: 1;
      min-height: 0;
      overflow: auto;

      .file-tree-wrapper {
        height: 100%;

        .file-tree {
          background: transparent;
          min-width: max-content;

          .tree-node-title {
            display: inline-flex;
            align-items: center;
            gap: 8px;
            font-size: 12px;
            white-space: nowrap;

            .node-icon {
              flex-shrink: 0;
              font-size: 12px;
              color: var(--theme-text-tertiary, #666);
            }

            .node-name {
              flex-shrink: 0;
              color: var(--theme-text-primary, #333);
              font-weight: 500;
            }

            .node-stats {
              display: inline-flex;
              align-items: center;
              gap: 8px;
              margin-left: 12px;
              flex-shrink: 0;

              .file-stat,
              .type-stat {
                display: inline-flex;
                align-items: center;
                gap: 4px;
                font-size: 11px;
                padding: 2px 6px;
                border-radius: 12px;

                .stat-icon {
                  font-size: 10px;
                }
              }

              .file-stat {
                background: var(--theme-file-stat-bg, #f6ffed);
                color: var(--theme-file-stat-color, #52c41a);
              }

              .type-stat {
                background: var(--theme-type-stat-bg, #e6f7ff);
                color: var(--theme-type-stat-color, #1890ff);
              }
            }
          }
        }
      }
    }
  }
}
</style>
