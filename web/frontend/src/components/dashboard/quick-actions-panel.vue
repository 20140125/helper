<template>
  <div class="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
    <!-- 服务器信息 -->
    <card-panel :title="t.dashboard.serverInfo" icon="server" icon-theme="cyan">
      <div v-if="statusStore.hostname" class="flex flex-col gap-1.5">
        <div
          v-for="item in serverInfoItems"
          :key="item.label"
          class="flex items-center justify-between gap-2 text-xs px-3 py-1.5 rounded-lg"
          style="background: rgba(var(--accent-amber-rgb, 245, 158, 11), 0.06); border: 1px solid rgba(var(--accent-amber-rgb, 245, 158, 11), 0.15);"
        >
          <span style="color: var(--text-muted);">{{ item.label }}</span>
          <span class="font-mono text-right" style="color: var(--text-primary); max-width: 60%; word-break: break-all;">{{ item.value }}</span>
        </div>
      </div>
      <p v-else class="text-xs" style="color: var(--text-muted);">—</p>
    </card-panel>

  </div>
</template>

<script setup lang="ts">
import CardPanel from '@/components/common/card-panel.vue';
import type { Locale } from '@/types/locale';
import type { useStatusStore } from '@/stores/status';

defineProps<{
  /** i18n 翻译函数（由父组件通过 LocaleStore.t 传入，响应式） */
  t: Locale;
  /** 状态存储（源于 useStatusStore） */
  statusStore: ReturnType<typeof useStatusStore>;
  /** 服务器信息项列表（主机名 / 系统 / IP 等键值对） */
  serverInfoItems: Array<{ label: string; value: string }>;
}>();

</script>
