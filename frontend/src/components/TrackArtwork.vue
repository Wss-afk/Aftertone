<script setup lang="ts">
import { ref, watch } from 'vue'
const props = defineProps<{ url?: string | null; trackId?: number }>()
const failed = ref(false)
watch(() => props.url, () => { failed.value = false })
</script>

<template>
  <span class="artwork" aria-hidden="true">
    <img v-if="url && !failed" :src="url" alt="" loading="lazy" decoding="async" @error="failed = true" />
    <span v-else-if="trackId != null" class="cover-illustration" :data-scene="(trackId - 1) % 4"></span>
    <span v-else class="artwork-placeholder">♪</span>
  </span>
</template>

<style scoped>
.artwork .cover-illustration {
  position: absolute;
  inset: 0;
  margin: 0;
  background: url('../assets/covers.webp') 0 0 / 201% 201%;
}
.cover-illustration[data-scene="1"] { background-position: 100% 0; }
.cover-illustration[data-scene="2"] { background-position: 0 100%; }
.cover-illustration[data-scene="3"] { background-position: 100% 100%; }
</style>
