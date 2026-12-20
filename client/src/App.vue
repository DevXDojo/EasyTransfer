<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import HeaderModal from '@/components/HeaderModal.vue'
import OperationId from '@/components/OperationId.vue'
import UploadFile from '@/components/UploadFile.vue'
import UploadText from '@/components/UploadText.vue'
import TransferItem from '@/components/TransferItem.vue'
import FooterModal from '@/components/FooterModal.vue'
import { useTransferStore } from '@/stores/transfer'
import SvgIcon from '@jamescoyle/vue-icon'
import {
  mdiArrowTopRight,
  mdiArrowBottomLeft,
  mdiTrayArrowDown,
  mdiTrayArrowUp,
} from '@mdi/js'
const { t } = useI18n()
const store = useTransferStore()
const lists = [
  {
    outgoing: true,
    title: 'upload.title',
    empty: 'upload.nothingToUpload',
    items: store.uploadFileItems,
    icon: mdiArrowTopRight,
    placeholder: mdiTrayArrowUp,
  },
  {
    outgoing: false,
    title: 'download.title',
    empty: 'download.nothingToDownload',
    items: store.downloadFileItems,
    icon: mdiArrowBottomLeft,
    placeholder: mdiTrayArrowDown,
  },
]
</script>
<template>
  <HeaderModal />
  <main>
    <OperationId />
    <div class="split">
      <UploadFile />
      <UploadText />
    </div>
    <div class="section-title">
      <h2>{{ t('transfer.activity') }}</h2>
      <button
        v-if="store.uploadFileItems.length || store.downloadFileItems.length"
        class="link"
        @click="store.clear"
      >
        {{ t('transfer.clear') }}
      </button>
    </div>
    <div class="split">
      <section
        v-for="list in lists"
        :key="list.title"
        class="panel history"
        :class="list.outgoing ? 'sent' : 'received'"
      >
        <h3>
          <SvgIcon type="mdi" :path="list.icon" size="1.25rem" />{{
            t(list.title)
          }}<small>{{ list.items.length }}</small>
        </h3>
        <div v-if="!list.items.length" class="empty">
          <SvgIcon type="mdi" :path="list.placeholder" size="2rem" />{{
            t(list.empty)
          }}
        </div>
        <TransferItem
          v-for="item in list.items"
          :key="item.id"
          :item="item"
          :outgoing="list.outgoing"
        />
      </section>
    </div>
  </main>
  <FooterModal />
</template>
<style scoped>
main {
  width: min(100% - 3rem, 68rem);
  margin: 2.2rem auto;
  flex: 1;
}
.split {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 1.25rem;
}
.section-title {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin: 2rem 0 1rem;
}
h2 {
  font-size: 1.2rem;
  letter-spacing: -0.02em;
  margin: 0;
}
small {
  font-size: 0.78rem;
  padding: 0.15rem 0.5rem;
  border-radius: 1rem;
  color: var(--muted);
  background: var(--wash);
}
.history {
  display: flex;
  flex-direction: column;
  gap: 0.8rem;
  align-self: start;
}
.history h3 {
  margin: 0;
}
.sent h3 svg {
  color: var(--brand);
}
.received h3 svg {
  color: var(--success-color);
}
.empty {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.65rem;
  min-height: 5rem;
  color: var(--muted);
  font-size: 0.92rem;
}
@media (max-width: 720px) {
  .split {
    grid-template-columns: 1fr;
    gap: 1rem;
  }
  main {
    width: calc(100% - 2rem);
    margin: 1rem auto;
  }
}
</style>
