<template>
  <div class="city-area-search">
    <span class="city-area-search__label">
      <span class="city-area-search__required">*</span>{{ t.config.citySearchLabel }}
    </span>
    <div class="city-area-search__control">
      <t-select
        :value="value"
        size="large"
        filterable
        :loading="loading"
        :options="displayOptions"
        :placeholder="t.config.citySearchPlaceholder"
        :empty="t.config.citySearchEmpty"
        :loading-text="t.config.citySearchLoading"
        :disabled="disabled"
        :popup-props="{
          zIndex: 9527,
          overlayClassName: 'city-area-search__popup',
          overlayInnerStyle,
        }"
        @search="(word: string) => handleSearch(word)"
        @change="(val: string) => handleSelect(val)"
      />
      <span class="city-area-search__hint">{{ path ? `${t.config.citySearchCurrent}${path}` : t.config.citySearchTip }}</span>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { CityAreaService } from '@/services/city-area-service';
import { normalizeWeatherCityName } from '@/utils/city-area';
import type { CityAreaSearchItem, CityAreaSelectOption } from '@/types/city-area';
import type { Locale } from '@/types/locale';

const props = defineProps<{
  /** i18n 文案集合 */
  t: Locale;
  /** 当前天气城市名（由 Model 维护，直接作为 select 的受控值） */
  value: string;
  /** 当前定位的完整五级名称路径（由配置回显） */
  path?: string;
  /** 是否禁用（配置卡片非编辑态时只读） */
  disabled?: boolean;
}>();

const emit = defineEmits<{
  /** 选中搜索结果，携带从省级到目标节点的完整链路 */
  (e: 'select', item: CityAreaSearchItem): void;
}>();

const service = new CityAreaService();

/** 搜索结果选项（value 为匹配节点 code，label 为对应的天气城市名） */
const options = ref<CityAreaSelectOption[]>([]);

/** 当前搜索结果，供选中时按 code 反查链路 */
const items = ref<CityAreaSearchItem[]>([]);

/** 远程搜索加载中 */
const loading = ref(false);

/** 请求序号，丢弃过期响应避免竞态 */
let requestSeq = 0;

/** 下拉宽度跟随搜索输入框，长路径靠换行完整展示 */
const overlayInnerStyle = (trigger: HTMLElement): Record<string, string> => ({
  width: `${trigger.offsetWidth}px`,
  maxHeight: '520px',
});

/** 当前城市项 + 五级匹配结果；选中结果后受控值换成城市名，不会命中远程搜索的旧 label 缓存 */
const displayOptions = computed<CityAreaSelectOption[]>(() => [
  ...(props.value ? [{ value: props.value, label: props.value, title: props.value }] : []),
  ...options.value,
]);

/** 城市名变化（配置加载 / 选中结果 / 取消编辑）后清空残留搜索结果 */
watch(() => props.value, () => {
  items.value = [];
  options.value = [];
});

/**
 * 输入关键字后远程搜索（TDesign select 内置 300ms 输入防抖）
 * @param {string} word - 用户输入的地名片段
 * @returns {Promise<void>}
 */
const handleSearch = async (word: string): Promise<void> => {
  const keyword = word.trim();
  const seq = ++requestSeq;
  if (!keyword) {
    items.value = [];
    options.value = [];
    loading.value = false;
    return;
  }
  loading.value = true;
  try {
    const { code, data } = await service.searchAreas(keyword);
    if (seq !== requestSeq) return;
    const list = code === 0 ? data?.items ?? [] : [];
    const usable = list.filter((item) =>
      item.path.some((area) => area.level === 1) && item.path.some((area) => area.level === 2));
    items.value = usable;
    // 五级的每个匹配节点各占一项：下拉展示节点名 + 完整路径，选中后仍回显二级城市名
    options.value = usable.map((item) => {
      const province = item.path.find((area) => area.level === 1);
      const city = item.path.find((area) => area.level === 2);
      const cityName = normalizeWeatherCityName(city?.name ?? '', province?.name ?? '');
      const pathText = item.path.map((area) => area.name).join(' / ');
      return {
        value: item.code,
        label: cityName,
        title: pathText,
        content: `${item.name} · ${pathText}`,
      };
    }).filter((option) => option.label);
  } catch {
    if (seq === requestSeq) {
      items.value = [];
      options.value = [];
    }
  } finally {
    if (seq === requestSeq) loading.value = false;
  }
};

/**
 * 选中结果后交给 Model 更新天气城市名
 * @param {string} value - 选中项 value（匹配节点的行政区划代码）
 * @returns {void}
 */
const handleSelect = (value: string): void => {
  const item = items.value.find((entry) => entry.code === String(value));
  items.value = [];
  options.value = [];
  if (item) emit('select', item);
};
</script>

<style scoped>
@import "@/styles/components/config/city-area-search.css";
</style>

<!-- 下拉面板渲染在 body 上，scoped 样式命中不到，用全局块按浮层类名收敛 -->
<style>
@import "@/styles/components/config/city-area-search-global.css";
</style>
