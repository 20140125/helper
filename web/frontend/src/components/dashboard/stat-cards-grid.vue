<template>
  <div class="dashboard-card-flow">
    <!-- Web 服务 -->
    <service-status-card
      :label="t.dashboard.webService"
      :t="t"
      icon="server"
      :running="webRunning"
      :pids="[
        { label: t.dashboard.webService, pid: webPid },
        { label: t.dashboard.daemonProcess, pid: launcherPid },
      ]"
      :loading="webLoading"
      :show-controls="canEdit('web-service:view')"
      @start="emit('webStart')"
      @stop="emit('webStop')"
      @restart="emit('webRestart')"
    />

    <!-- 守护进程 -->
    <service-status-card
      :t="t"
      :label="t.dashboard.daemonProcess"
      :icon="statusStore.daemonRunning ? 'check-circle' : 'close-circle'"
      :running="statusStore.daemonRunning"
      :pids="[
        { label: t.dashboard.dailyReminder, pid: statusStore.daemonPid },
        { label: t.dashboard.annualScheduler, pid: statusStore.annualPid },
      ]"
      :loading="daemonLoading"
      :show-controls="canEdit('daemon:view')"
      @start="emit('daemonStart')"
      @stop="emit('daemonStop')"
      @restart="emit('daemonRestart')"
    />

    <!-- 服务器时间 -->
    <stat-card
      :label="t.dashboard.serverTime"
      theme="green"
      :value="displayServerTime"
      desc="Asia/Hong_Kong"
      icon="time"
    >
      <template #extra>
        <div class="flex flex-col gap-1.5 mt-3">
          <div class="flex items-center gap-2">
            <t-icon name="calendar" style="color: var(--accent-primary); opacity: 0.7;" size="13px" />
            <span class="text-xs" style="color: var(--text-muted);">{{ todayWeekday }}</span>
          </div>
          <div v-if="statusStore.daemonRunning && daemonUptime" class="flex items-center gap-2">
            <t-icon name="time" style="color: var(--accent-primary); opacity: 0.7;" size="13px" />
            <span class="text-xs" style="color: var(--text-muted);">{{ t.dashboard.processUptime(daemonUptime) }}</span>
          </div>
        </div>
      </template>
    </stat-card>

    <!-- 自定义规则 -->
    <info-stat-card
      :label="t.menu.rules"
      theme="indigo"
      :value="rulesStore.rules.length"
      :desc="t.dashboard.enabledRules(enabledRulesCount)"
      icon="filter"
      route-name="rules"
      :tags="ruleTypeSummary"
      :empty-text="t.rules.noRules"
    />

    <!-- 项目信息：紧跟自定义规则，填满同一网格行 -->
    <card-panel :title="t.dashboard.projectInfo" icon="folder" icon-theme="amber">
      <div class="flex flex-col gap-1.5">
        <div
          v-for="(item, index) in projectInfoItems"
          :key="item.label"
          class="flex items-center justify-between gap-2 text-xs px-3 py-1.5 rounded-lg"
          :style="index === 0
            ? 'background: var(--bg-hover); border: 1px solid var(--border-color);'
            : 'background: transparent; border: 1px solid var(--border-color);'"
        >
          <span style="color: var(--text-muted);">{{ item.label }}</span>
          <span class="font-mono text-right" style="color: var(--text-primary); max-width: 65%; word-break: break-all;">{{ item.value }}</span>
        </div>
      </div>
    </card-panel>

    <!-- 快捷操作：与项目信息同排在自定义规则之后 -->
    <card-panel :title="t.dashboard.shortcuts" icon="play-circle" icon-theme="green">
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <t-button
          v-for="item in shortcutItems"
          :key="item.route"
          variant="outline"
          block
          @click="emit('goTo', item.route)"
        >
          <template #icon><t-icon :name="item.icon" /></template>
          {{ item.label }}
        </t-button>
      </div>
      <p v-if="!shortcutItems.length" class="text-xs" style="color: var(--text-muted);">—</p>
    </card-panel>

    <!-- 服务器信息：占 2 列，与项目信息 / 快捷操作同排，宽度与其它卡片节奏一致 -->
    <card-panel :title="t.dashboard.serverInfo" icon="server" icon-theme="cyan" class="dashboard-flow-wide">
      <div v-if="statusStore.hostname" class="dashboard-flow-items">
        <div
          v-for="item in serverInfoItems"
          :key="item.label"
          class="dashboard-flow-item"
        >
          <span class="dashboard-flow-item__label">{{ item.label }}</span>
          <span class="dashboard-flow-item__value">{{ item.value }}</span>
        </div>
      </div>
      <p v-else class="text-xs" style="color: var(--text-muted);">—</p>
    </card-panel>
  </div>
</template>

<script setup lang="ts">
import type { Permission } from '@/types/permission';
import ServiceStatusCard from '@/components/dashboard/service-status-card.vue';
import InfoStatCard from '@/components/dashboard/info-stat-card.vue';
import StatCard from '@/components/common/stat-card.vue';
import CardPanel from '@/components/common/card-panel.vue';
import type { useStatusStore } from '@/stores/status';
import type { useRulesStore } from '@/stores/rules';
import type { Locale } from '@/types/locale';

defineProps<{
  /** i18n 翻译函数（由父组件通过 LocaleStore.t 传入，响应式） */
  t: Locale;
  /** 状态存储 */
  statusStore: ReturnType<typeof useStatusStore>;
  /** 规则存储 */
  rulesStore: ReturnType<typeof useRulesStore>;
  /** 是否有权限 */
  canEdit: (permission: Permission) => boolean;
  /** Web 服务是否运行中 */
  webRunning: boolean;
  /** Web服务PID */
  webPid: number | null;
  /** 启动器PID */
  launcherPid: number | null;
  /** Web 服务启停重启进行中，控制卡片按钮 loading */
  webLoading: boolean;
  /** 守护进程启停重启进行中，控制卡片按钮 loading */
  daemonLoading: boolean;
  /** 服务器信息展示条目（主机名 / 系统 / 内核 / 资源等） */
  serverInfoItems: Array<{ label: string; value: string }>;
  /** 显示服务器时间 */
  displayServerTime: string;
  /** 今天是周几 */
  todayWeekday: string;
  /** 守护进程运行时间 */
  daemonUptime: string;
  /** 启用的规则数量 */
  enabledRulesCount: number;
  /** 规则类型摘要 */
  ruleTypeSummary: Array<{type: string, label: string, count: number}>;
  /** 项目信息展示条目（来自首屏聚合与语言包） */
  projectInfoItems: Array<{ label: string; value: string }>;
  /** 快捷操作入口（已按权限过滤） */
  shortcutItems: Array<{ label: string; icon: string; route: string }>;
}>();

const emit = defineEmits<{
  /** 启动 Web 服务 */
  (e: 'webStart'): void;
  /** 停止 Web 服务 */
  (e: 'webStop'): void;
  /** 重启 Web 服务 */
  (e: 'webRestart'): void;
  /** 启动守护进程 */
  (e: 'daemonStart'): void;
  /** 停止守护进程 */
  (e: 'daemonStop'): void;
  /** 重启守护进程 */
  (e: 'daemonRestart'): void;
  /** 跳转到快捷操作指定页面 */
  (e: 'goTo', name: string): void;
}>();

</script>

<style scoped>
@import "@/styles/components/dashboard/stat-cards-grid.css";
</style>
