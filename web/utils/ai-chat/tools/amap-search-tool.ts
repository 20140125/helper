/**
 * amap_search 工具实现：高德地点类查询的统一入口
 * @description 按 `action` 分派到四个内部模块（下划线开头，不注册为工具），
 *              对外只暴露一个工具，避免模型在 4 个近义工具间选错；
 *              路线规划 / 静态地图仍是独立工具（参数形态不同）。
 */
import type { ToolImplementation, ToolResult } from '@/types/ai-chat';
import { invokeGeocode } from './_amap-geocode';
import { invokeDistrict } from './_amap-district';
import { invokeInputtips } from './_amap-inputtips';
import { invokePoi } from './_amap-poi';

/** 支持的地点查询动作 */
const ACTIONS = ['geocode', 'district', 'inputtips', 'poi'] as const;
type AmapAction = (typeof ACTIONS)[number];

/** 各动作的必填参数提示，用于非法 action / 缺参时给可恢复引导 */
const ACTION_HINT: Record<AmapAction, string> = {
  geocode: '地址坐标互转：传 address 出坐标，或传 location 反查地址',
  district: '行政区划：必填 keywords（行政区名称或 adcode）',
  inputtips: '输入提示：必填 keywords（地点关键字）',
  poi: 'POI 搜索：必填 keywords，给 location 走周边搜索',
};

/** action → 内部实现 */
const HANDLERS: Record<AmapAction, (args: Record<string, unknown>) => Promise<ToolResult>> = {
  geocode: invokeGeocode,
  district: invokeDistrict,
  inputtips: invokeInputtips,
  poi: invokePoi,
};

export const amapSearchTool: ToolImplementation = {
  invoke: async (args): Promise<ToolResult> => {
    const action = typeof args.action === 'string' ? args.action.trim() : '';
    if (!ACTIONS.includes(action as AmapAction)) {
      return {
        ok: false,
        data: `action 必须是 ${ACTIONS.join(' / ')}：${Object.values(ACTION_HINT).join('；')}`,
      };
    }
    return HANDLERS[action as AmapAction](args);
  },
};
