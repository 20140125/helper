<template>
  <div class="permission-progress">
    <div class="permission-progress__track">
      <div
        class="permission-progress__fill"
        :style="{ width: permissionPercent + '%', background: progressColor }"
      />
    </div>
    <span class="permission-progress__count">{{ count }} / {{ total }}</span>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';

const props = defineProps<{
  /** 已拥有的权限数量 */
  count: number;
  /** 全量权限数量 */
  total: number;
}>();

/** 权限覆盖率（0-100） */
const permissionPercent = computed(() =>
  props.total === 0 ? 0 : Math.round((props.count / props.total) * 100));

/** 进度条颜色：全部权限绿色，过半蓝色，少量琥珀色，无权限灰色 */
const progressColor = computed(() => {
  const percent = permissionPercent.value;
  if (percent === 100) return 'var(--accent-green, #22c55e)';
  if (percent > 50) return 'var(--accent-primary, #3b82f6)';
  if (percent > 0) return 'var(--accent-amber, #f59e0b)';
  return 'var(--text-muted)';
});
</script>

<style scoped>
@import "@/styles/components/rbac/permission-progress.css";
</style>
