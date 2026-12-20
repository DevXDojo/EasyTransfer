<script setup lang="ts">
import { computed, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useSettingStore } from '@/stores/setting'
import { useTransferStore } from '@/stores/transfer'
import type { Item } from '@/services/transfer/TransferManager'
import { useClipboard } from '@/utils/clipboard'
import { isImageType, isVideoType, isLinkMessage } from '@/utils/msgType'
import SvgIcon from '@jamescoyle/vue-icon'
import FileGlyph from './FileGlyph.vue'
import MediaPreview from './MediaPreview.vue'
import {
  mdiClose,
  mdiPause,
  mdiPlay,
  mdiArrowTopRight,
  mdiArrowBottomLeft,
  mdiCheckBold,
  mdiContentCopy,
  mdiDownloadOutline,
} from '@mdi/js'
const props = defineProps<{ item: Item; outgoing: boolean }>()
const store = useTransferStore()
const setting = useSettingStore()
const { t, locale } = useI18n()
const completion = computed(() => {
  if (!props.item.completedAt) return
  const date = new Date(props.item.completedAt)
  return {
    iso: date.toISOString(),
    time: date.toLocaleTimeString(locale.value, {
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }),
    full: date.toLocaleString(locale.value),
  }
})
const { copy, copied, failed } = useClipboard()
const isFile = computed(() => props.item.type === 'TRANSFER_TYPE_FILE')
const active = computed(() =>
  ['sending', 'receiving', 'waiting', 'queued', 'paused', 'selecting'].includes(
    props.item.state,
  ),
)
const hasProgress = computed(
  () => isFile.value && active.value && props.item.size > 0,
)
const canPreview = computed(
  () =>
    isFile.value &&
    props.item.url &&
    setting.autoDisplayImage &&
    (isImageType(props.item.name) || isVideoType(props.item.name)),
)
const status = computed(() => {
  if (failed.value) return t('transfer.copyError')
  if (props.item.success)
    return t(props.outgoing ? 'transfer.sent' : 'transfer.received')
  if (!props.outgoing && props.item.state === 'paused')
    return t('transfer.pausedByPeer')
  return t('transfer.' + (props.item.error || props.item.state))
})
const percent = computed(() =>
  props.item.size
    ? Math.floor((props.item.progress / props.item.size) * 100)
    : 0,
)
const pauseLabel = computed(() =>
  t(props.item.state === 'paused' ? 'transfer.resume' : 'transfer.pause'),
)
function size(n: number) {
  const i = Math.max(0, Math.min(4, Math.floor(Math.log2(n || 1) / 10)))
  return (
    (n / 1024 ** i).toFixed(i ? 1 : 0) +
    ' ' +
    ['B', 'KiB', 'MiB', 'GiB', 'TiB'][i]
  )
}
const eta = computed(() => {
  const { size, progress, speed } = props.item
  const seconds = Math.ceil((size - progress) / speed)
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0')
})
watch(
  () => props.item.success,
  success => {
    if (
      !success ||
      props.outgoing ||
      !props.item.url ||
      !setting.autoDownload ||
      /iPhone|iPod|iPad|DuckDuckGo/i.test(navigator.userAgent)
    )
      return
    const a = document.createElement('a')
    a.download = props.item.name.split('/').pop() || 'download'
    a.href = props.item.url
    a.click()
  },
  { immediate: true },
)
</script>
<template>
  <article
    class="entry"
    :class="[
      outgoing ? 'upload-item' : 'download-item',
      isFile ? 'file' : 'text',
      { success: item.success },
    ]"
    :data-state="item.state"
  >
    <div class="summary">
      <div class="type-icon">
        <FileGlyph :name="isFile ? item.name : undefined" />
      </div>
      <div class="detail">
        <strong v-if="isFile">{{ item.name }}</strong>
        <a
          v-else-if="setting.directlyOpenLink && isLinkMessage(item.name)"
          :href="item.name"
          target="_blank"
          rel="noopener noreferrer"
          >{{ item.name }}</a
        >
        <span v-else class="message">{{ item.name }}</span>
        <div class="meta">
          <template v-if="item.success && !failed">
            <span class="sr-only" role="status">{{ status }}</span>
            <SvgIcon
              class="direction"
              type="mdi"
              :path="outgoing ? mdiArrowTopRight : mdiArrowBottomLeft"
              size="1rem"
              aria-hidden="true"
            />
            <span v-if="isFile">{{ size(item.size) }}</span>
            <time
              v-if="completion"
              :datetime="completion.iso"
              :title="completion.full"
              >{{ completion.time }}</time
            >
          </template>
          <span v-else-if="hasProgress"
            >{{ size(item.progress) }} / {{ size(item.size) }}</span
          >
          <template v-else>
            <span class="status" role="status" :class="{ failed }">{{
              status
            }}</span>
            <span v-if="isFile">{{ size(item.size) }}</span>
          </template>
        </div>
      </div>
      <div class="actions">
        <a
          v-if="item.url"
          :href="item.url"
          :download="item.name.split('/').pop()"
          :aria-label="t('transfer.download')"
          :title="t('transfer.download')"
          ><SvgIcon type="mdi" :path="mdiDownloadOutline" size="1.35rem"
        /></a>
        <button
          v-if="!isFile"
          @click="copy(item.name)"
          :aria-label="t('transfer.copy')"
          :title="t('transfer.copy')"
        >
          <SvgIcon
            type="mdi"
            :path="copied ? mdiCheckBold : mdiContentCopy"
            size="1.15rem"
          />
        </button>
        <template v-if="active">
          <button
            v-if="!outgoing && item.state === 'selecting'"
            class="labelled"
            @click="store.save(item)"
          >
            {{ t('settings.save') }}
          </button>
          <button
            v-if="
              outgoing && isFile && ['sending', 'paused'].includes(item.state)
            "
            class="pause"
            @click="store.pause(item)"
            :aria-label="pauseLabel"
            :title="pauseLabel"
          >
            <SvgIcon
              type="mdi"
              :path="item.state === 'paused' ? mdiPlay : mdiPause"
              size="1.25rem"
            />
          </button>
          <button
            class="cancel"
            :aria-label="t('settings.cancel')"
            :title="t('settings.cancel')"
            @click="store.cancel(item, outgoing)"
          >
            <SvgIcon type="mdi" :path="mdiClose" size="1.2rem" />
          </button>
        </template>
        <button
          v-else-if="
            outgoing && item.state === 'failed' && item.error !== 'size'
          "
          class="labelled"
          @click="store.retry(item)"
        >
          {{ t(item.resumable ? 'transfer.resume' : 'transfer.retry') }}
        </button>
      </div>
    </div>

    <template v-if="hasProgress">
      <progress
        :value="item.progress"
        :max="item.size"
        :aria-label="item.name"
      />
      <div class="stats">
        <span class="status"
          ><span role="status">{{ status }}</span>
          <b class="percent">{{ percent }}%</b></span
        >
        <span
          v-if="item.speed && ['sending', 'receiving'].includes(item.state)"
        >
          {{ size(item.speed) }}/s · {{ t('transfer.remaining') }} {{ eta }}
        </span>
      </div>
    </template>
    <MediaPreview
      v-if="canPreview && item.url"
      :key="item.url"
      :name="item.name"
      :url="item.url"
      :size="size(item.size)"
    />
  </article>
