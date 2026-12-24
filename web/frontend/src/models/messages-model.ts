import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch, type Ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { MessagePlugin } from 'tdesign-vue-next';
import { BaseModel } from '@/models/base-model';
import { MessagesService } from '@/services/messages-service';
import { useRealtimeStore } from '@/stores/realtime';
import { formatServerTime } from '@/utils/format';
import { writeClipboard } from '@/utils/clipboard';
import type {
  AnnouncementBody,
  ChatEventPayload,
  Conversation,
  ConversationItem,
  MessagesOverview,
  MutablePushChannel,
  SupportPendingItem,
  SupportSeat,
  SupportStatus,
  UiChatMessage,
  UserMessage,
} from '@/types/messages';
import type { AutoFormField } from '@/types/auto-form';

/** 距离底部多少像素内仍视为「跟随最新消息」 */
const BOTTOM_THRESHOLD = 96;
/** 新消息入场动画持续时间（毫秒） */
const FRESH_DURATION = 900;

/**
 * 消息中心页面数据模型
 * @description 聚合数据由 /api/messages/overview 提供，聊天消息走「乐观发送 + SSE 增量合并」：
 *   发送立即上屏、成功后按 clientId 落定，实时事件按会话增量追加，不再每条事件全量重拉历史。
 */
export class MessagesModel extends BaseModel {
  /** 消息服务实例 */
  service: MessagesService = new MessagesService();

  /** 全局长连接状态 */
  realtime = useRealtimeStore();

  /** 首屏聚合数据 */
  overview: Ref<MessagesOverview | null> = ref(null);

  /** 当前标签页 */
  tab: Ref<string> = ref('inbox');

  /** 公告发布表单 */
  announcementForm: Ref<AnnouncementBody> = ref({ title: '', content: '', level: 'info' });

  /** 公告发布抽屉是否显示 */
  publishDrawerVisible: Ref<boolean> = ref(false);

  /** 公告表单引用：提交前触发校验，关闭时清除校验态 */
  publishFormRef: Ref<{
    validate: () => Promise<boolean | Record<string, unknown>>;
    clearValidate?: () => void;
  } | null> = ref(null);

  /** auto-form 数据代理：把通用表单对象回写为强类型发布请求体 */
  announcementFormModel = computed<Record<string, unknown>>({
    get: () => ({ ...this.announcementForm.value }),
    set: (value) => {
      this.announcementForm.value = {
        title: typeof value.title === 'string' ? value.title : '',
        content: typeof value.content === 'string' ? value.content : '',
        level: typeof value.level === 'string' ? value.level : 'info',
      };
    },
  });

  /** 公告发布表单字段：标题 + Markdown 正文，固定面向全体用户 */
  announcementFields = computed<AutoFormField[]>(() => {
    const required = this.t.value.common.required;
    return [
      {
        name: 'title',
        label: this.t.value.messages.announcementTitle,
        type: 'input',
        rules: [{ required: true, message: `${this.t.value.messages.announcementTitle}${required}` }],
      },
      {
        name: 'content',
        label: this.t.value.messages.announcementContent,
        type: 'markdown',
        markdownHeight: '320px',
        help: this.t.value.messages.announcementMarkdownHint,
        rules: [{ required: true, message: `${this.t.value.messages.announcementContent}${required}` }],
      },
    ];
  });

  /** 联系人搜索关键字 */
  contactQuery: Ref<string> = ref('');

  /** SSE 新消息 / 打开会话已读产生的会话增量（避免重复拉 overview） */
  conversationOverrides: Ref<Record<number, Partial<Conversation>>> = ref({});

  /** 当前打开的会话 ID，用于判断新消息是否需要计未读 */
  currentConversationId: Ref<number> = ref(0);

  /** 用户已上滚，显示「回到底部」按钮 */
  showScrollBottom: Ref<boolean> = ref(false);

  /** 是否贴底跟随：用户上滚后不再被新消息强行拉回 */
  autoFollow: Ref<boolean> = ref(true);

  /** 上滚期间累计的新消息数，显示在「回到底部」按钮上 */
  unseenCount: Ref<number> = ref(0);

  /** 刚到达的消息 ID，用于入场动画 */
  freshMessageIds: Ref<number[]> = ref([]);

  /** 当前会话历史加载中（首次打开会话显示骨架） */
  chatLoading: Ref<boolean> = ref(false);

  /** 当前会话历史加载失败信息（内联重试） */
  chatError: Ref<string> = ref('');

  /** 会话历史请求序号：快速切换会话时丢弃过期响应 */
  private chatRequestSeq = 0;

  /** 贴底滚动的 rAF 句柄，合并同一帧内的多次请求 */
  private scrollFrame = 0;

  /** 入场动画清理定时器 */
  private freshTimers = new Set<ReturnType<typeof setTimeout>>();

  /** 乐观消息序号，保证临时 id 唯一 */
  private tempSeq = 0;

  /** 每个会话的草稿，切换会话不丢输入 */
  private drafts = new Map<string, string>();

  /** 首屏聚合请求在途句柄，合并刷新按钮 / SSE 补偿等并发调用 */
  private overviewRequest: Promise<void> | null = null;

  /** 客服聚合请求在途句柄，避免同一 tick 多个事件重复请求 */
  private supportRequest: Promise<void> | null = null;

