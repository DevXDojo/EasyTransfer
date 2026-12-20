<script setup lang="ts">
import { computed, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useSettingStore } from '@/stores/setting'
import { useTransferStore } from '@/stores/transfer'
import type { Item } from '@/services/transfer/TransferManager'
import { useClipboard } from '@/utils/clipboard'
import {
  isImageType,
  isVideoType,
  isLinkMessage,
  decideFileType,
} from '@/utils/msgType'
import SvgIcon from '@jamescoyle/vue-icon'
import {
  mdiMessageText,
  mdiCheckBold,
  mdiContentCopy,
  mdiDownload,
} from '@mdi/js'
const props = defineProps<{ item: Item; outgoing: boolean }>()
const store = useTransferStore()
const setting = useSettingStore()
const { t } = useI18n()
const { copy, copied, failed } = useClipboard()
const isFile = computed(() => props.item.type === 'TRANSFER_TYPE_FILE')
const active = computed(() =>
  ['sending', 'receiving', 'waiting', 'queued', 'paused'].includes(
    props.item.state,
  ),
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
    <div class="line">
      <SvgIcon
        type="mdi"
        :path="isFile ? decideFileType(item.name) : mdiMessageText"
        size="1.6rem"
      />
      <strong v-if="isFile">{{ item.name }}</strong>
      <a
        v-else-if="setting.directlyOpenLink && isLinkMessage(item.name)"
        :href="item.name"
        target="_blank"
        rel="noopener noreferrer"
        >{{ item.name }}</a
      >
      <span v-else class="message">{{ item.name }}</span>
      <a
        v-if="item.url"
        :href="item.url"
        :download="item.name.split('/').pop()"
        :aria-label="t('transfer.download')"
        ><SvgIcon type="mdi" :path="mdiDownload" size="1.35rem"
      /></a>
      <button
        v-if="!isFile"
        @click="copy(item.name)"
        :aria-label="t('transfer.copy')"
      >
        <SvgIcon
          type="mdi"
          :path="copied ? mdiCheckBold : mdiContentCopy"
          size="1.2rem"
        />
      </button>
    </div>
    <template v-if="isFile">
      <progress
        :value="item.progress"
        :max="item.size || 1"
        :aria-label="item.name"
      />
      <div class="line info">
        <span>{{ size(item.progress) }} / {{ size(item.size) }}</span
        ><span
          v-if="item.speed && ['sending', 'receiving'].includes(item.state)"
          >{{ size(item.speed) }}/s · {{ t('transfer.remaining') }}
          {{ eta }}</span
        >
      </div>
      <template v-if="item.url && setting.autoDisplayImage">
        <img
          v-if="isImageType(item.name)"
          :src="item.url"
          :alt="item.name"
          loading="lazy"
        />
        <video
          v-else-if="isVideoType(item.name)"
          :src="item.url"
          controls
          playsinline
          preload="metadata"
        />
      </template>
    </template>
    <div class="line info">
      <span role="status">{{
        t('transfer.' + (failed ? 'copyError' : item.error || item.state))
      }}</span>
      <div v-if="active" class="actions">
        <button
          v-if="
            outgoing && isFile && ['sending', 'paused'].includes(item.state)
          "
          @click="store.pause(item)"
        >
          {{
            t(item.state === 'paused' ? 'transfer.resume' : 'transfer.pause')
          }}
        </button>
        <button @click="store.cancel(item, outgoing)">
          {{ t('settings.cancel') }}
        </button>
      </div>
      <button
        v-else-if="outgoing && item.state === 'failed' && item.error !== 'size'"
        @click="store.retry(item)"
      >
        {{ t('transfer.retry') }}
      </button>
    </div>
  </article>
</template>
<style scoped>
.entry {
  width: 100%;
  padding: 1rem;
  border-radius: var(--border-radius);
  background: var(--primary-extra-light-color);
  color: var(--dark-color);
  display: grid;
  gap: 0.65rem;
  min-width: 0;
}
.line,
.actions {
  display: flex;
  align-items: center;
  gap: 0.55rem;
  justify-content: space-between;
}
.line > * {
  min-width: 0;
  overflow-wrap: anywhere;
}
.line > :nth-child(2):not(.actions) {
  flex: 1;
}
.message {
  white-space: pre-wrap;
  user-select: text;
}
.info {
  font-size: 0.86rem;
  color: var(--secondary-dark-color);
  flex-wrap: wrap;
}
.info > span:last-child {
  text-align: right;
}
svg {
  flex-shrink: 0;
}
progress {
  width: 100%;
  height: 0.55rem;
  accent-color: var(--primary-color);
}
.success progress {
  accent-color: var(--success-color);
}
.success [role='status'] {
  color: var(--success-dark-color);
}
[data-state='failed'] [role='status'] {
  color: var(--error-color);
}
button,
a {
  cursor: pointer;
  color: var(--primary-dark-color);
  display: flex;
  align-items: center;
}
button {
  border: none;
  border-radius: 0.4rem;
  background: var(--light-color);
  padding: 0.45rem 0.6rem;
  font: inherit;
}
img,
video {
  max-width: 100%;
  max-height: 18rem;
  margin: auto;
  border-radius: 0.5rem;
}
</style>
