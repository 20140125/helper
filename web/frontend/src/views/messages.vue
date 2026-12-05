<template>
  <page-layout
    :page-loading="pageLoading"
    :title="t.messages.pageTitle"
    :subtitle="t.messages.subtitle"
  >
    <template #actions>
      <t-button variant="outline" size="large" :loading="pageLoading" @click="loadOverview">
        <template #icon><t-icon name="refresh" /></template>
        {{ t.common.refresh }}
      </t-button>
    </template>

    <div class="messages-page">
      <card-panel :title="t.messages.pageTitle" icon="chat" icon-theme="primary">
        <!-- 自定义分段标签：不套 TDesign 默认皮肤，避免背景图模式下多层半透明底色叠加出多种颜色 -->
        <div class="message-tabs" role="tablist" :aria-label="t.messages.pageTitle">
          <button
            v-for="(item, index) in messageTabs"
            :id="`message-tab-${item.value}`"
            :key="item.value"
            type="button"
            class="message-tabs__item"
            :class="{ 'is-active': tab === item.value }"
            role="tab"
            :aria-selected="tab === item.value"
            :aria-controls="`message-panel-${item.value}`"
            :tabindex="tab === item.value ? 0 : -1"
            @click="switchTab(item.value)"
            @keydown="handleTabKeydown($event, index)"
          >
            <t-icon :name="item.icon" size="14px" />
            <span>{{ item.label }}</span>
          </button>
        </div>
        <div class="message-panels pt-4">
          <!-- 系统公告：列表页 + 发布抽屉，表单不再占半屏 -->
          <section
            v-show="tab === 'announcement'"
            id="message-panel-announcement"
            class="message-feed"
            role="tabpanel"
            aria-labelledby="message-tab-announcement"
            :aria-hidden="tab !== 'announcement'"
          >
            <div class="announcement-feed flex flex-col gap-2">
              <div class="feed-head">
                <div class="feed-head__meta">
                  <h3 class="section-title">{{ t.messages.tabAnnouncement }}</h3>
                  <span class="feed-count">{{ overview?.announcements?.length ?? 0 }}</span>
                </div>
                <t-button v-if="overview?.canPublish" theme="primary" size="medium" @click="openPublishDrawer">
                  <template #icon><t-icon name="add" /></template>
                  {{ t.messages.publish }}
                </t-button>
              </div>

              <div v-if="overview?.announcements?.length" class="feed-list flex-col flex">
                <article v-for="item in overview.announcements" :key="item.id" class="feed-item">
                  <div class="feed-item__head">
                    <t-tag size="small" variant="light" :theme="MESSAGE_LEVEL_THEME[item.level] ?? 'primary'">{{ item.level }}</t-tag>
                    <strong class="feed-item__title">{{ item.title }}</strong>
                    <time class="feed-item__time">{{ item.created_at }}</time>
                  </div>
                  <!-- eslint-disable-next-line vue/no-v-html -- 公告正文经 marked + DOMPurify 净化 -->
                  <div class="feed-item__body markdown-body" v-html="renderMarkdownSafe(item.content)"></div>
                  <div class="feed-item__foot">{{ item.created_by }}</div>
                </article>
              </div>
              <div v-else class="empty-state empty-tip">
                <t-icon name="notification" size="28px" />
                <strong>{{ t.messages.announcementEmpty }}</strong>
                <span class="empty-state__hint">{{ t.messages.announcementEmptyHint }}</span>
                <t-button
                  v-if="overview?.canPublish"
                  variant="outline"
                  size="small"
                  @click="openPublishDrawer"
                >
                  {{ t.messages.publish }}
                </t-button>
              </div>
            </div>
          </section>

          <!-- 我的消息 -->
          <section
            v-show="tab === 'inbox'"
            id="message-panel-inbox"
            class="message-feed"
            role="tabpanel"
            aria-labelledby="message-tab-inbox"
            :aria-hidden="tab !== 'inbox'"
          >
            <div class="panel-stack">
              <section class="panel-section">
                <div class="section-head">
                  <div>
                    <h3 class="section-title">{{ t.messages.tabInbox }}</h3>
                    <p class="section-desc">{{ t.messages.unread }} {{ totalUnread }}</p>
                  </div>
                  <t-button variant="outline" size="medium" @click="markAllRead">
                    {{ t.messages.markAllRead }}
                  </t-button>
                </div>
                <div v-if="messages.length" class="message-list flex-col flex">
                  <article
                    v-for="item in messages"
                    :key="item.id"
                    class="message-card"
                    :class="{ 'message-card--unread': !item.is_read }"
                  >
                    <div class="message-card__head">
                      <t-tag size="small" variant="light" :theme="MESSAGE_TYPE_THEME[item.type] ?? 'primary'">{{ item.type }}</t-tag>
                      <strong class="message-card__title">{{ item.title }}</strong>
                      <span class="message-card__time">{{ item.created_at }}</span>
                    </div>
                    <!-- eslint-disable-next-line vue/no-v-html -- 站内消息正文经 marked + DOMPurify 净化 -->
                    <div class="message-card__body markdown-body" v-html="renderMarkdownSafe(item.content)"></div>
                  </article>
                </div>
                <div v-else class="empty-state empty-tip">
                  <t-icon name="mail" size="28px" />
                  <strong>{{ t.messages.inboxEmpty }}</strong>
                  <span class="empty-state__hint">{{ t.messages.inboxEmptyHint }}</span>
                </div>
              </section>

              <section class="panel-section">
                <div class="section-head">
                  <h3 class="section-title">{{ t.messages.preferences }}</h3>
                </div>
                <div class="preference-list flex-col flex">
                  <label v-for="channel in MUTABLE_PUSH_CHANNELS" :key="channel" class="preference-row">
                    <span class="preference-name">{{ preferenceLabel(channel) }}</span>
                    <t-switch
                      :value="overview?.preferences[channel] ?? true"
                      @change="(value: boolean) => setPreference(channel, value)"
                    />
                  </label>
                  <label v-if="overview?.canPublish" class="preference-row preference-row--global">
                    <span class="preference-name">{{ t.messages.globalSwitch }}</span>
                    <span class="preference-desc">{{ t.messages.globalSwitchHint }}</span>
                    <t-switch
                      :value="overview?.globalEnabled ?? true"
                      @change="(value: boolean) => setGlobalSwitch(value)"
                    />
                  </label>
                </div>
              </section>
            </div>
          </section>

          <!-- 用户沟通：人与人聊天 + 常驻人工客服入口，复用统一聊天皮肤变量 -->
          <section
            v-show="tab === 'chat'"
            id="message-panel-chat"
            class="message-feed"
            role="tabpanel"
            aria-labelledby="message-tab-chat"
            :aria-hidden="tab !== 'chat'"
          >
            <div v-if="overview?.canSupport && seats.length" class="support-seats">
              <span class="support-seats__label">{{ t.messages.online }}</span>
              <t-tag
                v-for="seat in seats"
                :key="seat.seat_no"
                size="small"
                variant="light"
                :theme="seat.status === 'online' ? 'success' : 'default'"
              >
                {{ seat.seat_no }} · {{ seat.display_name }}
              </t-tag>
            </div>
            <div v-if="overview?.canSupport && seats.length && pendingSupport.length" class="support-queue">
              <div class="support-queue__head">{{ t.messages.supportPending }}（{{ pendingSupport.length }}）</div>
              <div v-for="item in pendingSupport" :key="item.user_email" class="support-queue__item">
                <span class="support-queue__user">{{ item.user_email }}</span>
                <t-tag size="small" variant="light" :theme="item.status === 'human' ? 'success' : 'warning'">
                  {{ item.status === 'human' ? t.messages.supportHuman : t.messages.supportWaiting }}
                </t-tag>
                <t-tag v-if="item.seat_no" size="small" variant="outline">{{ item.seat_no }}</t-tag>
                <t-button
                  v-if="mySeatNo && (item.status === 'waiting_human' || item.seat_no === mySeatNo)"
                  size="small"
                  theme="primary"
                  @click="takeSupport(item.user_email)"
                >
                  {{ t.messages.supportTake }}
                </t-button>
              </div>
            </div>
            <div
              class="chat-shell chat-ui-shell"
              :class="{ 'is-chat-open': !!chatPeer }"
            >
              <aside class="chat-sidebar chat-ui-rail">
                <t-input
                  v-model="contactQuery"
                  class="chat-ui-rail__search"
                  :placeholder="t.common.search"
                  clearable
                >
                  <template #prefix-icon><t-icon name="search" /></template>
                </t-input>
                <!-- 人工客服按需出现：未接入且不在客服会话时不占位，不影响普通用户 -->
                <div class="chat-ui-rail__list">
                  <template v-if="showSupportEntry">
                    <div class="chat-ui-rail__group">{{ t.messages.humanSupport }}</div>
                    <button
                      type="button"
                      class="chat-contact chat-ui-contact"
                      :class="{ 'is-active': chatPeer === supportPeer }"
                      @click="openSupport"
                    >
                      <span class="chat-ui-avatar chat-avatar--peer">H</span>
                      <span class="chat-ui-contact__name">{{ t.messages.humanSupport }}</span>
                      <span class="chat-ui-contact__badge">{{ supportStatusTag }}</span>
                      <span v-if="supportUnread" class="chat-ui-contact__unread">
                        {{ supportUnread > 99 ? '99+' : supportUnread }}
                      </span>
                    </button>
                  </template>
                  <div class="chat-ui-rail__group">{{ t.messages.chatUsers }}</div>
                  <button
                    v-for="item in conversationItems"
                    :key="item.peer"
                    type="button"
                    class="chat-contact chat-ui-contact"
                    :class="{ 'is-active': chatPeer === item.peer }"
                    @click="openChat(item.peer)"
                  >
                    <span class="chat-ui-avatar">{{ item.peer.slice(0, 1).toUpperCase() }}</span>
                    <span class="chat-ui-contact__body">
                      <span class="chat-ui-contact__line">
                        <span class="chat-ui-contact__name">{{ item.peer }}</span>
                        <span v-if="item.timeLabel" class="chat-ui-contact__time">{{ item.timeLabel }}</span>
                      </span>
                      <span v-if="item.lastMessage" class="chat-ui-contact__preview">{{ item.lastMessage }}</span>
                    </span>
                    <span v-if="item.unread" class="chat-ui-contact__unread">
                      {{ item.unread > 99 ? '99+' : item.unread }}
                    </span>
                    <span v-else-if="item.online" class="chat-ui-contact__dot" :title="t.messages.online" />
                  </button>
                  <div v-if="!conversationItems.length" class="empty-state empty-state--sm empty-tip">
                    {{ t.messages.chatEmpty }}
                  </div>
                </div>
              </aside>

              <div class="chat-panel chat-ui-main">
                <template v-if="chatPeer">
                  <div class="chat-panel__head chat-ui-head">
                    <t-button
                      class="chat-ui-back"
                      variant="text"
                      size="small"
                      shape="square"
                      :aria-label="t.messages.chatUsers"
                      @click="backToContacts"
                    >
                      <template #icon><t-icon name="chevron-left" /></template>
                    </t-button>
                    <span class="chat-ui-avatar chat-avatar--peer chat-ui-head__avatar">
                      {{ supportMode ? 'H' : chatPeer.slice(0, 1).toUpperCase() }}
                    </span>
                    <div class="chat-ui-head__meta">
                      <strong class="chat-ui-head__name">{{ supportMode ? t.messages.humanSupport : chatPeer }}</strong>
                      <!-- 普通联系人离线时不显示副标题：不用 tab 名冒充状态，避免误读为「已接入」 -->
                      <span v-if="supportMode || overview?.online?.includes(chatPeer)" class="chat-ui-head__sub">
                        {{ supportMode ? supportStatusLabel : t.messages.online }}
                      </span>
                    </div>
                    <div class="chat-ui-head__actions">
                      <span
                        class="chat-ui-head__connection"
                        :class="{ 'is-offline': !realtime.connected }"
                        :title="realtime.connected ? t.messages.online : ''"
                      />
                      <t-tag v-if="!supportMode && overview?.online.includes(chatPeer)" size="small" variant="light" theme="success">
                        {{ t.messages.online }}
                      </t-tag>
                      <t-tag v-if="servingPeer" size="small" variant="light" theme="success">
                        {{ t.messages.supportHuman }} · {{ mySeatNo || supportSeat }}
                      </t-tag>
                      <!-- 客服会话状态只属于左侧常驻「人工客服」入口，不挂到其它联系人会话头部 -->
                      <t-button v-if="servingPeer" variant="outline" size="small" @click="closeSupport">
                        {{ t.messages.supportClose }}
                      </t-button>
                      <!-- 提问用户也能结束自己的客服会话：否则「已接入」只能等坐席释放 -->
                      <t-button
                        v-if="supportMode && supportStatus === 'human' && !servingPeer"
                        variant="outline"
                        size="small"
                        @click="closeSupport"
                      >
                        {{ t.messages.supportClose }}
                      </t-button>
                    </div>
                  </div>

                  <div class="chat-ui-messages-wrap">
                    <div
                      ref="chatScrollRef"
                      class="chat-scroll chat-ui-scroll chat-ui-messages"
                      @scroll.passive="onChatScroll"
                    >
                      <div v-if="chatLoading" class="chat-skeleton" aria-hidden="true">
                        <span class="chat-skeleton__row" />
                        <span class="chat-skeleton__row chat-skeleton__row--mine" />
                        <span class="chat-skeleton__row chat-skeleton__row--short" />
                      </div>
                      <div v-else-if="chatError" class="chat-inline-error">
                        <span class="chat-inline-error__text">{{ chatError }}</span>
                        <t-button size="small" variant="outline" @click="refreshChat">
                          {{ t.common.operationFailedRetry }}
                        </t-button>
                      </div>
                      <template v-else>
                        <template v-for="(msg, index) in chatMessages" :key="msg.clientId ?? msg.id">
                          <div v-if="showTimeSeparator(msg, index)" class="chat-ui-time">
                            {{ formatChatTimeLabel(msg.created_at) }}
                          </div>
                          <!-- 排队 / 接入等系统通知：居中提示条，不冒充真人消息 -->
                          <div v-if="isSystemNotice(msg)" class="chat-ui-system">
                            {{ msg.content }}
                          </div>
                          <ChatBubble
                            v-else
                            :sender="msg.sender_email"
                            :mine="isMine(msg)"
                            :class="{
                              'is-fresh': freshMessageIds.includes(msg.id),
                              'is-pending': msg.status === 'sending',
                              'is-failed': msg.status === 'failed',
                            }"
                          >
                            <!-- eslint-disable-next-line vue/no-v-html -- 聊天正文先转义再经 marked + DOMPurify 净化 -->
                            <div class="chat-ui-bubble__text markdown-body" v-html="renderChatContentHtml(msg.content)"></div>
                            <template #tools>
                              <button
                                type="button"
                                class="chat-ui-bubble__copy"
                                :aria-label="t.common.copy"
                                @click="copyChatMessage(msg, $event)"
                              >
                                <t-icon
                                  :name="copiedId === (msg.clientId ?? msg.id) ? 'check' : 'file-copy'"
                                  size="14px"
                                />
                              </button>
                              <button
                                v-if="msg.status === 'failed'"
                                type="button"
                                class="chat-ui-bubble__copy"
                                :aria-label="t.common.operationFailedRetry"
                                @click="retryMessage(msg.clientId ?? '')"
                              >
                                <t-icon name="refresh" size="14px" />
                              </button>
                              <t-icon
                                v-if="isMine(msg) && msg.is_read"
                                name="check"
                                size="13px"
                                class="chat-ui-bubble__read"
                              />
                            </template>
                          </ChatBubble>
                        </template>
                        <div v-if="!chatMessages.length" class="empty-state empty-state--sm empty-tip">
                          {{ t.messages.chatEmpty }}
                        </div>
                      </template>
                    </div>
                    <transition name="chat-bottom-fade">
                      <t-button
                        v-if="showScrollBottom"
                        class="chat-ui-scroll-bottom"
                        theme="primary"
                        variant="outline"
                        shape="circle"
                        size="small"
                        :title="t.aiChat.scrollToBottom"
                        :aria-label="t.aiChat.scrollToBottom"
                        @click="scrollChatToBottom('smooth')"
                      >
                        <template #icon><t-icon name="arrow-down" /></template>
                        <span v-if="unseenCount" class="chat-ui-scroll-bottom__count">
                          {{ unseenCount > 99 ? '99+' : unseenCount }}
                        </span>
                      </t-button>
                    </transition>
                  </div>

                  <ChatComposer
                    v-model="draft"
                    :placeholder="supportMode ? t.messages.supportInput : t.messages.chatInput"
                    :hint="supportMode ? supportStatusLabel : chatPeer"
                    :loading="sending"
                    :can-send="!!draft.trim() && !sending"
                    :send-label="t.messages.chatSend"
                    @send="sendMessage"
                  />
                </template>

                <div v-else class="chat-welcome chat-ui-welcome">
                  <header class="chat-ui-welcome__header">
                    <h3 class="chat-ui-welcome__title">{{ t.messages.pageTitle }}</h3>
                    <p class="chat-ui-welcome__subtitle">
                      <span class="chat-ui-welcome__subtitle-dot" />
                      {{ t.messages.chatEmpty }}
                    </p>
                  </header>
                  <div class="chat-ui-welcome__grid">
                    <button type="button" class="chat-ui-welcome__card" @click="switchTab('announcement')">
                      <t-icon name="notification" size="18px" class="chat-ui-welcome__card-icon" />
                      <div class="chat-ui-welcome__card-text">
                        <span class="chat-ui-welcome__card-title">{{ t.messages.tabAnnouncement }}</span>
                        <strong class="chat-ui-welcome__card-value">{{ overview?.announcements?.length ?? 0 }}</strong>
                      </div>
                    </button>
                    <button type="button" class="chat-ui-welcome__card" @click="switchTab('inbox')">
                      <t-icon name="mail" size="18px" class="chat-ui-welcome__card-icon" />
                      <div class="chat-ui-welcome__card-text">
                        <span class="chat-ui-welcome__card-title">{{ t.messages.unread }}</span>
                        <strong class="chat-ui-welcome__card-value">{{ totalUnread }}</strong>
                      </div>
                    </button>
                    <button type="button" class="chat-ui-welcome__card" @click="openRecentChat">
                      <t-icon name="user" size="18px" class="chat-ui-welcome__card-icon" />
                      <div class="chat-ui-welcome__card-text">
                        <span class="chat-ui-welcome__card-title">{{ t.messages.online }}</span>
                        <strong class="chat-ui-welcome__card-value">{{ overview?.online?.length ?? 0 }}</strong>
                      </div>
                    </button>
                    <button type="button" class="chat-ui-welcome__card" @click="openSupport">
                      <t-icon name="service" size="18px" class="chat-ui-welcome__card-icon" />
                      <div class="chat-ui-welcome__card-text">
                        <span class="chat-ui-welcome__card-title">{{ t.messages.humanSupport }}</span>
                        <span class="chat-ui-welcome__card-desc">{{ t.messages.supportInput }}</span>
                      </div>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </section>
        </div>
      </card-panel>
    </div>

    <form-drawer
      v-if="overview?.canPublish"
      v-model="publishDrawerVisible"
      :t="t"
      :header="t.messages.publish"
      :confirm-text="t.messages.publish"
      :loading="sending"
      @confirm="submitAnnouncement"
      @close="closePublishDrawer"
    >
      <auto-form
        ref="publishFormRef"
        v-model="announcementFormModel"
        :fields="announcementFields"
        label-align="top"
      />
    </form-drawer>
  </page-layout>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';
