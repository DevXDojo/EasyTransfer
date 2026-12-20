<script setup lang="ts">
import { computed } from 'vue'
import { isImageType, isVideoType } from '@/utils/msgType'

const props = defineProps<{ name?: string }>()
const type = computed(() => {
  const file = props.name
  if (file === undefined) return 'message'
  if (isVideoType(file)) return 'video'
  if (isImageType(file)) return 'image'
  if (/\.(zip|7z|rar|tar|gz|bz2|xz)$/i.test(file)) return 'archive'
  if (/\.pdf$/i.test(file)) return 'pdf'
  if (/\.(xlsx?|csv|ods)$/i.test(file)) return 'table'
  return 'document'
})
</script>

<template>
  <svg
    :class="type"
    viewBox="0 0 36 42"
    width="36"
    height="42"
    fill="none"
    aria-hidden="true"
  >
    <g v-if="type === 'message'" fill="currentColor">
      <path
        d="M2 11a7 7 0 0 1 7-7h18a7 7 0 0 1 7 7v16a7 7 0 0 1-7 7H16l-8 6v-6a7 7 0 0 1-6-7z"
        opacity=".18"
      />
      <path d="M8 33.5h9l-9 6.5z" opacity=".42" />
      <path
        d="M10 15h16M10 21h10"
        stroke="currentColor"
        stroke-width="3"
        stroke-linecap="round"
      />
    </g>
    <g v-else>
      <path
        d="M2 5a4 4 0 0 1 4-4h15l13 13v23a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4Z"
        fill="currentColor"
        opacity=".18"
      />
      <path d="M21 1v9a4 4 0 0 0 4 4h9Z" fill="currentColor" opacity=".56" />
      <g fill="currentColor">
        <path
          v-if="type === 'video'"
          d="M10 20h9a2 2 0 0 1 2 2v1.5l5-3a.75.75 0 0 1 1.2.65v9.4a.75.75 0 0 1-1.2.65l-5-3V30a2 2 0 0 1-2 2h-9a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2Z"
        />
        <g v-else-if="type === 'archive'">
          <path
            d="M12 1h4v3h-4zm4 3h4v3h-4zm-4 3h4v3h-4zm4 3h4v3h-4zm-4 3h4v3h-4zm4 3h4v3h-4zm-4 3h4v3h-4z"
          />
          <path
            fill-rule="evenodd"
            d="M13 23h6l2 8q0 2-2 2h-6q-2 0-2-2zm1 6v2h4v-2z"
          />
        </g>
        <text
          v-else-if="type === 'pdf'"
          x="18"
          y="31"
          font-size="11"
          font-weight="750"
          text-anchor="middle"
          font-family="Arial, sans-serif"
        >
          PDF
        </text>
        <g v-else-if="type === 'image'">
          <circle cx="12" cy="21" r="3" />
          <path d="m7 32 7-7 3 3 5-7 7 11z" />
        </g>
        <path
          v-else-if="type === 'table'"
          fill-rule="evenodd"
          d="M8 18h20v15H8zm2 4v3h6v-3zm0 5v4h6v-4zm8-5v3h8v-3zm0 5v4h8v-4z"
        />
        <path
          v-else
          d="M10 20h16m-16 5h16m-16 5h10"
          stroke="currentColor"
          stroke-width="2.25"
          stroke-linecap="round"
        />
      </g>
    </g>
  </svg>
</template>
<style scoped>
svg {
  color: var(--brand);
}
.video {
  color: var(--media-ink);
}
.pdf {
  color: var(--pdf-ink);
}
.archive {
  color: var(--zip-ink);
}
.image,
.table {
  color: var(--positive);
}
</style>
