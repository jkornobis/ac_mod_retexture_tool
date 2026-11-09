<script setup lang="ts">
import { ChevronDownIcon } from 'lucide-vue-next'
import { useId } from 'vue'

defineProps<{
  title: string
  summary: string
  open: boolean
  /** Something in this step is no longer what it was when the dialog first opened. */
  changed?: boolean
}>()

const emit = defineEmits<{
  toggle: []
  reset: []
}>()

const bodyId = useId()

defineExpose({ ChevronDownIcon, emit, bodyId })
</script>

<template>
  <section class="rounded border">
    <button
      type="button"
      class="w-full flex items-center justify-between gap-2 px-3 py-2 text-left"
      :aria-expanded="open"
      :aria-controls="bodyId"
      @click="emit('toggle')"
    >
      <span class="min-w-0">
        <span class="block text-xs font-medium">
          {{ title }}
          <span v-if="changed" class="inline-block size-1.5 rounded-full bg-primary align-middle ml-1" aria-hidden="true" data-changed />
          <span v-if="changed" class="sr-only"> (changed)</span>
        </span>
        <span class="block text-[11px] text-muted-foreground truncate">{{ summary }}</span>
      </span>
      <ChevronDownIcon :size="14" class="shrink-0 transition-transform" :class="open ? 'rotate-180' : ''" />
    </button>
    <div v-if="open" :id="bodyId" role="region" :aria-label="title" class="px-3 pb-3 space-y-2 text-[11px] text-muted-foreground">
      <slot />
      <button
        v-if="changed"
        type="button"
        class="underline underline-offset-2 hover:text-foreground"
        @click="emit('reset')"
      >
        Reset this step
      </button>
    </div>
  </section>
</template>
