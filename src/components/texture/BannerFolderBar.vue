<script setup lang="ts">
import { FolderOpenIcon } from 'lucide-vue-next'
import { Button } from '@/components/ui/button'

defineProps<{
  folder?: string
  bannerCount: number
  isLoading: boolean
  loadError?: string
}>()

const emit = defineEmits<{
  choose: []
}>()

defineExpose({ FolderOpenIcon, Button, emit })
</script>

<template>
  <div class="space-y-2">
    <div class="flex min-w-0 items-stretch gap-2">
      <span
        class="folder-path flex min-w-0 flex-1 items-center rounded-md border bg-muted/40 px-2.5 py-1.5 font-mono text-[11px] text-muted-foreground"
        :title="folder"
      >
        <span class="truncate">{{ folder ?? 'No folder chosen yet' }}</span>
      </span>
      <Button variant="secondary" size="sm" class="shrink-0 border border-primary/60" @click="emit('choose')">
        <FolderOpenIcon :size="14" />
        {{ folder ? 'Change folder' : 'Choose folder' }}
      </Button>
    </div>

    <p v-if="loadError" class="text-xs text-red-600">{{ loadError }}</p>
    <p v-else-if="isLoading" class="text-xs text-muted-foreground">Reading banners…</p>
    <p v-else-if="!folder" class="text-xs text-muted-foreground">
      Choose the folder that holds your banner images (PNG files). Every banner in it will be offered here.
    </p>
    <p v-else-if="bannerCount === 0" class="text-xs text-muted-foreground">
      No PNG banners in this folder.
    </p>
  </div>
</template>
