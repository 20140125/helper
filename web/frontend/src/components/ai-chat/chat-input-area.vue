<template>
  <div class="ai-chat-input">
    <div
      class="ai-chat-input__box chat-ui-composer__box"
      :class="{ 'is-disabled': disabled }"
      @dragover.prevent
      @drop.prevent="onDrop"
    >
      <!-- 待发送图片缩略图：有附件时才出现，每张右上角带移除按钮 -->
      <div v-if="pendingImages.length > 0" class="ai-chat-input__attachments">
        <div v-for="(src, i) in pendingImages" :key="i" class="ai-chat-input__attachment">
          <img :src="src" :alt="t.aiChat.attachedImage" class="ai-chat-input__attachment-img" />
          <button
            type="button"
            class="ai-chat-input__attachment-remove"
            :title="t.aiChat.removeImage"
            :aria-label="t.aiChat.removeImage"
            @click="onRemoveImage(i)"
          >
            <t-icon name="close" size="12px" />
          </button>
        </div>
      </div>
      <!-- 待发送文档：本地读取的 md 正文随本轮消息提交，不写知识库 -->
      <div v-if="pendingDocuments.length > 0" class="ai-chat-input__docs">
        <div v-for="(doc, i) in pendingDocuments" :key="i" class="ai-chat-input__doc" :title="doc.name">
          <t-icon name="file" size="14px" />
          <span class="ai-chat-input__doc-name">{{ doc.name }}</span>
          <button
            type="button"
            class="ai-chat-input__doc-remove"
            :title="t.aiChat.removeDocument"
            :aria-label="t.aiChat.removeDocument"
            @click="onRemoveDocument(i)"
          >
            <t-icon name="close" size="12px" />
          </button>
        </div>
      </div>
      <t-textarea
        ref="textareaRef"
        v-model="input"
        class="ai-chat-input__textarea"
        :placeholder="t.aiChat.inputPlaceholder"
        :autosize="{ minRows: 3, maxRows: 6 }"
        :disabled="disabled || streaming"
        @focus="focused = true"
        @blur="focused = false"
        @keydown="onTextareaKeydown"
        @paste="onPaste"
      />
      <div class="ai-chat-input__inline-bar">
        <div class="ai-chat-input__inline-bar-left flex items-center gap-2">
          <!-- 指定能力选择器（工具恒开）：选「自动」由 AI 判断，或指定某个运维工具本轮只跑它 -->
          <t-popup
            v-model:visible="skillPopupOpen"
            trigger="click"
            placement="top-left"
            :overlay-style="{ minWidth: '200px', padding: '4px' }"
            :disabled="availableTools.length === 0"
          >
            <button
              type="button"
              class="ai-chat-input__model-btn"
              :class="{ 'is-pinned': Boolean(pinnedSkill) }"
              :aria-label="t.aiChat.selectSkill"
              :title="t.aiChat.skillTooltip"
              :disabled="availableTools.length === 0"
            >
              <span v-if="currentSkillIcon" class="ai-chat-input__skill-emoji">{{ currentSkillIcon }}</span>
              <t-icon v-else name="tools" class="ai-chat-input__model-icon" />
              <span class="ai-chat-input__model-label">{{ currentSkillLabel }}</span>
              <t-icon name="chevron-down" class="ai-chat-input__model-caret" />
            </button>
            <template #content>
              <div class="ai-chat-model-list">
                <div
                  class="ai-chat-model-item u-selectable-row"
                  :class="{ 'is-active': !pinnedSkill }"
                  @click="onSelectSkill('')"
                >
                  <div class="ai-chat-model-item__main flex-1 min-w-0">
                    <div class="ai-chat-model-item__title">
                      <span class="ai-chat-model-item__skill-emoji">🧠</span>
                      <span>{{ t.aiChat.skillAuto }}</span>
                    </div>
                    <div class="ai-chat-model-item__desc">{{ t.aiChat.skillAutoDesc }}</div>
                  </div>
                  <t-icon v-if="!pinnedSkill" name="check" class="ai-chat-model-item__check" />
                </div>
                <!-- 运维工具分组：新增的增删改工具（manage_rule / manage_logs …）也在这里 -->
                <div v-if="availableTools.length > 0" class="ai-chat-model-group">
                  {{ t.aiChat.toolGroupTitle }}
                </div>
                <div
                  v-for="tool in availableTools"
                  :key="tool.name"
                  class="ai-chat-model-item u-selectable-row"
                  :class="{ 'is-active': `tool:${tool.name}` === pinnedSkill }"
                  @click="onSelectSkill(`tool:${tool.name}`)"
                >
                  <div class="ai-chat-model-item__main flex-1 min-w-0">
                    <div class="ai-chat-model-item__title">
                      <span class="ai-chat-model-item__skill-emoji">{{ toolIcon(tool.name) }}</span>
                      <span>{{ tool.name }}</span>
                    </div>
                    <div class="ai-chat-model-item__desc">{{ toolDesc(tool) }}</div>
                  </div>
                  <t-icon
                    v-if="`tool:${tool.name}` === pinnedSkill"
                    name="check"
                    class="ai-chat-model-item__check"
                  />
                </div>
              </div>
            </template>
          </t-popup>

          <!-- 上传图片：点击唤起文件选择，选中的图片压缩后挂起到输入框上方 -->
          <t-tooltip :content="t.aiChat.attachImage" placement="top">
            <button
              type="button"
              class="ai-chat-input__tool-btn"
              :class="{ 'is-active': pendingImages.length > 0 }"
              :aria-label="t.aiChat.attachImage"
              @click="onPickImage"
            >
              <t-icon name="image" />
            </button>
          </t-tooltip>
          <input
            ref="fileInputRef"
            type="file"
            class="ai-chat-input__file hidden"
            accept="image/*"
            multiple
            @change="onFileChange"
          />

          <!-- 附加文档：选择或拖入 md，正文只随本轮消息发给贾维斯分析 -->
          <t-tooltip :content="t.aiChat.attachDocument" placement="top">
            <button
              type="button"
              class="ai-chat-input__tool-btn"
              :class="{ 'is-active': pendingDocuments.length > 0 }"
              :aria-label="t.aiChat.attachDocument"
              @click="onPickDocument"
            >
              <t-icon name="file" />
            </button>
          </t-tooltip>
          <input
            ref="docInputRef"
            type="file"
            class="ai-chat-input__file hidden"
            accept=".md,.markdown"
            multiple
            @change="onDocFileChange"
          />

          <!-- 联网搜索开关：点击切换 enableWebSearch；启用后 LLM 能看到 web_search 工具并按需调用智谱联网搜索 -->
          <t-tooltip :content="t.aiChat.enableWebSearch" placement="top">
            <button
              type="button"
              class="ai-chat-input__tool-btn"
              :class="{ 'is-active': enableWebSearch }"
              :aria-label="t.aiChat.enableWebSearch"
              :aria-pressed="enableWebSearch"
              @click="enableWebSearch = !enableWebSearch"
            >
              <t-icon name="internet" />
            </button>
          </t-tooltip>

          <!-- 规划模式开关：点击切换 enablePlanning。
               开启后 Agent 走 L3 流程：先产出执行计划 → 逐步调工具 → 收尾前自我反思，
               反思判定「未完成」时自动补跑，直到答透或达到反思轮次上限。 -->
          <t-tooltip :content="t.aiChat.enablePlanning" placement="top">
            <button
              type="button"
              class="ai-chat-input__tool-btn"
              :class="{ 'is-active': enablePlanning }"
              :aria-label="t.aiChat.enablePlanning"
              :aria-pressed="enablePlanning"
              @click="enablePlanning = !enablePlanning"
            >
              <t-icon name="task" />
            </button>
          </t-tooltip>

          <!-- 模型选择器（胶囊按钮 + 下拉面板） -->
          <t-popup
            v-model:visible="modelPopupOpen"
            trigger="click"
            placement="top-left"
            :overlay-style="{ minWidth: '220px', padding: '4px' }"
            :disabled="availableModels.length === 0"
          >
            <button
              type="button"
              class="ai-chat-input__model-btn"
              :aria-label="t.aiChat.selectModel"
              :title="t.aiChat.modelTooltip"
              :disabled="availableModels.length === 0"
            >
              <t-icon name="star" class="ai-chat-input__model-icon" />
              <span class="ai-chat-input__model-label">{{ currentModelLabel }}</span>
              <t-icon name="chevron-down" class="ai-chat-input__model-caret" />
            </button>
            <template #content>
              <div class="ai-chat-model-list">
                <template v-for="group in groupedModels" :key="group.key">
                  <div class="ai-chat-model-group ai-chat-model-group--models">
                    <span>{{ group.label }}</span>
                    <span class="ai-chat-model-group__count">{{ group.models.length }}</span>
                  </div>
                  <div
                    v-for="m in group.models"
                    :key="m.id"
                    class="ai-chat-model-item u-selectable-row"
                    :class="{ 'is-active': m.id === currentModel }"
                    @click="onSelectModel(m.id)"
                  >
                    <div class="ai-chat-model-item__main flex-1 min-w-0">
                      <div class="ai-chat-model-item__title">
                        <span>{{ m.label }}</span>
                        <span v-if="m.free" class="ai-chat-model-item__badge">
                          {{ t.aiChat.modelFree }}
                        </span>
                        <span v-else-if="m.bonusQuota" class="ai-chat-model-item__badge ai-chat-model-item__badge--bonus">
                          {{ t.aiChat.modelBonus }}
                        </span>
                      </div>
                      <div v-if="m.description" class="ai-chat-model-item__desc">
                        {{ m.description }}
                      </div>
                    </div>
                    <t-icon
                      v-if="m.id === currentModel"
                      name="check"
                      class="ai-chat-model-item__check"
                    />
                  </div>
                </template>
              </div>
            </template>
          </t-popup>

        </div>
        <div class="ai-chat-input__inline-bar-right">
          <!-- 接近字数上限时提示剩余空间，超限变红，避免「发送按钮灰掉但不知为何」 -->
          <span
            v-if="showLengthHint"
            class="ai-chat-input__length-hint"
            :class="{ 'is-over': isOverLimit }"
          >
            {{ input.length }}/{{ MAX_INPUT_LENGTH }}
          </span>
          <!-- 快捷键提示：只在输入过程中出现，不常驻占用工具栏 -->
          <span v-if="showKeyHint" class="ai-chat-input__key-hint">{{ t.aiChat.inputHint }}</span>
          <t-tooltip :content="streaming ? t.aiChat.stop : t.aiChat.send" placement="top">
            <t-button
              v-if="streaming"
              theme="danger"
              variant="outline"
              size="medium"
              shape="circle"
              :aria-label="t.aiChat.stop"
              @click="emit('stop')"
            >
              <template #icon><t-icon name="stop-circle" /></template>
            </t-button>
            <t-button
              v-else
              theme="primary"
              size="medium"
              shape="circle"
              :disabled="!canSend"
              :aria-label="t.aiChat.send"
              @click="emit('send')"
            >
              <template #icon><t-icon name="send" /></template>
            </t-button>
          </t-tooltip>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { INPUT_LENGTH_HINT_RATIO, MAX_INPUT_LENGTH } from '@/constants/ai-chat';
