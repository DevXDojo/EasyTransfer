<script setup lang="ts">
import { onMounted, onBeforeUnmount, ref, watch } from 'vue'
import { useConnectStore } from '@/stores/connect'
import { useClipboard } from '@/utils/clipboard'
import { useI18n } from 'vue-i18n'
import SvgIcon from '@jamescoyle/vue-icon'
import {
  mdiContentCopy,
  mdiCheckBold,
  mdiQrcode,
  mdiArrowRight,
  mdiLanConnect,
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
  () => conn.clientId,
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
</script>
<template>
  <section class="pair">
    <div class="local">
      <div class="label">{{ t('transfer.yourCode') }}</div>
      <div class="row">
        <button
          class="clientId-cluster"
          :disabled="!conn.registered"
          :aria-label="t('transfer.copy')"
          @click="copy(conn.clientId)"
        >
          {{ conn.registered ? conn.clientId : '····'
          }}<SvgIcon
            type="mdi"
            :path="copied ? mdiCheckBold : mdiContentCopy"
            size="1.3rem"
          />
        </button>
        <button
          class="qr"
          :disabled="!conn.registered"
          @click="toggleQR"
          :aria-label="t('transfer.qr')"
          :aria-expanded="!!qr"
        >
          <SvgIcon type="mdi" :path="mdiQrcode" size="1.6rem" />
        </button>
      </div>
      <small v-if="failed">{{ t('transfer.copyError') }}</small>
      <small v-if="!conn.registered">{{ t('transfer.offline') }}</small>
      <div v-if="qr" class="qrbox">
        <img :src="qr" :alt="t('transfer.qr')" />
      </div>
    </div>
    <div class="remote">
      <template v-if="conn.request"
        ><p role="alert">
          {{ t('transfer.incoming') }} · <b>{{ conn.request }}</b>
        </p>
        <div class="row">
          <button id="accept" class="tool" @click="conn.accept">
            {{ t('transfer.accept') }}</button><button
            class="qr"
            id="reject"
            @click="conn.disconnect"
          >
            {{ t('transfer.reject') }}
          </button>
        </div></template
      >
      <template v-else-if="conn.isConnectSuccess">
        <div class="row">
          <SvgIcon type="mdi" :path="mdiLanConnect" size="1.3rem" />{{
            t('transfer.ready')
          }}
          · {{ conn.targetId }}
        </div>
        <div class="row">
          <span v-if="route">{{ t('transfer.' + route) }} · {{ rtt }} ms</span
          ><button class="tool" @click="conn.disconnect">
            {{ t('transfer.disconnect') }}
          </button>
        </div>
      </template>
      <form v-else @submit.prevent="conn.connectTarget">
        <label class="label" for="targetIdInput">{{
          t('operation.enterPeerCode')
        }}</label>
        <div class="row">
          <input
            id="targetIdInput"
            :value="conn.targetId"
            :placeholder="t('operation.code')"
            :disabled="conn.isConnecting"
            autocomplete="off"
            maxlength="4"
            @input="
              conn.targetId = ($event.target as HTMLInputElement).value
                .toUpperCase()
                .trim()
            "
          />
          <button
            id="connectButton"
            :disabled="
              conn.isConnecting ||
              !conn.registered ||
              !valid.test(conn.targetId) ||
              conn.clientId === conn.targetId
            "
          >
            {{ conn.isConnecting ? '…' : t('operation.connect')
            }}<SvgIcon type="mdi" :path="mdiArrowRight" size="1.2rem" />
          </button>
        </div>
      </form>
      <small role="status" v-if="conn.problem">{{
        t('transfer.' + conn.problem)
      }}</small>
    </div>
  </section>
  <div
    class="discover"
    v-if="conn.registered && !conn.isConnectSuccess && !conn.isConnecting"
  >
    <label
      ><input type="checkbox" v-model="conn.discover" />
      {{ t('transfer.discover') }}</label
    >
    <button
      class="tool"
      v-for="code in conn.nearby"
      :key="code"
      @click="conn.targetId = code"
    >
      {{ code }}
    </button>
  </div>
</template>
<style scoped>
.discover {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.65rem;
  font-size: 0.85rem;
  color: var(--muted);
  margin: 0 0 1.25rem;
}
.discover input {
  min-height: 0;
  width: auto;
  min-width: 0;
}
.remote .tool {
  color: var(--dark-color);
}

.pair {
  display: grid;
  grid-template-columns: 1fr 1fr;
  align-items: center;
  gap: 2rem;
  border-radius: 1.35rem;
  color: white;
  background:
    radial-gradient(
      circle at 22% 145%,
      #3278df 0 21%,
      transparent 21.1% 25%,
      #ffffff0a 25.1% 31%,
      transparent 31.1%
    ),
    linear-gradient(118deg, #1654b8, #163579);
  padding: 2rem 2.3rem;
  margin-bottom: 1.25rem;
  box-shadow: 0 12px 32px #153c851a;
}
.label {
  display: block;
  font-size: 0.94rem;
  font-weight: 600;
  color: #e1ecff;
  margin-bottom: 0.65rem;
}
button,
input {
  border: 0;
  border-radius: 0.75rem;
  color: inherit;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.6rem;
}
.clientId-cluster {
  font: 700 3.3rem/1.1 var(--code-font-family);
  letter-spacing: 0.12em;
  padding: 0;
  background: none;
  gap: 1.2rem;
}
.qr {
  background: #ffffff22;
  padding: 0.55rem;
}
.qrbox img {
  margin-top: 1rem;
  border-radius: 0.8rem;
  width: 12rem;
}
.remote {
  min-width: 0;
}
.remote .row + .row {
  margin-top: 1rem;
}
input {
  flex: 1;
  min-width: 0;
  background: #ffffff16;
  border: 1px solid #ffffff60;
  font: 600 1.65rem var(--code-font-family);
  text-align: center;
  letter-spacing: 0.2em;
  width: 8rem;
  min-height: 3.55rem;
}
input::placeholder {
  color: #d0def8;
}
#connectButton {
  padding: 0.8rem 1.2rem;
  background: white;
  color: #174493;
  min-height: 3.55rem;
  font-weight: 700;
}
#connectButton:disabled {
  opacity: 0.7;
}
@media (max-width: 720px) {
  .pair {
    grid-template-columns: 1fr;
    gap: 1.4rem;
    padding: 1.4rem;
  }
  .clientId-cluster {
    font-size: 2.7rem;
  }
  #connectButton {
    padding: 0.7rem;
  }
}
</style>
