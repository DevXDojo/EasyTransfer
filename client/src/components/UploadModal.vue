<script setup lang="ts">
import UploadText from '@/components/UploadText.vue'
import UploadFile from '@/components/UploadFile.vue'
</script>

<template>
  <section id="upload">
    <UploadFile />
    <UploadText />
  </section>
</template>

<style scoped>
#upload {
  display: grid;
  gap: 0.875rem;
  min-width: 0;
}
@media (max-width: 720px) {
  #upload {
    gap: 0.5rem;
  }
}
</style>
