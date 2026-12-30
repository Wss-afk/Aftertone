<script setup lang="ts">
import moon from '../assets/playlist-moon.webp'
import road from '../assets/playlist-road.webp'

defineProps<{ id: number }>()
</script>

<template>
  <img class="playlist-cover" :src="id % 2 ? moon : road" alt="" loading="lazy" />
</template>

<style scoped>
.playlist-cover { width: var(--cover-size, 44px); aspect-ratio: 1; border-radius: 15%; flex: none; object-fit: cover; }
</style>
