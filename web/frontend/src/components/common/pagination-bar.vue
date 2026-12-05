<template>
  <div v-if="show" class="u-pagination">
    <t-pagination
      v-model="page"
      :total="total"
      :page-size="pageSize"
      :total-content="showTotal"
      :page-size-options="pageSizeOptions"
      :show-page-size="showPageSize"
      :size="size"
      :disabled="disabled"
      @change="handleChange"
    />
  </div>
</template>
<script setup lang="ts">
import { computed } from 'vue';
import type { PageInfo } from 'tdesign-vue-next';

const props = withDefaults(defineProps<{
  /** 数据总条数 */
  total: number;
  /** 每页条数 */
  pageSize: number;
  /** 分页条尺寸 */
  size?: 'small' | 'medium' | 'large';
  /** 数据不足一页时是否隐藏分页条 */
  hideOnSinglePage?: boolean;
  /** 是否显示总条数文案 */
  showTotal?: boolean;
  /** 是否显示每页条数下拉 */
  showPageSize?: boolean;
  /** 每页条数下拉选项 */
  pageSizeOptions?: number[];
  /** 加载中禁用分页条 */
  disabled?: boolean;
}>(), {
  size: 'large',
  hideOnSinglePage: true,
  showTotal: false,
  showPageSize: false,
  pageSizeOptions: () => [10, 15, 20, 50, 100],
  disabled: false,
});

const emit = defineEmits<{
  /** 分页变化（页码或每页条数） */
  (e: 'change', pageInfo: PageInfo): void;
}>();

/** 当前页码（v-model:page，Vue 3.4+ defineModel 语法糖） */
const page = defineModel<number>('page', { required: true });

/** 是否显示分页条 */
const show = computed(() => !props.hideOnSinglePage || props.total > props.pageSize);

/** 转发分页变化给父组件 */
const handleChange = (pageInfo: PageInfo): void => {
  emit('change', pageInfo);
};
</script>
