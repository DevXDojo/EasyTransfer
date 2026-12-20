<script setup lang="ts">
import { ref, reactive, onMounted, onBeforeUnmount, watch, nextTick } from 'vue'
import { useSettingStore } from '@/stores/setting'
import { supportedLanguages } from '@/const'
import { applyTheme } from '@/utils/themeManager'
import { useI18n } from 'vue-i18n'
import SvgIcon from '@jamescoyle/vue-icon'
import {
  mdiClose,
  mdiArrowLeft,
  mdiChevronRight,
  mdiChevronDown,
  mdiImageOutline,
  mdiVolumeHigh,
  mdiLinkVariant,
  mdiTrayArrowDown,
  mdiWeb,
  mdiAccessPointNetwork,
} from '@mdi/js'
import ThemePicker from './ThemePicker.vue'
import NetworkSettings from './NetworkSettings.vue'

const { t } = useI18n()
const store = useSettingStore()
const emit = defineEmits<{ close: [] }>()
const dialog = ref<HTMLDialogElement>()
const back = ref<HTMLButtonElement>()
const networkButton = ref<HTMLButtonElement>()
const viewport = ref<HTMLElement>()
const network = ref(false)
const invalid = ref(false)
const draft = reactive({
  theme: store.theme,
  language: store.language,
  autoDisplayImage: store.autoDisplayImage,
  directlyOpenLink: store.directlyOpenLink,
  autoDownload: store.autoDownload,
  soundNotification: store.soundNotification,
  maxConnectionNumber: store.maxConnectionNumber,
  iceServers: store.iceServers.map(server => ({ ...server })),
})
const preferences = [
  { key: 'autoDisplayImage', id: 'enable-img-display', icon: mdiImageOutline },
  { key: 'directlyOpenLink', id: 'enable-open-link', icon: mdiLinkVariant },
  { key: 'autoDownload', id: 'auto-download', icon: mdiTrayArrowDown },
  { key: 'soundNotification', id: 'sound-notification', icon: mdiVolumeHigh },
] as const

function previewTheme(theme: string) {
  applyTheme(theme === 'dark' || theme === 'light' ? theme : 'auto')
}
watch(() => draft.theme, previewTheme)
onMounted(() => dialog.value?.showModal())
onBeforeUnmount(() => previewTheme(store.theme))

async function showNetwork(on: boolean) {
  network.value = on
  await nextTick()
  viewport.value?.scrollTo(0, 0)
  const button = on ? back : networkButton
  button.value?.focus({ preventScroll: true })
}

function save() {
  if (invalid.value) return
  const { iceServers, ...otherSettings } = draft
  store.$patch(otherSettings)
  // Only change ICE configuration when the edited list actually differs.
  if (JSON.stringify(iceServers) !== JSON.stringify(store.iceServers)) {
    store.iceServers = iceServers.map(server => ({ ...server }))
  }
  dialog.value?.close()
}
</script>
<template>
  <dialog
    ref="dialog"
    aria-labelledby="settings-title"
    @click.self="dialog?.close()"
    @close="emit('close')"
  >
    <div class="sheet">
      <div class="top">
        <button
          v-if="network"
          ref="back"
          class="icon back"
          :aria-label="t('settings.back')"
          @click="showNetwork(false)"
        >
          <SvgIcon type="mdi" :path="mdiArrowLeft" size="1.375rem" />
        </button>
        <h2 id="settings-title">
          {{ t(network ? 'settings.network' : 'settings.title') }}
        </h2>
        <button
          class="icon close"
          :aria-label="t('transfer.close')"
          @click="dialog?.close()"
        >
          <SvgIcon type="mdi" :path="mdiClose" size="1.375rem" />
        </button>
      </div>
      <div ref="viewport" class="viewport">
        <div v-show="!network">
          <ThemePicker v-model="draft.theme" />
          <div class="row language">
            <label for="language"
              ><SvgIcon type="mdi" :path="mdiWeb" size="1.25rem" />{{
                t('settings.language')
              }}</label
            >
            <div class="select-wrap">
              <select id="language" v-model="draft.language">
                <option
                  v-for="lang in supportedLanguages"
                  :key="lang.code"
                  :value="lang.code"
                >
                  {{ lang.name }}
                </option>
              </select>
              <SvgIcon type="mdi" :path="mdiChevronDown" size="1.125rem" />
            </div>
          </div>
          <h3>{{ t('settings.preferences') }}</h3>
          <label
            class="row option"
            v-for="{ key, id, icon } in preferences"
            :key="key"
          >
            <SvgIcon type="mdi" :path="icon" size="1.25rem" />
            <span>{{ t('settings.' + key) }}</span>
            <input
              type="checkbox"
              role="switch"
              :id="id"
              v-model="draft[key]"
            />
          </label>
          <button
            class="row network"
            ref="networkButton"
            @click="showNetwork(true)"
          >
            <SvgIcon type="mdi" :path="mdiAccessPointNetwork" size="1.25rem" />
            <span>{{ t('settings.network') }}</span>
            <SvgIcon type="mdi" :path="mdiChevronRight" size="1.25rem" />
          </button>
          <div class="error" v-if="invalid" role="alert">
            {{ t('settings.invalidServer') }}
          </div>
        </div>
        <NetworkSettings
          v-show="network"
          v-model:servers="draft.iceServers"
          v-model:limit="draft.maxConnectionNumber"
          @invalid="invalid = $event"
        />
      </div>
      <div class="buttons">
        <button class="cancel-button" @click="dialog?.close()">
          {{ t('settings.cancel') }}
        </button>
        <button class="save-button" :disabled="invalid" @click="save">
          {{ t('settings.save') }}
        </button>
      </div>
    </div>
  </dialog>
