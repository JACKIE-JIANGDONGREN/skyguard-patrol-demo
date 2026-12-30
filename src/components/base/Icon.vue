<script setup lang="ts">
import { computed } from 'vue'

const props = withDefaults(defineProps<{ name: string; size?: number | string }>(), { size: 18 })

const ICONS: Record<string, string> = {
  dashboard:
    '<rect x="3" y="3" width="7.5" height="7.5" rx="1.5"/><rect x="13.5" y="3" width="7.5" height="7.5" rx="1.5"/><rect x="3" y="13.5" width="7.5" height="7.5" rx="1.5"/><rect x="13.5" y="13.5" width="7.5" height="7.5" rx="1.5"/>',
  radar:
    '<path d="M19.1 4.9A10 10 0 1 0 21.8 15"/><path d="M15.5 8.5A5 5 0 1 0 17 14"/><path d="M12 12L18.5 5.5"/><circle cx="12" cy="12" r="1.2" fill="currentColor" stroke="none"/>',
  cube:
    '<path d="M12 2.5l8.5 4.7v9.6L12 21.5l-8.5-4.7V7.2L12 2.5z"/><path d="M3.5 7.2L12 12l8.5-4.8"/><path d="M12 12v9.5"/>',
  tasks:
    '<path d="M8.5 6h12.5M8.5 12h12.5M8.5 18h12.5"/><path d="M3 6l1.4 1.4L7 4.8"/><path d="M3 12l1.4 1.4L7 10.8"/><path d="M3 18l1.4 1.4L7 16.8"/>',
  video:
    '<rect x="2.5" y="6" width="13.5" height="12" rx="2.5"/><path d="M16 10.2l5.5-2.8v9.2L16 13.8z"/>',
  chart:
    '<path d="M3.5 3.5v17h17"/><path d="M7.5 16.5v-5M12 16.5V7M16.5 16.5v-7.5"/>',
  sparkles:
    '<path d="M11 4l1.7 4.6L17.3 10.3l-4.6 1.7L11 16.6l-1.7-4.6L4.7 10.3l4.6-1.7L11 4z"/><path d="M18.5 14.5l.9 2.4 2.4.9-2.4.9-.9 2.4-.9-2.4-2.4-.9 2.4-.9.9-2.4z"/><path d="M5 3v3M3.5 4.5h3"/>',
  bell:
    '<path d="M18 8.5a6 6 0 10-12 0c0 6.5-2.5 7.5-2.5 7.5h17S18 15 18 8.5z"/><path d="M10.2 20a2.2 2.2 0 003.6 0"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  play: '<path d="M7.5 5.2l11 6.8-11 6.8z" fill="currentColor" stroke="none"/>',
  pause: '<path d="M8 5v14M16 5v14" stroke-width="2.4"/>',
  check: '<path d="M4.5 12.5l5 5 10-11"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  download:
    '<path d="M12 3.5v11"/><path d="M7.5 10.5L12 15l4.5-4.5"/><path d="M4.5 16.5V20h15v-3.5"/>',
  copy:
    '<rect x="8.5" y="8.5" width="11" height="11" rx="2"/><path d="M15.5 8.5V6a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2h2.5"/>',
  send: '<path d="M21 3.5L10.5 14"/><path d="M21 3.5l-6.5 17-4-6.5-6.5-4L21 3.5z"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor" stroke="none"/>',
  maximize:
    '<path d="M8.5 3.5h-5v5M15.5 3.5h5v5M8.5 20.5h-5v-5M15.5 20.5h5v-5"/>',
  refresh:
    '<path d="M3 12a9 9 0 019-9 9.75 9.75 0 016.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 01-9 9 9.75 9.75 0 01-6.74-2.74L3 16"/><path d="M8 21H3v-5"/>',
  layers:
    '<path d="M12 2.5l9 5-9 5-9-5 9-5z"/><path d="M3 12.5l9 5 9-5"/><path d="M3 17.5l9 5 9-5"/>',
  'zoom-in':
    '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/><path d="M11 8.5v5M8.5 11h5"/>',
  'zoom-out':
    '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/><path d="M8.5 11h5"/>',
  locate:
    '<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2.2"/><path d="M12 2.5v4M12 17.5v4M2.5 12h4M17.5 12h4"/>',
  battery:
    '<rect x="2.5" y="8" width="16" height="8" rx="2"/><path d="M21.5 11v2"/><path d="M5.5 10.5v3M8.5 10.5v3M11.5 10.5v3"/>',
  signal:
    '<path d="M4.5 9.5a11 11 0 0115 0"/><path d="M7.5 13a6.5 6.5 0 019 0"/><circle cx="12" cy="16.8" r="1.1" fill="currentColor" stroke="none"/>',
  altitude: '<path d="M12 19V5M6 11l6-6 6 6"/>',
  speed:
    '<path d="M4.5 16.5a8.5 8.5 0 1115 0"/><path d="M12 13.5l4-4.5"/><circle cx="12" cy="14" r="1.4" fill="currentColor" stroke="none"/>',
  temp:
    '<path d="M10 13.5V5.5a2 2 0 114 0v8a4 4 0 11-4 0z"/><circle cx="12" cy="17.5" r="1.4" fill="currentColor" stroke="none"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3.3 2"/>',
  alert:
    '<path d="M12 3.5l9.5 16.5h-19L12 3.5z"/><path d="M12 9.5v4.5"/><circle cx="12" cy="16.8" r=".9" fill="currentColor" stroke="none"/>',
  'map-pin':
    '<path d="M12 21s7-6 7-11.5a7 7 0 10-14 0C5 15 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
  map: '<path d="M9 4.5L3.5 6.8v12.7L9 17.2l6 2.3 5.5-2.3V4.5L15 6.8 9 4.5z"/><path d="M9 4.5v12.7M15 6.8v12.7"/>',
  drone:
    '<circle cx="5.5" cy="6" r="2.5"/><circle cx="18.5" cy="6" r="2.5"/><circle cx="5.5" cy="18" r="2.5"/><circle cx="18.5" cy="18" r="2.5"/><rect x="9" y="9" width="6" height="6" rx="1.5"/><path d="M7.3 7.8l2 1.5M16.7 7.8l-2 1.5M7.3 16.2l2-1.5M16.7 16.2l-2-1.5"/>',
  activity: '<path d="M2.5 12h4l3-8 5 16 3-8h4"/>',
  'arrow-right': '<path d="M4 12h15M13 6l6 6-6 6"/>',
  camera:
    '<path d="M3.5 8.5h3l1.5-2h8l1.5 2h3v10h-17z"/><circle cx="12" cy="13" r="3.2"/>',
  compass:
    '<circle cx="12" cy="12" r="9"/><path d="M15.5 8.5l-2 5-5 2 2-5 5-2z"/>',
  filter: '<path d="M3.5 5h17l-6.5 7.5v6l-4 2v-8L3.5 5z"/>',
  shield:
    '<path d="M12 2.5l8 3.2v5.6c0 4.8-3.4 8.4-8 10.2-4.6-1.8-8-5.4-8-10.2V5.7l8-3.2z"/><path d="M8.5 12l2.4 2.4 4.6-5"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  'chevron-right': '<path d="M9 5l7 7-7 7"/>',
  landscape:
    '<rect x="6.5" y="5" width="11" height="15" rx="2"/><path d="M10.5 17h3"/><path d="M19.5 4.5a9 9 0 0 1 1 8.5"/><path d="M20.7 9.6l-.2 3.6-3.5-.7"/>',
}

const svg = computed(() => ICONS[props.name] ?? '<circle cx="12" cy="12" r="8"/>')
</script>

<template>
  <svg
    class="icon"
    :width="size"
    :height="size"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="1.8"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
  >
    <g v-html="svg" />
  </svg>
</template>
