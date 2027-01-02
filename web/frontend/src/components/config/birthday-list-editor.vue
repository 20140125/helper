<template>
  <div class="birthday-editor" :class="{ 'birthday-editor--editing': !disabled }">
    <!-- 浏览态：统一按「姓名 + 历法标签 + 日期 + 倒计时」展示，农历由 date_utils.py 换算 -->
    <template v-if="disabled">
      <p v-if="!rows.length" class="birthday-editor__empty">{{ t.birthdayListEmpty(common.edit) }}</p>
      <ul v-else class="birthday-editor__list">
        <li v-for="row in rows" :key="row.id" class="birthday-editor__item">
          <span class="birthday-editor__name">{{ row.name || '—' }}</span>
          <span class="birthday-editor__tag">{{ row.calendar === 'lunar' ? t.birthdayLunar : t.birthdaySolar }}</span>
          <span class="birthday-editor__date">{{ getBirthdayDateText(row) }}</span>
          <span v-if="row.raw" class="birthday-editor__warn">{{ t.birthdayErrorRaw }}（{{ row.raw }}）</span>
          <span v-else class="birthday-editor__hint">{{ hintOf(row) }}</span>
        </li>
      </ul>
    </template>

    <!-- 编辑态：一人一行，只填姓名 + 一个日期选择器 -->
    <template v-else>
      <div v-for="(row, index) in rows" :key="row.id" class="birthday-editor__row">
        <div class="birthday-editor__fields">
          <t-input
            :value="row.name"
            :placeholder="t.birthdayNamePlaceholder"
            :maxlength="30"
            size="small"
            class="birthday-editor__name-input"
            @change="(val: string) => updateRow(index, { name: String(val ?? '') })"
          />
          <t-date-picker
            :value="row.month && row.day ? `${row.month}-${row.day}` : undefined"
            mode="date"
            format="MM-DD"
            :allow-input="true"
            :placeholder="t.birthdayDatePlaceholder"
            :popup-props="{ zIndex: 9527, overlayClassName: 'birthday-editor__date-popup' }"
            size="small"
            class="birthday-editor__date-picker"
            @change="(val: string) => changeDate(index, String(val ?? ''))"
          />
          <t-button
            variant="text"
            theme="danger"
            size="small"
            :title="t.birthdayRemove"
            @click="removeRow(index)"
          >
            <template #icon><t-icon name="delete" /></template>
          </t-button>
        </div>
        <p v-if="issueText(index)" class="birthday-editor__error">{{ issueText(index) }}</p>
      </div>
      <t-button variant="outline" size="small" @click="addRow">
        <template #icon><t-icon name="add" /></template>
        {{ t.birthdayAdd }}
      </t-button>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useLocaleStore } from '@/stores/locale';
import { createConfigService } from '@/services/config-service';
import type { BirthdayLunarPreview } from '@/types/config';
import {
  getBirthdayDateText,
  getSolarDaysLeft,
  parseBirthdayList,
  serializeBirthdayList,
  validateBirthdayEntries,
} from '@/utils/birthday-list';
import type { BirthdayEntry, BirthdayIssueCode, BirthdayRow } from '@/types/birthday';

const props = defineProps<{
  /** 是否禁用（配置卡片非编辑态时只读） */
  disabled?: boolean;
  /** 是否展示逐行校验错误（保存校验不通过后才打开） */
  showErrors?: boolean;
}>();

/** 生日列表原始串（v-model，Vue 3.4+ defineModel 语法糖） */
const listModel = defineModel<string>({ required: true });

const localeStore = useLocaleStore();
const t = computed(() => localeStore.t.config);
const common = computed(() => localeStore.t.common);

/** 行唯一标识序号，仅用于列表渲染 */
let rowSeq = 0;
const toRow = (entry: BirthdayEntry): BirthdayRow => ({ ...entry, id: `birthday-row-${++rowSeq}` });