  /** 接入申请在途标记：入口被重复触发时只通知坐席一次 */
  private supportRequesting = false;

  /** 按服务器时区生成与 DATE_FORMAT 一致的本地时间字符串 */
  private nowAsDbTime = (): string => formatServerTime(Date.now()).replace(/\//g, '-');

  /**
   * 格式化会话列表时间标签（纯字符串比较，不依赖浏览器时区）
   * @param {string} value - 数据库时间字符串
   * @returns {string} 今天显示 HH:mm，否则 MM-DD
   */
  formatConversationTime = (value: string): string => {
    if (!value) return '';
    const normalized = value.replace('T', ' ');
    if (normalized.slice(0, 10) === this.nowAsDbTime().slice(0, 10)) return normalized.slice(11, 16);
    return normalized.slice(5, 10);
  };

  /** 侧栏会话列表：已有会话按最近消息排序，未开聊联系人附后 */
  conversationItems = computed<ConversationItem[]>(() => {
    const me = this.me.value;
    const query = this.contactQuery.value.trim().toLowerCase();
    const online = this.overview.value?.online ?? [];
    const overrides = this.conversationOverrides.value;
    // 人工客服由常驻入口承接，所有 @helper.local 虚拟账号都不进入真人联系人列表；
    // 统一按后缀过滤，兼容历史遗留的 jarvis@helper.local 等旧客服号会话数据
    const items: ConversationItem[] = (this.overview.value?.conversations ?? [])
      .filter((c) => c.user_a !== c.user_b
        && !c.user_a.endsWith('@helper.local')
        && !c.user_b.endsWith('@helper.local'))
      .map((c) => {
        const o = overrides[c.id] ?? {};
        const peer = c.user_a === me ? c.user_b : c.user_a;
        const lastMessageAt = String(o.last_message_at ?? c.last_message_at ?? '');
        return {
          id: c.id,
          peer,
          lastMessage: String(o.last_message ?? c.last_message ?? ''),
          lastSender: String(o.last_sender ?? c.last_sender ?? ''),
          lastMessageAt,
          timeLabel: this.formatConversationTime(lastMessageAt),
          unread: Number(o.unread ?? c.unread ?? 0),
          online: online.includes(peer),
          hasConversation: true,
        };
      });
    // 客服会话激活期间，服务自己的坐席真人账号不再作为第二个入口出现：
    // 沟通统一落在常驻的「人工客服」里，避免申请人在坐席私聊中干等接入消息
    const hiddenPeer = this.supportStatus.value === 'idle' ? '' : this.servingSeatEmail.value;
    const visible = hiddenPeer ? items.filter((item) => item.peer !== hiddenPeer) : items;
    const talked = new Set(visible.map((item) => item.peer));
    for (const user of this.overview.value?.users ?? []) {
      if (user === hiddenPeer || talked.has(user)) continue;
      visible.push({
        id: null, peer: user, lastMessage: '', lastSender: '', lastMessageAt: '',
        timeLabel: '', unread: 0, online: online.includes(user), hasConversation: false,
      });
    }
    const matched = query
      ? visible.filter((item) => item.peer.toLowerCase().includes(query)
        || item.lastMessage.toLowerCase().includes(query))
      : visible;
    const recent = matched.filter((item) => item.hasConversation)
      .sort((a, b) => b.lastMessageAt.localeCompare(a.lastMessageAt));
    const rest = matched.filter((item) => !item.hasConversation)
      .sort((a, b) => a.peer.localeCompare(b.peer));
    return [...recent, ...rest];
  });

  /** 当前联系人 */
  chatPeer: Ref<string> = ref('');

  /** 当前会话消息（含乐观发送中的临时消息） */
  chatMessages: Ref<UiChatMessage[]> = ref([]);

  /** 聊天消息滚动容器（由视图层模板 ref 绑定） */
  chatScrollEl: Ref<HTMLElement | null> = ref(null);

  /** 聊天输入 */
  draft: Ref<string> = ref('');

  /** 提交中 */
  sending: Ref<boolean> = ref(false);

  /** 人工客服号（与后端 SUPPORT_AGENT 保持一致） */
  supportPeer = 'support@helper.local';

  /** 系统通知虚拟账号（与后端 SYSTEM_NOTICE_SENDER 保持一致） */
  noticeSender = 'system@helper.local';

  /** 坐席消息虚拟账号前缀（与后端 seatSender 保持一致） */
  seatSenderPrefix = 'seat:';

  /** 客服会话状态：idle 未接入 / waiting_human 排队中 / human 已接入 */
  supportStatus: Ref<SupportStatus> = ref('idle');

  /** 当前用户前面还有几位排队（0 表示队首或已接入） */
  queuePosition: Ref<number> = ref(0);

  /** 已接入坐席号 */
  supportSeat: Ref<string> = ref('');

  /** 已接入坐席显示名 */
  supportSeatName: Ref<string> = ref('');

  /** 当前登录人可用坐席 */
  seats: Ref<SupportSeat[]> = ref([]);

  /** 默认接入坐席号（第一个在线坐席） */
  mySeatNo = computed(() => this.seats.value.find((seat) => seat.status === 'online')?.seat_no ?? '');

  /**
   * 客服概览下发的坐席身份标记
   * @type {Ref<boolean>}
   * @description 由 /support/overview 按席位绑定账号判定，与 messages:support 权限解耦
   */
  isSeat: Ref<boolean> = ref(false);

  /**
   * 当前登录人是否为人工客服坐席
   * @type {ComputedRef<boolean>}
   * @description 坐席不该看到用户侧「联系人工客服」入口，也不该给自己发起服务请求；
   *   seats 兼容旧版聚合数据（只有有客服权限时才下发）
   */
  isSupportSeat = computed<boolean>(() => this.isSeat.value || this.seats.value.length > 0);

  /** 人工客服会话 ID：未读角标与状态反馈都按该会话聚合 */
  supportConversationId: Ref<number> = ref(0);

  /** 启用坐席的工号到绑定真人账号映射 */
  seatAccounts: Ref<Record<string, string>> = ref({});

  /** 当前服务自己的坐席真人账号 */
  servingSeatEmail = computed(() => this.supportSeat.value
    ? this.seatAccounts.value[this.supportSeat.value] ?? ''
    : '');

  /** 人工客服会话未读数：SSE 增量优先，回落到首屏聚合里的 DB 未读 */
  supportUnread = computed<number>(() => {
    const cid = this.supportConversationId.value;
    if (!cid) return 0;
    const override = this.conversationOverrides.value[cid];
    if (override?.unread !== undefined) return Number(override.unread);
    return Number(this.overview.value?.conversations.find((item) => item.id === cid)?.unread ?? 0);
  });

  /** 客服侧待接入 / 已接入会话 */
  pendingSupport: Ref<SupportPendingItem[]> = ref([]);

  /** 是否正在人工客服会话 */
  supportMode: Ref<boolean> = ref(false);

  /** 当前人工客服正在服务的用户 */
  servingPeer: Ref<string> = ref('');

  /** 当前登录用户邮箱 */
  me = computed(() => this.authStore.email);

  /** 合并历史消息与实时到达的消息，仅保留未读的个人通知 */
  messages = computed<UserMessage[]>(() => {
    const history = this.overview.value?.messages ?? [];
    const historyIds = new Set(history.map((item) => item.id));
    const live = this.realtime.messages.filter((item) => !historyIds.has(item.id));
    // 公告在「系统公告」tab 独立呈现、聊天消息归「用户沟通」；
    // 兼容历史库里曾写入的 announcement 副本，避免同一条公告出现在两个 tab
    return [...live, ...history].filter(
      (item) => !item.is_read
        && item.type !== 'chat' && item.type !== 'user' && item.type !== 'announcement',
    );
  });

  /**
   * 收件箱未读数
   * @type {ComputedRef<number>}
   * @description 与「我的消息」列表同源；全局 unread 还含被列表过滤的 chat / user 类型，顶栏角标仍按 tab 汇总
   */
  totalUnread = computed(() => this.messages.value.length);

  /** 记录当前会话草稿，供切换会话时恢复 */
  saveDraft = (value: string): void => {
    if (!this.chatPeer.value) return;
    this.drafts.set(this.chatPeer.value, value);
  };

  /**
   * 加载首屏聚合数据（并发调用合并为一次请求）
   * @returns {Promise<void>}
   */
  loadOverview = async (): Promise<void> => {
    if (this.overviewRequest) return this.overviewRequest;
    this.overviewRequest = this.doLoadOverview().finally(() => { this.overviewRequest = null; });
    return this.overviewRequest;
  };

  /** 首屏聚合请求实现 */
  private doLoadOverview = async (): Promise<void> => {
    this.pageLoading.value = true;
    try {
      const res = await this.service.fetchOverview();
      if (res.code !== 0) throw new Error(res.message);
      this.overview.value = res.data;
      // 聚合数据已是服务端最新全量，清掉 SSE 期间的本地增量，避免未读角标重复计数
      this.conversationOverrides.value = {};
      this.realtime.setUnread(res.data.unread, res.data.chatUnread);
    } catch (err) {
      MessagePlugin.error((err as Error).message);
    } finally {
      this.pageLoading.value = false;
    }
  };

  /**
   * 打开发布抽屉并清除上一次的校验态
   * @description 按钮已按 canPublish 显隐，这里再拦一次，避免绕过 UI 触发抽屉
   * @returns {void}
   */
  openPublishDrawer = (): void => {
    if (!this.overview.value?.canPublish) return;
    this.publishDrawerVisible.value = true;
    this.publishFormRef.value?.clearValidate?.();
  };

  /**
   * 关闭发布抽屉并清空草稿
   * @returns {void}
   */
  closePublishDrawer = (): void => {
    this.publishDrawerVisible.value = false;
    this.announcementForm.value = { title: '', content: '', level: 'info' };
  };

  /**
   * 校验并提交公告发布
   * @returns {Promise<void>}
   */
  submitAnnouncement = async (): Promise<void> => {
    const result = await this.publishFormRef.value?.validate();
    if (result !== true && result !== undefined) return;
    await this.publishAnnouncement();
  };

  /**
   * 发布系统公告
   * @returns {Promise<void>}
   */
  publishAnnouncement = async (): Promise<void> => {
    // 发布按钮已按 overview.canPublish 显隐，这里再做一次防御性拦截；
    // 绕过 UI 的直接调用仍会被后端 /announcements 的 messages:edit 校验拒绝（403）
    if (!this.overview.value?.canPublish) return;
    const form = this.announcementForm.value;
    if (!form.title.trim() || !form.content.trim()) {
      const missing = form.title.trim()
        ? this.t.value.messages.announcementContent
        : this.t.value.messages.announcementTitle;
      MessagePlugin.warning(`${missing}${this.t.value.common.required}`);
      return;
    }
    this.sending.value = true;
    try {
      const res = await this.service.publishAnnouncement(form);
      if (res.code !== 0) throw new Error(res.message);
      MessagePlugin.success(this.t.value.messages.publishSuccess);
      this.publishDrawerVisible.value = false;
      this.announcementForm.value = { title: '', content: '', level: 'info' };
      await this.loadOverview();
    } catch (err) {
      MessagePlugin.error((err as Error).message);
    } finally {
      this.sending.value = false;
    }
  };

  /**
   * 全部标记已读
   * @returns {Promise<void>}
   */
  markAllRead = async (): Promise<void> => {
    try {
      const res = await this.service.markMessagesRead();
      if (res.code !== 0) throw new Error(res.message);
      this.realtime.messages = [];
      await this.loadOverview();
    } catch (err) {
      MessagePlugin.error((err as Error).message);
    }
  };

  /**
   * 设置本人接收偏好
   * @param {MutablePushChannel} channel - 可调整频道
   * @param {boolean} enabled - 是否接收
   * @returns {Promise<void>}
   */
  setPreference = async (channel: MutablePushChannel, enabled: boolean): Promise<void> => {
    try {
      const res = await this.service.setPreference(channel, enabled);
      if (res.code !== 0) throw new Error(res.message);
      if (this.overview.value) this.overview.value.preferences[channel] = enabled;
    } catch (err) {
      MessagePlugin.error((err as Error).message);
    }
  };

  /** 清空当前聊天视图（切换会话或坐席被分配时调用，避免旧会话消息残留） */
  resetChatView = (): void => {
    this.chatRequestSeq += 1;
    this.chatMessages.value = [];
    this.currentConversationId.value = 0;
    this.chatError.value = '';
    this.chatLoading.value = false;
    this.showScrollBottom.value = false;
    this.unseenCount.value = 0;
    this.autoFollow.value = true;
  };

  /**
   * 打开与某人的会话（同会话重复点击只贴底，不再重拉历史）
   * @param {string} peer - 对方邮箱
   * @returns {Promise<void>}
   */
  openChat = async (peer: string): Promise<void> => {
    if (this.chatPeer.value === peer && this.currentConversationId.value && !this.chatError.value) {
      if (this.autoFollow.value) void this.scrollChatToBottom('smooth');
      return;
    }
    this.saveDraft(this.draft.value);
    this.supportMode.value = peer === this.supportPeer;
    if (peer !== this.servingPeer.value) this.servingPeer.value = '';
    this.chatPeer.value = peer;
    this.draft.value = this.drafts.get(peer) ?? '';
    this.resetChatView();
    await this.refreshChat();
  };

  /** 返回联系人列表（移动端双视图） */
  backToContacts = (): void => {
    this.saveDraft(this.draft.value);
    this.chatPeer.value = '';
    this.supportMode.value = false;
    this.resetChatView();
  };

  /**
   * 绑定聊天滚动容器并按需贴底
   * @param {HTMLElement | null} el - 消息列表容器
   * @returns {void}
   * @description 容器受 v-if 控制（选中会话后才渲染），挂载或重建时由视图层回传；
   *   用户已上滚时不强行拉回，保留阅读位置。
   */
  attachChatScroll = (el: HTMLElement | null): void => {
    this.chatScrollEl.value = el;
    if (el && this.autoFollow.value) void this.scrollChatToBottom('auto');
  };

  /** 合并同一帧内的多次贴底请求 */
  scheduleScrollToBottom = (): void => {
    if (this.scrollFrame) return;
    this.scrollFrame = requestAnimationFrame(() => {
      this.scrollFrame = 0;
      void this.scrollChatToBottom('auto');
    });
  };

  /**
   * 滚动聊天消息到最新一条
   * @param {ScrollBehavior} behavior - 滚动行为，点击「回到底部」时用 smooth
   * @returns {Promise<void>}
   * @description 容器设置了 overflow-anchor: none，消息更新后浏览器不会自动贴底，需手动设置
   */
  scrollChatToBottom = async (behavior: ScrollBehavior = 'auto'): Promise<void> => {
    await nextTick();
    const el = this.chatScrollEl.value;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior });
    this.autoFollow.value = true;
    this.showScrollBottom.value = false;
    this.unseenCount.value = 0;
  };

  /**
   * 应用一条聊天事件：更新会话预览与未读，不重新拉聚合接口
   * @param {ChatEventPayload} event - 实时到达或发送成功的消息
   * @param {boolean} mine - 是否本人发出（不计未读）
   * @returns {void}
   */
  applyChatEvent = (event: ChatEventPayload, mine = false): void => {
    const cid = Number(event.conversationId ?? 0);
    if (!cid) return;
    const prev = this.conversationOverrides.value[cid] ?? {};
    const base = this.overview.value?.conversations.find((item) => item.id === cid);
    const isCurrent = cid === this.currentConversationId.value;
    const unread = isCurrent || mine ? 0
      : Number(prev.unread ?? base?.unread ?? 0) + 1;
    this.conversationOverrides.value = {
      ...this.conversationOverrides.value,
      [cid]: {
        ...prev,
        last_message: event.content,
        last_sender: event.sender_email,
        last_message_at: event.created_at ?? this.nowAsDbTime(),
        unread,
      },
    };
  };

  /**
   * 就地落定乐观消息
   * @param {ChatEventPayload} event - 实时到达的聊天事件
   * @param {number} id - 服务端消息 ID
   * @param {number} cid - 服务端会话 ID
   * @returns {boolean} 是否命中（命中后不再追加新气泡）
   * @description 服务端会把本人刚发的消息回推给自己，优先按 clientId 关联乐观气泡；
   *   兼容旧后端时退化为「本人 + 同正文 + 发送中」匹配（sending 保证同一时刻只有一条在途）。
   *   保留 clientId 让 /chat/send 的 HTTP 落定仍能替换到同一条，清掉 sending 让刷新不会误删。
   */
  private landOptimistic = (event: ChatEventPayload, id: number, cid: number): boolean => {
    const currentCid = this.currentConversationId.value;
    if (cid && currentCid && cid !== currentCid) return false;
    const target = this.chatMessages.value.find((item) => (event.clientId
      ? item.clientId === event.clientId && item.status === 'sending'
      : item.status === 'sending'
        && item.sender_email === event.sender_email
        && item.content === event.content));
    if (!target?.clientId) return false;
    this.patchOptimistic(target.clientId, {
      id,
      conversation_id: cid || target.conversation_id,
      sender_email: event.sender_email,
      content: event.content,
      created_at: event.created_at ?? target.created_at,
      status: undefined,
    });
    if (cid) this.currentConversationId.value = cid;
    return true;
  };

  /**
   * 批量消费 SSE 聊天事件：当前会话增量追加，其它会话只更新侧栏预览
   * @param {ChatEventPayload[]} events - 本批次事件
   * @returns {void}
   * @description 按 id 去重（发送成功回推、断线重连双推都会带来同一条消息）；
   *   本人消息回推先按 clientId 就地落定乐观气泡，避免「乐观 + SSE + HTTP」三条通道各上屏一次。
   *   不再对每条事件全量重拉 /chat/history；上滚期间只累计未看条数，不打断阅读。
   */
  handleChatEvents = (events: ChatEventPayload[]): void => {
    if (!events.length) return;
    const known = new Set(this.chatMessages.value.map((item) => item.id));
    const appended: UiChatMessage[] = [];
    for (const event of events) {
      const id = Number(event.id ?? 0);
      const cid = Number(event.conversationId ?? 0);
      if (!id || known.has(id)) continue;
      known.add(id);
      this.applyChatEvent(event, event.sender_email === this.me.value);
      if (this.landOptimistic(event, id, cid)) continue;
      if (!cid || !this.chatPeer.value || cid !== this.currentConversationId.value) continue;
      appended.push({
        id,
        conversation_id: cid,
        sender_email: event.sender_email,
        content: event.content,
        is_read: 0,
        created_at: event.created_at ?? this.nowAsDbTime(),
      });
    }
    if (!appended.length) return;
    this.chatMessages.value = [...this.chatMessages.value, ...appended];
    this.markFresh(appended.map((item) => item.id));
    if (this.autoFollow.value) this.scheduleScrollToBottom();
    else this.unseenCount.value += appended.length;
  };

  /** 标记一批消息播放入场动画，到时自动清理 */
  private markFresh = (ids: number[]): void => {
    this.freshMessageIds.value = [...new Set([...this.freshMessageIds.value, ...ids])];
    const timer = setTimeout(() => {
      this.freshMessageIds.value = this.freshMessageIds.value.filter((id) => !ids.includes(id));
      this.freshTimers.delete(timer);
    }, FRESH_DURATION);
    this.freshTimers.add(timer);
  };

  /**
   * 打开会话后清除本地未读角标（后端 /chat/history 已同步标记已读）
   * @param {string} peer - 对方邮箱
   * @returns {void}
   */
  clearConversationUnread = (peer: string): void => {
    const item = this.conversationItems.value.find((entry) => entry.peer === peer);
    if (!item || item.id === null) return;
    const prev = this.conversationOverrides.value[item.id] ?? {};
    this.conversationOverrides.value = {
      ...this.conversationOverrides.value,
      [item.id]: { ...prev, unread: 0 },
    };
  };

  /**
   * 清除常驻「人工客服」入口的未读角标
   * @returns {void}
   * @description 客服会话不在 conversationItems 里（虚拟账号已过滤），需按会话 ID 直接清零
   */
  private clearSupportUnread = (): void => {
    const cid = this.supportConversationId.value;
    if (!cid) return;
    const prev = this.conversationOverrides.value[cid] ?? {};
    this.conversationOverrides.value = {
      ...this.conversationOverrides.value,
      [cid]: { ...prev, unread: 0 },
    };
  };

  /**
   * 记录消息区滚动位置，决定是否跟随最新消息
   * @returns {void}
   */
  onChatScroll = (): void => {
    const el = this.chatScrollEl.value;
    if (!el) return;
    const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight <= BOTTOM_THRESHOLD;
    this.autoFollow.value = atBottom;
    this.showScrollBottom.value = !atBottom;
    if (atBottom) this.unseenCount.value = 0;
  };

  /**
   * 复制消息正文
   * @param {string} content - 消息正文
   * @returns {Promise<boolean>} 是否复制成功（由视图层给气泡就地反馈）
   */
  copyMessage = async (content: string): Promise<boolean> => {
    const ok = await writeClipboard(content);
    if (!ok) MessagePlugin.error(this.t.value.common.operationFailedRetry);
    return ok;
  };

  /** 构造一条乐观消息：负数 id + clientId，成功后整体替换 */
  private createOptimistic = (content: string): UiChatMessage => {
    this.tempSeq += 1;
    return {
      id: -(Date.now() * 10 + this.tempSeq),
      conversation_id: this.currentConversationId.value,
      sender_email: this.me.value,
      content,
      is_read: 0,
      created_at: this.nowAsDbTime(),
      clientId: `tmp-${Date.now()}-${this.tempSeq}`,
      status: 'sending',
    };
  };

  /** 就地更新乐观消息状态 */
  private patchOptimistic = (clientId: string, patch: Partial<UiChatMessage>): void => {
    this.chatMessages.value = this.chatMessages.value.map(
      (item) => (item.clientId === clientId ? { ...item, ...patch } : item),
    );
  };

  /**
   * 刷新当前会话消息（带请求序号防竞态，保留失败气泡供重试）
   * @returns {Promise<void>}
   */
  refreshChat = async (): Promise<void> => {
    const peer = this.chatPeer.value;
    if (!peer) return;
    const seq = ++this.chatRequestSeq;
    const isFirstLoad = this.chatMessages.value.length === 0;
    this.chatLoading.value = isFirstLoad;
    this.chatError.value = '';
    try {
      const res = this.servingPeer.value && !this.supportMode.value
        ? await this.service.fetchSupportHistory(this.servingPeer.value)
        : await this.service.fetchChatHistory(peer);
      if (res.code !== 0) throw new Error(res.message);
      if (seq !== this.chatRequestSeq || peer !== this.chatPeer.value) return;
      // 只保留发送失败的本地气泡；发送中的会由服务端结果覆盖，避免同一条消息重复出现
      const failed = this.chatMessages.value.filter((item) => item.clientId && item.status === 'failed');
      this.chatMessages.value = [...res.data.messages, ...failed];
      this.currentConversationId.value = Number(res.data.conversationId);
      this.clearConversationUnread(peer);
      // 客服会话不在联系人列表里，未读角标按会话 ID 清零；同时对齐聚合接口返回的会话 ID
      if (peer === this.supportPeer) {
        this.supportConversationId.value = Number(res.data.conversationId);
        this.clearSupportUnread();
      }
      if (this.autoFollow.value) this.scheduleScrollToBottom();
    } catch (err) {
      if (seq !== this.chatRequestSeq) return;
      this.chatError.value = (err as Error).message;
      MessagePlugin.error(this.chatError.value);
    } finally {
      if (seq === this.chatRequestSeq) this.chatLoading.value = false;
    }
  };

  /**
   * 发送单聊消息：立即上屏 → 成功后按 clientId 落定 / 失败就地重试
   * @param {string} [override] - 重试时传入原正文，不读取输入框
   * @returns {Promise<void>}
   */
  sendMessage = async (override?: string): Promise<void> => {
    const content = (typeof override === 'string' ? override : this.draft.value).trim();
    if (!this.chatPeer.value || !content || this.sending.value) return;
    const peer = this.chatPeer.value;
    const temp = this.createOptimistic(content);
    this.chatMessages.value = [...this.chatMessages.value, temp];
    this.markFresh([temp.id]);
    if (override === undefined) this.draft.value = '';
    this.autoFollow.value = true;
    this.sending.value = true;
    try {
      if (this.supportMode.value) {
        const res = await this.service.sendSupportMessage(content, temp.clientId ?? '');
        if (res.code !== 0) throw new Error(res.message);
        this.supportStatus.value = res.data.status;
        if (res.data.seatNo) this.supportSeat.value = res.data.seatNo;
        await Promise.all([this.refreshChat(), this.loadSupport()]);
        return;
      }
      if (this.servingPeer.value && this.servingPeer.value === peer) {
        const res = await this.service.replySupport(this.servingPeer.value, content);
        if (res.code !== 0) throw new Error(res.message);
        await this.refreshChat();
        return;
      }
      const res = await this.service.sendChatMessage(peer, content, temp.clientId ?? '');
      if (res.code !== 0) throw new Error(res.message);
      const saved: UiChatMessage = {
        id: res.data.id,
        conversation_id: Number(res.data.conversationId || this.currentConversationId.value),
        sender_email: res.data.sender_email,
        content: res.data.content,
        is_read: 0,
        created_at: res.data.created_at ?? temp.created_at,
      };
      // SSE 可能比 HTTP 响应先到：落定时顺手去掉同 id 的重复气泡
      this.chatMessages.value = this.chatMessages.value
        .filter((item) => item.clientId === temp.clientId || item.id !== saved.id)
        .map((item) => (item.clientId === temp.clientId ? saved : item));
      this.applyChatEvent(res.data, true);
    } catch (err) {
      // SSE 已经把这条消息落定时，HTTP 响应丢失不应再把已送达的气泡标成失败
      const pending = this.chatMessages.value.find(
        (item) => item.clientId === temp.clientId && item.status === 'sending',
      );
      if (pending) this.patchOptimistic(temp.clientId ?? '', { status: 'failed' });
      MessagePlugin.error((err as Error).message);
    } finally {
      this.sending.value = false;
    }
  };

  /**
   * 重试一条发送失败的消息
   * @param {string} clientId - 乐观消息本地 ID
   * @returns {void}
   */
  retryMessage = (clientId: string): void => {
    if (this.sending.value) return;
    const target = this.chatMessages.value.find(
      (item) => item.clientId === clientId && item.status === 'failed',
    );
    if (!target) return;
    this.chatMessages.value = this.chatMessages.value.filter((item) => item.clientId !== clientId);
    void this.sendMessage(target.content);
  };

  /**
   * 读取客服会话状态与待接入列表（并发调用合并为一次请求）
   * @returns {Promise<void>}
   */
  loadSupport = async (): Promise<void> => {
    if (this.supportRequest) return this.supportRequest;
    this.supportRequest = this.doLoadSupport().finally(() => { this.supportRequest = null; });
    return this.supportRequest;
  };

  /** 客服聚合请求实现 */
  private doLoadSupport = async (): Promise<void> => {
    try {
      const res = await this.service.fetchSupportOverview();
      if (res.code !== 0) throw new Error(res.message);
      this.supportStatus.value = res.data.status;
      this.supportSeat.value = res.data.seatNo ?? '';
      this.supportConversationId.value = Number(res.data.conversationId ?? 0);
      this.seatAccounts.value = res.data.seatAccounts ?? {};
      this.supportSeatName.value = res.data.seats.find(
        (seat) => seat.seat_no === res.data.seatNo,
      )?.display_name ?? '';
      this.seats.value = res.data.seats;
      this.isSeat.value = Boolean(res.data.isSeat);
      this.pendingSupport.value = res.data.pending;
      this.queuePosition.value = res.data.queuePosition ?? 0;
      // 刷新页面后恢复坐席正在服务的用户，避免回复落到普通单聊通道；
      // 已切到别的联系人时不改，防止 refreshChat 拿 servingPeer 错拉客服会话历史
      const ownedSeats = new Set(this.seats.value.map((seat) => seat.seat_no));
      const serving = (res.data.pending ?? []).find(
        (item) => item.status === 'human' && item.seat_no && ownedSeats.has(item.seat_no),
      )?.user_email ?? '';
      if (!this.chatPeer.value || this.chatPeer.value === serving) this.servingPeer.value = serving;
    } catch (err) {
      MessagePlugin.error((err as Error).message);
    }
  };

  /**
   * 打开人工客服会话并发起接入申请
   * @description 欢迎页卡片 / 贾维斯抽屉跳转共用同一入口；点入口即创建服务请求
   *   并通知在线坐席，不必等用户先发一条消息。已有排队 / 接入状态时只回放会话。
   * @returns {Promise<void>}
   */
  openSupport = async (): Promise<void> => {
    if (this.isSupportSeat.value) return;
    await this.openChat(this.supportPeer);
    await this.loadSupport();
    if (this.supportStatus.value !== 'idle' || this.supportRequesting) return;
    this.supportRequesting = true;
    try {
      const res = await this.service.requestSupport();
      if (res.code !== 0) throw new Error(res.message);
      await Promise.all([this.refreshChat(), this.loadSupport()]);
    } catch (err) {
      MessagePlugin.error((err as Error).message);
    } finally {
      this.supportRequesting = false;
    }
  };

  /**
   * 人工客服接入某个会话
   * @param {string} userEmail - 提问用户邮箱
   * @returns {Promise<void>}
   * @description 已由本坐席接入时后端幂等返回；此时 openChat 会短路，需主动刷新历史并给出提示，
   *   否则按钮看起来毫无反应，刷新页面后也会丢失 servingPeer 导致回复走错通道
   */
  takeSupport = async (userEmail: string): Promise<void> => {
    if (!this.mySeatNo.value) return;
    try {
      const res = await this.service.takeSupport(userEmail, this.mySeatNo.value);
      if (res.code !== 0) throw new Error(res.message);
      this.servingPeer.value = userEmail;
      this.supportSeat.value = res.data.seatNo;
      await Promise.all([this.openChat(userEmail), this.loadSupport()]);
      if (this.chatPeer.value === userEmail) await this.refreshChat();
      MessagePlugin.success(this.localeStore.t.messages.supportResumed);
    } catch (err) {
      MessagePlugin.error((err as Error).message);
    }
  };

  /**
   * 结束人工会话，回到未接入状态并自动接下一位排队用户
   * @description 坐席侧结束自己服务的用户；提问用户侧结束自己的客服会话，两类入口共用
   *   同一个后端接口，避免「已接入」只能等坐席释放。结束后立即回放会话与聚合数据。
   * @returns {Promise<void>}
   */
  closeSupport = async (): Promise<void> => {
    const serving = this.servingPeer.value;
    const target = serving || this.me.value;
    if (!target) return;
    try {
      const res = await this.service.closeSupport(target);
      if (res.code !== 0) throw new Error(res.message);
      if (serving) this.servingPeer.value = '';
      this.supportStatus.value = 'idle';
      this.supportSeat.value = '';
      this.supportSeatName.value = '';
      await Promise.all([this.refreshChat(), this.loadSupport()]);
    } catch (err) {
      MessagePlugin.error((err as Error).message);
    }
  };

  /** 页面挂载时加载聚合数据 */
  mounted = (): void => {
    void this.loadOverview();
    void this.loadSupport();
  };

  /** 卸载时清理 rAF 与动画定时器 */
  dispose = (): void => {
    if (this.scrollFrame) cancelAnimationFrame(this.scrollFrame);
    this.scrollFrame = 0;
    for (const timer of this.freshTimers) clearTimeout(timer);
    this.freshTimers.clear();
  };
}

