<script setup lang="ts">
import { computed } from 'vue'
import type { Track } from '../api/tracks'
import { useI18n } from '../i18n'

const props = defineProps<{ title: string; tracks: Track[]; favorites: boolean; disabled: boolean; recent?: boolean }>()
defineEmits<{ start: [shuffle: boolean] }>()
const { t } = useI18n()
const totalDuration = computed(() => {
  let seconds = 0
  for (const track of props.tracks) {
    const duration = track.durationSeconds
    if (duration == null || !Number.isFinite(duration) || duration < 0) return ''
    seconds += duration
  }
  const total = Math.floor(seconds)
  if (!total) return ''
  const minutes = Math.floor(total / 60) % 60
  return total >= 3600
    ? t('{hours} 小时 {minutes} 分钟', { hours: Math.floor(total / 3600), minutes })
    : t('{minutes} 分 {seconds} 秒', { minutes, seconds: total % 60 })
})
</script>

<template>
  <header class="library-heading">
    <h1 id="library-title" :title="title">{{ title }}</h1>
    <div v-if="!recent" class="library-count">
      <strong>{{ tracks.length }}</strong> {{ t(favorites ? '首收藏' : '首歌曲', { count: tracks.length }) }}
      <template v-if="totalDuration"><span class="count-divider" aria-hidden="true">·</span>{{ totalDuration }}</template>
    </div>
    <div v-if="tracks.length" class="collection-buttons">
      <button type="button" class="play-all" :disabled="disabled" @click="$emit('start', false)">
        <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6 4.7a1.5 1.5 0 0 1 2.3-1.3l12 7.3a1.5 1.5 0 0 1 0 2.6l-12 7.3A1.5 1.5 0 0 1 6 19.3Z"/></svg>
        {{ t('播放全部') }}
      </button>
      <button v-if="!recent" type="button" class="shuffle-all" :disabled="disabled" @click="$emit('start', true)">
        <svg viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h2c5 0 8 12 13 12h3m-3-3 3 3-3 3M3 18h2c2 0 3.5-2 5-4m4-5c1.4-2 2.5-3 4-3h3m-3-3 3 3-3 3"/></svg>
        {{ t('随机播放') }}
      </button>
    </div>
  </header>
</template>
