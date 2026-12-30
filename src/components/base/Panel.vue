<script setup lang="ts">
defineProps<{
  title?: string
  sub?: string
  pad?: boolean
}>()
</script>

<template>
  <section class="panel">
    <header v-if="title || $slots.title || $slots.action" class="panel-head">
      <div class="panel-title">
        <span class="panel-tick" />
        <slot name="title">{{ title }}</slot>
        <span v-if="sub" class="panel-sub">{{ sub }}</span>
      </div>
      <div class="panel-action">
        <slot name="action" />
      </div>
    </header>
    <div class="panel-body" :class="{ pad }">
      <slot />
    </div>
  </section>
</template>
