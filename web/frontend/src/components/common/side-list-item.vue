<template>
  <div
    class="side-list-item"
    :class="{ active: active }"
    @click="$emit('click')"
  >
    <!-- 左侧图标 -->
    <div class="side-list-item__icon">
      <slot name="icon">
        <t-icon :name="icon" size="15px" class="side-list-item__icon-inner" />
      </slot>
    </div>

    <!-- 中间内容 -->
    <div class="side-list-item__body flex-1 min-w-0">
      <p class="side-list-item__title">{{ title }}</p>
      <p v-if="size !== undefined || mtime || meta || $slots.meta" class="side-list-item__meta">
        <slot name="meta">
          <span v-if="size !== undefined">{{ formatSize(size) }}</span>
          <span v-if="size !== undefined && mtime"> · </span>
          <span v-if="mtime">{{ mtime }}</span>
          <span v-if="size === undefined && !mtime && meta">{{ meta }}</span>
        </slot>
      </p>
    </div>

    <!-- 右侧箭头 -->
    <t-icon name="chevron-right" size="14px" class="side-list-item__arrow u-muted-icon" />
  </div>
</template>

<script setup lang="ts">
import { formatSize } from '@/utils/format';

withDefaults(defineProps<{
  /** 是否选中 */
  active?: boolean;
  /** 图标名称（TDesign icon） */
  icon?: string;
  /** 图标颜色，默认 accent-secondary */
  iconColor?: string;
  /** 主标题 */
  title: string;
  /** 文件大小（字节），传入后自动格式化 */
  size?: number;
  /** 修改时间 */
  mtime?: string | null;
  /** 自定义副标题文本（size/mtime 均未传时显示） */
  meta?: string;
}>(), {
  active: false,
  icon: 'file',
  iconColor: '',
});

defineEmits<{
  /** 点击条目 */
  (e: 'click'): void;
}>();

</script>

<style scoped>
@import "@/styles/components/common/side-list-item.css";
</style>