</template>

<style scoped>
.entry {
  --direction: var(--brand);
  --state: var(--direction);
  min-width: 0;
  padding: 1.375rem 0;
  font-variant-numeric: tabular-nums;
}
.download-item {
  --direction: var(--positive);
}
.entry.success {
  padding: 1.125rem 0;
}
.upload-item ~ .upload-item,
.download-item ~ .download-item {
  border-top: 1px solid var(--line);
}
.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}
.entry[data-state='paused'] {
  --state: var(--paused);
}
.entry[data-state='paused'] progress {
  --state: color-mix(in srgb, var(--paused) 78%, #ffbf49);
}

.entry[data-state='cancelled'],
.entry[data-state='unconfirmed'] {
  --state: var(--muted);
}
.entry[data-state='failed'],
.failed {
  --state: var(--error-color);
}
.summary,
.meta,
.actions,
.stats {
  display: flex;
  align-items: center;
}
.summary {
  gap: 0.75rem;
}
.direction {
  display: none;
}
.type-icon {
  display: grid;
  place-items: center;
  width: 2.75rem;
  height: 2.75rem;
  flex: none;
}
.detail {
  flex: 1;
  min-width: 0;
  overflow-wrap: anywhere;
}
strong {
  font-weight: 600;
}
.detail a {
  color: var(--brand);
}
.message {
  white-space: pre-wrap;
  user-select: text;
}
.meta,
.stats {
  gap: 0.25rem 0.75rem;
  flex-wrap: wrap;
  color: var(--muted);
  font-size: 0.875rem;
}
.meta {
  margin-top: 0.25rem;
  gap: 0.375rem;
}
.file time::before {
  content: '·';
  margin-right: 0.375rem;
}

.meta .status {
  margin-right: 0.25rem;
}
.actions button.pause {
  border-radius: 50%;
  background: var(--brand-wash);
  border: 5px solid var(--surface);
}
.actions button.pause:hover,
[data-state='paused'] .actions button.pause:first-child {
  color: white;
  background: var(--button);
}
[data-state='paused'] .actions button.pause:hover {
  background: var(--button-hover);
}

.status,
.percent {
  color: var(--state);
}
.percent {
  margin-left: 0.25rem;
  font-weight: 600;
}
.actions {
  margin-right: -0.5rem;
  flex-wrap: wrap;
  justify-content: flex-end;
  max-width: 40%;
}
.actions button,
.actions a {
  display: flex;
  align-items: center;
  justify-content: center;
  min-width: 2.75rem;
  min-height: 2.75rem;
  border-radius: var(--small-border-radius);
  color: var(--muted);
}
.actions .pause,
.actions .labelled {
  color: var(--brand);
}
.actions .labelled {
  padding: 0 0.5rem;
  font-size: 0.9375rem;
  overflow-wrap: anywhere;
}
.actions a:hover,
.actions button:hover {
  color: var(--brand);
  background: var(--brand-wash);
}
.actions button.cancel:hover {
  color: var(--error-color);
  background: color-mix(in srgb, currentColor 7%, transparent);
}
progress {
  display: block;
  width: 100%;
  height: 0.4375rem;
  margin: 0.9375rem 0 0.625rem;
  appearance: none;
  border: 0;
  border-radius: 4px;
  overflow: hidden;
  background: var(--track);
}
progress::-webkit-progress-bar {
  background: transparent;
}
progress::-webkit-progress-value {
  background: var(--state);
  border-radius: 4px;
}
progress::-moz-progress-bar {
  background: var(--state);
  border-radius: 4px;
}
.stats {
  justify-content: space-between;
}
@media (max-width: 720px) {
  .entry {
    border-top: 1px solid var(--line);
  }
  .entry,
  .entry.success {
    padding: 1rem 0;
  }
  .entry.success {
    padding: 0.875rem 0;
  }
  .summary {
    gap: 0.625rem;
  }
  .direction {
    display: block;
    color: var(--direction);
  }
  .type-icon {
    width: 2.5rem;
  }
  .type-icon svg {
    width: 2rem;
    height: 2.5rem;
  }
  .actions {
    margin-right: -0.375rem;
  }
  .meta,
  .stats {
    font-size: 0.8125rem;
  }
  .detail {
    font-size: 0.9375rem;
  }
}
</style>