/**
 * Composition API 包装函数
 * @description 订阅全局长连接：聊天事件按批增量合并，客服事件合并为一次刷新，
 *   断线重连后补偿拉取聚合数据与当前会话，避免漏消息。
 */
export const useMessagesModel = () => {
  const model = new MessagesModel();
  const route = useRoute();
  const router = useRouter();

  /** 同一 tick 的多个客服事件合并成一次刷新 */
  let supportRefreshQueued = false;
  const scheduleSupportRefresh = (): void => {
    if (supportRefreshQueued) return;
    supportRefreshQueued = true;
    void Promise.resolve().then(async () => {
      supportRefreshQueued = false;
      await Promise.all([model.loadSupport(), model.refreshChat()]);
    });
  };

  /**
   * 消费「联系人工客服」跳转意图
   * @description 打开客服会话后立刻从 URL 抹掉 support 参数：既保证已在消息中心时
   *   从 AI 抽屉跳转也能生效，也保证下次点击仍能触发同一个意图，URL 保持干净。
   *   先等客服概览返回再判断坐席身份，避免首屏异步时序让坐席绕过入口收敛。
   * @returns {Promise<void>}
   */
  const consumeSupportIntent = async (): Promise<void> => {
    model.tab.value = 'chat';
    void router.replace({ query: { ...route.query, support: undefined } });
    await model.loadSupport();
    if (model.isSupportSeat.value) return;
    void model.openSupport();
  };

  onMounted(() => {
    model.mounted();
    if (route.query.tab === 'chat') model.tab.value = 'chat';
    if (route.query.support === '1') void consumeSupportIntent();
  });

  // 已在消息中心时再点顶栏铃铛，query 变化也要能切换标签
  watch(() => route.query.tab, (value) => {
    if (value === 'chat' || value === 'inbox' || value === 'announcement') model.tab.value = value;
  });

  // AI 助手抽屉 / 顶栏带 support=1 时，无论是否已在本页都要直达人工客服会话
  watch(() => route.query.support, (value) => {
    if (value === '1') void consumeSupportIntent();
  });

  watch(model.draft, (value) => { model.saveDraft(value); });

  watch(() => model.chatMessages.value, () => {
    if (model.autoFollow.value) model.scheduleScrollToBottom();
  });

  watch(() => model.realtime.chatEventSeq, () => {
    model.handleChatEvents(model.realtime.drainChatEvents());
  });

  // SSE 断线期间没有事件补偿，重连成功后重拉一次增量
  watch(() => model.realtime.reconnectSeq, () => {
    void model.loadOverview();
    void model.refreshChat();
  });

  // 新公告：停在公告 tab 就刷新公告板；其它 tab 只给一条轻提示，不进收件箱、不加未读
  watch(() => model.realtime.announcementSeq, () => {
    if (model.tab.value === 'announcement') {
      void model.loadOverview();
      return;
    }
    const title = model.realtime.lastAnnouncement;
    MessagePlugin.info(title
      ? `${model.t.value.messages.tabAnnouncement}：${title}`
      : model.t.value.messages.tabAnnouncement);
  });

  watch(
    () => model.realtime.supportRequests.length + model.realtime.supportMessages.length,
    () => { scheduleSupportRefresh(); },
  );

  watch(() => model.realtime.supportStatus, (next) => {
    if (!next) return;
    model.supportStatus.value = next.status as SupportStatus;
    model.supportSeat.value = next.seatNo ?? '';
    model.supportSeatName.value = next.status === 'human' ? next.displayName : '';
    // 排队 / 接入都要重拉聚合：拿到客服会话 ID 与坐席绑定账号后，
    // 常驻入口、未读角标与联系人收敛才生效；离开排队状态立即清零位次
    if (next.status === 'waiting_human' || next.status === 'human') void model.loadSupport();
    else model.queuePosition.value = 0;
    // 正在客服会话里时回读历史：SSE 推送丢失或断线重连也能补上接入提示
    if (next.status === 'human' && model.chatPeer.value === model.supportPeer) void model.refreshChat();
  });

  watch(() => model.realtime.supportAssigned, (next) => {
    if (!next || !next.userEmail) return;
    if (!model.seats.value.some((seat) => seat.seat_no === next.seatNo)) return;
    model.servingPeer.value = next.userEmail;
    model.supportMode.value = false;
    model.supportSeat.value = next.seatNo;
    model.supportSeatName.value = next.displayName;
    model.chatPeer.value = next.userEmail;
    model.resetChatView();
    scheduleSupportRefresh();
  });

  // 用户自助 / 自动回收结束会话：坐席侧队列与服务状态立刻跟上，避免残留「已接入」项
  watch(() => model.realtime.supportClosed, (next) => {
    if (!next?.userEmail) return;
    if (model.servingPeer.value === next.userEmail) model.servingPeer.value = '';
    scheduleSupportRefresh();
  });

  onBeforeUnmount(() => { model.dispose(); });

  return { ...model };
};