import { useMessagesModel } from '@/models/messages-model';
import PageLayout from '@/components/common/page-layout.vue';
import CardPanel from '@/components/common/card-panel.vue';
import FormDrawer from '@/components/common/form-drawer.vue';
import AutoForm from '@/components/auto-form/index.vue';
import ChatBubble from '@/components/common/chat-bubble.vue';
import ChatComposer from '@/components/common/chat-composer.vue';
import { renderMarkdownSafe, renderChatContentHtml } from '@/utils/markdown';
import { MUTABLE_PUSH_CHANNELS, MESSAGE_LEVEL_THEME, MESSAGE_TYPE_THEME } from '@/constants/messages';
import { formatServerTime } from '@/utils/format';
import type { MutablePushChannel, UiChatMessage } from '@/types/messages';

const {
  t,
  pageLoading,
  overview,
  tab,
  realtime,
  announcementFormModel,
  announcementFields,
  publishDrawerVisible,
  publishFormRef,
  chatPeer,
  chatMessages,
  chatLoading,
  chatError,
  freshMessageIds,
  unseenCount,
  draft,
  sending,
  me,
  messages,
  totalUnread,
  loadOverview,
  submitAnnouncement,
  openPublishDrawer,
  closePublishDrawer,
  markAllRead,
  setPreference,
  setGlobalSwitch,
  openChat,
  sendMessage,
  refreshChat,
  retryMessage,
  backToContacts,
  supportPeer,
  noticeSender,
  queuePosition,
  seatSenderPrefix,
  supportStatus,
  supportUnread,
  supportSeat,
  supportSeatName,
  seats,
  mySeatNo,
  servingPeer,
  pendingSupport,
  supportMode,
  openSupport,
  takeSupport,
  closeSupport,
  attachChatScroll,
  contactQuery,
  conversationItems,
  copyMessage,
  onChatScroll,
  showScrollBottom,
  scrollChatToBottom,
} = useMessagesModel();

