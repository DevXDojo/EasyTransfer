<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { ref, computed, onBeforeUnmount, watch, nextTick } from 'vue'
import { storeToRefs } from 'pinia'
import { useConnectStore } from '@/stores/connect'
import { useTransferStore } from '@/stores/transfer'
import SvgIcon from '@jamescoyle/vue-icon'
import {
  mdiClose,
  mdiCameraOutline,
  mdiCameraFlipOutline,
  mdiSend,
  mdiGrid,
  mdiCameraRetakeOutline,
  mdiCameraOffOutline,
  mdiRefresh,
} from '@mdi/js'

const { t } = useI18n()
const { isConnectSuccess, peerConnection, targetId } =
  storeToRefs(useConnectStore())
const sendStore = useTransferStore()
const dialog = ref<HTMLDialogElement>()
const stream = ref<HTMLVideoElement>()
const photo = ref<HTMLCanvasElement>()
const shutter = ref<HTMLButtonElement>()
const retake = ref<HTMLButtonElement>()
const grid = ref(false)
const ratio = ref(4 / 3)
const state = ref<'idle' | 'opening' | 'live' | 'review' | 'sending' | 'error'>(
  'idle',
)
const reviewing = computed(
  () => state.value === 'review' || state.value === 'sending',
)
const problem = ref('')
const cameraIds = ref<string[]>([])
let currentId = ''
let camera: MediaStream | undefined
// Permission requests and canvas encoding can finish after a peer change.
let session = 0
watch([isConnectSuccess, peerConnection], closeCamera, { flush: 'sync' })
onBeforeUnmount(closeCamera)

function stopStream() {
  camera?.getTracks().forEach(track => track.stop())
  camera = undefined
  if (stream.value) stream.value.srcObject = null
}
function closeCamera() {
  session++
  stopStream()
  if (photo.value) photo.value.width = 0
  cameraIds.value = []
  currentId = ''
  state.value = 'idle'
  dialog.value?.close()
}
function fail(key: string) {
  stopStream()
  problem.value = key
  state.value = 'error'
}

