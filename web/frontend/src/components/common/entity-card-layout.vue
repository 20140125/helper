<template>
  <article class="entity-card" :class="{ 'entity-card--locked': locked }">
    <div class="entity-card__head">
      <div
        class="entity-card__avatar"
        :class="{ 'entity-card__avatar--locked': locked }"
        aria-hidden="true"
      >
        <slot name="avatar" />
      </div>
      <div class="entity-card__identity">
        <div class="entity-card__title" :title="title" :aria-label="title">
          <slot name="title">{{ title }}</slot>
        </div>
        <slot name="tag" />
      </div>
    </div>

    <div class="entity-card__meta">
      <slot name="meta" />
    </div>

    <div class="entity-card__footer">
      <div v-if="locked" class="entity-card__locked">
        <t-icon name="lock-on" size="14px" />
        <span>{{ lockedText }}</span>
      </div>
      <slot v-else name="actions" />
    </div>
  </article>
</template>
<script setup lang="ts">
withDefaults(defineProps<{
  /** 实体名称（用于标题与无障碍标签） */
  title: string;
  /** 是否为锁定实体（系统超管账号 / super_admin 角色） */
  locked?: boolean;
  /** 锁定说明文案（由父组件传入 i18n 文本） */
  lockedText?: string;
}>(), {
  locked: false,
  lockedText: '',
});
</script>
