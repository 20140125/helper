<template>
  <form-drawer
    v-model="visible"
    :t="t"
    :header="t.navigationAdmin.detailHeader"
    :footer="false"
    :close-on-overlay-click="true"
    @close="emit('close')"
  >
    <div v-if="detail">
      <div class="navigation-detail__hero">
        <div class="navigation-detail__head">
          <div v-if="iconName" class="navigation-detail__badge">
            <t-icon :name="iconName" />
          </div>
          <div class="navigation-detail__head-main">
            <div class="navigation-detail__title-row">
              <h2 class="navigation-detail__title">{{ title }}</h2>
              <t-tag size="small" variant="light" shape="round" :theme="enabled ? 'success' : 'warning'">
                {{ enabled ? t.common.yes : t.common.no }}
              </t-tag>
            </div>
            <code class="navigation-detail__code u-code-chip">{{ key }}</code>
          </div>
        </div>
        <p v-if="description" class="navigation-detail__desc">{{ description }}</p>
        <span class="muted-caption navigation-detail__hint">{{ t.navigationAdmin.changeViaJarvis }}</span>
      </div>

      <div class="navigation-detail__grid">
        <div v-for="field in fields" :key="field.label" class="u-meta-stack">
          <span class="navigation-detail__label muted-caption">{{ field.label }}</span>
          <span class="u-value-text" :class="{ 'navigation-detail__icon-value': field.icon }">
            <t-icon v-if="field.icon" :name="field.icon" />
            <t-tag v-if="field.tagTheme" size="small" variant="light" shape="round" :theme="field.tagTheme">
              {{ field.value }}
            </t-tag>
            <a
              v-else-if="field.link"
              class="u-path-link"
              :href="field.value"
              @click.prevent="goPath(field.value)"
            >
              {{ field.value }}<t-icon name="jump" />
            </a>
            <template v-else>{{ field.value || '—' }}</template>
          </span>
        </div>
      </div>

      <section v-if="detail.kind === 'item'" class="navigation-detail__section min-w-0">
        <div class="navigation-detail__label">{{ t.navigationAdmin.fieldTools }}</div>
        <div class="navigation-detail__tags">
          <t-tag v-for="tool in detail.item.coveredByTools" :key="tool" size="small" variant="outline">
            {{ tool }}
          </t-tag>
          <span v-if="!detail.item.coveredByTools.length" class="muted-caption">—</span>
        </div>
      </section>
    </div>
  </form-drawer>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useRouter } from 'vue-router';
import FormDrawer from '@/components/common/form-drawer.vue';
import type { NavigationDetail } from '@/types/navigation';
import type { Locale } from '@/types/locale';

const props = defineProps<{
  /** i18n 文案集合（由父组件通过 LocaleStore.t 传入，响应式） */
  t: Locale;
  /** 当前查看的导航详情（分组或页面入口），null 表示尚未选中 */
  detail: NavigationDetail | null;
}>();

const emit = defineEmits<{
  /** 关闭详情抽屉 */
  (e: 'close'): void;
}>();

/** 抽屉显示状态（v-model:visible，Vue 3.4+ defineModel 语法糖） */
const visible = defineModel<boolean>('visible', { required: true });

/** vue-router 实例（路径字段点击跳转） */
const vueRouter = useRouter();

/** 路径是否在前端路由表里，未注册的路径只展示文本，避免出现死链 */
const isRoutable = (path: string): boolean =>
  path.startsWith('/') && vueRouter.resolve(path).matched.length > 0;

/** 点击路径：关闭详情抽屉并走站内路由，避免整页刷新 */
const goPath = (path: string): void => {
  visible.value = false;
  emit('close');
  void vueRouter.push(path);
};

/** 解析 home.xxx / menu.xxx 形式的文案 key 为当前语言文案，缺失时返回空串 */
const localizedLabel = (key: string): string => {
  const [namespace, name] = key.includes('.') ? key.split('.', 2) : ['', key];
  const dict = (namespace === 'home' ? props.t.home : props.t.menu) as Record<string, string>;
  return dict[name] ?? dict[key] ?? '';
};

/** 详情标题：优先当前语言的文案，其次中文名，最后回退文案 key */
const title = computed((): string => {
  const detail = props.detail;
  if (!detail) return '';
  if (detail.kind === 'group') return localizedLabel(detail.group.labelKey) || detail.group.labelKey;
  return localizedLabel(detail.item.labelKey) || detail.item.labelZh || detail.item.labelKey;
});

/** 图标名：渲染对应的 TDesign 图标 */
const iconName = computed((): string => {
  const detail = props.detail;
  if (!detail) return '';
  return detail.kind === 'group' ? detail.group.icon : detail.item.icon;
});

/** 稳定标识：分组 key / 路由名 */
const key = computed((): string => {
  const detail = props.detail;
  if (!detail) return '';
  return detail.kind === 'group' ? detail.group.groupKey : detail.item.routeName;
});

/** 是否启用 */
const enabled = computed((): boolean => {
  const detail = props.detail;
  if (!detail) return false;
  return detail.kind === 'group' ? detail.group.enabled : detail.item.enabled;
});

/** 页面用途说明（分组无此字段） */
const description = computed((): string =>
  props.detail?.kind === 'item' ? props.detail.item.description : '');

/** 详情字段展示方式：图标、链接、布尔标签分别由组件渲染，其余为纯文本 */
interface DetailField {
  label: string;
  value: string;
  icon?: string;
  link?: boolean;
  tagTheme?: 'success' | 'default';
}

/** 详情字段列表：标题随语言切换，空值由模板统一显示占位符 */
const fields = computed((): DetailField[] => {
  const detail = props.detail;
  if (!detail) return [];
  const t = props.t.navigationAdmin;
  /** 布尔字段：用 t-tag 呈现是/否，主题色与导航列表一致 */
  const flag = (value: boolean): Pick<DetailField, 'value' | 'tagTheme'> => ({
    value: value ? props.t.common.yes : props.t.common.no,
    tagTheme: value ? 'success' : 'default',
  });
  if (detail.kind === 'group') {
    const g = detail.group;
    return [
      { label: t.colKey, value: g.groupKey },
      { label: t.colLabelKey, value: g.labelKey },
      { label: t.colIcon, value: g.icon, icon: g.icon },
      { label: t.colSort, value: String(g.sortOrder) },
      { label: t.colEnabled, ...flag(g.enabled) },
    ];
  }
  const i = detail.item;
  return [
    { label: t.colKey, value: i.routeName },
    { label: t.fieldPath, value: i.path, link: isRoutable(i.path) },
    { label: t.colLabelKey, value: i.labelKey },
    { label: t.colLabelZh, value: i.labelZh },
    { label: t.colIcon, value: i.icon, icon: i.icon },
    { label: t.colGroup, value: i.groupKey },
    { label: t.colSort, value: String(i.sortOrder) },
    { label: t.colMenu, ...flag(i.inMenu) },
    { label: t.fieldPermission, value: i.permissionCode },
    { label: t.fieldSuperAdmin, ...flag(i.superAdminOnly) },
    { label: t.colEnabled, ...flag(i.enabled) },
  ];
});
</script>

<style scoped>
@import "@/styles/components/navigation/navigation-detail-drawer.css";
</style>
