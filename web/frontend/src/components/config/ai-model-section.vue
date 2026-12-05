<template>
  <div class="ai-model-list flex flex-col gap-2">
    <div v-if="groups.length === 0 && !isAdding && !editingId" class="ai-model-list__empty">
      {{ t.config.noCustomModels }}
    </div>

    <!-- 明确展示脚本/定时任务实际使用的默认模型，避免只能靠猜第一个配置组 -->
    <div v-if="groups.length > 0" class="ai-model-default-hint">
      <t-icon name="info-circle" />
      <span>{{ t.config.modelDefaultHint }}：<strong>{{ defaultModelLabel }}</strong></span>
      <span class="ai-model-default-hint__tip u-text-muted">{{ t.config.modelDefaultHintTip }}</span>
    </div>

    <!-- 一组接口与 Key 下挂多个模型名称；编辑表单紧跟被编辑的组，避免看起来在别的组下面展开 -->
    <template v-for="group in groups" :key="group.id">
      <div class="ai-model-group" :class="{ 'is-editing': editingId === group.id }">
        <div class="ai-model-row">
          <div class="ai-model-info flex-1 min-w-0">
            <p class="ai-model-name u-item-title">{{ group.name }}</p>
            <p class="ai-model-meta u-mono-ellipsis">
              {{ group.baseUrl }} · {{ group.apiKey }} ·
              {{ group.memoryEnabled === false ? t.config.modelMemoryOff : t.config.modelMemoryOn }}
            </p>
          </div>
          <div v-if="canEdit" class="ai-model-actions u-icon-actions">
            <t-tooltip :content="t.common.edit">
              <t-button variant="text" size="large" @click="emit('edit-group', group)">
                <template #icon><t-icon name="edit" /></template>
              </t-button>
            </t-tooltip>
            <confirm-icon-button
              :content="t.config.deleteModelConfirm"
              :tooltip="t.common.delete"
              size="large"
              @confirm="emit('delete-group', group.id)"
            />
          </div>
        </div>
        <div class="ai-model-tags">
          <!-- 组级汇总：标签密集时比逐个弱化更扫得快；只在存在隐藏模型时出现 -->
          <t-tooltip v-if="hiddenModels(group).length > 0" :content="hiddenModelsHint(group)">
            <t-tag theme="warning" variant="light" size="small" class="ai-model-hidden-summary">
              <t-icon name="browse-off" size="12px" />
              {{ t.playground.schema.aiModelHiddenCount.replace('{count}', String(hiddenModels(group).length)) }}
            </t-tag>
          </t-tooltip>
          <!-- 隐藏模型仍留在配置页（可进编辑表单取消），只做降权展示，不做过滤 -->
          <template v-for="model in sortedModels(group)" :key="model.id">
            <t-tooltip v-if="model.hidden" :content="modelTagHint(model)">
              <t-tag
                class="ai-model-tag--hidden"
                :theme="model.isDefault ? 'primary' : 'default'"
                variant="light-outline"
                size="small"
              >
                <t-icon name="browse-off" size="12px" />
                {{ model.isDefault ? t.config.modelDefaultTag + model.label : model.label }}
              </t-tag>
            </t-tooltip>
            <t-tag
              v-else
              :theme="model.isDefault ? 'primary' : 'default'"
              variant="light-outline"
              size="small"
            >
              {{ model.isDefault ? t.config.modelDefaultTag + model.label : model.label }}
            </t-tag>
          </template>
        </div>
      </div>

      <!-- 与 Webhook 一致的行内编辑表单：只在被编辑的组下方展开 -->
      <ai-model-form
        v-if="editingId === group.id"
        class="ai-model-add-form ai-model-add-form--under mt-1"
        :model-value="form"
        :fields="fields"
        :t="t"
        :remote-models="remoteModels"
        :fetching="fetching"
        :testing-id="testingId"
        @update:model-value="emit('update:form', $event)"
        @set-ref="emit('set-form-ref', $event)"
        @fetch-models="emit('fetch-models')"
        @test-model="emit('test-model', $event)"
        @cancel="emit('cancel')"
        @submit="emit('submit')"
      />
    </template>

    <!-- 新增表单仍在所有配置组之后展开 -->
    <ai-model-form
      v-if="isAdding && !editingId"
      class="ai-model-add-form mt-1"
      :model-value="form"
      :fields="fields"
      :t="t"
      :remote-models="remoteModels"
      :fetching="fetching"
      :testing-id="testingId"
      @update:model-value="emit('update:form', $event)"
      @set-ref="emit('set-form-ref', $event)"
      @fetch-models="emit('fetch-models')"
      @test-model="emit('test-model', $event)"
      @cancel="emit('cancel')"
      @submit="emit('submit')"
    />
  </div>
