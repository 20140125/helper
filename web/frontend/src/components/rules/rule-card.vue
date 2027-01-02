<template>
  <div
    class="rule-card"
    :class="{ 'rule-card--enabled': enabled && !disabled, 'rule-card--disabled': disabled, 'rule-card--testing': testing, 'rule-card--has-result': result }"
    @click="$emit('detail')"
  >
    <!-- 顶部渐变装饰线（hover 时显示） -->
    <div class="rule-card__top-line" />

    <!-- 卡片头部：名称 + 类型标签 + 开关 -->
    <div class="flex items-start justify-between gap-2 mb-3">
      <div class="flex items-center gap-2 flex-1 min-w-0">
        <!-- 拖拽排序把手（仅有编辑权限时显示，作为 Sortable 的 handle） -->
        <span v-if="showActions" class="rule-card__drag-handle u-drag-handle" :title="t.rules.dragSortHint" @click.stop>
          <t-icon name="drag-move" size="14px" />
        </span>
        <span class="rule-card__icon">{{ icon }}</span>
        <span class="text-sm font-semibold truncate" style="color: var(--text-primary);">{{ name }}</span>
      </div>
      <div class="flex items-center gap-2 shrink-0">
        <t-tag
          v-if="status?.label"
          :theme="status?.theme ?? 'default'"
          variant="light"
          size="small"
          :title="lastTriggeredAt ? t.rules.lastTriggeredAt + ': ' + lastTriggeredAt : t.rules.neverExecuted"
        >
          {{ status?.label }}
        </t-tag>
        <t-tag :theme="tagTheme" variant="light" size="small">{{ tagLabel }}</t-tag>
        <span v-if="showActions" class="flex items-center" @click.stop>
          <t-switch
            :value="enabled"
            size="small"
            @change="(val: boolean) => $emit('toggle', val)"
          />
        </span>
      </div>
    </div>

    <!-- 触发条件 + 执行时间 -->
    <div class="flex items-center gap-1.5 mb-2">
      <t-icon name="time" size="12px" style="color: var(--text-muted); flex-shrink: 0;" />
      <code class="rule-code text-xs">{{ condition }}</code>
      <span class="text-xs" style="color: var(--text-muted); margin-left: 4px;">{{ time }}</span>
    </div>

    <!-- 内容模式：模板 / 自定义内容 -->
    <div v-if="custom_content || templateLabel" class="flex items-center gap-1.5 mb-2">
      <t-tag v-if="custom_content" theme="warning" variant="light" size="small">✏️ 自定义</t-tag>
      <t-tag v-else-if="templateLabel" theme="success" variant="light" size="small">{{ templateLabel }}</t-tag>
      <t-tag v-if="todayTemplateLabel" theme="primary" variant="light" size="small">{{ todayTemplateLabel }}</t-tag>
      <span v-if="webhookCount > 0" class="flex items-center gap-0.5 text-xs" style="color: var(--text-muted);">
        <t-icon name="chat" size="12px" /> {{ webhookCount }} 个群
      </span>
    </div>

    <!-- 提醒内容 / 空状态 -->
    <p v-if="message" class="text-xs mb-3 line-clamp-2" style="color: var(--text-secondary); line-height: 1.6;">{{ message }}</p>
    <div
      v-else-if="!custom_content && !templateLabel"
      class="flex items-center gap-1.5 text-xs mb-3"
      style="color: var(--text-muted); opacity: 0.6;"
    >
      <t-icon name="file-paste" size="12px" />
      {{ t.rules.noContentHint }}
    </div>

    <!-- 脚本执行结果 -->
    <transition name="result">
      <div v-if="result" @click.stop>
        <script-result
          :t="t"
          :result="result"
          :label="name"
          :stdout="result.stdout"
          @clear="$emit('clearResult')"
        />
      </div>
    </transition>

    <!-- 底部：更新时间 + 操作按钮 -->
    <div class="flex items-center justify-between mt-auto pt-2 flex-wrap gap-2">
      <div class="flex items-center gap-2 text-xs" style="color: var(--text-muted);">
        <span v-if="created_at" :title="t.rules.createdAt + ': ' + created_at">🕐 {{ created_at }}</span>
        <span v-if="updated_at" :title="t.rules.updatedAt + ': ' + updated_at">✏️ {{ updated_at }}</span>
      </div>
      <div v-if="showActions" class="flex items-center gap-1" @click.stop>
        <t-tooltip :content="testing ? t.common.loading : t.common.test">
          <t-button
            variant="text"
            size="medium"
            :loading="testing"
            :disabled="testing"
            @click="$emit('test')"
          >
            <template #icon><t-icon name="play-circle" /></template>
          </t-button>
        </t-tooltip>
        <confirm-icon-button
          :content="t.rules.deleteConfirm"
          :tooltip="t.common.delete"
          size="medium"
          @confirm="$emit('delete')"
        />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import ConfirmIconButton from '@/components/common/confirm-icon-button.vue';
