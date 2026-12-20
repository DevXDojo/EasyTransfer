import { ref } from 'vue'
export function useClipboard() {
  const copied = ref(false),
    failed = ref(false)
  let timer: number | undefined
  async function copy(text: string) {
    window.clearTimeout(timer)
    copied.value = failed.value = false
    try {
      await navigator.clipboard.writeText(text)
      copied.value = true
    } catch {
      failed.value = true
    }
    timer = window.setTimeout(() => {
      copied.value = failed.value = false
    }, 1600)
  }
  return { copy, copied, failed }
}
