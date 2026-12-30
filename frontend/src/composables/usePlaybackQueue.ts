import { computed, ref, watch, type Ref } from 'vue'
import type { Track } from '../api/tracks'

export type PlaybackMode = 'sequential' | 'repeat-one' | 'shuffle' | 'repeat-all'
export const PLAYBACK_MODE_KEY = 'night-signal.playback-mode'

function savedMode(): PlaybackMode {
  try {
    const value = localStorage.getItem(PLAYBACK_MODE_KEY)
    if (value === 'repeat-one' || value === 'shuffle' || value === 'repeat-all') return value
  } catch { /* Playback remains available when browser storage is blocked. */ }
  return 'sequential'
}

export interface QueueState {
  source: number
  manual: boolean
  pending: number[]
  order?: number[]
  excluded: number[]
  history: { id: number; source: number; queued: boolean }[]
  cursor: number
}

interface HistoryEntry { id: number; source?: Track; queued: boolean }

function shuffle(ids: number[]) {
  for (let i = ids.length - 1; i > 0; i--) {
    const other = Math.floor(Math.random() * (i + 1))
    const value = ids[i]!
    ids[i] = ids[other]!
    ids[other] = value
  }
  return ids
}

export function usePlaybackQueue(
  tracks: Ref<Track[]>, current: Ref<Track | undefined>, source: Ref<Track | undefined>, library: Ref<Track[]>,
  detachedAnchor?: Ref<number | undefined>,
) {
  const mode = ref<PlaybackMode>(savedMode())
  const history = ref<HistoryEntry[]>([])
  const cursor = ref(-1)
  const queuedIds = ref<number[]>([])
  const sourceOrder = ref<number[]>()
  const manualActive = ref(false)
  const excludedIds = ref(new Set<number>())
  // A song just removed from a playlist/favorites keeps its position until we
  // advance, but must not be reinserted on the next repeat or shuffle cycle.
  const available = computed(() => tracks.value.filter(track => track.id !== detachedAnchor?.value && !excludedIds.value.has(track.id)))
  const currentIndex = computed(() => tracks.value.findIndex(track => track.id === source.value?.id))
  const libraryById = computed(() => new Map(library.value.map(track => [track.id, track])))
  const sourceById = computed(() => new Map(tracks.value.map(track => [track.id, track])))
  const queuedTracks = computed(() => queuedIds.value.flatMap(id => libraryById.value.get(id) ?? []))
  const hasQueuedTracks = computed(() => queuedTracks.value.length > 0)

  watch(mode, (value, previous) => {
    if (previous === 'shuffle' && value === 'repeat-all' && !hasQueuedTracks.value && !manualActive.value) {
      // A prepared random round may contain songs before the current position.
      sourceOrder.value = undefined
    } else if (sourceOrder.value !== undefined) {
      const remaining = new Set(sourceOrder.value)
      const ids = tracks.value.filter(track => remaining.has(track.id)).map(track => track.id)
      sourceOrder.value = value === 'shuffle' ? shuffle(ids) : ids
    }
    try { localStorage.setItem(PLAYBACK_MODE_KEY, value) }
    catch { /* A mode change never depends on saving preferences. */ }
  })

  function recordSelection(track: Track, queued = false, historyPosition?: number) {
    if (historyPosition !== undefined) {
      cursor.value = historyPosition
      source.value = history.value[historyPosition]?.source
    } else {
      if (!queued) source.value = track
      const previous = history.value[cursor.value]
      if (previous?.id !== track.id || previous.queued !== queued || previous.source?.id !== source.value?.id) {
        history.value = [...history.value.slice(0, cursor.value + 1), { id: track.id, source: source.value, queued }]
        if (history.value.length > 200) history.value.shift()
        cursor.value = history.value.length - 1
      }
    }
    manualActive.value = queued
  }

  function resetQueue() { queuedIds.value = []; sourceOrder.value = undefined; excludedIds.value.clear() }
  function resetHistory() { history.value = []; cursor.value = -1 }

  function historyTarget(direction: -1 | 1) {
    for (let position = cursor.value + direction; position >= 0 && position < history.value.length; position += direction) {
      const entry = history.value[position]
      if (!entry || entry.id === current.value?.id) continue
      const track = (entry.queued ? libraryById.value : sourceById.value).get(entry.id)
      if (track) return { track, entry, position }
    }
  }

  const previousHistory = computed(() => historyTarget(-1))
  const nextHistory = computed(() => historyTarget(1))
  const remaining = computed(() => {
    if (!current.value) return []
    if (sourceOrder.value !== undefined) return sourceOrder.value.flatMap(id => sourceById.value.get(id) ?? [])
    if (mode.value === 'shuffle') return available.value.filter(track => track.id !== current.value?.id)
    return currentIndex.value < 0 ? [] : tracks.value.slice(currentIndex.value + 1).filter(track => !excludedIds.value.has(track.id))
  })
  const wrapping = computed(() => mode.value === 'repeat-all' && !!current.value && !remaining.value.length)
  const sourceTracks = computed(() => wrapping.value
    ? available.value.filter(track => !queuedIds.value.includes(track.id)) : remaining.value)
  const nextTrack = computed(() => {
    if (!current.value) return
    if (hasQueuedTracks.value) return queuedTracks.value[0]
    if (mode.value === 'repeat-one') return current.value
    return sourceTracks.value[0]
  })

  function prepareUpcoming() {
    if (!current.value || !tracks.value.length || mode.value !== 'shuffle' || (sourceTracks.value.length > 0 && sourceOrder.value !== undefined)) return
    const excluded = new Set([...excludedIds.value, ...queuedIds.value, current.value?.id, detachedAnchor?.value])
    const visited = [...new Set(history.value.slice(cursor.value + 1)
      .filter(entry => !entry.queued && sourceById.value.has(entry.id) && !excluded.has(entry.id))
      .map(entry => entry.id))]
    for (const id of visited) excluded.add(id)
    const candidates = shuffle(available.value.filter(track => !excluded.has(track.id)).map(track => track.id))
    sourceOrder.value = [...visited, ...candidates]
  }

  function enqueueNext(track: Track) {
    if (!libraryById.value.has(track.id)) return
    excludedIds.value.delete(track.id)
    if (mode.value === 'shuffle') prepareUpcoming()
    sourceOrder.value = remaining.value.filter(item => item.id !== track.id).map(item => item.id)
    queuedIds.value = [track.id, ...queuedIds.value.filter(id => id !== track.id && libraryById.value.has(id))]
  }

  function reorder(id: number, destination: number, queued: boolean) {
    const ids = (queued ? queuedTracks.value : sourceTracks.value).map(track => track.id)
    const index = ids.indexOf(id)
    if (index < 0 || !Number.isInteger(destination) || destination < 0 || destination >= ids.length || index === destination) return
    ids.splice(index, 1)
    ids.splice(destination, 0, id)
    if (queued) queuedIds.value = ids
    else sourceOrder.value = ids
  }

  function moveTrack(id: number, direction: -1 | 1, queued: boolean) {
    const index = (queued ? queuedTracks.value : sourceTracks.value).findIndex(track => track.id === id)
    if (index >= 0) reorder(id, index + direction, queued)
  }

  function removeQueued(id: number) { queuedIds.value = queuedIds.value.filter(value => value !== id) }
  function removeTrack(id: number, queued: boolean) {
    if (queued) return removeQueued(id)
    excludedIds.value.add(id)
    sourceOrder.value = sourceTracks.value.filter(track => track.id !== id).map(track => track.id)
  }
  function clearManual() { queuedIds.value = [] }

  function playEntry(id: number, queued: boolean) {
    const entries = queued ? queuedTracks.value : sourceTracks.value
    const target = entries.find(item => item.id === id)
    if (!target) return
    if (queued) removeQueued(id)
    else sourceOrder.value = entries.filter(item => item.id !== id).map(item => item.id)
    recordSelection(target, queued)
    return target
  }

  function snapshot(): QueueState | undefined {
    if (!source.value) return
    return {
      source: source.value.id,
      manual: manualActive.value,
      pending: [...queuedIds.value],
      order: sourceOrder.value && [...sourceOrder.value],
      excluded: [...excludedIds.value],
      history: history.value.map(item => ({ id: item.id, source: item.source?.id ?? item.id, queued: item.queued })),
      cursor: cursor.value,
    }
  }

  function restore(state: QueueState, track: Track) {
    const lookup = libraryById.value
    const existing = (ids: number[]) => Array.from(new Set(ids.filter(id => lookup.has(id))))
    source.value = lookup.get(state.source) ?? track
    manualActive.value = state.manual
    queuedIds.value = existing(state.pending)
    excludedIds.value = new Set(existing(state.excluded))
    // Preserve an explicitly empty queue. The original source may still be loading.
    sourceOrder.value = state.order && existing(state.order).filter(id => !queuedIds.value.includes(id) && !excludedIds.value.has(id))
    history.value = state.history.map(item => ({ id: item.id, source: lookup.get(item.source), queued: item.queued }))
    cursor.value = state.cursor
    if (history.value[cursor.value]?.id !== track.id) {
      resetHistory()
      recordSelection(track, state.manual)
    }
  }

  const canPrevious = computed(() => !!current.value && (manualActive.value || mode.value === 'shuffle'
    ? !!previousHistory.value : currentIndex.value > 0 || sourceOrder.value !== undefined && !!previousHistory.value
      || mode.value === 'repeat-all' && available.value.length > 0))
  const canNext = computed(() => !!current.value && (hasQueuedTracks.value
    || sourceTracks.value.length > 0 || mode.value === 'shuffle' && available.value.some(track => track.id !== current.value?.id)))

  function step(direction: -1 | 1): Track | undefined {
    if (!current.value) return
    if (direction > 0 && hasQueuedTracks.value) {
      const track = queuedTracks.value[0]!
      removeQueued(track.id)
      recordSelection(track, true)
      return track
    }
    const visited = direction < 0 ? previousHistory.value : nextHistory.value
    const useHistory = direction < 0 ? mode.value === 'shuffle' || manualActive.value || sourceOrder.value !== undefined
      : sourceOrder.value === undefined && mode.value === 'shuffle'
    if (visited && useHistory) {
      if (direction < 0) {
        const id = current.value.id
        if (manualActive.value) queuedIds.value = [id, ...queuedIds.value.filter(value => value !== id)]
        else if (sourceOrder.value !== undefined && !queuedIds.value.includes(id)) {
          sourceOrder.value = [id, ...sourceOrder.value.filter(value => value !== id)]
        }
      }
      recordSelection(visited.track, visited.entry.queued, visited.position)
      return visited.track
    }
    let track: Track | undefined
    if (direction < 0) {
      if (mode.value === 'shuffle') return
      if (mode.value === 'repeat-all' && currentIndex.value <= 0) track = available.value.at(-1)
      else track = tracks.value[currentIndex.value - 1]
      sourceOrder.value = undefined
    } else {
      if (mode.value === 'shuffle' && !sourceTracks.value.length) sourceOrder.value = undefined
      if (wrapping.value) sourceOrder.value = sourceTracks.value.map(item => item.id)
      track = sourceTracks.value[0]
      if (mode.value === 'shuffle' && sourceOrder.value === undefined) {
        const candidates = sourceTracks.value
        track = candidates[Math.floor(Math.random() * candidates.length)]
      }
      if (track && sourceOrder.value !== undefined) {
        const selectedId = track.id
        sourceOrder.value = sourceOrder.value.filter(id => id !== selectedId)
      }
    }
    if (track) {
      recordSelection(track)
      return track
    }
  }

  return {
    mode, currentIndex, canPrevious, canNext, recordSelection, step, resetHistory, resetQueue,
    nextTrack, snapshot, restore, reorder, playEntry, removeTrack, clearManual,
    queuedTracks, sourceTracks, hasQueuedTracks, manualActive, enqueueNext, moveTrack, removeQueued, prepareUpcoming,
  }
}
