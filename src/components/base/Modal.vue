<script setup lang="ts">
import Icon from './Icon.vue'

withDefaults(defineProps<{ open: boolean; title: string; width?: string }>(), {
  width: '560px',
})

const emit = defineEmits<{ close: [] }>()
</script>

<template>
  <Teleport to="body">
    <Transition name="modal">
      <div v-if="open" class="modal-mask" @click.self="emit('close')">
        <div class="modal" :style="{ width }">
          <header class="modal-head">
            <div class="modal-title">
              <span class="panel-tick" />
              {{ title }}
            </div>
            <button class="icon-btn" aria-label="关闭" @click="emit('close')">
              <Icon name="close" :size="16" />
            </button>
          </header>
          <div class="modal-body">
            <slot />
          </div>
          <footer v-if="$slots.footer" class="modal-foot">
            <slot name="footer" />
          </footer>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>
