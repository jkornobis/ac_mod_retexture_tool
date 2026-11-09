<script setup lang="ts">
import { XIcon } from 'lucide-vue-next'

const emit = defineEmits<{
  close: []
}>()

defineExpose({ XIcon, emit })
</script>

<template>
  <p class="flex items-center justify-between gap-2 rounded border bg-muted/40 px-2 py-1 text-[11px]" role="note">
    <span>Changes show instantly. Nothing is applied until you press Use.</span>
    <button type="button" class="p-0.5 hover:text-foreground" aria-label="Dismiss the hint" @click="emit('close')">
      <XIcon :size="12" />
    </button>
  </p>
</template>
