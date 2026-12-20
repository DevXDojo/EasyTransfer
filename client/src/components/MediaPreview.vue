<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import SvgIcon from '@jamescoyle/vue-icon'
import {
  mdiArrowExpand,
  mdiClose,
  mdiDownloadOutline,
  mdiFitToScreenOutline,
  mdiMinus,
  mdiPlus,
} from '@mdi/js'
import { isImageType } from '@/utils/msgType'
import FileGlyph from './FileGlyph.vue'

const props = defineProps<{ name: string; url: string; size: string }>()
const { t } = useI18n()
const image = computed(() => isImageType(props.name))
const broken = ref(false)
const open = ref(false)
const dialog = ref<HTMLDialogElement>()
const stage = ref<HTMLDivElement>()
const inline = ref<HTMLVideoElement>()
const player = ref<HTMLVideoElement>()
const natural = ref({ width: 0, height: 0 })
const fittedWidth = ref(0)
const levels = [1, 1.5, 2, 3, 4, 6, 8]
const zoom = ref(0)
const scale = computed(() => levels[zoom.value])
let observer: ResizeObserver | undefined
let resumePlayback = false
let drag: { x: number; y: number } | undefined

async function expand() {
  if (open.value) return
  resumePlayback = !!inline.value && !inline.value.paused
  inline.value?.pause()
  open.value = true
  await nextTick()
  dialog.value?.showModal()
  if (image.value && stage.value) {
    observer = new ResizeObserver(fit)
    observer.observe(stage.value)
    fit()
  }
}
function fit() {
  const area = stage.value
  const { width, height } = natural.value
  if (!area || !width || !height) return
  fittedWidth.value = Math.min(
    area.clientWidth,
    (area.clientHeight * width) / height,
  )
}
function imageLoaded(event: Event) {
  const img = event.target as HTMLImageElement
  natural.value = { width: img.naturalWidth, height: img.naturalHeight }
  fit()
}
function videoLoaded(event: Event) {
  const video = event.target as HTMLVideoElement
  natural.value = { width: video.videoWidth, height: video.videoHeight }
  if (video === player.value && inline.value) {
    video.currentTime = inline.value.currentTime
    video.muted = inline.value.muted
    video.volume = inline.value.volume
    video.playbackRate = inline.value.playbackRate
    if (resumePlayback) void video.play().catch(() => {})
  }
}
function close() {
  observer?.disconnect()
  observer = undefined
  if (player.value && inline.value && player.value.readyState >= 1) {
    player.value.pause()
    inline.value.currentTime = player.value.currentTime
    inline.value.volume = player.value.volume
    inline.value.muted = player.value.muted
    inline.value.playbackRate = player.value.playbackRate
  }
  zoom.value = 0
  drag = undefined
  open.value = false
}
onBeforeUnmount(() => observer?.disconnect())

async function changeZoom(index: number) {
  const area = stage.value
  if (!area || index < 0 || index >= levels.length || index === zoom.value)
    return
  // Keep the point at the centre of the viewport in view.
  const x = (area.scrollLeft + area.clientWidth / 2) / area.scrollWidth
  const y = (area.scrollTop + area.clientHeight / 2) / area.scrollHeight
  zoom.value = index
  await nextTick()
  area.scrollTo(
    x * area.scrollWidth - area.clientWidth / 2,
    y * area.scrollHeight - area.clientHeight / 2,
  )
}
function shortcuts(event: KeyboardEvent) {
  if (!image.value || event.ctrlKey || event.metaKey || event.altKey) return
  if (event.key === '+' || event.key === '=') void changeZoom(zoom.value + 1)
  else if (event.key === '-') void changeZoom(zoom.value - 1)
  else if (event.key === '0') void changeZoom(0)
}
function startDrag(event: PointerEvent) {
  const area = stage.value
  if (
    event.pointerType !== 'mouse' ||
    event.button !== 0 ||
    !zoom.value ||
    !area
  )
    return
  area.setPointerCapture(event.pointerId)
  drag = {
    x: event.clientX + area.scrollLeft,
    y: event.clientY + area.scrollTop,
  }
}
function pan(event: PointerEvent) {
  if (drag && event.buttons === 1)
    stage.value?.scrollTo(drag.x - event.clientX, drag.y - event.clientY)
}
</script>
<template>
  <div v-if="!broken" class="media">
    <button
      v-if="image"
      class="image-preview"
      @click="expand"
      :aria-label="t('transfer.preview') + ' ' + name"
    >
      <img
        :src="url"
        alt=""
        loading="lazy"
        @load="imageLoaded"
        @error="broken = true"
      />
    </button>
    <template v-else>
      <video
        :src="url"
        :aria-label="name"
        controls
        playsinline
        preload="metadata"
        ref="inline"
        @loadedmetadata="videoLoaded"
        @error="broken = true"
      ></video>
      <button
        class="expand"
        :aria-label="t('transfer.preview') + ' ' + name"
        :title="t('transfer.preview')"
        @click="expand"
      >
        <SvgIcon type="mdi" :path="mdiArrowExpand" size="1.35rem" />
      </button>
    </template>
    <dialog
      v-if="open"
      ref="dialog"
      :aria-label="name"
      @close="close"
      @keydown="shortcuts"
    >
      <div class="toolbar">
        <FileGlyph :name="name" />
        <div class="info">
          <strong :title="name">{{ name }}</strong>
          <span
            >{{ size
            }}<template v-if="natural.width">
              · {{ natural.width }} × {{ natural.height }}</template
            ></span
          >
        </div>
        <a
          :href="url"
          :download="name.split('/').pop()"
          :aria-label="t('transfer.download')"
          :title="t('transfer.download')"
        >
          <SvgIcon type="mdi" :path="mdiDownloadOutline" size="1.5rem" />
        </a>
        <button
          autofocus
          :aria-label="t('transfer.close')"
          :title="t('transfer.close')"
          @click="dialog?.close()"
        >
          <SvgIcon type="mdi" :path="mdiClose" size="1.5rem" />
        </button>
      </div>
      <template v-if="image">
        <div
          class="viewport"
          ref="stage"
          :class="{ magnified: zoom }"
          @pointerdown="startDrag"
          @pointermove="pan"
          @lostpointercapture="drag = undefined"
          @click.self="!zoom && dialog?.close()"
        >
          <img
            :src="url"
            :alt="name"
            :style="{
              width: fittedWidth ? fittedWidth * scale + 'px' : 'auto',
            }"
            @load="imageLoaded"
            draggable="false"
            @dblclick="changeZoom(zoom ? 0 : 2)"
          />
        </div>
        <div class="zoom">
          <button
            :aria-label="t('transfer.zoomOut')"
            :title="t('transfer.zoomOut')"
            :disabled="zoom === 0"
            @click="changeZoom(zoom - 1)"
          >
            <SvgIcon type="mdi" :path="mdiMinus" size="1.25rem" />
          </button>
          <output>{{ scale }}×</output>
          <button
            :aria-label="t('transfer.zoomIn')"
            :title="t('transfer.zoomIn')"
            :disabled="zoom === levels.length - 1"
            @click="changeZoom(zoom + 1)"
          >
            <SvgIcon type="mdi" :path="mdiPlus" size="1.25rem" />
          </button>
          <button
            class="fit"
            :aria-label="t('transfer.fit')"
            :title="t('transfer.fit')"
            @click="changeZoom(0)"
          >
            <SvgIcon type="mdi" :path="mdiFitToScreenOutline" size="1.375rem" />
          </button>
        </div>
      </template>
      <video
        v-else
        ref="player"
        :src="url"
        controls
        playsinline
        :aria-label="name"
        @loadedmetadata="videoLoaded"
      ></video>
    </dialog>
  </div>
