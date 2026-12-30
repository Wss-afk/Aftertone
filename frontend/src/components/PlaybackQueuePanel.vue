<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { PhBooks, PhCaretDown, PhCaretUp, PhDotsSixVertical, PhWaveform, PhX } from '@phosphor-icons/vue'
import { useI18n, message, type MessageValue } from '../i18n'
import type { Track } from '../api/tracks'
import type { PlaybackMode } from '../composables/usePlaybackQueue'
import { formatDuration } from '../utils/duration'
import { lockPageScroll } from '../utils/pageScrollLock'
import TrackArtwork from './TrackArtwork.vue'

const { t, text } = useI18n()
const props = defineProps<{
  open: boolean
  current?: Track
  playing: boolean
  queued: Track[]
  upcoming: Track[]
  sourceTitle: string
  mode: PlaybackMode
  overlay: boolean
}>()
const emit = defineEmits<{
  close: []
  dismiss: []
  move: [id: number, direction: -1 | 1, queued: boolean]
  reorder: [id: number, index: number, queued: boolean]
  remove: [id: number, queued: boolean]
  play: [id: number, queued: boolean]
  clear: []
}>()
const dialog = ref<HTMLDialogElement>()
const groups = computed(() => [
  { title: t('手动下一首'), tracks: props.queued, queued: true },
  { title: t('接下来'), tracks: props.upcoming, queued: false },
])
const status = ref<MessageValue>('')
const dragging = ref<{ id: number; queued: boolean; target: number }>()
const closeButton = ref<HTMLButtonElement>()

function clickAway(event: MouseEvent) {
  const target = event.target
  if (!(target instanceof Element) || !dialog.value || event.composedPath().includes(dialog.value)) return
  if (target.closest('.player-bar, .settings-toggle, dialog, [role="dialog"]')) return
  emit('dismiss')
}
watch([() => props.open, () => props.overlay], ([open, overlay], [wasOpen], onCleanup) => {
  status.value = ''
  dragging.value = undefined
  if (!open) return
  if (!wasOpen && dialog.value) dialog.value.scrollTop = 0
  if (!wasOpen || (overlay && !dialog.value?.contains(document.activeElement))) {
    closeButton.value?.focus({ preventScroll: true })
  }
  if (overlay) onCleanup(lockPageScroll())
  else {
    document.addEventListener('click', clickAway)
    onCleanup(() => document.removeEventListener('click', clickAway))
  }
}, { flush: 'post' })

function focusRow(id: number, queued: boolean) {
  const row = `[data-queue-row="${queued ? 'manual' : 'source'}-${id}"]`
  void nextTick(() => dialog.value?.querySelector<HTMLElement>(row)?.focus())
}
function move(track: Track, direction: -1 | 1, queued: boolean) {
  emit('move', track.id, direction, queued)
  status.value = message(direction < 0 ? '已上移「{title}」。' : '已下移「{title}」。', { title: track.title })
  focusRow(track.id, queued)
}
function startDrag(event: DragEvent, id: number, queued: boolean) {
  if (!event.dataTransfer) return
  event.dataTransfer.effectAllowed = 'move'
  event.dataTransfer.setData('text/plain', String(id))
  dragging.value = { id, queued, target: id }
}
function hover(event: DragEvent, id: number, queued: boolean) {
  if (!dragging.value || dragging.value.queued !== queued) return
  event.preventDefault()
  dragging.value.target = id
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'move'
}
function drop(index: number, queued: boolean) {
  const drag = dragging.value
  dragging.value = undefined
  if (!drag || drag.queued !== queued) return
  const track = (queued ? props.queued : props.upcoming).find(item => item.id === drag.id)
  if (!track) return
  emit('reorder', track.id, index, queued)
  status.value = message('已调整「{title}」的位置。', { title: track.title })
  focusRow(track.id, queued)
}
function remove(track: Track, queued: boolean, index: number) {
  const tracks = queued ? props.queued : props.upcoming
  const next = tracks[index + 1] ?? tracks[index - 1]
  emit('remove', track.id, queued)
  status.value = message('已从队列移出「{title}」。', { title: track.title })
  if (next) focusRow(next.id, queued)
  else closeButton.value?.focus({ preventScroll: true })
}
</script>

