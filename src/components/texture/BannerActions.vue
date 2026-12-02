<script setup lang="ts">
import { DownloadIcon, FolderOpenIcon, Redo2Icon, Undo2Icon } from 'lucide-vue-next'
import { Button } from '@/components/ui/button'

defineProps<{
  canApply: boolean
  applyLabel?: string
  /** The Studio only makes banners for the library; there is no texture to apply one to. */
  saveOnly?: boolean
  notice?: string
  /** On a page of its own there is nothing to cancel out of. */
  noCancel?: boolean
  canUndo?: boolean
  canRedo?: boolean
}>()

const emit = defineEmits<{
  apply: []
  save: []
  library: []
  undo: []
  redo: []
  cancel: []
}>()

defineExpose({ DownloadIcon, FolderOpenIcon, Redo2Icon, Undo2Icon, Button, emit })
</script>

<template>
  <div class="space-y-1">
    <p v-if="notice" class="text-xs text-muted-foreground">{{ notice }}</p>
    <div class="flex flex-wrap items-center gap-2">
      <Button v-if="!saveOnly" size="sm" variant="outline" title="Browse your banner library" @click="emit('library')">
        <FolderOpenIcon :size="14" />
        Open library
      </Button>
      <Button size="icon-sm" variant="outline" :disabled="!canUndo" aria-label="Undo" title="Undo the last change (Ctrl+Z)" @click="emit('undo')">
        <Undo2Icon :size="14" />
      </Button>
      <Button size="icon-sm" variant="outline" :disabled="!canRedo" aria-label="Redo" title="Redo (Ctrl+Shift+Z)" @click="emit('redo')">
        <Redo2Icon :size="14" />
      </Button>
      <span class="flex-1" />
      <button v-if="!noCancel" type="button" class="text-xs text-muted-foreground underline" @click="emit('cancel')">
        Cancel
      </button>
      <Button size="sm" :variant="saveOnly ? 'default' : 'outline'" :disabled="!canApply" title="Keep this result in your banner library" @click="emit('save')">
        <DownloadIcon :size="14" />
        Save to library
      </Button>
      <Button v-if="!saveOnly" size="sm" :disabled="!canApply" @click="emit('apply')">{{ applyLabel ?? 'Use this banner' }}</Button>
    </div>
  </div>
</template>