/** 历史接入提示的正文特征：旧版本用坐席虚拟身份落库，仅用于识别数据，不是 UI 文案 */
const LEGACY_JOIN_NOTICE = /^坐席\s.*已接入/;

/**
 * 系统通知：排队 / 接入提示居中显示，不冒充真人回复
 * @description 后端现已统一用 system 身份落库；兼容历史上以 seat: 身份落库的接入提示，
 *   不回刷数据。坐席真实回复同样是 seat: 身份，按正文特征区分，不会被误判成系统条。
 */
const isSystemNotice = (msg: UiChatMessage): boolean =>
  msg.sender_email === noticeSender
  || (msg.sender_email.startsWith(seatSenderPrefix) && LEGACY_JOIN_NOTICE.test(msg.content));

/**
 * 人工客服是否出现在联系人列表
 * @description 申请后（排队中 / 已接入）常驻，退出客服聊天或刷新页面也不会失去入口；
 *   未接入且不占位的普通用户仍只看到真人联系人。会话是唯一入口，带状态标签与未读角标。
 */
const showSupportEntry = computed(() => supportMode.value || supportStatus.value !== 'idle');

/** 联系人列表上的短状态标签：客服入口出现时标明当前进度 */
const supportStatusTag = computed(() => {
  if (supportStatus.value === 'human') return t.value.messages.supportHuman;
  if (supportStatus.value === 'waiting_human') return t.value.messages.supportWaiting;
  return t.value.messages.supportIdle;
});