import { displayModelId } from '@/utils/ai-model-config';
import type { ChatDocument, LlmModelOption, LlmModelGroupSection } from '@/types/ai-chat';
import type { Locale } from '@/types/locale';

const props = defineProps<{
  /** i18n 翻译函数（由父组件通过 LocaleStore.t 传入，响应式） */
  t: Locale;
  /** 是否禁用整体（如健康检查未通过） */
  disabled: boolean;
  /** 是否处于流式响应中 */
  streaming: boolean;
  /** 是否允许发送（综合健康/输入非空/非流式等） */
  canSend: boolean;
  /** 可选模型列表 */
  availableModels: LlmModelOption[];
  /** 当前用户可用的 AI 工具列表（供「运维工具」分组使用） */
  availableTools: { name: string; description: string }[];
}>();

const emit = defineEmits<{
  /** 点击发送按钮 */
  (e: 'send'): void;
  /** 点击停止按钮（流式中） */
  (e: 'stop'): void;
  /** 用户选择了图片文件，交由父组件（model）压缩并挂起 */
  (e: 'pick-images', files: File[]): void;
  /** 移除指定下标的待发送图片 */
  (e: 'remove-image', index: number): void;
  /** 用户选择或拖入了文档文件，交由父组件（model）读取正文 */
  (e: 'pick-documents', files: File[]): void;
  /** 移除指定下标的待发送文档 */
  (e: 'remove-document', index: number): void;
}>();

