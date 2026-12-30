import { computed, onBeforeUnmount, onMounted, ref, type Ref } from 'vue'
import type { Track } from '../api/tracks'
import type { I18n } from '../i18n'
import { readLocal, saveLocal } from '../utils/playbackSession'

export const RECENT_KEY = 'aftertone.recent'
type Recent = { id: number; createdAt: string; at: number }
export interface RecentGroup { day: string; label: string; tracks: Track[] }

function readHistory(): Recent[] {
  const values = readLocal(RECENT_KEY)
  if (!Array.isArray(values)) return []
  const seen = new Set<number>()
  return values.filter((entry): entry is Recent => {
    if (!entry || !Number.isSafeInteger(entry.id) || typeof entry.createdAt !== 'string'
      || !Number.isSafeInteger(entry.at) || entry.at <= 0 || entry.at > 8640000000000000 || seen.has(entry.id)) return false
    seen.add(entry.id)
    return true
  }).slice(0, 200)
}

export function useRecentTracks(tracksById: Ref<Map<number, Track>>, { t, locale }: I18n) {
  const records = ref(readHistory())
  const today = ref(new Date())
  let timer: number | undefined
  function updateDay() {
    window.clearTimeout(timer)
    today.value = new Date()
    const midnight = new Date(today.value)
    midnight.setHours(24, 0, 0, 0)
    timer = window.setTimeout(updateDay, midnight.getTime() - today.value.getTime() + 50)
  }
  onMounted(() => {
    updateDay()
    window.addEventListener('focus', updateDay)
  })
  onBeforeUnmount(() => {
    window.clearTimeout(timer)
    window.removeEventListener('focus', updateDay)
  })
  function commit(value: Recent[]) {
    records.value = value
    saveLocal(RECENT_KEY, value)
  }
  function heard(track: Track) {
    if (new Date().toDateString() !== today.value.toDateString()) updateDay()
    const item = { id: track.id, createdAt: track.createdAt, at: Date.now() }
    commit([item, ...records.value.filter(entry => entry.id !== track.id).slice(0, 199)])
  }
  function forget(id: number) {
    if (records.value.some(entry => entry.id === id)) commit(records.value.filter(entry => entry.id !== id))
  }
  const recent = computed(() => records.value.flatMap(entry => {
    const track = tracksById.value.get(entry.id)
    return track && track.createdAt === entry.createdAt ? [track] : []
  }))
  const dates = computed(() => new Map(records.value.map(entry => [entry.id, new Date(entry.at)])))
  const times = computed(() => {
    const clock = new Intl.DateTimeFormat(locale.value, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    return new Map([...dates.value].map(([id, date]) => [id, clock.format(date)]))
  })
  function groupByDay(tracks: Track[]) {
    const groups: RecentGroup[] = []
    const yesterday = new Date(today.value)
    yesterday.setDate(yesterday.getDate() - 1)
    const format = new Intl.DateTimeFormat(locale.value, { year: 'numeric', month: 'short', day: 'numeric' })
    for (const track of tracks) {
      const date = dates.value.get(track.id)
      if (!date) continue
      const day = date.toDateString()
      if (groups.at(-1)?.day !== day) {
        const label = day === today.value.toDateString() ? t('今天')
          : day === yesterday.toDateString() ? t('昨天') : format.format(date)
        groups.push({ day, label, tracks: [] })
      }
      groups.at(-1)!.tracks.push(track)
    }
    return groups
  }
  return { recent, times, groupByDay, heard, forget, clear: () => commit([]) }
}