</template>
<style scoped>
.media {
  position: relative;
  margin-top: 0.875rem;
}
.image-preview,
.image-preview img,
.media > video {
  display: block;
  width: 100%;
  border-radius: var(--small-border-radius);
}
.image-preview {
  cursor: zoom-in;
}
.image-preview img,
.media > video {
  object-fit: contain;
  max-height: min(52dvh, 24rem);
  background: var(--subtle);
  outline: 1px solid color-mix(in srgb, var(--muted) 15%, transparent);
  outline-offset: -1px;
}
.media > video {
  background: #090f19;
}
.image-preview:hover img {
  outline-color: var(--brand);
}
.expand {
  position: absolute;
  right: 0.5rem;
  top: 0.5rem;
  color: white;
  width: 2.75rem;
  height: 2.75rem;
  border-radius: 0.5rem;
  background: #061328aa;
}
.expand:hover {
  background: #061328e0;
}
dialog {
  --media-ink: #b3a1ff;
  --positive: #4edbb7;
  width: 100%;
  height: 100dvh;
  max-width: none;
  max-height: none;
  margin: 0;
  padding: env(safe-area-inset-top) env(safe-area-inset-right)
    env(safe-area-inset-bottom) env(safe-area-inset-left);
  background: #0b111d;
  color: #f5f8ff;
  border: 0;
  overflow: hidden;
  color-scheme: dark;
}
dialog[open] {
  display: flex;
  flex-direction: column;
}
dialog::backdrop {
  background: #0b111d;
}
.toolbar,
.zoom {
  display: flex;
  align-items: center;
  flex: none;
  gap: 0.5rem;
}
.toolbar {
  padding: 1rem 1.5rem;
  background: #141d2d;
}
.toolbar > svg {
  width: 2rem;
  height: 2.25rem;
  margin-right: 0.25rem;
}
.info {
  flex: 1;
  min-width: 0;
}
.info strong {
  display: block;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.info span {
  display: block;
  margin-top: 0.125rem;
  font-size: 0.8125rem;
  color: #afbed5;
}
dialog button,
.toolbar a {
  width: 2.75rem;
  height: 2.75rem;
  color: inherit;
  border-radius: 0.5rem;
  display: grid;
  place-items: center;
  flex: none;
}
dialog button:hover:enabled,
.toolbar a:hover {
  background: #ffffff1c;
}
dialog button:disabled {
  color: #64748a;
}
dialog :focus-visible {
  outline-color: #91bfff;
}
.viewport {
  flex: 1;
  min-height: 0;
  display: flex;
  overflow: auto;
  overscroll-behavior: contain;
  scrollbar-width: thin;
  user-select: none;
}
.viewport img {
  flex: none;
  margin: auto;
  display: block;
  cursor: zoom-in;
}
.magnified img {
  cursor: grab;
}
.magnified:active img {
  cursor: grabbing;
}
.zoom {
  justify-content: center;
  padding: 1rem;
}
.zoom output {
  min-width: 3.5rem;
  text-align: center;
  font-size: 0.9375rem;
}
.fit {
  margin-left: 0.75rem;
}
dialog video {
  flex: 1;
  min-height: 0;
  width: 100%;
  object-fit: contain;
}
@media (max-width: 720px), (max-height: 490px) {
  .toolbar {
    padding: 0.625rem 0.5rem 0.625rem 1rem;
    gap: 0.25rem;
  }
  .toolbar > svg {
    width: 1.625rem;
    height: 2rem;
  }
  .info strong {
    font-size: 0.9375rem;
  }
  .zoom {
    padding: 0.5rem;
  }
}
</style>
