<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import SvgIcon from '@jamescoyle/vue-icon'
import {
  mdiPlus,
  mdiDeleteOutline,
  mdiCodeBraces,
  mdiFormTextbox,
  mdiRestore,
} from '@mdi/js'
import { defaultIceServers, defaultMaxConnectionNumber } from '@/const'
import { validServer } from '@/stores/setting'
import type { IceServer } from '@/types'

const servers = defineModel<IceServer[]>('servers', { required: true })
const limit = defineModel<number>('limit', { required: true })
const emit = defineEmits<{ invalid: [invalid: boolean] }>()
const { t } = useI18n()
const raw = ref<string | null>(null)
const addButton = ref<HTMLButtonElement>()
const rows = computed(() => {
  if (raw.value === null) return servers.value
  try {
    return raw.value
      .split(/\r?\n/)
      .filter(line => line.trim())
      .map(line => JSON.parse(line) as IceServer)
  } catch {
    return null
  }
})
function isTurn(url: string) {
  return /^turns?:/.test(url)
}
const error = computed(() => {
  if (!rows.value) return t('settings.iceServersFormatIncorrect')
  if (!rows.value.length) return t('settings.iceServersCannotBeEmpty')
  if (
    !rows.value.every(
      server =>
        validServer(server) &&
        (!isTurn(server.urls) ||
          (server.username?.trim() && server.credential)),
    )
  )
    return t('settings.invalidServer')
  return ''
})
watch(error, message => emit('invalid', !!message), { immediate: true })
watch(raw, text => {
  if (text !== null && rows.value && !error.value) servers.value = rows.value
})
function toggleEditor() {
  raw.value =
    raw.value === null
      ? servers.value.map(server => JSON.stringify(server)).join('\n')
      : null
}
function updateAddress(server: IceServer, event: Event) {
  server.urls = (event.target as HTMLInputElement).value.trim()
  if (/^stuns?:/.test(server.urls)) {
    delete server.username
    delete server.credential
  }
}
async function addServer() {
  servers.value = [...servers.value, { urls: '' }]
  await nextTick()
  document.getElementById('server-' + (servers.value.length - 1))?.focus()
}
async function removeServer(index: number) {
  servers.value = servers.value.filter((_, i) => i !== index)
  await nextTick()
  const target = document.getElementById(
    'server-' + Math.min(index, servers.value.length - 1),
  )
  if (target) target.focus()
  else addButton.value?.focus()
}
function reset() {
  limit.value = defaultMaxConnectionNumber
  servers.value = defaultIceServers.map(server => ({ ...server }))
  raw.value = null
}
</script>
<template>
  <div class="network-editor">
    <div class="heading">
      <label for="max-connection-number">{{
        t('settings.maxConnectionNumber')
      }}</label>
      <output for="max-connection-number">{{ limit }}</output>
    </div>
    <input
      type="range"
      id="max-connection-number"
      min="1"
      max="16"
      step="1"
      v-model.number="limit"
    />
    <div class="bounds" aria-hidden="true"><span>1</span><span>16</span></div>
    <div class="heading servers">
      <h3 id="ice-title">{{ t('settings.iceServers') }}</h3>
      <button
        class="edit"
        :disabled="raw !== null && !!error"
        @click="toggleEditor"
      >
        <SvgIcon
          type="mdi"
          :path="raw === null ? mdiCodeBraces : mdiFormTextbox"
          size="1.125rem"
        />
        {{ raw === null ? 'JSON' : t('settings.editFields') }}
      </button>
    </div>
    <template v-if="raw === null">
      <div class="server" v-for="(server, index) in servers" :key="index">
        <div class="address">
          <input
            :id="'server-' + index"
            :value="server.urls"
            @input="updateAddress(server, $event)"
            :aria-label="t('settings.iceServers') + ' ' + (index + 1) + ' URL'"
            type="text"
            autocomplete="off"
            placeholder="stun:example.org:3478"
            spellcheck="false"
            autocapitalize="none"
          />
          <button
            :aria-label="t('settings.removeServer') + ' ' + (index + 1)"
            :title="t('settings.removeServer')"
            @click="removeServer(index)"
          >
            <SvgIcon type="mdi" :path="mdiDeleteOutline" size="1.25rem" />
          </button>
        </div>
        <div class="credentials" v-if="isTurn(server.urls)">
          <label
            >{{ t('settings.username')
            }}<input
              type="text"
              autocomplete="off"
              autocapitalize="none"
              v-model="server.username"
              spellcheck="false"
          /></label>
          <label
            >{{ t('settings.password')
            }}<input
              type="password"
              autocomplete="new-password"
              v-model="server.credential"
          /></label>
        </div>
      </div>
      <button class="add" ref="addButton" @click="addServer">
        <SvgIcon type="mdi" :path="mdiPlus" size="1.25rem" />{{
          t('settings.addServer')
        }}
      </button>
    </template>
    <template v-else>
      <textarea
        id="ice-servers"
        v-model="raw"
        aria-labelledby="ice-title"
        aria-describedby="json-hint"
        spellcheck="false"
        autocapitalize="none"
        rows="6"
      ></textarea>
      <div id="json-hint">{{ t('settings.jsonHint') }}</div>
    </template>
    <div class="error" v-if="error" role="alert">{{ error }}</div>
    <div class="reset">
      <span>{{ t('settings.nextPair') }}</span>
      <button @click="reset">
        <SvgIcon type="mdi" :path="mdiRestore" size="1.125rem" />
        {{ t('settings.useDefaults') }}
      </button>
    </div>
  </div>
