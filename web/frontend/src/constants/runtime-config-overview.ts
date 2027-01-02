/** 概览里刻意不展示的键：由专属控件维护或由接口附加，不是「查库才有」的运行时数据 */
export const RUNTIME_OVERVIEW_HIDDEN_KEYS: ReadonlySet<string> = new Set([
  'PROJECT_DIR',
  'WEATHER_CITY_AREA_PATH',
  'WEATHER_CITY_AREA_CODE',
]);

/**
 * 运行时数据项的维护入口
 * @description persona / backup 有专属页面，其余由脚本与种子维护；概览只读，不提供第二套编辑入口
 */
export type RuntimeOverviewSource = 'persona' | 'backup' | 'script';

/**
 * 有专属维护页的运行时数据项
 * @description 概览顶部给出唯一跳转入口，这些键不再出现在下方只读状态表
 */
export const RUNTIME_OVERVIEW_ENTRIES: ReadonlyArray<{
  key: string;
  source: RuntimeOverviewSource;
  route: string;
}> = [
  { key: 'AI_PERSONA', source: 'persona', route: '/ai-persona' },
  { key: 'BACKUP_DIR', source: 'backup', route: '/database' },
];
