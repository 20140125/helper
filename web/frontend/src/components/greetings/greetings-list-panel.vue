<template>
  <group-table-panel
    :title="group.label"
    icon="gift"
    icon-theme="secondary"
    :count-text="t.greetings.totalCount(group.items.length)"
    :empty-text="t.greetings.noItems"
    :items="group.items"
    :columns="columns"
    row-key="id"
    :bordered="false"
  >
      <template #group="{ row }">
        <t-tag theme="primary" variant="light-outline">{{ getGroupLabel(row.group) }}</t-tag>
      </template>
      <template #name="{ row }">
        <span v-if="row.name">{{ row.name }}</span>
        <span v-else style="color: var(--text-muted);">{{ t.greetings.noName }}</span>
      </template>
      <!-- eslint-disable vue/no-v-html -- 列表预览：内容经 greetings-model 渲染并已由 DOMPurify 净化 -->
      <template #preview="{ row }">
        <t-tooltip placement="top-left" :show-arrow="true" overlay-class-name="greeting-preview-tip">
          <template #content>
            <div class="greeting-preview-tip-body markdown-body" v-html="getRowFullHtml(row)" />
          </template>
          <span
            class="preview-cell markdown-body"
            v-html="getRowPreviewHtml(row)"
          />
        </t-tooltip>
      </template>
      <!-- eslint-enable vue/no-v-html -->
      <template #actions="{ row }">
        <div class="flex gap-2">
          <t-button
            v-if="canEdit(viewPermission)"
            variant="text"
            size="small"
            @click="emit('edit', row)"
          >
            <template #icon><t-icon name="edit" /></template>
          </t-button>
          <confirm-icon-button
            v-if="canEdit(viewPermission)"
            :content="t.greetings.deleteConfirm"
            @confirm="emit('delete', row.id)"
          />
        </div>
      </template>
  </group-table-panel>
</template>

<script setup lang="ts">
import ConfirmIconButton from '@/components/common/confirm-icon-button.vue';
import GroupTablePanel from '@/components/common/group-table-panel.vue';
import type { TableColumn } from '@/types/table';
import type { Locale } from '@/types/locale';
import type { GreetingItem, GreetingsGroup } from '@/types/greetings';
import type { Permission } from '@/types/permission';

interface GreetingsGroupBucket {
  group: GreetingsGroup;
  label: string;
  items: GreetingItem[];
}

defineProps<{
  /** i18n 翻译函数（由父组件通过 LocaleStore.t 传入，响应式） */
  t: Locale;
  /** 当前分组（类别 + 标签 + 条目列表） */
  group: GreetingsGroupBucket;
  /** t-table 列定义 */
  columns: TableColumn[];
  /** 权限校验函数：传入操作权限返回是否允许 */
  canEdit: (perm?: Permission) => boolean;
  /** 当前页面的查看权限标识 */
  viewPermission: Permission;
  /** 通过分组 key 取标签文案 */
  getGroupLabel: (group: GreetingsGroup) => string;
  /** 表格单元格预览 HTML（单行 inline） */
  getRowPreviewHtml: (row: GreetingItem) => string;
  /** tooltip 渲染的完整 HTML */
  getRowFullHtml: (row: GreetingItem) => string;
}>();

const emit = defineEmits<{
  /** 编辑条目 */
  (e: 'edit', row: GreetingItem): void;
  /** 删除条目，参数为条目 ID */
  (e: 'delete', id: string): void;
}>();
</script>

<style scoped>
@import "@/styles/components/greetings/greetings-list-panel-scoped.css";
</style>

<!-- 非 scoped：t-tooltip 的 overlay 在 body 下挂载，scoped 样式命中不到 -->
<style>
@import "@/styles/components/greetings/greetings-list-panel-global.css";
</style>
