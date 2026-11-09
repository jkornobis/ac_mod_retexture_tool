<script setup lang="ts">
import type { FitMode } from '@/types/index'

defineProps<{ mode: FitMode }>()
</script>

<template>
  <svg width="18" height="12" viewBox="0 0 18 12" fill="none" aria-hidden="true" class="inline-block shrink-0" data-fit-icon>
    <rect x="0.5" y="0.5" width="17" height="11" rx="1" stroke="currentColor" opacity="0.55" />
    <!-- Stretch: the picture is drawn to the whole frame, so it is squeezed. -->
    <template v-if="mode === 'stretch'">
      <rect x="2" y="2" width="14" height="8" fill="currentColor" opacity="0.45" />
      <path d="M2 6h14M5 4 2 6l3 2M13 4l3 2-3 2" stroke="currentColor" stroke-width="1" />
    </template>
    <!-- Fit inside: the whole picture shows, with room left around it. -->
    <rect v-else-if="mode === 'contain'" x="5" y="2.5" width="8" height="7" fill="currentColor" opacity="0.6" />
    <!-- Fill: the picture is bigger than the frame and is trimmed to it. -->
    <template v-else>
      <rect x="2" y="2" width="14" height="8" fill="currentColor" opacity="0.6" />
      <path d="M0 3h2M16 3h2M0 9h2M16 9h2" stroke="currentColor" stroke-dasharray="1 1" opacity="0.8" />
    </template>
  </svg>
</template>