/** 隐藏的文件选择器（点击图片按钮时程序化唤起） */
const fileInputRef = ref<HTMLInputElement | null>(null);

/** 隐藏的文档选择器（点击附加文档按钮时程序化唤起） */
const docInputRef = ref<HTMLInputElement | null>(null);

/** 输入框组件 ref（TDesign textarea expose focus，供抽屉打开后自动聚焦） */
const textareaRef = ref<{ focus: () => void } | null>(null);

/** 输入框是否聚焦（控制快捷键提示的显隐） */
const focused = ref(false);

/** 输入框文本（v-model，Vue 3.4+ defineModel 语法糖） */
const input = defineModel<string>('input', { required: true });

/** 是否启用联网搜索（v-model:enableWebSearch，Vue 3.4+ defineModel 语法糖） */
const enableWebSearch = defineModel<boolean>('enableWebSearch', { required: true });

/** 是否启用 L3 规划 + 反思（v-model:enablePlanning，Vue 3.4+ defineModel 语法糖） */
const enablePlanning = defineModel<boolean>('enablePlanning', { required: true });

/** 当前选中的模型 ID（v-model:currentModel，Vue 3.4+ defineModel 语法糖） */
const currentModel = defineModel<string>('currentModel', { required: true });

/** 模型选择器下拉面板开关状态（局部 UI 状态） */
const modelPopupOpen = ref(false);

