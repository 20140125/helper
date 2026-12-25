import { ref } from 'vue';
import { defineStore } from 'pinia';
import { CityAreaService } from '@/services/city-area-service';
import { normalizeWeatherCityName } from '@/utils/city-area';
import type { CityArea, CityAreaInitialCache } from '@/types/city-area';

/** 前三级数据缓存键（只存约 3351 条省 / 市 / 区县，村级仍按父级懒加载） */
const CITY_AREAS_CACHE_KEY = 'helper-city-areas-initial-v1';

/** 缓存结构版本 */
const CITY_AREAS_CACHE_VERSION = 1;

/** 本地缓存有效期（6 小时）：过期后不阻塞页面，后台静默刷新 */
const CITY_AREAS_CACHE_TTL_MS = 6 * 60 * 60 * 1000;

/**
 * 读取 localStorage 中的前三级缓存
 * @returns {CityAreaInitialCache | null} 有效缓存，数据损坏 / 版本不符时返回 null
 * @description Store 创建时同步读取，保证刷新页面瞬间就有省 / 市 / 区县数据
 */
const readInitialCache = (): CityAreaInitialCache | null => {
  try {
    const raw = localStorage.getItem(CITY_AREAS_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CityAreaInitialCache;
    if (
      parsed.version !== CITY_AREAS_CACHE_VERSION
      || !Array.isArray(parsed.items)
      || parsed.items.length === 0
      || typeof parsed.items[0].code !== 'string'
    ) return null;
    return parsed;
  } catch {
    return null;
  }
};

/**
 * 五级行政区划全局 Store 类
 * @description 数据源 /api/city-areas（hp_city_areas），供配置页天气城市五级联动共享。
 *   前三级一次性加载并持久化到 localStorage，乡镇街道与村居社区按父级懒加载缓存于内存；
 *   getChildren 读取响应式缓存，可在 auto-form 渲染期间同步返回并触发补齐。
 */
export class CityAreasStore {
  // ==============================
  // 状态变量
  // ==============================

  /** 按父级 code 缓存的直接子级（'' 表示省级） */
  childrenByParent = ref<Record<string, CityArea[]>>({});

  /** 按 code 缓存的已加载节点，供名称与层级反查 */
  areasByCode = ref<Record<string, CityArea>>({});

  // ==============================
  // 依赖注入
  // ==============================

  private cityAreaService: CityAreaService = new CityAreaService();

  /** 已发起/完成的父级，避免渲染期间重复请求 */
  private pending = new Set<string>();

  /** 已完成加载的父级 */
  private loaded = new Set<string>();

  /** 前三级是否已加载（含本地缓存恢复） */
  private initialLoaded = false;

  /** 本地缓存写入时间戳 */
  private savedAt = 0;

  /** 创建时先恢复本地缓存，让首屏无需等待接口 */
  constructor() {
    const cached = readInitialCache();
    if (!cached) return;
    this.cacheAreas(cached.items);
    this.savedAt = cached.savedAt;
    this.initialLoaded = true;
  }

  // ==============================
  // 公共方法
  // ==============================

  /**
   * 初始化加载前三级全量数据
   * @returns {Promise<void>}
   * @description 供配置页 loadConfig 并发调用。命中本地缓存时立即返回（秒开），
   *   超过 TTL 时后台静默刷新；无缓存或缓存损坏时才阻塞等待接口
   */
  loadInitial = async (): Promise<void> => {
    if (this.pending.has('__initial')) return;
    if (this.initialLoaded) {
      if (Date.now() - this.savedAt >= CITY_AREAS_CACHE_TTL_MS) void this.refreshInitial();
      return;
    }
    await this.refreshInitial();
  };

  /**
   * 同步取某父级的直接子级（未加载时触发异步补齐）
   * @param {string} parent - 父级 code，空字符串取省级
   * @returns {CityArea[]} 已缓存的子级列表，未加载完成前为空数组
   */
  getChildren = (parent: string): CityArea[] => {
    const key = parent ?? '';
    if (!this.loaded.has(key) && !this.pending.has(key)) void this.ensureChildren(key);
    return this.childrenByParent.value[key] ?? [];
  };

  /**
   * 按父级懒加载直接子级
   * @param {string} parent - 父级 code
   * @returns {Promise<void>}
   */
  ensureChildren = async (parent: string): Promise<void> => {
    if (this.loaded.has(parent) || this.pending.has(parent)) return;
    this.pending.add(parent);
    try {
      const { code, data } = await this.cityAreaService.fetchAreas({ parent });
      if (code === 0 && data?.items) {
        this.cacheAreas(data.items);
        this.loaded.add(parent);
      }
    } catch {
      // 静默失败，不阻塞表单
    } finally {
      this.pending.delete(parent);
    }
  };

  /**
   * 由二级 code 得到天气接口使用的城市名
   * @param {string} cityCode - 二级行政区代码
   * @returns {string} 规范化城市名，未命中返回空字符串
   */
  getWeatherCityName = (cityCode: string): string => {
    const city = this.areasByCode.value[cityCode];
    if (!city || city.level !== 2) return '';
    const province = this.areasByCode.value[city.parentCode];
    return normalizeWeatherCityName(city.name, province?.name ?? '');
  };

  /**
   * 由已保存的天气城市名反查二级 code
   * @param {string} cityName - WEATHER_CITY_NAME 配置值
   * @returns {string} 二级行政区代码，未命中返回空字符串
   */
  findCityCodeByWeatherName = (cityName: string): string => {
    if (!cityName) return '';
    for (const area of Object.values(this.areasByCode.value)) {
      if (area.level !== 2) continue;
      const province = this.areasByCode.value[area.parentCode];
      if (normalizeWeatherCityName(area.name, province?.name ?? '') === cityName) return area.code;
    }
    return '';
  };

  /**
   * 由二级 code 反查一级 code
   * @param {string} cityCode - 二级行政区代码
   * @returns {string} 一级行政区代码，未命中返回空字符串
   */
  getProvinceCodeOfCity = (cityCode: string): string =>
    this.areasByCode.value[cityCode]?.parentCode ?? '';

  /**
   * 缓存搜索结果的一条完整链路
   * @param {CityArea[]} path - 从一级到目标级的节点（含目标节点）
   * @returns {void}
   * @description 只补节点索引与各父级的部分子级，刻意不标记 loaded：
   *   getChildren 仍会按父级拉取完整列表，随后覆盖这里的部分结果
   */
  cachePath = (path: CityArea[]): void => {
    const indexed = { ...this.areasByCode.value };
    const grouped = { ...this.childrenByParent.value };
    path.forEach((area) => {
      indexed[area.code] = area;
      const list = grouped[area.parentCode] ?? [];
      if (!list.some((item) => item.code === area.code)) {
        grouped[area.parentCode] = [...list, area];
      }
    });
    this.areasByCode.value = indexed;
    this.childrenByParent.value = grouped;
  };

  // ==============================
  // 私有方法
  // ==============================

  /** 从接口刷新前三级并写入 localStorage（并发复用同一个 pending） */
  private refreshInitial = async (): Promise<void> => {
    if (this.pending.has('__initial')) return;
    this.pending.add('__initial');
    try {
      const { code, data } = await this.cityAreaService.fetchAreas({ maxLevel: 3 });
      if (code === 0 && data?.items?.length) {
        this.cacheAreas(data.items);
        this.loaded.add('');
        this.initialLoaded = true;
        this.writeInitialCache(data.items);
      }
    } catch {
      // 静默失败：保留本地缓存 / 内存缓存，不影响主功能
    } finally {
      this.pending.delete('__initial');
    }
  };

  /** 持久化前三级数据，localStorage 不可用或超额时只保留内存缓存 */
  private writeInitialCache = (items: CityArea[]): void => {
    try {
      this.savedAt = Date.now();
      localStorage.setItem(CITY_AREAS_CACHE_KEY, JSON.stringify({
        version: CITY_AREAS_CACHE_VERSION,
        savedAt: this.savedAt,
        items,
      }));
    } catch {
      // 静默降级
    }
  };

  /** 把一批节点写入按父级 / 按 code 两份缓存 */
  private cacheAreas = (items: CityArea[]): void => {
    const grouped: Record<string, CityArea[]> = {};
    const indexed: Record<string, CityArea> = {};
    for (const item of items) {
      (grouped[item.parentCode] ??= []).push(item);
      indexed[item.code] = item;
    }
    this.childrenByParent.value = { ...this.childrenByParent.value, ...grouped };
    this.areasByCode.value = { ...this.areasByCode.value, ...indexed };
    Object.keys(grouped).forEach((parent) => this.loaded.add(parent));
  };
}

/**
 * 创建五级行政区划 Pinia Store
 * @description 将 CityAreasStore 类包装为 Pinia 可用的 Store
 */
export const useCityAreasStore = defineStore('city-areas', () => {
  const store = new CityAreasStore();

  return {
    childrenByParent: store.childrenByParent,
    areasByCode: store.areasByCode,
    loadInitial: store.loadInitial,
    getChildren: store.getChildren,
    ensureChildren: store.ensureChildren,
    getWeatherCityName: store.getWeatherCityName,
    findCityCodeByWeatherName: store.findCityCodeByWeatherName,
    getProvinceCodeOfCity: store.getProvinceCodeOfCity,
    cachePath: store.cachePath,
  };
});

/** Pinia Store 的对外接口，供 handler 注册表依赖注入 */
export type CityAreasStoreApi = ReturnType<typeof useCityAreasStore>;