async function startCamera(deviceId = '') {
  if (
    !isConnectSuccess.value ||
    state.value === 'opening' ||
    state.value === 'sending'
  )
    return
  if (!dialog.value?.open) dialog.value?.showModal()
  const request = ++session
  stopStream()
  if (photo.value) photo.value.width = 0
  problem.value = ''
  state.value = 'opening'
  if (!navigator.mediaDevices?.getUserMedia) return fail('noCamera')
  try {
    const source = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        ...(deviceId
          ? { deviceId: { exact: deviceId } }
          : { facingMode: 'environment' }),
        width: { ideal: 1920 },
        height: { ideal: 1080 },
      },
    })
    if (request !== session || !stream.value) {
      source.getTracks().forEach(track => track.stop())
      return
    }
    camera = source
    const track = source.getVideoTracks()[0]
    if (!track) return fail('noCamera')
    currentId = track.getSettings().deviceId || deviceId
    track.onended = () => {
      if (camera === source) fail('noCamera')
    }
    stream.value.srcObject = source
    await stream.value.play()
    if (request !== session || camera !== source) return
    updateRatio()
    state.value = 'live'
    await nextTick()
    shutter.value?.focus({ preventScroll: true })
    const devices = await navigator.mediaDevices
      .enumerateDevices?.()
      .catch(() => [])
    if (request === session && camera === source) {
      cameraIds.value = (devices || [])
        .filter(item => item.kind === 'videoinput' && item.deviceId)
        .map(item => item.deviceId)
    }
  } catch (error) {
    if (request !== session) return
    fail(
      error instanceof DOMException && error.name === 'NotAllowedError'
        ? 'camera'
        : 'noCamera',
    )
  }
}
function switchCamera() {
  const ids = cameraIds.value
  const next = ids[(ids.indexOf(currentId) + 1) % ids.length]
  if (next) void startCamera(next)
}
function updateRatio() {
  const video = stream.value
  if (video?.videoWidth && video.videoHeight)
    ratio.value = video.videoWidth / video.videoHeight
}
async function capture() {
  const canvas = photo.value,
    video = stream.value
  if (
    !canvas ||
    !video?.videoWidth ||
    !video.videoHeight ||
    state.value !== 'live'
  )
    return
  canvas.width = video.videoWidth
  canvas.height = video.videoHeight
  const ctx = canvas.getContext('2d')
  if (!ctx) return fail('cameraError')
  ctx.drawImage(video, 0, 0)
  stopStream()
  state.value = 'review'
  await nextTick()
  retake.value?.focus({ preventScroll: true })
}
async function sendPhoto() {
  const canvas = photo.value
  if (!canvas || state.value !== 'review' || !isConnectSuccess.value) return
  const request = session
  state.value = 'sending'
  const blob = await new Promise<Blob | null>(resolve =>
    canvas.toBlob(resolve, 'image/png'),
  ).catch(() => null)
  if (session !== request) return
  if (!blob) {
    problem.value = 'cameraError'
    state.value = 'review'
    return
  }
  void sendStore.sendFiles([
    new File([blob], 'image_' + Date.now() + '.png', { type: 'image/png' }),
  ])
  closeCamera()
}
</script>
<template>
  <dialog
    id="cameradisplay"
    ref="dialog"
    :aria-label="t(reviewing ? 'transfer.preview' : 'transfer.takePhoto')"
    @cancel.prevent="closeCamera"
    @click.self="closeCamera"
    :style="{ '--ratio': ratio }"
  >
    <div class="camera-frame">
      <div class="camera-header">
        <button
          class="close-button"
          :aria-label="t('settings.cancel')"
          @click="closeCamera"
        >
          <SvgIcon type="mdi" :path="mdiClose" size="1.5rem" />
        </button>
        <strong>{{ t('transfer.sendTo', { code: targetId }) }}</strong>
      </div>
      <div class="stage">
        <div class="viewfinder" v-show="state === 'live' || reviewing">
          <video
            v-show="state === 'live'"
            ref="stream"
            autoplay
            playsinline
            muted
            @resize="updateRatio"
          ></video>
          <div
            v-if="state === 'live' && grid"
            class="grid"
            aria-hidden="true"
          ></div>
          <canvas
            v-show="reviewing"
            ref="photo"
            :aria-label="t('transfer.preview')"
          ></canvas>
        </div>
        <div v-if="state === 'opening'" class="notice" role="status">
          <SvgIcon type="mdi" :path="mdiCameraOutline" size="2.75rem" />
          {{ t('transfer.preparingCamera') }}
        </div>
        <div v-else-if="state === 'error'" class="notice" role="alert">
          <SvgIcon type="mdi" :path="mdiCameraOffOutline" size="2.75rem" />
          {{ t('transfer.' + problem) }}
          <button class="primary" @click="startCamera()">
            <SvgIcon type="mdi" :path="mdiRefresh" size="1.25rem" />{{
              t('transfer.retry')
            }}
          </button>
        </div>
        <div class="error" v-else-if="problem && reviewing" role="alert">
          {{ t('transfer.' + problem) }}
        </div>
      </div>
      <div class="camera-controls" v-if="state !== 'error'">
        <template v-if="reviewing">
          <button
            ref="retake"
            class="retake"
            :disabled="state === 'sending'"
            @click="startCamera(currentId)"
          >
            <SvgIcon
              type="mdi"
              :path="mdiCameraRetakeOutline"
              size="1.375rem"
            />
            {{ t('transfer.retake') }}
          </button>
          <button
            class="send-button primary"
            :disabled="state === 'sending'"
            @click="sendPhoto"
          >
            <SvgIcon type="mdi" :path="mdiSend" size="1.25rem" />
            {{
              t(state === 'sending' ? 'transfer.sending' : 'transfer.sendPhoto')
            }}
          </button>
        </template>
        <template v-else>
          <button
            class="toggle"
            :aria-pressed="grid"
            :title="t('transfer.grid')"
            :aria-label="t('transfer.grid')"
            @click="grid = !grid"
          >
            <SvgIcon type="mdi" :path="mdiGrid" size="1.5rem" />
          </button>
          <button
            class="snapshot-button"
            ref="shutter"
            :aria-label="t('transfer.takePhoto')"
            :title="t('transfer.takePhoto')"
            :disabled="state !== 'live'"
            @click="capture"
          ></button>
          <button
            v-if="cameraIds.length > 1"
            class="flip"
            :aria-label="t('transfer.switchCamera')"
            :title="t('transfer.switchCamera')"
            :disabled="state !== 'live'"
            @click="switchCamera"
          >
            <SvgIcon type="mdi" :path="mdiCameraFlipOutline" size="1.625rem" />
          </button>
        </template>
      </div>
    </div>
  </dialog>
  <button
    id="camera"
    class="source"
    :aria-label="t('transfer.takePhoto')"
    :title="t('transfer.takePhoto')"
    :disabled="!isConnectSuccess"
    @click="startCamera()"
  >
    <SvgIcon type="mdi" :path="mdiCameraOutline" size="1.375rem" />
    <span>{{ t('transfer.takePhoto') }}</span>
  </button>
</template>