<template>
  <dialog id="playback-queue" ref="dialog" :open="open" class="settings-panel queue-panel"
    :aria-modal="overlay || undefined" aria-labelledby="queue-title" @cancel.prevent="emit('close')">
    <template v-if="open">
      <header>
        <h2 id="queue-title">{{ t('播放队列') }}</h2>
        <button ref="closeButton" type="button" class="queue-close settings-close" :aria-label="t('关闭播放队列')" @click="emit('close')">
          <PhX aria-hidden="true" />
        </button>
      </header>
      <p v-if="!current" class="queue-note">{{ t('从曲库选择一首歌，开始安排接下来的音乐。') }}</p>
      <template v-else>
        <section class="queue-current" :aria-label="t('当前歌曲')">
          <h3>{{ t('正在播放') }}</h3>
          <div class="queue-current-track">
            <TrackArtwork :url="current.coverUrl" :track-id="current.id" class="queue-art" />
            <div class="queue-track-copy">
              <strong :title="current.title">{{ current.title }}</strong>
              <span>{{ current.artist || t('未知歌手') }}</span>
            </div>
            <PhWaveform v-if="playing" weight="bold" aria-hidden="true" />
          </div>
        </section>
        <template v-for="group in groups" :key="String(group.queued)">
          <section v-if="!group.queued || group.tracks.length" :class="group.queued ? 'queue-manual' : 'queue-source'">
            <div class="group-title">
              <h3>{{ group.title }}</h3>
              <button v-if="group.queued" class="clear-queued" type="button"
                @click="emit('clear'); status = message('已清空手动队列。'); closeButton?.focus()">{{ t('清空手动队列') }}</button>
              <span v-else>{{ t('{count} 首', { count: group.tracks.length }) }}</span>
            </div>
            <p v-if="!group.tracks.length" class="queue-note">{{ t('已到当前列表末尾。') }}</p>
            <ol v-else :aria-label="group.title">
              <li v-for="(track, index) in group.tracks" :key="track.id"
                :data-queue-row="`${group.queued ? 'manual' : 'source'}-${track.id}`" tabindex="-1"
                :class="{ 'drag-target': dragging?.queued === group.queued && dragging.target === track.id }"
                @dragover="hover($event, track.id, group.queued)" @drop.prevent="drop(index, group.queued)"
                @keydown.up.prevent="index > 0 && move(track, -1, group.queued)"
                @keydown.down.prevent="index + 1 < group.tracks.length && move(track, 1, group.queued)">
                <span class="grip" draggable="true" :title="t('拖动排序，或按上下方向键调整顺序')"
                  @dragstart="startDrag($event, track.id, group.queued)" @dragend="dragging = undefined">
                  <PhDotsSixVertical weight="bold" aria-hidden="true" />
                </span>
                <button class="queue-play" type="button" :aria-label="t('播放队列中的「{title}」', { title: track.title })"
                  @click="emit('play', track.id, group.queued)">
                  <TrackArtwork :url="track.coverUrl" :track-id="track.id" class="queue-art" />
                  <span class="queue-track-copy">
                    <strong :title="track.title">{{ track.title }}</strong>
                    <span>{{ track.artist || t('未知歌手') }}</span>
                  </span>
                </button>
                <span class="queue-duration">{{ formatDuration(track.durationSeconds) }}</span>
                <div class="queue-move">
                  <button type="button" :disabled="index === 0" :aria-label="t('上移 {title}', { title: track.title })"
                    @click="move(track, -1, group.queued)"><PhCaretUp aria-hidden="true" /></button>
                  <button type="button" :disabled="index === group.tracks.length - 1" :aria-label="t('下移 {title}', { title: track.title })"
                    @click="move(track, 1, group.queued)"><PhCaretDown aria-hidden="true" /></button>
                </div>
                <button class="queue-remove" type="button" :aria-label="t('移出队列 {title}', { title: track.title })"
                  :title="t('移出队列')" @click="remove(track, group.queued, index)"><PhX aria-hidden="true" /></button>
              </li>
            </ol>
          </section>
        </template>
        <p class="queue-origin"><PhBooks aria-hidden="true" />{{ t('来自{source}', { source: sourceTitle }) }}</p>
        <p v-if="mode === 'repeat-one'" class="queue-note">{{ t('单曲循环时，手动下一首播完后循环当前歌曲。下方原列表可用「下一首」手动切换。') }}</p>
        <p v-else-if="mode === 'shuffle'" class="queue-note">{{ t('随机顺序已排好，播完这一轮会生成新顺序。') }}</p>
        <p v-else-if="mode === 'repeat-all'" class="queue-note">{{ t('播完后从列表第一首继续。') }}</p>
      </template>
      <p class="visually-hidden" role="status">{{ text(status) }}</p>
    </template>
  </dialog>
