import { listNavigation } from '@/utils/navigation';
import type { ToolImplementation, ToolResult } from '@/types/ai-chat';

/**
 * 页面入口的精简形状（省 token）
 * @description 数据来自 hp_nav_items，label 用库里的中文名，不再依赖 TS 硬编码注册表
 */
interface PageShape {
  /** 浏览器直连路径 */
  path: string;
  /** 路由名 */
  name: string;
  /** 中文名 */
  label: string;
  /** 是否在侧边栏菜单可见 */
  inMenu: boolean;
  /** 一句话说明 */
  desc: string;
  /** 所需权限码 */
  permissions: string[];
  /** 已有工具能直接代劳 */
  coveredByTools: string[];
}

/** 把导航行精简成 LLM 好读的形状 */
const shape = (item: {
  path: string; routeName: string; labelZh: string; inMenu: boolean;
  description: string; permissionCode: string; coveredByTools: string[];
}): PageShape => ({
  path: item.path,
  name: item.routeName,
  label: item.labelZh,
  inMenu: item.inMenu,
  desc: item.description,
  permissions: item.permissionCode ? [item.permissionCode] : [],
  coveredByTools: item.coveredByTools,
});

/**
 * query_pages 工具实现（Web 入口导航）
 * @description Web 正在收敛成 agent 应用：很多页面从菜单收起但代码与路由仍在。
 *   用户问「XX 功能在哪 / 怎么打开某个页面」时，用它给出**直连路径**，
 *   别让用户去菜单里找一个已经收起的入口。页面清单读 hp_nav_items（数据库唯一真源）。
 */
export const queryPagesTool: ToolImplementation = {
  invoke: async (args): Promise<ToolResult> => {
    const keyword = typeof args.keyword === 'string' ? args.keyword.trim().toLowerCase() : '';
    const { items } = await listNavigation();
    const pages = items.filter((item) => item.enabled).map(shape);
    const matched = keyword
      ? pages.filter((p) => [p.path, p.name, p.label, p.desc]
        .some((text) => text.toLowerCase().includes(keyword)))
      : pages;

    if (matched.length === 0) {
      return {
        ok: false,
        data: `没有匹配「${keyword}」的页面；不传 keyword 可看全部 ${pages.length} 个页面`,
      };
    }

    return {
      ok: true,
      data: {
        pages: matched.map((p) => ({
          path: p.path,
          name: p.name,
          label: p.label,
          in_menu: p.inMenu,
          desc: p.desc,
          permissions: p.permissions,
          covered_by_tools: p.coveredByTools,
        })),
        total: matched.length,
        menu_visible: pages.filter((p) => p.inMenu).map((p) => p.path),
      },
      summary: keyword
        ? `匹配「${keyword}」的页面 ${matched.length} 个`
        : `共 ${matched.length} 个页面（菜单可见 ${pages.filter((p) => p.inMenu).length} 个，其余需直连 URL）`,
    };
  },
};
