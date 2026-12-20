<script setup lang="ts">
import { onMounted, onBeforeUnmount, ref } from 'vue'
import { useConnectStore } from '@/stores/connect'
import { useTransferStore } from '@/stores/transfer'
import UploadPhoto from '@/components/UploadPhoto.vue'
import SvgIcon from '@jamescoyle/vue-icon'
import { mdiPlus, mdiFolderOutline } from '@mdi/js'
import { useI18n } from 'vue-i18n'
const { t } = useI18n(),
  conn = useConnectStore(),
  store = useTransferStore()
const input = ref<HTMLInputElement>(),
  folder = ref<HTMLInputElement>(),
  over = ref(false)
function submit(files: FileList | null) {
  over.value = false
  if (!files || !conn.isConnectSuccess) return
  void store.sendFiles(Array.from(files))
}
function change(e: Event) {
  const el = e.target as HTMLInputElement
  submit(el.files)
  el.value = ''
}
function paste(e: ClipboardEvent) {
  if (
    !document.querySelector('dialog[open]') &&
    e.clipboardData?.files.length &&
    conn.isConnectSuccess &&
    Array.from(e.clipboardData.files).every(f => f.type.startsWith('image/'))
  ) {
    e.preventDefault()
    submit(e.clipboardData.files)
  }
}
onMounted(() => window.addEventListener('paste', paste))
onBeforeUnmount(() => window.removeEventListener('paste', paste))
</script>
<template>
  <div
    id="dropzone"
    :class="{ over: over && conn.isConnectSuccess }"
    @dragover.prevent="over = true"
    @dragleave="over = false"
    @drop.prevent="submit($event.dataTransfer?.files ?? null)"
  >
    <input
      type="file"
      id="fileInput"
      ref="input"
      hidden
      multiple
      :disabled="!conn.isConnectSuccess"
      @change="change"
    />
    <input
      type="file"
      ref="folder"
      hidden
      webkitdirectory
      multiple
      :disabled="!conn.isConnectSuccess"
      @change="change"
    />
    <button
      :disabled="!conn.isConnectSuccess"
      @click="input?.click()"
      class="pick"
      :aria-label="t('transfer.choose')"
      :title="t('transfer.drop')"
    >
      <span class="choose">
        <SvgIcon type="mdi" :path="mdiPlus" size="1.375rem" />
        {{ t('transfer.choose') }}
      </span>
    </button>
    <button
      class="source folder"
      :disabled="!conn.isConnectSuccess"
      @click="folder?.click()"
      :aria-label="t('transfer.folder')"
      :title="t('transfer.folder')"
    >
      <SvgIcon type="mdi" :path="mdiFolderOutline" size="1.375rem" />
      <span>{{ t('transfer.folder') }}</span>
    </button>
    <UploadPhoto />
  </div>
</template>

<style scoped>
#dropzone {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 3rem 3rem;
  gap: 0.5rem;
  border-radius: var(--small-border-radius);
}
.pick,
#dropzone :deep(.source) {
  border-radius: var(--small-border-radius);
  min-height: 3rem;
}
.pick {
  background: var(--button);
  font-weight: 600;
  color: #fff;
  padding: 0.5rem;
}
.choose {
  display: flex;
  gap: 0.375rem;
  align-items: center;
  justify-content: center;
}
.pick:hover {
  background: var(--button-hover);
}
#dropzone :deep(.source) {
  color: var(--brand);
  background: var(--surface);
  border: 1px solid var(--line);
}
#dropzone :deep(.source span) {
  display: none;
}
#dropzone :deep(.source:hover) {
  border-color: var(--brand);
}
.over {
  outline: 2px dashed var(--brand);
  outline-offset: 4px;
}
.over :deep(button) {
  pointer-events: none;
}
</style>
