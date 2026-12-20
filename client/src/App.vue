<script setup lang="ts">
import HeaderModal from '@/components/HeaderModal.vue'
import OperationId from '@/components/OperationId.vue'
import UploadModal from '@/components/UploadModal.vue'
import TransferList from '@/components/TransferList.vue'
import FooterModal from '@/components/FooterModal.vue'
import { useConnectStore } from '@/stores/connect'
import { useTransferStore } from '@/stores/transfer'

const conn = useConnectStore()
const store = useTransferStore()
</script>

<template>
  <HeaderModal />
  <main id="app-content" :class="{ connected: conn.isConnectSuccess }">
    <div class="controls">
      <OperationId />
      <UploadModal v-show="conn.isConnectSuccess" />
    </div>
    <TransferList v-if="conn.isConnectSuccess || store.transferItems.length" />
  </main>
  <FooterModal />
</template>

<style scoped>
main {
  width: min(54rem, var(--page-width));
  margin: 3rem 0;
}
main:not(.connected) .transfer-list {
  margin-top: 1.5rem;
  background: var(--surface);
  padding: var(--pane-space);
  border-radius: var(--border-radius);
}
.connected {
  display: grid;
  grid-template-columns: minmax(19rem, 28%) minmax(0, 1fr);
  width: var(--page-width);
  background: var(--surface);
  overflow: clip;
  border-radius: 1.125rem;
  box-shadow: var(--shadow-window);
}
.controls {
  min-width: 0;
}
.connected .controls {
  padding: var(--pane-space);
  background: var(--panel) url('@/assets/connected.svg') right top / 7.5rem auto
    no-repeat;
  display: grid;
  gap: 1.75rem;
  align-content: start;
}
@media (min-width: 1100px) and (max-width: 1260px) {
  .connected .controls {
    background-size: 6rem auto;
  }
}
@media (min-width: 721px) and (max-width: 1099px) {
  .connected {
    grid-template-columns: minmax(0, 1fr);
  }
  .connected .controls {
    background-image: none;
    grid-template-columns: minmax(0, 0.85fr) minmax(0, 1.15fr);
    align-items: center;
    gap: 2rem;
  }
}
@media (max-width: 720px) {
  .connected {
    display: block;
    width: 100%;
    padding-inline: var(--gutter);
    flex: 1;
    border-radius: 0;
    box-shadow: none;
    margin: 0;
  }
  .connected .controls {
    padding: 1.25rem var(--gutter);
    margin-inline: calc(-1 * var(--gutter));
    gap: 1rem;
    background: var(--panel);
  }
  main {
    margin: 1.5rem 0;
  }
}
</style>
