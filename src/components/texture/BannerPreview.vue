<script setup lang="ts">
import { Loader2Icon } from 'lucide-vue-next'
import { Button } from '@/components/ui/button'
import type { Texture } from '@/types/index'

defineProps<{
  texture: Texture
  previewUrl?: string
  isRendering: boolean
  error?: string
  canApply: boolean
  applyLabel?: string
}>()

const emit = defineEmits<{
  apply: []
}>()

defineExpose({ Loader2Icon, Button, emit })
</script>

<template>
  <div class="space-y-2">
    <div class="grid grid-cols-2 gap-2">
      <figure class="space-y-1">
        <div class="h-24 flex items-center justify-center bg-checkerboard rounded border overflow-hidden">
          <img v-if="texture.previewUrl" :src="texture.previewUrl" :alt="`Current ${texture.name}`" class="max-w-full max-h-full object-contain" />
        </div>
        <figcaption class="text-[10px] text-muted-foreground">Current</figcaption>
      </figure>
      <figure class="space-y-1">
        <div class="relative h-24 flex items-center justify-center bg-checkerboard rounded border overflow-hidden">
          <img v-if="previewUrl" :src="previewUrl" :alt="`New ${texture.name}`" class="max-w-full max-h-full object-contain" />
          <Loader2Icon v-if="isRendering" :size="18" class="absolute animate-spin" />
        </div>
        <figcaption class="text-[10px] text-muted-foreground">New, at {{ texture.width }}×{{ texture.height }}</figcaption>
      </figure>
    </div>
    <p v-if="error" class="text-xs text-red-600">{{ error }}</p>
    <Button size="sm" :disabled="!canApply" @click="emit('apply')">{{ applyLabel ?? 'Use this banner' }}</Button>
  </div>
</template>
