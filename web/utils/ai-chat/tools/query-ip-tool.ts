import type { ToolImplementation, ToolResult } from '@/types/ai-chat';

/** ip-api.com 查询字段（免费、免 Key，限 45 次/分钟） */
const IP_API_URL = 'http://ip-api.com/json';

/** 本机出口公网 IP 的备选源（前一个失败时依次回退） */
const MY_IP_SOURCES = [
  'https://api.bigdatacloud.net/data/client-ip',
  'https://ifconfig.me/ip',
];

/** 单次查询超时（毫秒） */
const TIMEOUT_MS = 8000;

/** IP 归属信息（ip-api.com 返回字段的子集） */
interface IpGeoInfo {
  query: string;
  country?: string;
  countryCode?: string;
  regionName?: string;
  city?: string;
  isp?: string;
  org?: string;
  as?: string;
  lat?: number;
  lon?: number;
  timezone?: string;
}

/** ip-api.com 完整响应（归属字段 + 查询状态） */
type IpApiResponse = IpGeoInfo & { status?: string; message?: string };

/**
 * 带超时的 GET JSON
 * @param {string} url - 请求地址
 * @returns {Promise<unknown | null>} 解析后的 JSON；失败返回 null
 */
const getJson = async (url: string): Promise<unknown | null> => {
  try {
    const resp = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!resp.ok) return null;
    return await resp.json() as unknown;
  } catch {
    return null;
  }
};

/**
 * 探测本机出口公网 IP（多源回退）
 * @returns {Promise<string>} 公网 IP，全部失败返回空串
 */
const detectMyIp = async (): Promise<string> => {
  for (const url of MY_IP_SOURCES) {
    try {
      const resp = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (!resp.ok) continue;
      const text = (await resp.text()).trim();
      // bigdatacloud 返回 {"ipString":"x.x.x.x"}，ifconfig.me 返回纯文本 IP
      const data = JSON.parse(text) as { ipString?: string };
      const ip = data.ipString || (/^\d{1,3}(\.\d{1,3}){3}$/.test(text) ? text : '');
      if (ip) return ip;
    } catch {
      // 换下一个源
    }
  }
  return '';
};

/**
 * 读取字符串参数
 * @param {unknown} value - 原始参数
 * @returns {string} 非字符串返回空串，字符串去首尾空白
 */
const paramText = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

/**
 * 读取可缺省字符串字段（对应原 `?? ''`）
 * @param {string | undefined} value - 接口字段
 * @returns {string} 缺失时返回空串
 */
const fieldText = (value: string | undefined): string => value ?? '';

/**
 * 解析目标 IP：未指定时探测本机出口 IP，探测失败返回错误结果
 * @param {string} rawIp - 用户显式传入的 IP
 * @returns {Promise<string | ToolResult>} 目标 IP 或错误结果
 */
const resolveTargetIp = async (rawIp: string): Promise<string | ToolResult> => {
  if (rawIp) return rawIp;
  const detected = await detectMyIp();
  if (!detected) {
    return { ok: false, data: '未能探测到本机出口公网 IP（外网探测源均不可用）' };
  }
  return detected;
};

/**
 * 查询 IP 归属信息
 * @param {string} targetIp - 目标 IP
 * @returns {Promise<IpApiResponse | null>} 接口响应，失败为 null
 */
const fetchIpInfo = async (targetIp: string): Promise<IpApiResponse | null> =>
  await getJson(`${IP_API_URL}/${encodeURIComponent(targetIp)}?lang=zh-CN&fields=status,message,query,country,countryCode,regionName,city,isp,org,as,lat,lon,timezone`) as IpApiResponse | null;

/**
 * 组装查询失败结果
 * @param {IpApiResponse | null} info - 接口响应
 * @returns {ToolResult} 错误结果
 */
const buildQueryFailure = (info: IpApiResponse | null): ToolResult => ({
  ok: false,
  data: `IP 查询失败：${info?.message ?? '接口无响应'}`,
});

/**
 * 拼接归属地（国家 / 地区 / 城市，过滤空值）
 * @param {IpGeoInfo} info - 归属信息
 * @returns {string} 以 " / " 连接的归属地
 */
const buildLocation = (info: IpGeoInfo): string =>
  [info.country, info.regionName, info.city].filter(Boolean).join(' / ');

/**
 * 组装查询摘要
 * @param {IpApiResponse} info - 归属信息
 * @param {string} targetIp - 目标 IP
 * @param {string} rawIp - 用户显式传入的 IP（空串表示本机）
 * @param {string} location - 归属地文本
 * @returns {string} 摘要文案
 */
const buildSummary = (
  info: IpApiResponse,
  targetIp: string,
  rawIp: string,
  location: string,
): string => {
  const ipLabel = info.query ?? targetIp;
  const locationLabel = location || '未知归属';
  const ispLabel = info.isp ? `，运营商 ${info.isp}` : '';
  const localLabel = !rawIp ? '（本机出口公网 IP）' : '';
  return `${ipLabel}：${locationLabel}${ispLabel}${localLabel}`;
};

/**
 * 组装查询成功结果
 * @param {IpApiResponse} info - 归属信息
 * @param {string} targetIp - 目标 IP
 * @param {string} rawIp - 用户显式传入的 IP（空串表示本机）
 * @returns {ToolResult} 工具结果
 */
const buildResult = (info: IpApiResponse, targetIp: string, rawIp: string): ToolResult => {
  const location = buildLocation(info);
  return {
    ok: true,
    data: {
      ip: info.query ?? targetIp,
      is_local: !rawIp,
      location: location || '未知',
      country: fieldText(info.country),
      country_code: fieldText(info.countryCode),
      region: fieldText(info.regionName),
      city: fieldText(info.city),
      isp: fieldText(info.isp),
      org: fieldText(info.org),
      asn: fieldText(info.as),
      timezone: fieldText(info.timezone),
      lat: info.lat,
      lon: info.lon,
    },
    summary: buildSummary(info, targetIp, rawIp, location),
  };
};

/**
 * query_ip 工具实现
 * @description 查询 IP 归属地，或本机出口公网 IP（运维高频：定位出口 IP、判断来访 IP 来源）。
 *              数据源为免费公开接口，无需 API Key。
 *
 * 触发示例（仅供维护者参考，不会发送给 LLM）：
 *   - "我服务器的出口 IP 是多少"     → {}
 *   - "8.8.8.8 是哪里的"            → { ip: '8.8.8.8' }
 *   - "查一下这个 IP 的运营商"        → { ip: '1.2.3.4' }
 */
export const queryIpTool: ToolImplementation = {
  invoke: async (args): Promise<ToolResult> => {
    const rawIp = paramText(args.ip);

    const targetOrError = await resolveTargetIp(rawIp);
    if (typeof targetOrError !== 'string') return targetOrError;
    const targetIp = targetOrError;

    const info = await fetchIpInfo(targetIp);
    if (!info || info.status !== 'success') {
      return buildQueryFailure(info);
    }

    return buildResult(info, targetIp, rawIp);
  },
};
