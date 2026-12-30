<template>
  <group-table-panel
    :title="group.group_name"
    icon="lock-on"
    icon-theme="amber"
    :count-text="t.rbac.permissionCount(group.items.length)"
    :empty-text="t.rbac.noPermissions"
    :items="group.items"
    :columns="columns"
    row-key="code"
    @row-click="$emit('row-click', $event)"
  >
      <!-- 权限码列 -->
      <template #code="{ row }">
        <code class="perm-code">{{ asPerm(row).code }}</code>
      </template>

      <!-- 类型列：view / edit 标签 -->
      <template #type="{ row }">
        <span
          class="perm-type-tag"
          :class="asPerm(row).type === 'view' ? 'is-view' : 'is-edit'"
        >
          {{ asPerm(row).type === 'view' ? t.rbac.typeView : t.rbac.typeEdit }}
        </span>
      </template>

      <!-- 路由列 -->
      <template #route="{ row }">
        <span v-if="!asPerm(row).route" class="perm-route-empty muted-caption">—</span>
        <code v-else class="perm-route">{{ asPerm(row).route }}</code>
      </template>
  </group-table-panel>
</template>

<script setup lang="ts">
import GroupTablePanel from '@/components/common/group-table-panel.vue';
import type { TableColumn } from '@/types/table';
import type { Locale } from '@/types/locale';
import type { PermissionGroup, PermissionMeta } from '@/types/rbac';
import type { TableRowData } from 'tdesign-vue-next';

defineEmits<{
  /** 点击表格行，透传 TDesign 行事件上下文 */
  (e: 'row-click', context: TableRowData): void;
}>();

defineProps<{
  /** i18n 翻译函数（由父组件通过 LocaleStore.t 传入，响应式） */
  t: Locale;
  /** 权限分组数据 */
  group: PermissionGroup;
  /** t-table 列定义（外部组装好的列描述符，仅含元信息：colKey/title/width 等） */
  columns: TableColumn[];
}>();

/**
 * 行数据类型断言 helper
 * @description 将 t-table 插槽透出的宽泛 TableRowData 收敛为 PermissionMeta，
 *              使模板中无需直接书写 as 断言（遵循"模板内禁用 as"规约）
 * @param {TableRowData} row 表格行数据（来源数据为 PermissionGroup.items，类型安全由数据源保证）
 * @returns {PermissionMeta} 权限元数据
 */
const asPerm = (row: TableRowData): PermissionMeta => row as unknown as PermissionMeta;
</script>

<style scoped>
@import "@/styles/components/rbac/permission-group-panel.css";
</style>
