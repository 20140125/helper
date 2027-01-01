<template>
  <!--
    通用图片预览组件
    - 默认展示为固定尺寸缩略图，鼠标悬浮时显示半透明遮罩 + 预览提示
    - 点击任意位置（图片或遮罩）调用 t-image-viewer 打开全屏大图预览
    - 可通过 alwaysShowMask 让遮罩常亮显示（不依赖 hover）
    - 加载失败时展示可读兜底，不显示破图；站内静态地图附高德网页地图链接
    - 样式与交互细节均内聚于此，业务方只需传 src/alt/hoverText 等基础属性
  -->
  <!-- 外部 CDN 图片可能校验 Referer（如 B 站 i0.hdslb.com 会拒绝本站来源返回 403），缩略图与预览统一不发 Referer -->
  <div v-if="failed" class="image-previewer__fallback">
    <span>{{ failedText || alt }}</span>
    <a
      v-if="mapLink"
      :href="mapLink"
      target="_blank"
      rel="noopener noreferrer"
      class="image-previewer__fallback-link"
    >{{ openMapText }}</a>
  </div>
  <t-image-viewer
    v-else
    :images="[src]"
    class="image-previewer"
    image-referrerpolicy="no-referrer"
  >
    <template #trigger="{ open }">
      <div
        class="image-previewer__thumb"
        :class="{ 'image-previewer__thumb--always-mask': alwaysShowMask }"
        :style="containerStyle"
        @click="open"
      >
        <img
          :src="src"
          :alt="alt"
          class="image-previewer__img"
          :style="imageStyle"
          referrerpolicy="no-referrer"
          @error="failed = true"
        />
        <div class="image-previewer__hover">
          <span class="image-previewer__hover-inner">
            <t-icon name="browse" size="18px" />
            {{ hoverText }}
          </span>
        </div>
      </div>
    </template>
  </t-image-viewer>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';

const props = withDefaults(defineProps<{
  /** 图片 URL */
  src: string;
  /** 图片 alt 文本，便于无障碍与加载失败降级 */
  alt?: string;
  /** 容器/图片最大高度（纯数字视为 px，也支持任意合法 CSS 长度） */
  maxHeight?: string | number;
  /** 悬浮遮罩上的提示文字（支持业务侧国际化） */
  hoverText?: string;
  /** 图片缩放模式，对应 object-fit */
  fit?: 'contain' | 'cover' | 'fill' | 'none' | 'scale-down';
  /** 容器圆角 */
  radius?: string;
  /** 是否常亮显示遮罩（默认仅 hover 时显示） */
  alwaysShowMask?: boolean;
  /** 加载失败时的提示文案（由业务侧传 i18n 文案） */
  failedText?: string;
  /** 静态地图失败时「打开高德地图」链接文案 */
  openMapText?: string;
}>(), {
  alt: '',
  maxHeight: '100%',
  hoverText: '预览',
  fit: 'contain',
  radius: '16px',
  alwaysShowMask: false,
  failedText: '',
  openMapText: '',
});

/** 图片是否加载失败 */
const failed = ref(false);

/** src 变化时重置失败态，让重新挂载/换图可以正常重试 */
watch(() => props.src, () => { failed.value = false; });

/** 将 number 统一转为 px，string 原样透传 */
const toCssLength = (v: string | number): string => {
  return typeof v === 'number' ? `${v}px` : v;
};

const containerStyle = computed(() => ({
  maxHeight: toCssLength(props.maxHeight),
  borderRadius: props.radius,
}));

const imageStyle = computed(() => ({
  maxHeight: toCssLength(props.maxHeight),
  objectFit: props.fit,
}));

/**
 * 静态地图代理失败时的兜底路径
 * @description 从 /api/amap-static-map 的 location 参数取首个坐标，拼高德 URI 标记链接；
 *   URI API 不需要 Web 服务 Key，Key 无静态地图权限时用户仍能看到位置
 */
const mapLink = computed<string>(() => {
  if (!props.src.startsWith('/api/amap-static-map?')) return '';
  const location = new URL(props.src, window.location.origin).searchParams.get('location') ?? '';
  const coord = location.split('|')[0];
  return /^\d{1,3}(\.\d+)?,\d{1,3}(\.\d+)?$/.test(coord)
    ? `https://uri.amap.com/marker?position=${coord}`
    : '';
});
</script>

<style scoped>
@import "@/styles/components/common/image-previewer.css";
</style>