/** 当前选中的技能 key（v-model:pinnedSkill，Vue 3.4+ defineModel 语法糖；空串 = 自动，由 AI 自行判断） */
const pinnedSkill = defineModel<string>('pinnedSkill', { required: true });

/** 待发送的图片 Data URL 列表（v-model:pendingImages，Vue 3.4+ defineModel 语法糖） */
const pendingImages = defineModel<string[]>('pendingImages', { required: true });

/** 待发送的文档正文（v-model:pendingDocuments，Vue 3.4+ defineModel 语法糖） */
const pendingDocuments = defineModel<ChatDocument[]>('pendingDocuments', { required: true });

/** 技能选择器下拉面板开关状态（局部 UI 状态） */
const skillPopupOpen = ref(false);

/** 是否接近 / 超过输入字数上限 */
const showLengthHint = computed<boolean>(() =>
  input.value.length >= MAX_INPUT_LENGTH * INPUT_LENGTH_HINT_RATIO);

/** 是否已超过输入字数上限（超限后发送按钮会被禁用） */
const isOverLimit = computed<boolean>(() => input.value.length > MAX_INPUT_LENGTH);

/** 快捷键提示：仅在可用且有输入 / 聚焦时出现，避免常驻噪音 */
const showKeyHint = computed<boolean>(() =>
  !props.disabled && !props.streaming && (focused.value || input.value.length > 0));

