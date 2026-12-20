<script setup lang="ts">
import { ref } from 'vue'
import { useConnectStore } from '@/stores/connect'
import { useTransferStore } from '@/stores/transfer'
import SvgIcon from '@jamescoyle/vue-icon'
import { mdiSendOutline } from '@mdi/js'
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
  <div id="text">
    <textarea
      id="textInput"
      :placeholder="t('upload.sendMessage')"
      :aria-label="t('upload.sendMessage')"
      :disabled="!conn.isConnectSuccess"
      v-model="text"
      maxlength="16384"
      @keydown.ctrl.enter.prevent="send"
      @keydown.meta.enter.prevent="send"
    ></textarea>
    <div class="controls">
      <kbd v-if="conn.isConnectSuccess">Ctrl + Enter</kbd>
      <button
        id="sendButton"
        :disabled="!conn.isConnectSuccess || !text"
        @click="send"
        :aria-label="t('upload.sendMessageButton')"
        :title="t('upload.sendMessageButton')"
      >
        <SvgIcon type="mdi" :path="mdiSendOutline" size="1.25rem" />
        <span>{{ t('upload.sendMessageButton') }}</span>
      </button>
    </div>
  </div>
</template>

<style scoped>
#text {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  padding: 1rem;
  border-radius: var(--small-border-radius);
  border: 1px solid var(--line);
  background: var(--surface);
}

#text:focus-within {
  border-color: var(--brand);
}

textarea {
  height: 5rem;
  padding: 0;
  resize: none;
  outline: 0;
  border: 0;
  background: none;
}

textarea::placeholder {
  color: var(--muted);
}

.controls {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

kbd {
  color: var(--muted);
  font: 0.8125rem var(--normal-font-family);
  white-space: nowrap;
}

button {
  margin-left: auto;
  padding: 0.5rem 0.75rem;
  border-radius: var(--small-border-radius);
  background: var(--button);
  color: white;
  font-weight: 600;
  font-size: 0.875rem;
}

button:enabled:hover {
  background: var(--button-hover);
}

button:disabled {
  background-color: transparent;
  color: var(--muted);
}

@media (max-width: 720px) {
  #text {
    flex-direction: row;
    align-items: center;
    padding: 0.25rem 0.25rem 0.25rem 0.875rem;
  }

  textarea {
    flex: 1;
    field-sizing: content;
    min-height: 1.5rem;
    max-height: 5rem;
    height: 1.5rem;
    resize: none;
  }

  textarea:focus,
  textarea:not(:placeholder-shown) {
    height: 4.5rem;
  }

  kbd,
  button span {
    display: none;
  }

  button {
    padding: 0;
    width: 2.75rem;
    min-height: 2.75rem;
  }
}
</style>