</template>

<script setup lang="ts">
import ConfirmIconButton from '@/components/common/confirm-icon-button.vue';
import AiModelForm from './ai-model-form.vue';
import type { Locale } from '@/types/locale';
import { computed } from 'vue';
import type { AutoFormField } from '@/types/auto-form';
import type { AiModelEntry, AiModelGroup, RemoteModelOption } from '@/types/ai-model-config';

const props = defineProps<{
  /** i18n 翻译对象（由父组件通过 LocaleStore.t 传入，响应式） */
  t: Locale;
  /** 模型配置组列表 */
  groups: AiModelGroup[];
  /** 是否正在新增 */
  isAdding: boolean;
  /** 当前编辑的配置组 ID */
  editingId: string | null;
  /** 行内表单数据 */
  form: Record<string, unknown>;
  /** 行内表单字段 */
  fields: AutoFormField[];
  /** 从接口拉取到的候选模型 */
  remoteModels: RemoteModelOption[];
  /** 是否正在拉取模型列表 */
  fetching: boolean;
  /** 正在测试可用性的模型 ID */
  testingId: string;
  /** 是否可编辑 */
  canEdit: boolean;
}>();

const emit = defineEmits<{
  /** 编辑指定配置组 */
  (e: 'edit-group', group: AiModelGroup): void;
  /** 删除指定配置组 */
  (e: 'delete-group', id: string): void;
  /** 更新行内表单数据 */
  (e: 'update:form', val: Record<string, unknown>): void;
  /** 设置行内表单 ref */
  (e: 'set-form-ref', el: unknown): void;
  /** 从接口拉取模型列表 */
  (e: 'fetch-models'): void;
  /** 测试指定模型是否可用 */
  (e: 'test-model', modelId: string): void;
  /** 取消新增/编辑 */
  (e: 'cancel'): void;
  /** 提交行内表单 */
  (e: 'submit'): void;
}>();

/**
 * 卡片标签的展示顺序：可用模型在前、隐藏模型在后
 * @param {AiModelGroup} group - 配置组
 * @returns {AiModelEntry[]} 排序后的模型条目（不修改原数组）
 * @description 只影响只读卡片的渲染顺序，groups 数据与编辑表格顺序均不变；
 *   用两次 filter 拼接，保持两部分各自原有的相对顺序
 */
const sortedModels = (group: AiModelGroup): AiModelEntry[] => [
  ...group.models.filter((model) => !model.hidden),
  ...group.models.filter((model) => model.hidden),
];

/**
 * 取配置组内已隐藏的模型
 * @param {AiModelGroup} group - 配置组
 * @returns {AiModelEntry[]} 已隐藏的模型条目
 * @description 数据来自已保存的 groups，卡片只反映已生效状态；编辑表单里的勾选属于草稿
 */
const hiddenModels = (group: AiModelGroup): AiModelEntry[] =>
  group.models.filter((model) => model.hidden);

/**
 * 组级隐藏汇总的悬浮说明
 * @param {AiModelGroup} group - 配置组
 * @returns {string} 隐藏提示与被隐藏的模型 ID 列表
 */
const hiddenModelsHint = (group: AiModelGroup): string => [
  props.t.playground.schema.aiModelHiddenHint,
  ...hiddenModels(group).map((model) => model.id),
].join(' · ');

/**
 * 单个隐藏模型的悬浮说明
 * @param {AiModelEntry} model - 模型条目
 * @returns {string} 隐藏提示，测试失败时附上失败原因
 */
const modelTagHint = (model: AiModelEntry): string => {
  const parts = [props.t.playground.schema.aiModelHiddenHint];
  if (model.testResult && !model.testResult.ok && model.testResult.message) {
    parts.push(model.testResult.message);
  }
  return parts.join(' · ');
};

/** 当前默认模型的「配置组 / 模型」展示（未显式标记时回退到首个配置组的首个模型） */
const defaultModelLabel = computed((): string => {
  for (const group of props.groups) {
    const model = group.models.find((item) => item.isDefault);
    if (model) return `${group.name} / ${model.label}`;
  }
  const first = props.groups[0];
  return first?.models[0] ? `${first.name} / ${first.models[0].label}` : '';
});
</script>

<style scoped>
@import "@/styles/components/config/ai-model-section.css";
</style>
