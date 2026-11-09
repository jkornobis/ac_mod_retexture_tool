<script setup lang="ts">
import { DownloadIcon, FolderOpenIcon } from 'lucide-vue-next'
import { Button } from '@/components/ui/button'

defineProps<{
  canApply: boolean
  applyLabel?: string
  notice?: string
}>()

const emit = defineEmits<{
  apply: []
  save: []
  library: []
  cancel: []
}>()

defineExpose({ DownloadIcon, FolderOpenIcon, Button, emit })
</script>

<template>
  <div class="space-y-1">
    <p v-if="notice" class="text-xs text-muted-foreground">{{ notice }}</p>
    <div class="flex flex-wrap items-center gap-2">
      <Button size="sm" variant="outline" title="Browse your banner library" @click="emit('library')">
        <FolderOpenIcon :size="14" />
        Open library
      </Button>
      <span class="flex-1" />
      <button type="button" class="text-xs text-muted-foreground underline" @click="emit('cancel')">
        Cancel
      </button>
      <Button size="sm" variant="outline" :disabled="!canApply" title="Keep this result in your banner library" @click="emit('save')">
        <DownloadIcon :size="14" />
        Save to library
      </Button>
      <Button size="sm" :disabled="!canApply" @click="emit('apply')">{{ applyLabel ?? 'Use this banner' }}</Button>
    </div>
  </div>
</template>
