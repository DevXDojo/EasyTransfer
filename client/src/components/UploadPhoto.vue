<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { ref, Ref, onBeforeUnmount } from 'vue'
import { storeToRefs } from 'pinia'
import { useConnectStore } from '@/stores/connect'
import { useTransferStore } from '@/stores/transfer'
import SvgIcon from '@jamescoyle/vue-icon'
import { mdiClose, mdiCamera, mdiSend, mdiCheckBold } from '@mdi/js'

const { t } = useI18n()
onBeforeUnmount(() => onCameraCloseClick())
const connectStore = useConnectStore()
const { isConnectSuccess } = storeToRefs(connectStore)
const sendStore = useTransferStore()

const photoSent: Ref<boolean> = ref(false)
const showCamera: Ref<boolean> = ref(false)
const showStream: Ref<boolean> = ref(false)

const stream: Ref<HTMLVideoElement | null> = ref(null)
const photo: Ref<HTMLCanvasElement | null> = ref(null)

function onCameraClick(): void {
  if (!isConnectSuccess.value) return

  if (!navigator.mediaDevices) {
    alert(t('transfer.camera'))
    return
  }
  navigator.mediaDevices
    .getUserMedia({
      audio: false,
      video: {
        facingMode: 'environment',
      },
    })
    .then((mediaStream: MediaStream) => {
      window.stream = mediaStream
      if (stream.value) {
        stream.value.srcObject = mediaStream
      }
      showCamera.value = true
      showStream.value = true
    })
    .catch((error: Error) => {
      console.error(`[ERR] GetUserMedia error: ${error}`)
      showCamera.value = false
      showStream.value = false
      alert(t('transfer.camera'))
    })
}

function onSnapshotClick(): void {
  if (photo.value && stream.value) {
    photo.value.width = stream.value.videoWidth
    photo.value.height = stream.value.videoHeight
    const context = photo.value.getContext('2d')
    if (context) {
      context.drawImage(
        stream.value,
        0,
        0,
        photo.value.width,
        photo.value.height,
      )
    }
    window.stream
      ?.getTracks()
      .forEach((track: MediaStreamTrack) => track.stop())
    showStream.value = false
  }
}

function onCameraCloseClick(): void {
  window.stream?.getTracks().forEach((track: MediaStreamTrack) => track.stop())
  showCamera.value = false
  showStream.value = false
}

async function onCameraSendClick() {
  if (!photo.value || !isConnectSuccess.value || photoSent.value) return
  const canvas = photo.value
  const blob = await new Promise<Blob | null>(resolve =>
    canvas.toBlob(resolve, 'image/png'),
  )
  if (!blob) return
  photoSent.value = true
  void sendStore.sendFiles([
    new File([blob], 'image_' + Date.now() + '.png', { type: 'image/png' }),
  ])
  onCameraCloseClick()
  photoSent.value = false
}
</script>

<template>
  <div
    v-show="showCamera"
    class="overlay blur"
    @click.self="onCameraCloseClick"
  >
    <div id="cameradisplay" class="camera-display-cluster shadow">
      <button class="close-button" @click="onCameraCloseClick">
        <SvgIcon type="mdi" :path="mdiClose" size="2rem" class="mdi" />
      </button>
      <video
        v-show="showStream"
        class="stream-display"
        ref="stream"
        autoplay
        playsinline
      ></video>
      <button
        v-show="showStream"
        class="snapshot-button"
        @click="onSnapshotClick"
      >
        <SvgIcon type="mdi" :path="mdiCamera" size="2rem" class="mdi" />
      </button>
      <canvas v-show="!showStream" class="photo-display" ref="photo"></canvas>
      <button
        v-show="!showStream"
        class="send-button"
        @click="onCameraSendClick"
      >
        <SvgIcon
          type="mdi"
          :path="mdiCheckBold"
          size="2rem"
          class="mdi"
          v-if="photoSent"
        />
        <SvgIcon type="mdi" :path="mdiSend" size="2rem" class="mdi" v-else />
      </button>
    </div>
  </div>
  <button
    class="tool"
    id="camera"
    :disabled="!isConnectSuccess"
    @click="onCameraClick"
  >
    <SvgIcon type="mdi" :path="mdiCamera" size="1.15rem" />{{
      t('upload.photo')
    }}
  </button>
</template>

<style scoped lang="scss">
.overlay {
  position: fixed;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  background: rgba(0, 0, 0, 0.5);
  display: flex;
  justify-content: center;
  align-items: center;

  z-index: 1000;
}

.camera-display-cluster {
  position: fixed;
  left: 50%;
  top: 50%;
  transform: translate(-50%, -50%);

  display: flex;
  align-items: center;
  justify-content: center;

  width: calc(min(94vw, 40rem)) !important;
  border-radius: var(--border-radius);

  background-color: var(--primary-light-color);

  z-index: 500;

  button {
    position: absolute;

    border: none;
    z-index: 20;

    cursor: pointer;

    transition: all 0.1s ease-in-out;
  }

  .close-button {
    top: 2rem;
    right: 1.5rem;

    font-size: 2rem;

    background-color: transparent;
    color: var(--prime-color);

    z-index: 504;

    @media (hover: hover) {
      &:hover {
        color: var(--primary-dark-color);
      }
    }
  }

  .stream-display {
    width: auto;
    height: auto;
    max-width: 94vw;
    max-height: 94vh;
    border-radius: var(--border-radius);

    z-index: 502;
  }

  .snapshot-button {
    width: 4rem;
    height: 4rem;
    bottom: 2rem;
    left: 50%;
    transform: translateX(-50%);

    padding: 0;
    border-radius: 50%;

    font-size: 2rem;
    line-height: 0;

    background-color: var(--primary-color);
    color: var(--light-color);

    z-index: 504;

    @media (hover: hover) {
      &:hover {
        background-color: var(--primary-dark-color);
      }
    }
  }

  .photo-display {
    width: auto;
    height: auto;
    max-width: 94vw;
    max-height: 94vh;
    border-radius: var(--border-radius);

    z-index: 506;
  }

  .send-button {
    display: flex;
    align-items: center;
    justify-content: center;

    width: 6rem;
    height: 3rem;
    bottom: 2rem;
    left: 50%;
    transform: translateX(-50%);

    border-radius: var(--border-radius);

    font-size: 2rem;

    background-color: var(--primary-color);
    color: var(--light-color);

    z-index: 508;

    &.mdi-check-bold {
      background-color: var(--success-color);
    }

    @media (hover: hover) {
      &:hover {
        background-color: var(--primary-dark-color);
      }

      &.mdi-check-bold:hover {
        background-color: var(--success-color);
      }
    }
  }
}
</style>
