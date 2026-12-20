<script setup lang="ts">
import { computed, onMounted, onBeforeUnmount, ref, watch } from 'vue'
import { useConnectStore } from '@/stores/connect'
import { useClipboard } from '@/utils/clipboard'
import { useI18n } from 'vue-i18n'
import SvgIcon from '@jamescoyle/vue-icon'
import {
  mdiContentCopy,
  mdiCheckBold,
  mdiQrcode,
  mdiDotsHorizontal,
} from '@mdi/js'
const conn = useConnectStore()
conn.initializeConnection()
const { t } = useI18n()
const { copy, copied, failed } = useClipboard()
const qr = ref(''),
  route = ref(''),
  rtt = ref(0)
const valid = /^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{4}$/
async function toggleQR() {
  if (qr.value) {
    qr.value = ''
    return
  }
  const { toDataURL } = await import('qrcode')
  qr.value = await toDataURL(
    window.location.origin +
      window.location.pathname +
      '#peer=' +
      conn.clientId,
    { width: 240, margin: 3 },
  )
}
watch(
  [
    () => conn.clientId,
    () => conn.isConnecting,
    () => conn.isConnectSuccess,
    () => conn.request,
  ],
  () => {
    qr.value = ''
  },
)
async function stats() {
  const pc = conn.peerConnection
  if (!conn.isConnectSuccess || !pc) {
    route.value = ''
    return
  }
  const report = await pc.getStats()
  report.forEach(entry => {
    if (
      entry.type !== 'candidate-pair' ||
      entry.state !== 'succeeded' ||
      !entry.nominated
    )
      return
    const relay = [entry.localCandidateId, entry.remoteCandidateId].some(
      id => report.get(id)?.candidateType === 'relay',
    )
    route.value = relay ? 'relay' : 'direct'
    rtt.value = Math.round((entry.currentRoundTripTime || 0) * 1000)
  })
}
const timer = window.setInterval(() => {
  void stats().catch(() => {
    route.value = ''
  })
}, 2000)
onBeforeUnmount(() => window.clearInterval(timer))
onMounted(() => {
  void conn.registerClient()
  const peer = new URLSearchParams(window.location.hash.slice(1)).get('peer')
  if (peer && valid.test(peer)) {
    conn.targetId = peer
    window.history.replaceState(null, '', window.location.pathname)
  }
})
const enabled = computed(
  () =>
    !conn.isConnecting &&
    conn.registered &&
    valid.test(conn.targetId) &&
    conn.targetId !== conn.clientId,
)
</script>

