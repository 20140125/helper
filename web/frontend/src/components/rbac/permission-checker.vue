<template>
  <div class="permissions-section w-full" :class="{ 'permissions-section--readonly': readonly }">
    <!-- 顶部操作栏：全选 + 统计 -->
    <div class="permissions-toolbar">
      <t-checkbox
        :checked="isAllChecked"
        :indeterminate="isIndeterminate"
        :disabled="readonly"
        @change="(val: boolean) => emit('toggleAll', val)"
      >
        <span class="text-sm font-medium">{{ t.rbac.selectAll }}</span>
      </t-checkbox>
      <span class="permissions-count-inline muted-caption">
        {{ t.rbac.selectedCount(selectedCount, totalCount) }}
      </span>
    </div>
    <!-- 分组列表 -->
    <div class="permissions-group-list">
      <div v-for="(group, idx) in permissionGroups" :key="group.group_id" class="permissions-group">
        <div class="permissions-group-header" :class="{ 'permissions-group-header--first': idx === 0 }">
          <t-checkbox
            :checked="isGroupAllChecked(group)"
            :indeterminate="isGroupIndeterminate(group)"
            :disabled="readonly"
            @change="(val: boolean) => emit('toggleGroup', group, val)"
          >
            <span class="permissions-group-name u-section-title">{{ group.group_name }}</span>
          </t-checkbox>
          <span class="permissions-group-badge">{{ groupCheckedCount(group) }}/{{ group.items.length }}</span>
        </div>
        <div class="permissions-group-items">
          <label
            v-for="item in group.items"
            :key="item.code"
            class="permissions-item"
            :class="{ 'permissions-item--checked': modelValue.includes(item.code as string) }"
          >
            <t-checkbox
              :checked="modelValue.includes(item.code as string)"
              :disabled="readonly"
              @change="(val: boolean) => emit('toggle', item.code as string, val)"
            >
              <t-tooltip :content="item.description" placement="top">
                <span class="permissions-item-label">{{ item.label }}</span>
              </t-tooltip>
            </t-checkbox>
          </label>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import type { PermissionGroup } from '@/types/rbac';
import type { Locale } from '@/types/locale';

const props = defineProps<{
  /** i18n 翻译函数（由父组件通过 LocaleStore.t 传入，响应式） */
  t: Locale;
  /** 当前已选中的权限码列表 */
  modelValue: string[];
  /** 按分组归类的权限列表 */
  permissionGroups: PermissionGroup[];
  /** 所有可用权限码总数 */
  totalCount: number;
  /** 是否全部已勾选 */
  isAllChecked: boolean;
  /** 是否半选状态 */
  isIndeterminate: boolean;
  /** 检查某个分组是否全部勾选 */
  isGroupAllChecked: (group: PermissionGroup) => boolean;
  /** 检查某个分组是否部分勾选 */
  isGroupIndeterminate: (group: PermissionGroup) => boolean;
  /** 只读模式（仅展示，不可修改） */
  readonly?: boolean;
}>();

const emit = defineEmits<{
  /** 全选/全不选 */
  (e: 'toggleAll', checked: boolean): void;
  /** 切换某个分组 */
  (e: 'toggleGroup', group: PermissionGroup, checked: boolean): void;
  /** 切换单个权限 */
  (e: 'toggle', code: string, checked: boolean): void;
}>();

/** 当前已选数量 */
const selectedCount = computed(() => props.modelValue.length);

/** 计算分组内已勾选的权限数量 */
const groupCheckedCount = (group: PermissionGroup): number => {
  return group.items.filter((item) => props.modelValue.includes(item.code as string)).length;
};
</script>

<style scoped>
@import "@/styles/components/rbac/permission-checker.css";
</style>