</template>
<style scoped>
.network-editor {
  padding: 0.5rem 0 0.875rem;
  overflow-wrap: anywhere;
}
.heading,
.bounds,
.reset,
.address {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.625rem;
}
.heading,
h3 {
  font-size: 1rem;
  font-weight: 600;
  margin: 0;
}
output {
  font-variant-numeric: tabular-nums;
  color: var(--brand);
  font-size: 1.125rem;
}
input[type='range'] {
  display: block;
  width: 100%;
  margin: 0.375rem 0 0;
  cursor: pointer;
  height: 2rem;
}
.bounds,
.credentials,
.reset,
#json-hint,
.error {
  font-size: 0.875rem;
  color: var(--muted);
}
.bounds {
  padding: 0 0.125rem;
}
.servers {
  border-top: 1px solid var(--line);
  margin: 1.5rem 0 0.5rem;
  padding-top: 1rem;
}
button {
  color: var(--brand);
  min-height: 2.75rem;
  font-size: 0.9375rem;
  font-weight: 500;
}
button:disabled {
  color: var(--muted);
}
button:hover:not(:disabled) {
  text-decoration: underline;
}
.server + .server {
  margin-top: 0.875rem;
}
input:not([type='range']),
textarea {
  border: 1px solid color-mix(in srgb, var(--muted) 32%, var(--surface));
  border-radius: var(--small-border-radius);
  padding: 0.625rem 0.75rem;
  color: var(--ink);
  width: 100%;
  background: var(--surface);
  font-size: 0.9375rem;
}
input:not([type='range']):focus,
textarea:focus {
  border-color: var(--brand);
  outline: 2px solid var(--brand-wash);
}
textarea {
  font-family: var(--code-font-family);
  resize: vertical;
  min-height: 6rem;
}
.address button {
  color: var(--muted);
  flex: 0 0 2.75rem;
  margin-right: -0.625rem;
  border-radius: var(--small-border-radius);
}
.address button:hover {
  color: var(--error-color);
  background: var(--subtle);
}
.credentials {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.75rem;
  margin-top: 0.625rem;
  padding-right: 2.75rem;
}
.credentials input {
  margin-top: 0.25rem;
}
.add {
  margin-top: 0.25rem;
}
.error {
  margin: 0.5rem 0;
  color: var(--error-color);
}
.reset {
  margin-top: 1.75rem;
  padding-top: 0.75rem;
  border-top: 1px solid var(--line);
  flex-wrap: wrap;
}
.reset button {
  color: var(--muted);
}
@media (max-width: 580px) {
  input:not([type='range']),
  textarea {
    font-size: 1rem;
  }
  .credentials {
    padding-right: 0;
  }
  .reset {
    margin-top: 1.25rem;
  }
}
</style>