/** 消息中心三个标签：文案走 i18n，图标沿用站点其它按钮的语义 */
const messageTabs = computed(() => [
  { value: 'announcement', label: t.value.messages.tabAnnouncement, icon: 'notification' },
  { value: 'inbox', label: t.value.messages.tabInbox, icon: 'mail' },
  { value: 'chat', label: t.value.messages.tabChat, icon: 'chat' },
]);

/** 切换标签页；三个面板常驻 DOM，聊天滚动容器不会因切换被销毁 */
const switchTab = (value: string): void => { tab.value = value; };

/**
 * 左右方向键在标签间移动焦点，保持原生 tablist 的键盘操作习惯
 * @param {KeyboardEvent} event - 键盘事件
 * @param {number} index - 当前标签下标
 * @returns {void} 无返回值
 */
const handleTabKeydown = (event: KeyboardEvent, index: number): void => {
  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
  event.preventDefault();
  const offset = event.key === 'ArrowRight' ? 1 : -1;
  const nextIndex = (index + offset + messageTabs.value.length) % messageTabs.value.length;
  const nextTab = messageTabs.value[nextIndex];
  if (!nextTab) return;
  switchTab(nextTab.value);
  void nextTick(() => document.getElementById(`message-tab-${nextTab.value}`)?.focus());
};

