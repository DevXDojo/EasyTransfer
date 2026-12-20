<script setup lang="ts">
import { ref } from 'vue'
import { useConnectStore } from '@/stores/connect'
import { useTransferStore } from '@/stores/transfer'
import SvgIcon from '@jamescoyle/vue-icon'
import { mdiSend } from '@mdi/js'
import { useI18n } from 'vue-i18n'
const { t } = useI18n(),
  conn = useConnectStore(),
  store = useTransferStore()
const text = ref('')
function send() {
  if (!conn.isConnectSuccess || !text.value) return
  void store.sendText(text.value)
  text.value = ''
}
</script>
<template>
  <section class="panel composer">
    <h3>{{ t('transfer.text') }}</h3>
    <textarea
      id="textInput"
      v-model="text"
      maxlength="16384"
      :disabled="!conn.isConnectSuccess"
      :placeholder="t('upload.sendMessage')"
      :aria-label="t('transfer.text')"
      @keydown.ctrl.enter.prevent="send"
      @keydown.meta.enter.prevent="send"
    />
    <div class="row">
      <small>{{ text.length }} / 16384</small
      ><button
        class="primary"
        id="sendButton"
        :disabled="!text || !conn.isConnectSuccess"
        @click="send"
      >
        {{ t('upload.sendMessageButton')
        }}<SvgIcon type="mdi" :path="mdiSend" size="1rem" />
      </button>
    </div>
  </section>
</template>
<style scoped>
textarea {
  background: var(--wash);
  border: 1px solid var(--line);
  border-radius: 0.8rem;
  color: var(--dark-color);
  padding: 1rem;
  resize: vertical;
  min-height: 8rem;
  flex: 1;
  font: inherit;
  line-height: 1.5;
}
small {
  margin-right: auto;
  color: var(--muted);
}
</style>