<template>
  <section
    class="connection"
    :class="{ paired: conn.isConnectSuccess, ticket: !conn.isConnectSuccess }"
  >
    <div class="identity">
      <span>{{ t('transfer.yourCode') }}</span>
      <button
        :disabled="!conn.registered"
        class="clientId-cluster"
        @click="copy(conn.clientId)"
        :aria-label="t('transfer.copy')"
        :title="t('transfer.copy')"
      >
        {{ conn.registered ? conn.clientId : '····' }}
        <SvgIcon
          type="mdi"
          :path="copied ? mdiCheckBold : mdiContentCopy"
          size="1.1rem"
        />
      </button>
      <small v-if="failed || conn.problem || !conn.registered" role="status">
        {{
          t('transfer.' + (failed ? 'copyError' : conn.problem || 'offline'))
        }}
      </small>
      <template
        v-if="
          conn.registered &&
          !conn.isConnectSuccess &&
          !conn.isConnecting &&
          !conn.request
        "
      >
        <div class="qrbox" v-if="qr">
          <img :src="qr" :alt="t('transfer.qr')" />
        </div>
        <button class="qr-toggle" @click="toggleQR" :aria-expanded="!!qr">
          <SvgIcon type="mdi" :path="mdiQrcode" size="1.25rem" />
          {{ t('transfer.qr') }}
        </button>
      </template>
    </div>

    <template v-if="conn.isConnectSuccess">
      <div class="peer">
        <div class="status" role="status">
          {{ t('transfer.ready') }} <b>{{ conn.targetId }}</b>
        </div>
        <button class="disconnect" @click="conn.disconnect">
          {{ t('transfer.disconnect') }}
        </button>
        <span v-if="route">{{ t('transfer.' + route) }} · {{ rtt }} ms</span>
      </div>
    </template>
    <div v-else-if="conn.request" class="pairing">
      <h2 role="alert">
        {{ t('transfer.incoming') }}
        <b>{{ conn.request }}</b>
      </h2>
      <div class="choices">
        <button id="accept" class="primary" @click="conn.accept">
          {{ t('transfer.accept') }}
        </button>
        <button id="reject" @click="conn.disconnect">
          {{ t('transfer.reject') }}
        </button>
      </div>
    </div>
    <div v-else class="pairing">
      <label for="targetIdInput">{{ t('operation.enterPeerCode') }}</label>
      <input
        type="text"
        id="targetIdInput"
        :placeholder="t('operation.code')"
        maxlength="4"
        autocapitalize="characters"
        autocomplete="off"
        spellcheck="false"
        :disabled="conn.isConnecting"
        :value="conn.targetId"
        @input="
          conn.targetId = ($event.target as HTMLInputElement).value
            .toUpperCase()
            .trim()
        "
        @keydown.enter="enabled && conn.connectTarget()"
      />
      <button
        id="connectButton"
        class="primary"
        :disabled="!enabled"
        @click="conn.connectTarget"
        :aria-label="t('operation.connect')"
      >
        <SvgIcon
          v-if="conn.isConnecting"
          type="mdi"
          :path="mdiDotsHorizontal"
          size="1.5rem"
        />
        <template v-else>{{ t('operation.connect') }}</template>
      </button>
      <div v-if="conn.registered && !conn.isConnecting" class="discover">
        <label
          ><input type="checkbox" v-model="conn.discover" />{{
            t('transfer.discover')
          }}</label
        >
        <button
          v-for="code in conn.nearby"
          :key="code"
          @click="conn.targetId = code"
        >
          {{ code }}
        </button>
      </div>
    </div>
  </section>
</template>

<style scoped>
.ticket {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  border-radius: var(--border-radius);
  overflow: hidden;
  background: var(--surface);
  box-shadow:
    0 10px 45px -8px #1e458420,
    0 2px 5px #18355e0c;
}

.ticket .identity,
.pairing {
  display: flex;
  flex-direction: column;
  justify-content: center;
  padding: clamp(2rem, 4vw, 3rem);
  min-width: 0;
}

.ticket .identity {
  align-items: flex-start;
  background: var(--panel) url('@/assets/connection.svg') top right / 32% auto
    no-repeat;
  color: var(--ink);
}

.ticket .identity > span {
  color: var(--muted);
}

.ticket .identity :focus-visible {
  outline-color: var(--brand);
}

.clientId-cluster,
b {
  font: 700 1.375rem/1.2 var(--code-font-family);
  letter-spacing: 0.04em;
}

.ticket .clientId-cluster {
  margin: 1rem 0 1.5rem -0.035em;
  font-size: clamp(3rem, 8vw, 5rem);
  color: var(--brand);
  gap: 0.75rem;
}

.clientId-cluster svg {
  opacity: 0.65;
}

.clientId-cluster:hover svg {
  opacity: 1;
}

.qr-toggle {
  padding: 0.625rem 1rem;
  border-radius: var(--small-border-radius);
  font-size: 0.9375rem;
  color: var(--brand);
  background: var(--surface);
}

.qr-toggle:hover {
  background: var(--brand-wash);
}

.qrbox img {
  display: block;
  width: min(100%, 11rem);
  margin-bottom: 1rem;
  border-radius: var(--small-border-radius);
}