/** 编辑中的行数据 */
const rows = ref<BirthdayRow[]>([]);

/** 未填写任何内容的行不写入配置串，避免半成品污染原值 */
const isFilled = (row: BirthdayRow): boolean =>
  Boolean(row.name.trim() || row.month || row.day || row.year || row.raw);
const persisted = (): string => serializeBirthdayList(rows.value.filter(isFilled));

/** 外部值变化（配置加载 / 取消编辑）时重新解析，编辑中自身 emit 的值不重复覆盖输入焦点 */
watch(() => listModel.value, (raw) => {
  if (persisted() === (raw ?? '')) return;
  rows.value = parseBirthdayList(raw ?? '').map(toRow);
}, { immediate: true });

const sync = (): void => {
  listModel.value = persisted();
};

const issues = computed(() => validateBirthdayEntries(rows.value));

const errorText = (code: BirthdayIssueCode): string => ({
  name: t.value.birthdayErrorName,
  date: t.value.birthdayErrorDate,
  raw: t.value.birthdayErrorRaw,
  duplicate: t.value.birthdayErrorDuplicate,
})[code] ?? '';

/** 逐行错误文案，仅在保存校验不通过后展示 */
const issueText = (index: number): string => {
  if (!props.showErrors) return '';
  const issue = issues.value.find((item) => item.index === index);
  if (!issue) return '';
  const row = rows.value[index];
  return issue.code === 'raw' && row ? `${errorText(issue.code)}（${row.raw}）` : errorText(issue.code);
};

/** 农历生日换算结果（与后端 `姓名|lunar:MM-DD` 键一致），进入浏览态时加载 */
const lunarPreview = ref<Record<string, BirthdayLunarPreview>>({});
const previewKey = (row: BirthdayRow): string => `${row.name.trim()}|lunar:${row.month}-${row.day}`;

/** 换算失败 / 接口不可用时不报错，清空预览让界面回退到「每年自动换算」说明 */
const loadLunarPreview = async (): Promise<void> => {
  try {
    const res = await createConfigService().fetchBirthdayPreview();
    lunarPreview.value = res.data?.preview ?? {};
  } catch {
    lunarPreview.value = {};
  }
};
watch(() => props.disabled, (disabled) => {
  if (disabled) void loadLunarPreview();
}, { immediate: true });

/** 浏览态说明：农历与公历都显示倒计时，农历换算取不到时回退说明文案 */
const hintOf = (row: BirthdayRow): string => {
  if (row.raw) return '';
  const days = row.calendar === 'lunar'
    ? lunarPreview.value[previewKey(row)]?.daysLeft ?? null
    : getSolarDaysLeft(row);
  if (days === null) return row.calendar === 'lunar' ? t.value.birthdayLunarHint : '';
  return days === 0 ? t.value.birthdayToday : t.value.birthdayDaysLeft(days);
};

const updateRow = (index: number, patch: Partial<BirthdayEntry>): void => {
  const row = rows.value[index];
  if (!row) return;
  rows.value[index] = { ...row, ...patch, raw: '' };
  sync();
};

/** 日期选择器返回 MM-DD，按农历月日保存，每年由脚本换算成当年公历 */
const changeDate = (index: number, value: string): void => {
  const [month = '', day = ''] = value.split('-');
  updateRow(index, { calendar: 'lunar', month, day, year: '' });
};

const addRow = (): void => {
  rows.value.push(toRow({
    name: '', calendar: 'lunar', month: '', day: '', year: '', userId: '', raw: '',
  }));
};

const removeRow = (index: number): void => {
  rows.value.splice(index, 1);
  sync();
};
</script>

<style scoped>
@import "@/styles/components/config/birthday-list-editor.css";
</style>

<!-- 日期弹层渲染在 body 上，scoped 样式命中不到，用全局块按浮层类名收敛 -->
<style>
@import "@/styles/components/config/birthday-list-editor-global.css";
</style>
