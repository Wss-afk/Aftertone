<script setup lang="ts">
import { PhListPlus } from '@phosphor-icons/vue'
import { useI18n } from '../i18n'
import type { Track } from '../api/tracks'
import TrackActions from './TrackActions.vue'
import TrackArtwork from './TrackArtwork.vue'
import { formatDuration } from '../utils/duration'
import FavoriteButton from './FavoriteButton.vue'

const { t } = useI18n()
defineProps<{ tracks: Track[]; currentId?: number; playing: boolean; deleting?: boolean; favoriting?: Set<number>; label?: string; inPlaylist?: boolean; pickerId?: number; playlistsLoading?: boolean; times?: Map<number, string> }>()
defineEmits<{ select: [track: Track]; delete: [track: Track]; rename: [track: Track]; favorite: [track: Track]; removeFromPlaylist: [track: Track]; playNext: [track: Track]; add: [track: Track, anchor: HTMLElement] }>()
</script>

<template>
  <div class="track-table">
    <ol class="track-list" :aria-label="label ?? t('最近上传的歌曲')">
      <li v-for="(track, index) in tracks" :key="track.id" :class="{ current: currentId === track.id }">
        <button class="track-button" @click="$emit('select', track)" :aria-label="t('播放 {title}', { title: track.title })" :aria-current="currentId === track.id ? 'true' : undefined">
          <span v-if="times" class="track-number track-time">{{ times.get(track.id) }}</span>
          <span v-else class="track-number" aria-hidden="true">
            <span v-if="currentId === track.id && playing" class="equalizer"><i></i><i></i><i></i><i></i></span>
            <span v-else>{{ index + 1 }}</span>
            <svg class="track-play" width="17" height="17" viewBox="0 0 24 24" fill="currentColor"><path d="M5 3v18l16-9z"/></svg>
          </span>
          <TrackArtwork class="track-art" :url="track.coverUrl" :track-id="track.id" />
          <span class="track-name"><strong>{{ track.title }}</strong><small>{{ track.artist || t('未知歌手') }}</small></span>
          <span class="track-album" :class="{ 'visually-hidden': !track.album }" :title="track.album || t('未知专辑')" :aria-label="t('专辑：{album}', { album: track.album || t('未知专辑') })">{{ track.album || t('未知专辑') }}</span>
        </button>
        <FavoriteButton :title="track.title" :favorite="track.favorite" :busy="deleting || favoriting?.has(track.id)" @toggle="$emit('favorite', track)" />
        <button type="button" class="track-add" :disabled="deleting || playlistsLoading" :title="t('加入歌单')"
          :aria-label="t('将「{title}」加入歌单', { title: track.title })" aria-haspopup="dialog" :aria-expanded="pickerId === track.id"
          :aria-controls="pickerId === track.id ? 'playlist-picker' : undefined" @click="$emit('add', track, $event.currentTarget as HTMLElement)">
          <PhListPlus aria-hidden="true" />
        </button>
        <span class="track-duration" :aria-label="t('时长：{duration}', { duration: formatDuration(track.durationSeconds) })">{{ formatDuration(track.durationSeconds) }}</span>
        <TrackActions :track="track" :busy="deleting || favoriting?.has(track.id)" :in-playlist="inPlaylist"
          @rename="$emit('rename', track)" @delete="$emit('delete', track)" @remove-from-playlist="$emit('removeFromPlaylist', track)" @play-next="$emit('playNext', track)" />
      </li>
    </ol>
  </div>
</template>
