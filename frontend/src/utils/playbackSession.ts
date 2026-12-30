import type { Track } from '../api/tracks'
import type { QueueState } from '../composables/usePlaybackQueue'

export const SESSION_KEY = 'aftertone.queue.v1'
export const PREFERENCES_KEY = 'aftertone.player.v1'
export const sortOptions = { latest: '最近添加', oldest: '最早添加', title: '歌名', artist: '歌手', album: '专辑' } as const
export type SortKey = keyof typeof sortOptions
export type LibraryView = 'library' | 'favorites' | 'recent' | number

export function readLocal(key: string): unknown {
  try { return JSON.parse(localStorage.getItem(key) ?? 'null') }
  catch { return null }
}
export function saveLocal(key: string, value: unknown) {
  try {
    if (value === undefined) localStorage.removeItem(key)
    else localStorage.setItem(key, JSON.stringify(value))
  } catch { /* Storage restrictions should never interrupt playback. */ }
}

function validSort(value: unknown): value is SortKey {
  return typeof value === 'string' && Object.hasOwn(sortOptions, value)
}
function level(value: unknown) {
  return typeof value === 'number' && value >= 0 && value <= 1 ? value : 1
}
export function readPlayerPreferences() {
  const values = readLocal(PREFERENCES_KEY) as Record<string, unknown> | null
  return {
    volume: level(values?.volume),
    audibleVolume: level(values?.audibleVolume) || 1,
    muted: values?.muted === true,
    sort: validSort(values?.sort) ? values.sort : 'latest' as const,
  }
}

export interface Session {
  track: number
  createdAt: string
  scope: LibraryView
  sort: SortKey
  recent?: number[]
  playlistPosition?: number
  queue: QueueState
}

function validId(id: unknown): id is number {
  return typeof id === 'number' && Number.isSafeInteger(id) && id > 0
}
function ids(value: unknown): value is number[] {
  return Array.isArray(value) && value.every(validId)
}
export function readSession(current: Track): Session | undefined {
  const value = readLocal(SESSION_KEY) as Session | null
  if (!value || value.track !== current.id || value.createdAt !== current.createdAt
    || !validSort(value.sort)
    || !(value.scope === 'library' || value.scope === 'favorites' || value.scope === 'recent' || validId(value.scope))
    || (value.scope === 'recent' && !ids(value.recent))
    || (value.playlistPosition !== undefined && !Number.isSafeInteger(value.playlistPosition))) return
  const queue = value.queue
  if (!queue || !validId(queue.source) || !ids(queue.pending) || !ids(queue.excluded)
    || (queue.order !== undefined && !ids(queue.order)) || typeof queue.manual !== 'boolean'
    || !Array.isArray(queue.history) || !Number.isSafeInteger(queue.cursor)
    || !queue.history.every(item => item && validId(item.id) && validId(item.source) && typeof item.queued === 'boolean')) return
  return value
}