/**
 * 聊天消息滚动容器模板 ref
 * @description 容器受 v-if 控制（选中会话后才渲染），挂载或重建时交给 Model 绑定并贴底
 */
const chatScrollRef = ref<HTMLDivElement | null>(null);

/** 容器挂载或重建后绑定到 Model，立即滚动到最新一条 */
watch(chatScrollRef, (el) => { attachChatScroll(el); }, { flush: 'post' });

/** 切回「用户沟通」时容器可能只是显隐切换（DOM 未重建），需重新贴底 */
watch(tab, (value) => {
  if (value === 'chat') attachChatScroll(chatScrollRef.value);
}, { flush: 'post' });

/** 客服会话状态文案 */
const supportStatusLabel = computed(() => {
  if (supportStatus.value === 'waiting_human') {
    return queuePosition.value > 0
      ? `${t.value.messages.supportWaiting} · ${t.value.messages.supportQueued.replace('{n}', String(queuePosition.value))}`
      : t.value.messages.supportWaiting;
  }
  if (supportStatus.value === 'human') {
    const seat = supportSeatName.value || supportSeat.value;
    return seat ? `${t.value.messages.supportHuman} · ${seat}` : t.value.messages.supportHuman;
  }
  return t.value.messages.supportIdle;
});


/**
 * 时间分隔友好格式（服务器时区，纯数字无需 i18n）
 * @param {string} value - 数据库时间字符串
 * @returns {string} 今天 HH:mm，否则 MM-DD HH:mm
 */