</template>
<style scoped>
dialog {
  --inset: 2rem;
  color: var(--ink);
  width: min(35rem, calc(100% - 2rem));
  max-width: none;
  max-height: none;
  padding: 0;
  background: var(--surface);
  border: 0;
  border-radius: 1.25rem;
  overflow: hidden;
  box-shadow:
    0 16px 88px #03183435,
    0 2px 8px #03183410;
}
dialog::backdrop {
  background: rgb(11 27 50 / 40%);
  backdrop-filter: blur(5px);
}
.sheet {
  display: flex;
  flex-direction: column;
  max-height: calc(100dvh - 3rem);
}
.top,
.buttons,
.row,
.language label {
  display: flex;
  align-items: center;
  gap: 0.75rem;
}
.top,
.buttons {
  padding: 1.125rem var(--inset);
  flex: none;
}
.top {
  padding-block: 1.25rem 0.875rem;
}
h2 {
  font-size: 1.375rem;
  line-height: 1.3;
  overflow-wrap: anywhere;
}
.icon {
  flex: none;
  width: 2.75rem;
  height: 2.75rem;
  border-radius: var(--small-border-radius);
  color: var(--muted);
}
.icon:hover {
  color: var(--ink);
  background: var(--subtle);
}
.close {
  margin: 0 -0.75rem 0 auto;
}
.back {
  margin-left: -0.75rem;
}
.viewport {
  padding: 0.25rem var(--inset) 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-width: thin;
  scroll-padding-block: 0.75rem;
}
.row {
  font-size: 0.9375rem;
  min-height: 3.125rem;
  width: 100%;
  text-align: left;
  overflow-wrap: anywhere;
}
.row svg {
  color: var(--muted);
}
.row span {
  flex: 1;
}
.language {
  justify-content: space-between;
  padding: 1.25rem 0;
  border-bottom: 1px solid var(--line);
}
.select-wrap {
  position: relative;
  max-width: 62%;
}
select {
  cursor: pointer;
  display: block;
  appearance: none;
  background: var(--surface);
  min-height: 2.5rem;
  border-radius: var(--small-border-radius);
  border: 1px solid var(--line);
  padding: 0.375rem 2.375rem 0.375rem 0.875rem;
  width: 10rem;
  max-width: 100%;
}
select:hover {
  border-color: var(--muted);
}
.select-wrap svg {
  position: absolute;
  pointer-events: none;
  top: 50%;
  transform: translateY(-50%);
  right: 0.625rem;
}
h3 {
  font-weight: 600;
  font-size: 1rem;
  margin: 1.25rem 0 0.375rem;
}
.option {
  cursor: pointer;
}
.option:hover svg,
.network:hover,
.network:hover svg {
  color: var(--brand);
}
input[role='switch'] {
  appearance: none;
  flex: none;
  width: 2.625rem;
  height: 1.5rem;
  border: none;
  margin: 0;
  background: color-mix(in srgb, var(--muted) 40%, var(--surface));
  padding: 3px;
  cursor: pointer;
  border-radius: 1rem;
  transition: background-color 0.15s;
}
input[role='switch']::before {
  content: '';
  display: block;
  height: 100%;
  aspect-ratio: 1;
  background: white;
  border-radius: 50%;
  box-shadow: 0 1px 3px #0b25402e;
  transition: transform 0.18s;
}
input[role='switch']:checked {
  background: var(--button);
}
input[role='switch']:checked::before {
  transform: translateX(1.125rem);
}
.network {
  margin-top: 0.75rem;
  min-height: 4rem;
  border-top: 1px solid var(--line);
}
.error {
  color: var(--error-color);
  font-size: 0.875rem;
  margin-bottom: 0.75rem;
}
.buttons {
  justify-content: flex-end;
  border-top: 1px solid var(--line);
  gap: 0.625rem;
}
.buttons button {
  min-height: 2.75rem;
  min-width: 6rem;
  border-radius: var(--small-border-radius);
  font-size: 0.9375rem;
  font-weight: 600;
  padding: 0.5rem 1rem;
}
.cancel-button {
  background: var(--subtle);
}
.cancel-button:hover {
  background: var(--track);
}
.save-button {
  color: white;
  background: var(--button);
}
.save-button:hover {
  background: var(--button-hover);
}
.save-button:disabled {
  color: var(--muted);
  background: var(--track);
}
@media (max-width: 580px) {
  dialog {
    --inset: 1.25rem;
    width: 100%;
    margin: auto 0 0;
    border-radius: 1.25rem 1.25rem 0 0;
  }
  .sheet {
    max-height: calc(100dvh - max(1rem, env(safe-area-inset-top)));
  }
  .top {
    padding-block: 0.875rem 0.75rem;
  }
  .buttons {
    padding-block: 0.875rem max(0.875rem, env(safe-area-inset-bottom));
  }
  .buttons button {
    min-width: 0;
    flex: 1;
  }
  h2 {
    font-size: clamp(1rem, 5vw, 1.25rem);
  }
  select {
    width: 9rem;
    font-size: 1rem;
  }
  .language {
    padding: 1rem 0;
  }
  .row {
    min-height: 3rem;
  }
  .network {
    min-height: 3.75rem;
  }
  h3 {
    margin-top: 1rem;
  }
}
@media (prefers-reduced-motion: reduce) {
  input[role='switch'],
  input[role='switch']::before {
    transition: none;
  }
}
</style>
