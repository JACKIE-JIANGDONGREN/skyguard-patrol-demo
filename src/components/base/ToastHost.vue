<script setup lang="ts">
import { useToastStore } from '@/stores/toast'
import Icon from './Icon.vue'

const toast = useToastStore()
</script>

<template>
  <Teleport to="body">
    <div class="toast-host">
      <TransitionGroup name="toast">
        <div v-for="t in toast.toasts" :key="t.id" class="toast" :class="t.type">
          <Icon :name="t.type === 'error' ? 'alert' : t.type === 'success' ? 'check' : 'bell'" :size="15" />
          <span>{{ t.text }}</span>
        </div>
      </TransitionGroup>
    </div>
  </Teleport>
</template>