</template>

<style scoped>
.queue-panel {
  margin: 0; height: auto; max-width: 100%; max-height: 100dvh;
  background: color-mix(in srgb, var(--surface) 44%, var(--page-bg));
  border-block: 0; border-right: 0; color: var(--text);
}
.queue-panel[open] { display: block; }
.queue-panel header h2 { font-size: 1.7em; line-height: 1.3; }
.queue-panel h3 { margin: 0; font-size: 1.08em; font-weight: 600; }
.queue-current, .queue-manual, .queue-source { border-bottom: 1px solid var(--active-line); }
.queue-current { padding-bottom: .95em; }
.queue-current-track, .group-title, li, .queue-play, .queue-origin { display: flex; align-items: center; }
.queue-current-track { gap: .98em; margin-top: .8em; }
.queue-current-track strong, .queue-current-track svg, .clear-queued { color: var(--accent); }
.queue-current-track svg { margin-left: auto; width: 1.65em; height: 1.65em; flex: none; }
.queue-art { width: 2.75em; aspect-ratio: 1; flex: none; border-radius: .36em; }
.queue-current-track .queue-art { width: 3.94em; }
.queue-track-copy { display: grid; min-width: 0; gap: .2em; text-align: left; }
.queue-track-copy > * { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.queue-track-copy strong { font-size: 1.04em; font-weight: 600; }
.queue-track-copy span { color: var(--text-secondary); font-size: .9em; }
.group-title { justify-content: space-between; gap: 8px; padding: 1.1em 0 .96em; }
.group-title span { font-size: .9em; color: var(--muted); }
.clear-queued, .queue-note { font-size: .78em; line-height: 1.65; }
.queue-note { margin: .72em 0; color: var(--muted); }
ol { padding: 0; list-style: none; margin: 0 0 .68em; }
li { gap: .52em; border-radius: 8px; min-height: 3.44em; margin-inline: -.3em; padding-inline: .3em; }
li:is(:hover, :focus-within) { background: var(--hover-bg); }
li.drag-target { background: var(--active-bg); box-shadow: inset 0 0 0 1px var(--accent); }
.grip { display: grid; place-items: center; color: var(--muted); cursor: grab; padding-block: .72em; }
.grip svg { width: 1.25em; height: 1.25em; pointer-events: none; }
.queue-play { min-width: 0; flex: 1; gap: .82em; padding: 0; }
.queue-play:hover strong, .queue-remove:hover, .queue-move button:hover { color: var(--accent); }
.queue-duration { font-size: .86em; font-variant-numeric: tabular-nums; min-width: 3em; text-align: center; }
.queue-remove, .queue-move button { display: grid; place-items: center; width: 1.4em; height: 2em; padding: 0; }
.queue-remove svg, .queue-move svg { width: 1em; height: 1em; }
.queue-move { display: flex; position: absolute; clip-path: inset(50%); pointer-events: none; }
li:is(:hover, :focus-within) .queue-move { position: static; clip-path: none; pointer-events: auto; }
li:is(:hover, :focus-within) .queue-duration { display: none; }
.queue-origin { padding: 1.02em .2em 0; gap: 1.17em; font-size: .9em; color: var(--muted); overflow-wrap: anywhere; }
.queue-origin svg { width: 1.32em; height: 1.32em; flex: none; }
@media (min-width: 1440px) {
  .grip { margin-right: .55em; }
  .grip svg { transform: scale(1.15); }
  .queue-play { gap: 1.06em; }
  .queue-remove { margin-right: -.34em; margin-left: .14em; }
}
@media (hover: none) {
  .grip { display: none; }
  .queue-move { position: static; clip-path: none; pointer-events: auto; }
  .queue-duration { display: none; }
  .queue-move button, .queue-remove { min-width: 32px; min-height: 38px; }
}
</style>
