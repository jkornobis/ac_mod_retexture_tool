<script setup lang="ts">
/**
 * The one layout of the Studio, the library tab and the Cover tab: the picture on one side, the
 * options that change it beside or under it (the picture takes at most three fifths of the width), and a list to pick from. The options stay in sight;
 * only the list and the picture scroll.
 */
defineProps<{
  /** The list takes the room and the picture sits beside it, as in the library picker. */
  wide?: boolean
}>()
</script>

<template>
  <div
    class="grid min-h-0 flex-1 gap-4 overflow-y-auto md:overflow-hidden"
    :class="
      wide
        ? 'md:grid-cols-[minmax(0,3fr)_minmax(340px,2fr)]'
        : $slots.side
          ? 'md:grid-cols-[minmax(340px,1.5fr)_minmax(0,3fr)_minmax(232px,1fr)]'
          : 'md:grid-cols-[minmax(340px,2fr)_minmax(0,3fr)]'
    "
  >
    <template v-if="wide">
      <div class="workspace-list flex min-h-0 min-w-0 flex-col gap-2">
        <slot name="list" />
      </div>
      <div class="flex min-w-0 flex-col gap-3 md:min-h-0">
        <div class="workspace-preview min-w-0 space-y-3 md:min-h-0 md:flex-1 md:overflow-y-auto md:pr-1" aria-label="Preview">
          <slot name="preview" />
        </div>
        <div v-if="$slots.options" class="workspace-options flex shrink-0 flex-col gap-2 md:max-h-[45%] md:overflow-y-auto md:pr-1">
          <slot name="options" />
        </div>
      </div>
    </template>
    <template v-else>
      <div class="flex min-h-0 min-w-0 flex-col gap-2">
        <div
          v-if="$slots.options"
          class="workspace-options flex flex-col gap-2 md:overflow-y-auto md:pr-1"
          :class="$slots.list ? 'shrink-0 md:max-h-[55%]' : 'min-h-0 flex-1'"
        >
          <slot name="options" />
        </div>
        <div v-if="$slots.list" class="workspace-list flex min-h-0 flex-1 flex-col gap-2">
          <slot name="list" />
        </div>
      </div>
      <div
        class="workspace-preview min-w-0 md:min-h-0 md:overflow-y-auto"
        :class="$slots.side ? 'md:flex md:flex-col md:justify-center' : ''"
        aria-label="Preview"
      >
        <slot name="preview" />
      </div>
      <div v-if="$slots.side" class="workspace-side flex min-h-0 min-w-0 flex-col md:overflow-hidden">
        <slot name="side" />
      </div>
    </template>
  </div>
</template>