import ScriptResult from '@/components/common/script-result.vue';
import type { ScriptResultBase } from '@/types/common';
import type { Locale } from '@/types/locale';

/** 标签主题色（与 t-tag 主题保持一致） */
type TagTheme = 'default' | 'primary' | 'warning' | 'danger' | 'success';

withDefaults(defineProps<{
  /** i18n 翻译函数（由父组件通过 LocaleStore.t 传入，响应式） */
  t: Locale;
  /** 头部图标（emoji 或文本），默认 📅 */
  icon?: string;
  /** 规则名称（显示于卡片标题） */
  name: string;
  /** 类型标签文案（如"每周" / "每月"） */
  tagLabel?: string;
  /** 类型标签主题色 */
  tagTheme?: TagTheme;
  /** 规则启用状态 */
  enabled?: boolean;
  /** 是否禁用整个卡片（业务层黑名单 / 不可按状态） */
  disabled?: boolean;
  /** 触发条件表达式文案（如 cron / weekday 描述） */
  condition?: string;
  /** 执行时间，默认 09:00 */
  time?: string;
  /** 提醒文本内容 */
  message?: string;
  /** 是否使用自定义内容（true 显示"自定义"标签，false 显示模板名） */
  custom_content?: boolean;
  /** 模板类型显示名称（custom_content=false 时展示） */
  templateLabel?: string;
  /** 通知群数量 */
  webhookCount?: number;
  /** 创建时间文案 */
  created_at?: string;
  /** 最后修改时间文案 */
  updated_at?: string;
  /** 今日推送状态文案与标签主题（由当日推送留档派生） */
  status?: { label: string; theme: TagTheme };
  /** 今日按状态匹配到的模板名（*_all 规则预览，非触发日为空） */
  todayTemplateLabel?: string;
  /** 最后触发时间，用于状态标签的悬浮提示 */
  lastTriggeredAt?: string | null;
  /** 测试中状态（点击"测试"后的加载指示） */
  testing?: boolean;
  /** 脚本执行结果（传入后在卡片底部展开） */
  result?: ScriptResultBase | null;
  /** 是否显示操作按钮（启停开关、测试、删除与拖拽把手，权限控制） */
  showActions?: boolean;
}>(), {
  icon: '📅',
  tagLabel: '',
  tagTheme: 'primary',
  enabled: true,
  disabled: false,
  condition: '',
  time: '09:00',
  message: '',
  custom_content: false,
  templateLabel: '',
  webhookCount: 0,
  created_at: '',
  updated_at: '',
  lastTriggeredAt: null,
  testing: false,
  result: null,
  todayTemplateLabel: '',
  showActions: true,
});

defineEmits<{
  /** 点击卡片空白处查看规则详情 */
  (e: 'detail'): void;
  /** 切换启用状态，参数为新状态 */
  (e: 'toggle', val: boolean): void;
  /** 点击测试按钮 */
  (e: 'test'): void;
  /** 点击删除按钮（已走 popconfirm 确认） */
  (e: 'delete'): void;
  /** 清除脚本执行结果 */
  (e: 'clearResult'): void;
}>();
</script>

<style scoped>
@import "@/styles/components/rules/rule-card.css";
</style>
