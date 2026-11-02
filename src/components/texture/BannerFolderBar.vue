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
    <div class="flex items-center gap-2">
      <Button variant="outline" size="sm" @click="emit('choose')">
        <FolderOpenIcon :size="14" />
        {{ folder ? 'Change library folder' : 'Choose library folder' }}
      </Button>
      <span class="text-[11px] text-muted-foreground font-mono truncate" :title="folder">{{ folder }}</span>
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
