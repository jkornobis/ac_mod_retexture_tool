<script setup lang="ts">
import { BookmarkPlusIcon, ShuffleIcon, XIcon } from 'lucide-vue-next'
import { useBannerLooks } from '@/composables/useBannerLooks'

const { built, saved, lastLookId, apply, shuffle, keepCurrent, forget } = useBannerLooks()

function report(err: unknown) {
  console.error('Failed to use a banner look:', err)
}

function handleApply(look: Parameters<typeof apply>[0]) {
  apply(look).catch(report)
}

function handleShuffle() {
  shuffle().catch(report)
}

function handleKeep() {
  keepCurrent().catch(report)
}

function handleForget(id: string) {
  forget(id).catch(report)
}

defineExpose({
  BookmarkPlusIcon,
  ShuffleIcon,
  XIcon,
  built,
  saved,
  lastLookId,
  handleApply,
  handleShuffle,
  handleKeep,
  handleForget,
})
</script>

<template>
  <section class="space-y-1.5" aria-label="Starting looks">
    <div class="flex items-center justify-between gap-2">
      <h3 class="text-xs font-medium">Start from a look</h3>
      <span class="flex items-center gap-1">
        <button
          type="button"
          class="inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] hover:border-primary"
          title="Pick another look at random"
          @click="handleShuffle"
        >
          <ShuffleIcon :size="12" />
          Try another look
        </button>
        <button
          type="button"
          class="inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] hover:border-primary"
          title="Keep the current background, lines, cloth and logo colour as a look"
          @click="handleKeep"
        >
          <BookmarkPlusIcon :size="12" />
          Keep this look
        </button>
      </span>
    </div>
    <div class="flex flex-wrap gap-1" role="group" aria-label="Looks">
      <button
        v-for="look in built"
        :key="look.id"
        type="button"
        class="rounded border px-2 py-0.5 text-[11px] hover:border-primary"
        :class="lastLookId === look.id ? 'border-primary' : ''"
        :aria-pressed="lastLookId === look.id"
        @click="handleApply(look)"
      >
        {{ look.name }}
      </button>
      <span v-for="look in saved" :key="look.id" class="inline-flex items-center rounded border" :class="lastLookId === look.id ? 'border-primary' : ''">
        <button
          type="button"
          class="px-2 py-0.5 text-[11px] hover:text-primary"
          :aria-pressed="lastLookId === look.id"
          @click="handleApply(look)"
        >
          {{ look.name }}
        </button>
        <button
          type="button"
          class="px-1 py-0.5 hover:text-primary"
          :aria-label="`Forget ${look.name}`"
          @click="handleForget(look.id)"
        >
          <XIcon :size="11" />
        </button>
      </span>
    </div>
  </section>
</template>