<style scoped>
dialog {
  --controls: 7rem;
  --header: 4rem;
  --available: calc(100dvh - 3rem - var(--header) - var(--controls));
  --width: min(54rem, 94vw, max(24rem, var(--ratio) * var(--available)));
  width: var(--width);
  height: min(
    calc(100dvh - 3rem),
    calc(var(--width) / var(--ratio) + var(--header) + var(--controls))
  );
  max-width: none;
  max-height: none;
  padding: 0;
  border: none;
  border-radius: 1.125rem;
  background: #101724;
  color: #f8fbff;
  box-shadow: 0 16px 80px #04132855;
  overflow: hidden;
  color-scheme: dark;
}
dialog::backdrop {
  background: #0612268c;
  backdrop-filter: blur(6px);
}
.camera-frame {
  height: 100%;
  display: flex;
  flex-direction: column;
}
.camera-header,
.camera-controls {
  display: grid;
  align-items: center;
  justify-items: center;
  flex: none;
}
.camera-header {
  grid-template-columns: 3rem 1fr 3rem;
  height: var(--header);
  padding: 0 1rem;
}
.camera-header strong {
  font-size: 1rem;
  font-weight: 600;
  text-align: center;
}
.stage {
  background: #080e18;
  container-type: size;
  display: grid;
  place-items: center;
  flex: 1;
  min-height: 0;
  position: relative;
}
.viewfinder {
  width: min(100cqw, 100cqh * var(--ratio));
  aspect-ratio: var(--ratio);
  position: relative;
}
video,
canvas {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: contain;
}
.grid {
  position: absolute;
  inset: 0;
  pointer-events: none;
}
.grid::before,
.grid::after {
  content: '';
  position: absolute;
  opacity: 0.65;
}
.grid::before {
  inset: 0 33.3333%;
  border-inline: 1px solid white;
}
.grid::after {
  inset: 33.3333% 0;
  border-block: 1px solid white;
}
.notice {
  max-width: 22rem;
  display: grid;
  justify-items: center;
  gap: 1rem;
  padding: 1rem;
  text-align: center;
  color: #e2eafa;
}
.notice svg {
  color: #afc3e1;
}
.notice button svg {
  color: white;
}
.error {
  position: absolute;
  bottom: 0.75rem;
  color: white;
  background: #121b2daa;
  padding: 0.375rem 0.75rem;
}
.camera-controls {
  min-height: var(--controls);
  padding: 1rem clamp(1rem, 4vw, 2.25rem);
  gap: 0.75rem;
  grid-template-columns: 1fr auto 1fr;
}
dialog button {
  min-height: 2.75rem;
  min-width: 2.75rem;
  border-radius: 50%;
}
dialog button:hover {
  background: #ffffff1f;
}
dialog button:focus-visible {
  outline-color: #9bc9ff;
}
dialog button:disabled {
  opacity: 0.5;
}
.toggle,
.flip {
  background: #202c40;
  width: 3rem;
  height: 3rem;
}
.toggle[aria-pressed='true'] {
  color: #9bc9ff;
  background: #233f62;
}
.snapshot-button {
  width: 4.375rem;
  height: 4.375rem;
  background: #fff;
  border: 3px solid white;
  box-shadow: inset 0 0 0 4px #101724;
}
.snapshot-button:hover {
  background: #eaf3ff;
}
.snapshot-button:active {
  box-shadow: inset 0 0 0 7px #101724;
}
.camera-controls:has(.retake) {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}
.retake,
.primary {
  font-weight: 600;
  min-height: 3rem;
  padding: 0.625rem 1.25rem;
  border-radius: 0.75rem;
  max-width: 100%;
  overflow-wrap: anywhere;
}
.retake {
  justify-self: start;
}
.primary {
  justify-self: end;
  background: var(--button);
  color: white;
}
.primary:hover {
  background: var(--button-hover);
}
.notice .primary {
  justify-self: center;
}
@media (max-width: 720px), (max-height: 490px) {
  dialog {
    width: 100vw;
    height: 100dvh;
    margin: 0;
    border-radius: 0;
    --header: 3.75rem;
  }
  .camera-frame {
    padding: env(safe-area-inset-top) env(safe-area-inset-right)
      env(safe-area-inset-bottom) env(safe-area-inset-left);
  }
  .camera-header {
    padding-inline: 0.5rem;
  }
  .camera-controls {
    padding: 1rem;
    --controls: 7.5rem;
  }
  .retake,
  .primary {
    padding-inline: 1rem;
  }
}
@media (max-height: 490px) and (orientation: landscape) {
  .camera-frame {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 7.5rem;
    grid-template-rows: auto minmax(0, 1fr);
  }
  .camera-header {
    --header: 3rem;
  }
  .camera-controls,
  .camera-controls:has(.retake) {
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: 1fr auto 1fr;
    grid-column: 2;
    grid-row: 1 / -1;
    padding: 0.5rem;
    gap: 0.375rem;
  }
  .camera-controls:has(.retake) {
    grid-template-rows: repeat(2, 1fr);
  }
  .camera-controls button {
    justify-self: center;
  }
  .retake,
  .primary {
    flex-direction: column;
    font-size: 0.875rem;
    padding: 0.5rem;
  }
  .stage {
    grid-row: 2;
  }
  .stage:has([role='alert']) {
    grid-column: 1 / -1;
  }
  .notice {
    padding: 0.5rem;
    gap: 0.5rem;
  }
}
</style>