.pairing {
  gap: 1rem;
}

.pairing > label {
  font-weight: 600;
  font-size: 1.125rem;
}

#targetIdInput {
  width: 100%;
  border: 1px solid var(--line);
  border-radius: var(--small-border-radius);
  background: var(--subtle);
  font: bold 2rem/1.5 var(--code-font-family);
  letter-spacing: 0.2em;
  text-align: center;
  padding: 0.5rem;
}

#targetIdInput::placeholder {
  color: var(--muted);
  opacity: 0.65;
}

.choices {
  display: flex;
  gap: 0.75rem;
  margin-top: 1rem;
}

.choices button {
  flex: 1;
}

.primary,
#reject {
  border-radius: var(--small-border-radius);
  min-height: 3rem;
  color: white;
  background: var(--button);
  font-weight: 600;
}

.primary:enabled:hover {
  background: var(--button-hover);
}

.primary:disabled {
  background: var(--track);
  color: var(--muted);
}

#reject {
  color: var(--ink);
  background: var(--subtle);
}

#reject:hover {
  background: var(--track);
}

.pairing b {
  display: block;
  margin-top: 1rem;
  font-size: 2.5rem;
}

.discover,
.discover label {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  font-size: 0.875rem;
  color: var(--muted);
}

.discover label {
  width: 100%;
  align-items: center;
  flex-wrap: nowrap;
  cursor: pointer;
}

.discover input {
  margin: 0;
  flex-shrink: 0;
  width: 1rem;
  height: 1rem;
}

.discover button {
  font: bold 1rem var(--code-font-family);
  color: var(--brand);
  padding: 0.5rem;
}

.discover button:hover {
  background: var(--brand-wash);
}

.paired {
  display: grid;
  gap: 1.25rem;
}
.paired .identity {
  display: grid;
  gap: 0.25rem;
  justify-items: start;
  color: var(--muted);
  font-size: 0.9375rem;
}
.paired .clientId-cluster {
  font-size: clamp(3rem, 4.3vw, 4rem);
  letter-spacing: 0.025em;
  line-height: 1.05;
  gap: 1rem;
  margin-left: -0.025em;
  color: var(--brand);
}
.peer {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: 0.125rem 0.75rem;
}
.peer span {
  color: var(--muted);
  font-size: 0.875rem;
  margin-left: 1rem;
}
.status {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
}
.status::before {
  content: '';
  width: 0.5rem;
  height: 0.5rem;
  border-radius: 50%;
  background: var(--positive);
  box-shadow: 0 0 0 4px color-mix(in srgb, var(--positive) 12%, transparent);
}
.status b {
  font-size: 1.125rem;
}
.disconnect {
  font-size: 0.875rem;
  color: var(--muted);
  min-height: 2.75rem;
  margin: -0.5rem -0.5rem;
  padding: 0 0.5rem;
}
.disconnect:hover {
  color: var(--error-color);
}
@media (max-width: 720px) {
  .paired {
    display: flex;
    justify-content: space-between;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.75rem;
  }
  .paired .clientId-cluster {
    font-size: 2.375rem;
    gap: 0.625rem;
  }
  .paired .identity {
    font-size: 0.8125rem;
  }
  .peer {
    font-size: 0.9375rem;
    gap: 0.25rem 1rem;
  }
  .peer span,
  .disconnect {
    font-size: 0.8125rem;
  }
  .peer .status b {
    font-size: 1rem;
  }
}
@media (max-width: 695px) {
  .ticket {
    grid-template-columns: minmax(0, 1fr);
    width: min(100%, 28rem);
    margin: auto;
  }

  .ticket .identity,
  .pairing {
    padding: 1.5rem;
  }

  .ticket .clientId-cluster {
    margin-top: 0.5rem;
    margin-bottom: 0.75rem;
    font-size: clamp(2.75rem, 15vw, 4.25rem);
  }
}
</style>
