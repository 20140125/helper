import type { AutoFormOption } from '@/types/auto-form';
import type { CityArea } from '@/types/city-area';

/** 二级中的占位名称（无实际城市名，天气城市取省级简称） */
const PLACEHOLDER_CITY_NAMES = /^(市辖区|县|省直辖县级行政区划|自治区直辖县级行政区划)$/;

/** 省级名称后缀（去掉后得到天气接口常用的城市简称） */
const PROVINCE_SUFFIX = /(壮族自治区|回族自治区|维吾尔自治区|自治区|特别行政区|省|市)$/;

/**
 * 把行政区划节点转成 auto-form 下拉选项
 * @param {CityArea[]} areas - 节点列表
 * @returns {AutoFormOption[]} 下拉选项
 */
export const toAreaOptions = (areas: CityArea[]): AutoFormOption[] =>
  areas.map((area) => ({ value: area.code, label: area.name }));

/**
 * 把二级行政区名称规范化为天气接口使用的城市名
 * @param {string} cityName - 二级行政区名称（如「石家庄市」「市辖区」）
 * @param {string} provinceName - 所属一级行政区名称（如「北京市」「河北省」）
 * @returns {string} 天气城市名（如「石家庄」「北京」），空输入返回空字符串
 * @description 公开数据源的直辖市二级为「市辖区」，省直辖县级为占位名，需回退到省级简称；
 *   其余城市去掉尾部「市」，与原有 WEATHER_CITY_NAME 取值习惯保持一致
 */
export const normalizeWeatherCityName = (cityName: string, provinceName: string): string => {
  if (!cityName) return '';
  if (PLACEHOLDER_CITY_NAMES.test(cityName)) return provinceName.replace(PROVINCE_SUFFIX, '');
  return cityName.replace(/市$/, '');
};
