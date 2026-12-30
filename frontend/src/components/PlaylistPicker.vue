<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { autoUpdate, computePosition, flip, offset, shift } from '@floating-ui/dom'
import { PhCheckSquare, PhPlus, PhPlusSquare, PhX } from '@phosphor-icons/vue'
import type { Playlist } from '../api/playlists'
import type { Track } from '../api/tracks'
import { useI18n, type MessageValue } from '../i18n'
import PlaylistCover from './PlaylistCover.vue'

const props = defineProps<{
  anchor: HTMLElement
  track: Track
  playlists: Playlist[]
  busy: boolean
  error: MessageValue
  loadError: MessageValue
  loading: boolean
}>()
const emit = defineEmits<{ close: [restoreFocus: boolean]; add: [id: number]; create: []; refresh: [] }>()
const { t, text } = useI18n()
const panel = ref<HTMLElement>()
const entries = computed(() => props.playlists.map(playlist => ({
  ...playlist, included: playlist.entries.some(entry => entry.trackId === props.track.id),
})))
let stop: (() => void) | undefined

async function align() {
  const element = panel.value
  if (!element) return
  const anchor = props.anchor
  const footer = anchor.closest('footer')
  const compact = window.innerWidth < 760
  const height = document.querySelector('footer')?.getBoundingClientRect().height ?? 0
  const padding = { top: 10, left: 10, right: 10, bottom: footer || window.innerHeight < 500 ? 10 : height + 10 }
  const { x, y, placement } = await computePosition(anchor, element, {
    strategy: 'fixed',
    placement: footer ? 'top-start' : compact ? 'top-end' : 'left-end',
    middleware: [
      offset(({ placement }) => placement === 'left-end'
        ? { mainAxis: Math.min(4.5 * window.innerWidth / 100, 76), crossAxis: Math.min(2.15 * window.innerWidth / 100, 36) } : 10),
      flip({ padding, fallbackPlacements: footer ? ['top'] : compact ? ['bottom-end'] : ['top-end', 'bottom-end'], crossAxis: false }),
      shift({ padding, crossAxis: true }),
    ],
  })
  if (panel.value !== element) return
  const rect = anchor.getBoundingClientRect()
  if (!props.busy && (!anchor.isConnected || (rect.height > 0 && (rect.bottom < 0 || rect.top >= window.innerHeight - (footer ? 0 : height))))) {
    emit('close', false)
    return
  }
  element.dataset.side = placement
  element.style.setProperty('--tip-top', (rect.top + rect.height / 2 - y) + 'px')
  Object.assign(element.style, { left: x + 'px', top: y + 'px' })
}

function dismissOutside(event: Event) {
  if (props.busy || !(event.target instanceof Node)) return
  if (!panel.value?.contains(event.target) && !props.anchor.contains(event.target)) emit('close', false)
}
function navigate(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    event.preventDefault()
    event.stopPropagation()
    if (!props.busy) emit('close', true)
    return
  }
  if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return
  const options = Array.from(panel.value!.querySelectorAll<HTMLButtonElement>('button:not(:disabled, .picker-close)'))
  if (!options.length) return
  event.preventDefault()
  const current = options.indexOf(document.activeElement as HTMLButtonElement)
  const next = event.key === 'Home' ? 0 : event.key === 'End' ? options.length - 1
    : (current + (event.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length
  options[next]?.focus()
}
onMounted(async () => {
  stop = autoUpdate(props.anchor, panel.value!, align)
  document.addEventListener('pointerdown', dismissOutside, true)
  document.addEventListener('focusin', dismissOutside)
  await nextTick()
  panel.value?.querySelector<HTMLButtonElement>('button:not(:disabled, .picker-close)')?.focus({ preventScroll: true })
})
onBeforeUnmount(() => {
  stop?.()
  document.removeEventListener('pointerdown', dismissOutside, true)
  document.removeEventListener('focusin', dismissOutside)
})
</script>

<template>
  <section id="playlist-picker" ref="panel" role="dialog" class="playlist-picker"
    :aria-label="t('将「{title}」加入歌单', { title: track.title })" :aria-busy="busy" @keydown="navigate">
    <header>
      <h3>{{ t('加入歌单') }}</h3>
      <button type="button" class="picker-close" :aria-label="t('关闭加入歌单')" :disabled="busy" @click="emit('close', true)">
        <PhX aria-hidden="true" />
      </button>
    </header>
    <p v-if="loadError" role="alert">{{ text(loadError) }} <button :disabled="loading" @click="emit('refresh')">{{ t('重试') }}</button></p>
    <div v-if="entries.length" class="picker-list">
      <button v-for="entry in entries" :key="entry.id" :disabled="busy || entry.included || loading" type="button"
        :title="entry.included ? t('已加入「{name}」', { name: entry.name }) : entry.name"
        :aria-label="entry.included ? t('已加入「{name}」', { name: entry.name }) : entry.name" @click="emit('add', entry.id)">
        <PlaylistCover :id="entry.id" /><span>{{ entry.name }}</span>
        <PhCheckSquare v-if="entry.included" aria-hidden="true" /><PhPlusSquare v-else aria-hidden="true" />
      </button>
    </div>
    <p v-if="error" role="alert">{{ text(error) }}</p>
    <button class="picker-create" :disabled="busy || loading" type="button" @click="emit('create')">
      <PhPlus aria-hidden="true" />{{ t('新建并加入') }}
    </button>
  </section>
</template>