/**
 * 聚焦输入框（抽屉打开后由父组件调用）
 * @returns {void}
 */
const focusInput = (): void => { textareaRef.value?.focus(); };

defineExpose({ focus: focusInput });

/** 当前选中模型的展示名称（在可选列表中匹配，未匹配则退化为 ID、再退化为默认 placeholder） */
const currentModelLabel = computed((): string => {
  if (!currentModel.value) return props.t.aiChat.selectModel;
  const matched = props.availableModels.find((m) => m.id === currentModel.value);
  return matched?.label ?? displayModelId(currentModel.value);
});

/** 按配置组聚合的模型列表（保持后端返回顺序，未分组的模型归到「其它模型」） */
const groupedModels = computed<LlmModelGroupSection[]>(() => {
  const sections: LlmModelGroupSection[] = [];
  const index = new Map<string, LlmModelGroupSection>();
  props.availableModels.forEach((model) => {
    const key = model.groupId || '__other__';
    let section = index.get(key);
    if (!section) {
      section = {
        key,
        label: model.groupName || props.t.aiChat.modelOtherGroup,
        models: [],
      };
      index.set(key, section);
      sections.push(section);
    }
    section.models.push(model);
  });
  return sections;
});

/** 工具名 → emoji 的轻量映射（只覆盖语义明显的几类，其余用统一图标） */
const TOOL_ICONS: Record<string, string> = {
  query: '🔍',
  list: '📋',
  manage: '🛠️',
  create: '➕',
  update: '✏️',
  trigger: '⚡',
  send: '📤',
  annual_update: '🗓️',
  amap: '🗺️',
  translate: '🌐',
  delegate_task: '🧩',
  request_approval: '🕓',
  web_search: '🌍',
};

/**
 * 按工具名推导展示图标
 * @param {string} name - 工具名
 * @returns {string} emoji
 */
const toolIcon = (name: string): string => {
  if (TOOL_ICONS[name]) return TOOL_ICONS[name];
  const prefix = name.split('_')[0];
  return TOOL_ICONS[prefix] ?? '⚙️';
};

/**
 * 工具说明截断（后端 description 较长，下拉里只留前 42 字）
 * @param {{ name: string; description: string }} tool - 工具项
 * @returns {string} 截断后的说明
 */
const toolDesc = (tool: { name: string; description: string }): string => {
  const desc = (tool.description ?? '').trim();
  return desc.length > 42 ? `${desc.slice(0, 42)}…` : desc;
};

/**
 * 当前指定能力的展示名称（未指定时显示「自动」）
 * @description 兼容两种取值：`tool:<name>`，或空串自动模式
 */
const currentSkillLabel = computed((): string => {
  const pinned = pinnedSkill.value;
  if (!pinned) return props.t.aiChat.skillAuto;
  if (pinned.startsWith('tool:')) return pinned.slice('tool:'.length);
  return pinned;
});

/** 当前指定能力的 emoji 图标（未指定时为空串，按钮退化为通用图标） */
const currentSkillIcon = computed((): string => {
  const pinned = pinnedSkill.value;
  if (!pinned) return '';
  if (pinned.startsWith('tool:')) return toolIcon(pinned.slice('tool:'.length));
  return '';
});

/**
 * 指定能力并关闭下拉面板
 * @param {string} key - `tool:<name>`；空串表示取消指定（交给 AI 自行判断）
 * @returns {void}
 */
const onSelectSkill = (key: string): void => {
  pinnedSkill.value = key;
  skillPopupOpen.value = false;
};