const formatChatTimeLabel = (value: string): string => {
  if (!value) return '';
  const ts = new Date(value.replace(' ', 'T')).getTime();
  if (Number.isNaN(ts)) return value;
  const full = formatServerTime(ts).replace(/\//g, '-');
  const [date, time] = full.split(' ');
  if (!date || !time) return value;
  const today = formatServerTime(Date.now()).replace(/\//g, '-').split(' ')[0];
  return date === today ? time.slice(0, 5) : `${date.slice(5)} ${time.slice(0, 5)}`;
};

/** 判断消息是否由当前用户（或当前坐席身份）发出 */
const isMine = (msg: UiChatMessage): boolean =>
  msg.sender_email === me.value
  || (!!servingPeer.value && msg.sender_email.startsWith(seatSenderPrefix));

/** 最近一次复制成功的消息 key，用于图标就地变 check */
const copiedId = ref<string | number | null>(null);
let copiedTimer: ReturnType<typeof setTimeout> | null = null;

/** 复制并在气泡内就地反馈，不再只弹全局 toast */
const copyChatMessage = (msg: UiChatMessage, event: MouseEvent): void => {
  // 鼠标点击后主动失焦，避免 :focus-within 让复制工具条一直挂在气泡里
  if (event.detail > 0) (event.currentTarget as HTMLElement | null)?.blur();
  const key = msg.clientId ?? msg.id;
  void copyMessage(msg.content).then((ok) => {
    if (!ok) return;
    copiedId.value = key;
    if (copiedTimer) clearTimeout(copiedTimer);
    copiedTimer = setTimeout(() => { copiedId.value = null; }, 1200);
  });
};

onBeforeUnmount(() => { if (copiedTimer) clearTimeout(copiedTimer); });

/** 欢迎页「在线」卡片：直接打开最近会话，比只刷新数据更符合预期 */
const openRecentChat = (): void => {
  const recent = conversationItems.value.find((item) => item.hasConversation);
  if (recent) void openChat(recent.peer);
};

const preferenceLabel = (channel: MutablePushChannel): string =>
  channel === 'rule' ? t.value.messages.prefRule : t.value.messages.prefChat;

/**
 * 跨 5 分钟才插入一条居中时间分隔，而不是每条消息都带时间戳
 * @param {UiChatMessage} msg - 当前消息
 * @param {number} index - 序号
 * @returns {boolean} 是否插入分隔条
 */
const showTimeSeparator = (msg: UiChatMessage, index: number): boolean => {
  if (index === 0) return true;
  const prev = chatMessages.value[index - 1];
  if (!prev) return true;
  const diff = new Date(msg.created_at.replace(' ', 'T')).getTime()
    - new Date(prev.created_at.replace(' ', 'T')).getTime();
  return Number.isNaN(diff) || diff > 5 * 60 * 1000;
};
</script>

<style scoped>
@import "@/styles/views/messages.css";
</style>
