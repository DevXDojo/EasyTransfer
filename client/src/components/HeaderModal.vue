<script setup lang="ts">
import { ref } from 'vue'
import SettingsModal from '@/components/SettingsModal.vue'
import SvgIcon from '@jamescoyle/vue-icon'
import { mdiCogOutline, mdiGithub } from '@mdi/js'
import { useI18n } from 'vue-i18n'

const { t } = useI18n()
const showSettings = ref(false)
</script>

<template>
  <header>
    <div class="header-cluster">
      <h1>{{ t('header.title') }}</h1>
      <button :aria-label="t('header.settings')" @click="showSettings = true">
        <SvgIcon type="mdi" :path="mdiCogOutline" size="1.3rem" />
        <span>{{ t('header.settings') }}</span>
      </button>
      <a
        href="https://github.com/DevXDojo/EasyTransfer"
        :aria-label="t('footer.github')"
      >
        <SvgIcon type="mdi" :path="mdiGithub" size="1.25rem" />
        <span>{{ t('footer.github') }}</span>
      </a>
    </div>
  </header>
  <SettingsModal v-if="showSettings" @close="showSettings = false" />
</template>

<style scoped>
header {
  width: 100%;
  color: white;
  background: var(--masthead);
}
.header-cluster {
  display: flex;
  align-items: center;
  gap: 1.5rem;
  height: 4.25rem;
  width: var(--page-width);
  margin: auto;
}
h1 {
  height: 2.5rem;
  aspect-ratio: 912 / 332;
  font-size: 0;
  margin: 0 auto 0 0;
  background: currentColor;
  mask: url('/favicon.png') center / contain no-repeat;
}
button,
a {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 2.75rem;
  gap: 0.5rem;
  font-size: 0.9375rem;
  font-weight: 500;
  text-decoration: none;
  color: inherit;
}
button:hover,
a:hover {
  text-decoration: underline;
}
:focus-visible {
  outline-color: white;
}
@media (max-width: 720px) {
  .header-cluster {
    height: 3.5rem;
    gap: 0;
  }
  h1 {
    height: 2rem;
  }
  button,
  a {
    min-width: 2.75rem;
  }
  button span,
  a span {
    display: none;
  }
}
</style>
