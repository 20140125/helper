<template>
  <group-table-panel
    :title="group.label"
    icon="gift"
    icon-theme="secondary"
    :count-text="t.common.totalCount(group.items.length)"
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
      <template #dateRule="{ row }">
        <!-- 节日日期：农历带 lunar: 前缀，公历为 MM-DD；无有效日期时留占位 -->
        <t-tag
          v-if="getDateRuleText(row)"
          class="greeting-date-rule-tag"
          theme="primary"
          variant="light"
          size="small"
        >
          <t-icon name="calendar" size="12px" style="margin-right: 4px;" />
          <span>{{ getDateRuleText(row) }}</span>
        </t-tag>
        <span v-else class="u-text-muted">—</span>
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
  /** 取条目的日期列文本（农历含 lunar: 前缀，公历为 MM-DD） */
  getDateRuleText: (row: GreetingItem) => string;
  /** 表格单元格预览 HTML（单行 inline） */
  getRowPreviewHtml: (row: GreetingItem) => string;
  /** tooltip 渲染的完整 HTML */
  getRowFullHtml: (row: GreetingItem) => string;
}>();

const emit = defineEmits<{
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
