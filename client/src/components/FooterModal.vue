<script setup lang="ts">
import { useI18n } from 'vue-i18n'
const { t } = useI18n()
</script>

<template>
  <footer>
    <span>{{ t('footer.copyright') }}</span>
    <nav>
      <a href="https://github.com/DevXDojo/EasyTransfer/blob/main/README.md">
        {{ t('footer.about') }}
      </a>
      <a href="https://github.com/DevXDojo/EasyTransfer/issues/new/choose">
        {{ t('footer.feedback') }}
      </a>
    </nav>
  </footer>
</template>

<style scoped>
footer,
nav {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 1.5rem;
}

footer {
  width: var(--page-width);
  padding: 1.5rem 0;
  color: var(--muted);
  font-size: 0.875rem;
}

a {
  color: inherit;
  text-decoration: none;
}

a:hover {
  color: var(--brand);
  text-decoration: underline;
}

@media (max-width: 680px) {
  footer {
    flex-direction: column-reverse;
    align-items: center;
    gap: 1rem;
    text-align: center;
    font-size: 0.8125rem;
  }

  nav {
    justify-content: center;
  }
}
</style>
