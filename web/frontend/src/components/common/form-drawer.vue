<template>
  <t-drawer
    v-model:visible="modelValue"
    :header="$slots.header ? undefined : header"
    :size="drawerSize"
    :footer="footer"
    attach="body"
    :close-btn="showHeaderClose"
    :confirm-btn="finalConfirmBtn"
    :cancel-btn="finalCancelBtn"
    :close-on-esc-keydown="closeOnEscKeydown"
    :close-on-overlay-click="closeOnOverlayClick"
    @confirm="$emit('confirm')"
    @close="$emit('close')"
  >
    <!-- header 具名 slot：父组件可完全自定义 header（覆盖 :header 字符串） -->
    <template v-if="$slots.header" #header>
      <slot name="header" />
    </template>
    <slot />
  </t-drawer>
</template>
<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { DRAWER_SIZE, FormMode } from '@/constants/form';
import type { Locale } from '@/types/locale';

const props = withDefaults(defineProps<{
  /** i18n 翻译函数（由父组件通过 LocaleStore.t 传入，响应式） */
  t: Locale;
  /** 抽屉标题 */
  header: string;
  /** 确认按钮 loading 状态 */
  loading?: boolean;
  /** 表单模式：Create=新增（默认），Edit=编辑，View=只读/保存 */
  mode?: FormMode;
  /** 确认按钮文案（显式覆盖 mode 映射，用于如"执行发送"等特殊文案） */
  confirmText?: string;
  /** 桌面端宽度，默认取 DRAWER_SIZE.FORM */
  desktopSize?: string;
  /** 移动端宽度，默认铺满视口 */
  mobileSize?: string;
  /** 是否为移动端；不传时组件自行按 768px 断点判断，避免调用方漏传导致窄抽屉 */
  isMobile?: boolean;
  /** 只读模式：true=隐藏确认按钮，显示关闭按钮 */
  readonly?: boolean;
  /** 取消按钮显式覆盖：传 null 彻底隐藏取消按钮（与 readonly + 自定义 header 关闭按钮配合使用） */
  cancelBtn?: null;
  /** 是否在 header 右上角显示 t-drawer 自带的关闭按钮，默认 false */
  showHeaderClose?: boolean;
  /** 是否渲染底部操作区，false 时彻底移除 footer 节点（纯展示型抽屉用），默认 true */
  footer?: boolean;
  /** 是否允许 ESC 键关闭，默认 true（与 TDesign 全局默认一致） */
  closeOnEscKeydown?: boolean;
  /** 是否允许点击遮罩关闭，默认 false（表单抽屉防误关；展示型可显式开启） */
  closeOnOverlayClick?: boolean;
}>(), {
  loading: false,
  mode: FormMode.Create,
  confirmText: '',
  desktopSize: DRAWER_SIZE.FORM,
  mobileSize: '100vw',
  readonly: false,
  cancelBtn: undefined,
  showHeaderClose: false,
  footer: true,
  closeOnEscKeydown: true,
  closeOnOverlayClick: false,
});

defineEmits<{
  /** 点击确认按钮 */
  (e: 'confirm'): void;
  /** 关闭抽屉（点击关闭/遮罩） */
  (e: 'close'): void;
}>();

/** 抽屉显示状态（v-model，Vue 3.4+ defineModel 语法糖） */
const modelValue = defineModel<boolean>({ required: true });

/** 768px 断点自动检测：所有抽屉共用同一移动端判定，调用方无需重复传参 */
const autoIsMobile = ref(false);
let mediaQuery: MediaQueryList | null = null;
const handleBreakpointChange = (event: MediaQueryListEvent | MediaQueryList): void => {
  autoIsMobile.value = event.matches;
};

onMounted(() => {
  mediaQuery = window.matchMedia('(max-width: 768px)');
  handleBreakpointChange(mediaQuery);
  mediaQuery.addEventListener('change', handleBreakpointChange);
});

onBeforeUnmount(() => {
  mediaQuery?.removeEventListener('change', handleBreakpointChange);
  mediaQuery = null;
});

const drawerSize = computed(() =>
  (props.isMobile ?? autoIsMobile.value) ? props.mobileSize : props.desktopSize);

/** 按优先级决定确认按钮文案：显式 confirmText > mode 自动映射 > 兜底 saveBtn */
const resolvedConfirmText = computed(() => {
  if (props.confirmText) return props.confirmText;
  const c = props.t.components;
  if (props.mode === FormMode.Edit) return c.confirmEdit;
  if (props.mode === FormMode.Create) return c.confirmCreate;
  return c.saveBtn;
});

const confirmBtn = computed(() => ({
  content: resolvedConfirmText.value,
  loading: props.loading,
  size: 'large' as const,
}));

/** 最终确认按钮配置：只读模式下隐藏确认按钮 */
const finalConfirmBtn = computed(() => {
  return props.readonly ? null : confirmBtn.value;
});

/** 最终取消按钮配置：cancelBtn=null 显式隐藏；否则只读模式下显示「关闭」，普通模式下显示「取消」 */
const finalCancelBtn = computed(() => {
  if (props.cancelBtn === null) {
    return null;
  }
  return {
    content: props.readonly ? props.t.common.close : props.t.common.cancel,
    size: 'large' as const,
  };
});
</script>