/**
 * 处理输入框键盘事件（Enter 发送，Shift+Enter 换行，输入法组合期间放行）
 * @param {string} _value - 当前输入文本（t-textarea 的 onKeydown 第一参，此处不用）
 * @param {{ e: KeyboardEvent }} context - 事件上下文，原生键盘事件在 context.e
 * @returns {void}
 * @description 不能用 @keydown.enter.exact.prevent：Vue 的 withKeys 会把第一参当事件对象执行
 *              'key' in value，而 t-textarea 传的是字符串，会抛 TypeError 且回车发送失效
 */
const onTextareaKeydown = (_value: string, context: { e: KeyboardEvent }): void => {
  const event = context.e;
  if (event.key !== 'Enter' || event.shiftKey || event.ctrlKey || event.altKey || event.metaKey) return;
  if (event.isComposing || event.keyCode === 229) return;
  event.preventDefault();
  onEnter();
};

/**
 * 满足可发送条件时向上抛出发送事件
 * @returns {void}
 */
const onEnter = (): void => {
  if (props.canSend) {
    emit('send');
  }
};

/**
 * 点击图片按钮：唤起隐藏的文件选择器
 * @returns {void}
 */
const onPickImage = (): void => {
  fileInputRef.value?.click();
};

/**
 * 文件选择完成：把选中的文件交给父组件处理
 * @returns {void}
 * @description 读完立即清空 input.value，保证连续选择同一个文件也能再次触发 change
 */
const onFileChange = (): void => {
  const files = Array.from(fileInputRef.value?.files ?? []);
  if (fileInputRef.value) fileInputRef.value.value = '';
  if (files.length === 0) return;
  emit('pick-images', files);
};

/**
 * 粘贴截图：从剪贴板提取图片文件，交给父组件压缩挂起
 * @param {Event} event - 原生 paste 事件
 * @returns {void}
 * @description 与「选择图片」共用 attachImages 链路；不阻止默认粘贴，图文混排时文本仍可正常插入
 */
const onPaste = (event: Event): void => {
  if (props.disabled || props.streaming) return;
  const items = Array.from((event as ClipboardEvent).clipboardData?.items ?? []);
  const files = items
    .filter((item) => item.kind === 'file' && item.type.startsWith('image/'))
    .map((item) => item.getAsFile())
    .filter((file): file is File => file !== null);
  if (files.length === 0) return;
  emit('pick-images', files);
};

/**
 * 点击附加文档按钮：唤起隐藏的文件选择器
 * @returns {void}
 */
const onPickDocument = (): void => {
  docInputRef.value?.click();
};

/**
 * 文档选择完成：把文件交给父组件读取正文
 * @returns {void}
 */
const onDocFileChange = (): void => {
  const files = Array.from(docInputRef.value?.files ?? []);
  if (docInputRef.value) docInputRef.value.value = '';
  if (files.length === 0) return;
  emit('pick-documents', files);
};

/**
 * 拖入文件：仅处理 md 文档交给父组件，图片拖入沿用剪贴板/选择图片链路
 * @param {DragEvent} event - 原生 drop 事件
 * @returns {void}
 */
const onDrop = (event: DragEvent): void => {
  if (props.disabled || props.streaming) return;
  const files = Array.from(event.dataTransfer?.files ?? []);
  if (files.length > 0) emit('pick-documents', files);
};

/**
 * 点击文档标签上的移除按钮
 * @param {number} index - 待移除文档的下标
 * @returns {void}
 */
const onRemoveDocument = (index: number): void => {
  emit('remove-document', index);
};

/**
 * 点击缩略图右上角移除按钮
 * @param {number} index - 待移除图片的下标
 * @returns {void}
 */
const onRemoveImage = (index: number): void => {
  emit('remove-image', index);
};

/**
 * 选择模型并关闭下拉面板
 * @param {string} id - 模型 ID
 * @returns {void}
 */
const onSelectModel = (id: string): void => {
  currentModel.value = id;
  modelPopupOpen.value = false;
};
</script>

<style scoped>
@import "@/styles/components/ai-chat/chat-input-area.css";
</style>
