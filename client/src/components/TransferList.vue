<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useTransferStore } from '@/stores/transfer'
import TransferItem from '@/components/TransferItem.vue'
import SvgIcon from '@jamescoyle/vue-icon'
import { mdiTrashCanOutline, mdiTrayArrowUp, mdiTrayArrowDown } from '@mdi/js'
const { t } = useI18n()
const store = useTransferStore()
const lanes = computed(() => {
  const ordered = store.transferItems.map(({ item, outgoing }, index) => ({
    item,
    outgoing,
    index,
  }))
  return [true, false].map(outgoing => {
    const items = ordered.filter(entry => entry.outgoing === outgoing)
    return {
      outgoing,
      items,
      clear: items.some(({ item }) =>
        ['complete', 'failed', 'cancelled', 'unconfirmed'].includes(item.state),
      ),
    }
  })
})
</script>
<template>
  <section class="transfer-list" :aria-label="t('transfer.activity')">
    <div class="mobile heading">
      <h2>{{ t('transfer.activity') }}</h2>
      <button v-if="lanes.some(l => l.clear)" @click="store.clear()">
        {{ t('transfer.clear') }}
      </button>
    </div>
    <div
      class="lane"
      v-for="{ outgoing, items, clear } in lanes"
      :key="String(outgoing)"
      :class="outgoing ? 'upload' : 'download'"
    >
      <div class="heading">
        <h2>
          <SvgIcon
            type="mdi"
            :path="outgoing ? mdiTrayArrowUp : mdiTrayArrowDown"
            size="1.375rem"
            aria-hidden="true"
          />
          {{ t(outgoing ? 'transfer.outgoing' : 'transfer.incomingFiles') }}
        </h2>
        <button
          v-if="clear"
          :title="t('transfer.clear')"
          :aria-label="
            t('transfer.clear') +
            ' · ' +
            t(outgoing ? 'transfer.outgoing' : 'transfer.incomingFiles')
          "
          @click="store.clear(outgoing)"
        >
          <SvgIcon type="mdi" :path="mdiTrashCanOutline" size="1.25rem" />
        </button>
      </div>
      <p v-if="!items.length">
        {{
          t(outgoing ? 'upload.nothingToUpload' : 'download.nothingToDownload')
        }}
      </p>
      <TransferItem
        v-for="{ item, index } in items"
        :key="item.sequence"
        :item="item"
        :outgoing="outgoing"
        :style="{ order: index }"
      />
    </div>
    <p v-if="!store.transferItems.length" class="mobile">
      {{ t('transfer.empty') }}
    </p>
  </section>
</template>

<style scoped>
.transfer-list {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  align-content: start;
  min-width: 0;
  position: relative;
  padding: var(--pane-space);
  column-gap: calc(2 * var(--pane-space));
}
.transfer-list::after {
  content: '';
  position: absolute;
  inset: var(--pane-space) auto var(--pane-space) 50%;
  width: 1px;
  background: var(--line);
}
.lane {
  min-width: 0;
}
.heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  padding-bottom: 1.125rem;
  border-bottom: 1px solid var(--line);
}
.heading h2 {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  font-size: 1.1875rem;
}
.upload h2 svg {
  color: var(--brand);
}
.download h2 svg {
  color: var(--positive);
}
.heading button {
  color: var(--muted);
  font-size: 0.875rem;
  min-height: 2.75rem;
  min-width: 2.75rem;
  margin: -0.5rem -0.75rem;
}
.heading button:hover {
  color: var(--error-color);
}
.mobile {
  display: none;
}
p {
  color: var(--muted);
  margin-top: 2rem;
}
@media (max-width: 720px) {
  .transfer-list {
    display: flex;
    flex-direction: column;
    reading-flow: flex-visual;
    padding: 1.25rem 0 0.5rem;
  }
  .transfer-list::after,
  .lane .heading,
  .lane p {
    display: none;
  }
  .lane {
    display: contents;
  }
  .mobile {
    order: -1;
    display: flex;
  }
  .heading {
    padding-bottom: 0.75rem;
    border: 0;
  }
  .heading button {
    margin-right: 0;
  }
}
</style>
