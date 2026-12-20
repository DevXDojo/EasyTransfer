<script setup lang="ts">
import { onMounted, onBeforeUnmount, ref } from 'vue'
import { useConnectStore } from '@/stores/connect'
import { useTransferStore } from '@/stores/transfer'
import UploadPhoto from './UploadPhoto.vue'
import SvgIcon from '@jamescoyle/vue-icon'
import { mdiCloudUploadOutline, mdiFolderOutline } from '@mdi/js'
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
  <section class="panel composer">
    <h3>{{ t('transfer.files') }}</h3>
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
      @change="change"
    />
    <button
      id="dropzone"
      class="drop"
      :class="{ over }"
      :disabled="!conn.isConnectSuccess"
      @click="input?.click()"
      @dragover.prevent="over = true"
      @dragleave="over = false"
      @drop.prevent="submit($event.dataTransfer?.files ?? null)"
    >
      <SvgIcon type="mdi" :path="mdiCloudUploadOutline" size="2.2rem" />
      {{ t('transfer.drop') }}
    </button>
    <div class="row">
      <button
        class="tool"
        :disabled="!conn.isConnectSuccess"
        @click="folder?.click()"
      >
        <SvgIcon type="mdi" :path="mdiFolderOutline" size="1.15rem" />{{
          t('transfer.folder')
        }}</button
      ><UploadPhoto />
    </div>
  </section>
</template>
<style scoped>
.drop {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
  align-items: center;
  justify-content: center;
  border-radius: 0.8rem;
  border: 1.5px dashed var(--brand);
  color: var(--brand);
  background: var(--wash);
  min-height: 8rem;
  font-size: 0.96rem;
}
.drop.over,
.drop:enabled:hover {
  background: var(--primary-light-color);
}
.drop:disabled {
  color: var(--muted);
  border-color: var(--line);
  opacity: 1;
}
.drop svg {
  color: var(--brand);
}
</style>
