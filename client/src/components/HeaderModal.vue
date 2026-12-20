<script setup lang="ts">
import { ref } from 'vue'
import SettingsModal from '@/components/SettingsModal.vue'
import SvgIcon from '@jamescoyle/vue-icon'
import { mdiCog, mdiGithub } from '@mdi/js'
import { useI18n } from 'vue-i18n'

const { t } = useI18n()
const showSettings = ref<boolean>(false)
const toggleSettings = (): void => {
  showSettings.value = !showSettings.value
}
</script>

<template>
  <header>
    <div class="header-cluster">
      <div class="logo-cluster">
        <img src="/favicon-small.svg" alt="" />EasyTransfer
      </div>
      <div class="link-cluster">
        <button class="link-item shadow" @click="toggleSettings">
          <SvgIcon type="mdi" :path="mdiCog" size="1.5rem" /><span
            class="text"
            >{{ t('header.settings') }}</span
          >
        </button>
        <a
          href="https://github.com/DevXDojo/EasyTransfer"
          class="link-item shadow github"
        >
          <SvgIcon type="mdi" :path="mdiGithub" size="1.5rem" /><span
            class="text"
            >{{ t('header.starOnGitHub') }}</span
          >
        </a>
      </div>
    </div>
  </header>
  <SettingsModal v-if="showSettings" @close="toggleSettings" />
</template>

<style scoped>
header {
  width: 100%;
  border-bottom: 1px solid var(--line);
  background: var(--panel);
}
.header-cluster,
.logo-cluster,
.link-cluster,
.link-item {
  display: flex;
  align-items: center;
  gap: 0.65rem;
}
.header-cluster {
  max-width: 71rem;
  margin: auto;
  padding: 1.1rem 1.5rem;
  justify-content: space-between;
}
.logo-cluster {
  font-size: 1.3rem;
  font-weight: 800;
  letter-spacing: -0.04em;
}
img {
  height: 2rem;
}
.link-item {
  box-shadow: none;
  border: 0;
  background: none;
  color: var(--muted);
  text-decoration: none;
  font-weight: 600;
  font-size: 0.9rem;
  cursor: pointer;
  padding: 0.5rem;
}
.link-item:hover {
  color: var(--primary-color);
}
@media (max-width: 640px) {
  .link-item span {
    position: absolute;
    clip-path: inset(50%);
    width: 1px;
    height: 1px;
    overflow: hidden;
  }
}
</style>
