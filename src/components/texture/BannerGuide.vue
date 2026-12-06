<script setup lang="ts">
import { CircleHelpIcon } from 'lucide-vue-next'
import { ref } from 'vue'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { GUIDE, type GuideSection } from '@/lib/bannerGuide'

const props = defineProps<{
  /** The chapter that opens first: the one for the window the help button is in. */
  section: GuideSection
}>()

const isOpen = ref(false)
const current = ref<GuideSection>(props.section)

function open() {
  current.value = props.section
  isOpen.value = true
}

defineExpose({
  CircleHelpIcon,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  GUIDE,
  isOpen,
  current,
  open,
})
</script>

<template>
  <Button type="button" size="sm" variant="ghost" class="banner-guide-open gap-1.5 text-xs" @click="open">
    <CircleHelpIcon :size="14" />
    How it works
  </Button>

  <Dialog v-model:open="isOpen">
    <DialogContent class="banner-guide sm:max-w-xl">
      <DialogHeader>
        <DialogTitle>How banners work</DialogTitle>
        <DialogDescription class="text-xs">
          The library keeps your pictures, the Studio designs them, and the Replace window puts them on a texture.
        </DialogDescription>
      </DialogHeader>

      <div class="flex gap-1 border-b pb-2" role="tablist" aria-label="Chapters">
        <button
          v-for="chapter in GUIDE"
          :key="chapter.value"
          type="button"
          role="tab"
          class="guide-tab rounded-md border px-2 py-1 text-xs"
          :class="current === chapter.value ? 'is-chosen' : ''"
          :aria-selected="current === chapter.value"
          @click="current = chapter.value"
        >
          {{ chapter.title }}
        </button>
      </div>

      <template v-for="chapter in GUIDE" :key="chapter.value">
        <section v-if="current === chapter.value" class="space-y-2" role="tabpanel">
          <div class="guide-sketch flex h-24 gap-1.5 rounded-md bg-muted/50 p-2" aria-hidden="true">
            <template v-if="chapter.value === 'library'">
              <div v-for="tile in 8" :key="tile" class="flex-1 rounded bg-background/80 ring-1 ring-border" />
            </template>
            <template v-else-if="chapter.value === 'studio'">
              <div class="w-1/4 space-y-1 rounded bg-background/80 p-1 ring-1 ring-border">
                <div v-for="line in 4" :key="line" class="h-2 rounded bg-muted" />
              </div>
              <div class="flex flex-1 items-center">
                <div class="h-8 w-full rounded bg-primary/30 ring-1 ring-primary" />
              </div>
              <div class="grid w-1/5 grid-cols-2 gap-1">
                <div v-for="logo in 6" :key="logo" class="rounded bg-background/80 ring-1 ring-border" />
              </div>
            </template>
            <template v-else>
              <div class="flex w-full flex-col gap-1.5">
                <div class="flex gap-1">
                  <div class="h-3 w-16 rounded bg-primary/30 ring-1 ring-primary" />
                  <div class="h-3 w-16 rounded bg-background/80 ring-1 ring-border" />
                  <div class="h-3 w-16 rounded bg-background/80 ring-1 ring-border" />
                </div>
                <div class="relative flex-1 rounded bg-background/80 ring-1 ring-border">
                  <div class="absolute inset-y-2 left-3 w-1/3 rounded border-2 border-dashed border-primary" />
                </div>
              </div>
            </template>
          </div>
          <p class="text-sm font-medium">{{ chapter.summary }}</p>
          <ol class="list-decimal space-y-1.5 pl-5 text-sm text-muted-foreground">
            <li v-for="step in chapter.steps" :key="step">{{ step }}</li>
          </ol>
        </section>
      </template>
    </DialogContent>
  </Dialog>
</template>
