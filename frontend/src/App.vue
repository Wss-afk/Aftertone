<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { deleteTrack, listTracks, renameTrack, setTrackFavorite, type Track } from './api/tracks'
import { addToPlaylist, createPlaylist, removeFromPlaylist, renamePlaylist, type Playlist } from './api/playlists'
import TrackList from './components/TrackList.vue'
import LibraryBanner from './components/LibraryBanner.vue'
import UploadPanel from './components/UploadPanel.vue'
import DeleteTrackDialog from './components/DeleteTrackDialog.vue'
import RenameTrackDialog from './components/RenameTrackDialog.vue'
import { PhClockCounterClockwise, PhTrash, PhQueue, PhArrowsOutSimple, PhArrowDown, PhGearSix, PhPlus, PhListPlus } from '@phosphor-icons/vue'
import SettingsPanel from './components/SettingsPanel.vue'
import PlaylistCover from './components/PlaylistCover.vue'
import PlaylistPicker from './components/PlaylistPicker.vue'
import { getStorageStatus, type StorageStatus } from './api/storage'
import { useMediaControls, useNextTrackPreload } from './composables/useMediaControls'
import { useRecentTracks } from './composables/useRecentTracks'
import { PREFERENCES_KEY, SESSION_KEY, readPlayerPreferences, readSession, saveLocal, sortOptions,
  type LibraryView, type Session, type SortKey } from './utils/playbackSession'
import { usePlaybackQueue } from './composables/usePlaybackQueue'
import PlayerControls from './components/PlayerControls.vue'
import PlaybackModeButton from './components/PlaybackModeButton.vue'
import TrackArtwork from './components/TrackArtwork.vue'
import FavoriteButton from './components/FavoriteButton.vue'
import PlaylistDialog from './components/PlaylistDialog.vue'
import { usePlaylists } from './composables/usePlaylists'
import { forgetPlaybackPosition, readPlaybackPosition, writePlaybackPosition } from './utils/playbackPosition'
import PlaybackQueuePanel from './components/PlaybackQueuePanel.vue'
import VolumeControls from './components/VolumeControls.vue'
import NowPlayingView from './components/NowPlayingView.vue'
import { provideI18n, message, fromError, type MessageValue } from './i18n'
import KeyboardShortcutsDialog from './components/KeyboardShortcutsDialog.vue'
import { readShortcutsEnabled, saveShortcutsEnabled, shortcutAction } from './utils/keyboardShortcuts'

const i18n = provideI18n()
const { locale, t, text } = i18n

const preferences = readPlayerPreferences()
type PlaylistPrompt = { kind: 'create' } | { kind: 'rename'; playlist: Playlist } | { kind: 'create-with-track'; track: Track } | { kind: 'delete'; playlist: Playlist }
const appName = 'Aftertone'

const tracks = ref<Track[]>([])
const loading = ref(true)
const listError = ref<MessageValue>('')
const playerError = ref<MessageValue>('')
const current = ref<Track>()
const queueSource = ref<Track>()
const queueOpen = ref(false)
const nowPlayingOpen = ref(false)
const shortcutsOpen = ref(false)
const settingsOpen = ref(false)
const queueToggle = ref<HTMLButtonElement>()
const drawerOpen = computed(() => settingsOpen.value || queueOpen.value)
function toggleSettings() {
  queueOpen.value = false
  settingsOpen.value = !settingsOpen.value
}
function toggleQueue() {
  settingsOpen.value = false
  queueOpen.value = !queueOpen.value
}
function closeQueue() {
  queueOpen.value = false
  void nextTick(() => queueToggle.value?.focus({ preventScroll: true }))
}
const settingsToggle = ref<HTMLButtonElement>()
const narrowSettings = window.matchMedia?.('(max-width: 1099px)')
const overlaySettings = ref(narrowSettings?.matches ?? false)
function syncSettingsLayout() {
  overlaySettings.value = narrowSettings?.matches ?? false
  if (overlaySettings.value && drawerOpen.value && picker.value) closePicker(false)
}
function closeSettings() {
  settingsOpen.value = false
  void nextTick(() => settingsToggle.value?.focus({ preventScroll: true }))
}
const picker = shallowRef<{ track: Track; anchor: HTMLElement; fromPlayer: boolean }>()
function closePicker(restoreFocus: boolean) {
  const anchor = picker.value?.anchor
  picker.value = undefined
  playlistError.value = ''
  if (restoreFocus) anchor?.focus({ preventScroll: true })
}
function togglePicker(track: Track, anchor: HTMLElement, fromPlayer = false) {
  if (playlistBusy.value) return
  if (picker.value?.anchor === anchor) return closePicker(true)
  notice.value = ''
  playlistError.value = ''
  picker.value = { track, anchor, fromPlayer }
}
function createWithTrack() {
  const selected = picker.value
  if (!selected) return
  closePicker(true)
  openPlaylistPrompt({ kind: 'create-with-track', track: selected.track })
}
watch(current, track => {
  if (picker.value?.fromPlayer && picker.value.track.id !== track?.id && !playlistBusy.value) closePicker(false)
})
const shortcutsEnabled = ref(readShortcutsEnabled())
let searchAfterClose = false
watch(current, track => { if (!track) nowPlayingOpen.value = false })
const audio = ref<HTMLAudioElement>()
const playing = ref(false)
const buffering = ref(false)
const playbackTime = ref(0)
const duration = ref(0)
let positionToRestore = readPlaybackPosition()
let lastSavedPosition = positionToRestore
let pendingSeek: { time: number; restartAtEnd?: boolean } | undefined
let persistProgress = false
const volume = ref(preferences.volume)
const muted = ref(preferences.muted)
let audibleVolume = preferences.audibleVolume
const pendingDelete = ref<Track>()
const deleting = ref(false)
const deleteError = ref<MessageValue>('')
const pendingRename = ref<Track>()
const renaming = ref(false)
const renameError = ref<MessageValue>('')
const notice = ref<MessageValue>('')
watch(notice, (value, _, onCleanup) => {
  if (!value) return
  const timer = window.setTimeout(() => { notice.value = '' }, 3800)
  onCleanup(() => window.clearTimeout(timer))
})
const capacity = ref<StorageStatus>()
const capacityLoading = ref(true)
const capacityError = ref<MessageValue>('')
const searchQuery = ref('')
const searchInput = ref<HTMLInputElement>()
const importer = ref<InstanceType<typeof UploadPanel>>()
const view = ref<LibraryView>('library')
const queueScope = ref<LibraryView>('library')
const playlistPrompt = ref<PlaylistPrompt>()
const {
  playlists, loading: playlistsLoading, loadError: playlistsLoadError, busy: playlistBusy,
  error: playlistError, refresh: refreshPlaylists, save: savePlaylist, remove: removePlaylist,
} = usePlaylists()
const selectedPlaylist = computed(() => playlists.value.find(playlist => playlist.id === view.value))
watch(selectedPlaylist, (playlist, previous) => {
  if (!playlist && previous?.id === view.value) changeView('library')
})
const queuePlaylist = computed(() => playlists.value.find(playlist => playlist.id === queueScope.value))
const playlistPosition = ref<number>()
watch(() => queuePlaylist.value?.entries.find(entry => entry.trackId === queueSource.value?.id)?.position, position => {
  if (position !== undefined) playlistPosition.value = position
}, { flush: 'sync' })
const favoriting = ref(new Set<number>())
const favoriteError = ref<MessageValue>('')
const favoriteTracks = computed(() => tracks.value.filter(track => track.favorite))
const tracksById = computed(() => new Map(tracks.value.map(track => [track.id, track])))
const { recent, times, groupByDay, heard, forget, clear: clearRecent } = useRecentTracks(tracksById, i18n)
const recentOrder = ref<number[]>([])
const clearDialog = ref<HTMLDialogElement>()
function confirmClear() {
  clearRecent()
  clearDialog.value?.close()
  clearSearch()
}
const librarySort = ref<SortKey>(preferences.sort)
watch([volume, muted, librarySort], () => {
  saveLocal(PREFERENCES_KEY, { volume: volume.value, muted: muted.value, audibleVolume, sort: librarySort.value })
})
const queueSort = ref<SortKey>('latest')
const collator = new Intl.Collator('zh-CN', { numeric: true, sensitivity: 'base' })
function sortedLibrary(key: SortKey) {
  if (key === 'latest') return tracks.value
  if (key === 'oldest') return [...tracks.value].reverse()
  return [...tracks.value].sort((a, b) => Number(!a[key]) - Number(!b[key]) || collator.compare(a[key], b[key]))
}
const libraryTracks = computed(() => sortedLibrary(librarySort.value))
const viewTracks = computed(() => {
  if (view.value === 'library') return libraryTracks.value
  if (view.value === 'favorites') return favoriteTracks.value
  if (view.value === 'recent') return recent.value
  return (selectedPlaylist.value?.entries ?? []).flatMap(({ trackId }) => tracksById.value.get(trackId) ?? [])
})
const detachedAnchor = computed(() => {
  const id = queueSource.value?.id
  if (id === undefined) return
  if (queueScope.value === 'favorites' && !tracksById.value.get(id)?.favorite) return id
  if (typeof queueScope.value === 'number' && !queuePlaylist.value?.entries.some(entry => entry.trackId === id)) return id
})
const queueTracks = computed(() => {
  if (queueScope.value === 'library') return queueSort.value === librarySort.value ? libraryTracks.value : sortedLibrary(queueSort.value)
  if (queueScope.value === 'recent') return recentOrder.value.flatMap(id => tracksById.value.get(id) ?? [])
  if (queueScope.value === 'favorites') return tracks.value.filter(track => track.favorite || track.id === queueSource.value?.id)
  if (!queuePlaylist.value) return []
  const entries = queuePlaylist.value.entries.filter(entry => tracksById.value.has(entry.trackId))
  const queue = entries.flatMap(({ trackId }) => tracksById.value.get(trackId) ?? [])
  const playingTrack = queueSource.value
  if (playingTrack && tracksById.value.has(playingTrack.id) && detachedAnchor.value === playingTrack.id) {
    // Preserve the removed song's slot until the next selection, using stable membership positions.
    const next = entries.findIndex(entry => entry.position > (playlistPosition.value ?? Infinity))
    queue.splice(next < 0 ? queue.length : next, 0, playingTrack)
  }
  return queue
})
const viewTitle = computed(() => view.value === 'recent' ? t('最近播放') : view.value === 'favorites' ? t('我喜欢的音乐') : selectedPlaylist.value?.name ?? t('我的曲库'))
watch([viewTitle, locale], () => {
  document.documentElement.lang = locale.value
  document.title = `${appName} · ${viewTitle.value}`
  document.querySelector('meta[name="description"]')?.setAttribute('content', t('Aftertone，你的私人音乐曲库。上传音频，自动处理格式，保存并聆听自己的音乐。'))
}, { immediate: true })
const normalizeSearch = (value: string) => value.normalize('NFKC').toLowerCase().trim()
const searchTerms = computed(() => normalizeSearch(searchQuery.value).split(/\s+/u).filter(Boolean))
const searching = computed(() => searchTerms.value.length > 0)
const searchIndex = computed(() => new Map(tracks.value.map(track => [
  track.id, normalizeSearch(`${track.title} ${track.artist || '未知歌手 Unknown artist'} ${track.album}`),
])))
const visibleTracks = computed(() => searching.value ? viewTracks.value.filter(track => {
  const information = searchIndex.value.get(track.id) ?? ''
  return searchTerms.value.every(term => information.includes(term))
}) : viewTracks.value)
const sections = computed(() => view.value === 'recent'
  ? groupByDay(visibleTracks.value)
  : [{ day: '', label: searching.value ? t('搜索结果') : view.value === 'library' ? t('全部歌曲') : viewTitle.value, tracks: visibleTracks.value }])
let capacityRequest = 0
let playRequest = 0
let recordOnPlay = false
let listRequest = 0
const {
  mode: playbackMode, currentIndex, canPrevious, canNext, recordSelection, step, resetHistory, resetQueue,
  queuedTracks, sourceTracks, hasQueuedTracks, manualActive, enqueueNext, moveTrack, prepareUpcoming,
  nextTrack, snapshot, restore, reorder, playEntry, removeTrack, clearManual,
} = usePlaybackQueue(queueTracks, current, queueSource, tracks, detachedAnchor)
const queueTitle = computed(() => queueScope.value === 'recent' ? t('最近播放') : queueScope.value === 'favorites' ? t('我喜欢的音乐')
  : typeof queueScope.value === 'number' ? queuePlaylist.value?.name ?? t('原歌单') : t('我的曲库'))
watch([queueOpen, playbackMode, current, queueTracks], () => { if (queueOpen.value) prepareUpcoming() })
// Keep queue writes independent of frequent position updates. Do not overwrite
// a valid saved session while the library is loading or a delete is pending.
const session = computed<Session | undefined>(() => {
  const track = current.value
  const queue = snapshot()
  if (!track || !queue) return
  return {
    track: track.id, createdAt: track.createdAt, scope: queueScope.value, sort: queueSort.value,
    recent: queueScope.value === 'recent' ? recentOrder.value : undefined,
    playlistPosition: playlistPosition.value, queue,
  }
})
watch(session, value => { if (value) saveLocal(SESSION_KEY, value) })

useMediaControls({
  current, playing, audio, duration, time: playbackTime, skip: adjacent, seek: seekTo,
  play: () => { if (current.value && audio.value?.paused) void select(current.value) },
  pause: () => { if (audio.value && !audio.value.paused) void togglePlayback() },
})
useNextTrackPreload({ current, playing, time: playbackTime, duration, next: nextTrack, prepare: prepareUpcoming })

const libraryNote = computed(() => {
  if (!tracks.value.length) return t('你的音乐保存在这台电脑上。')
  if (playbackMode.value === 'repeat-all') return t('播完后从列表第一首继续。')
  if (queuePlaylist.value && current.value) return t('正在播放歌单「{name}」。切换页面和搜索不会改变当前播放队列。', { name: queuePlaylist.value.name })
  if (typeof queueScope.value === 'number' && current.value) return t('当前歌曲可继续播放。重新点歌后按所选列表播放。')
  if (queueScope.value === 'favorites' && current.value) {
    const mode = t(playbackMode.value === 'shuffle' ? '随机播放' : playbackMode.value === 'repeat-one' ? '单曲循环' : '顺序播放')
    return t('正在按“我喜欢的音乐”{mode}。切换页面和搜索不会改变当前播放队列。', { mode })
  }
  if (view.value === 'favorites') return t('点歌后按收藏列表播放；取消收藏不会打断正在播放的歌曲。')
  if (selectedPlaylist.value) return t('从这里点歌后，按歌单顺序播放。')
  if (playbackMode.value === 'shuffle') return t(searching.value ? '搜索只筛选列表，随机播放仍从完整曲库选歌。' : '随机播放会避开当前歌曲，上一首返回播放历史。')
  if (playbackMode.value === 'repeat-one') return t(searching.value ? '搜索只筛选列表，当前歌曲会单曲循环。' : '单曲循环当前歌曲，手动切歌仍按队列顺序。')
  if (queueSort.value !== 'latest' || librarySort.value !== 'latest') return t('搜索只筛选列表，播放队列仍按之前的顺序播放。')
  return t(searching.value ? '搜索只筛选列表，播放队列仍按最近上传排列。' : '从上到下，就是今晚的播放顺序。')
})

function changeView(value: LibraryView) {
  view.value = value
  searchQuery.value = ''
  notice.value = ''
  favoriteError.value = ''
  playlistError.value = ''
}

function refreshVisible() {
  void refresh()
  void refreshPlaylists()
}

function openPlaylistPrompt(prompt: PlaylistPrompt) {
  if (playlistBusy.value || pendingRename.value || pendingDelete.value) return
  playlistError.value = ''
  notice.value = ''
  playlistPrompt.value = prompt
}

async function savePlaylistName(name: string) {
  const prompt = playlistPrompt.value
  if (!prompt || prompt.kind === 'delete') return
  const saved = await savePlaylist(() => prompt.kind === 'rename' ? renamePlaylist(prompt.playlist.id, name) : createPlaylist(name))
  if (!saved) return
  playlistPrompt.value = undefined
  if (prompt.kind === 'create-with-track') {
    // Creating the playlist and adding its first track are separate API requests.
    const updated = await savePlaylist(() => addToPlaylist(saved.id, prompt.track.id))
    if (updated) {
      notice.value = message('已将「{title}」加入「{name}」。', { title: prompt.track.title, name: updated.name })
    } else {
      playlistError.value = message('已新建「{name}」，歌曲未加入。请选择该歌单重试。', { name: saved.name })
    }
    return
  }
  if (prompt.kind === 'create') changeView(saved.id)
  notice.value = message(prompt.kind === 'create' ? '已新建歌单「{name}」。' : '已改名为「{name}」。', { name: saved.name })
}

async function addTrackToPlaylist(id: number) {
  const prompt = picker.value
  if (!prompt || playlistBusy.value) return
  const saved = await savePlaylist(() => addToPlaylist(id, prompt.track.id))
  if (!saved) return
  await nextTick()
  if (picker.value === prompt) closePicker(true)
  notice.value = message('已将「{title}」加入「{name}」。', { title: prompt.track.title, name: saved.name })
}

async function removeTrackFromPlaylist(track: Track) {
  const playlist = selectedPlaylist.value
  if (!playlist) return
  notice.value = ''
  const saved = await savePlaylist(() => removeFromPlaylist(playlist.id, track.id))
  if (!saved) return
  notice.value = message('已从「{name}」移出「{title}」。', { name: saved.name, title: track.title })
  if (view.value === playlist.id) {
    await nextTick()
    if (document.activeElement === document.body) searchInput.value?.focus()
  }
}

async function confirmPlaylistDeletion() {
  const prompt = playlistPrompt.value
  if (prompt?.kind !== 'delete') return
  const { id, name } = prompt.playlist
  const wasViewingPlaylist = view.value === id
  if (await removePlaylist(id) === undefined) return
  playlistPrompt.value = undefined
  if (view.value === id) changeView('library')
  notice.value = message('已删除歌单「{name}」。', { name })
  if (wasViewingPlaylist && view.value === 'library') {
    await nextTick()
    searchInput.value?.focus()
  }
}

function clearSearch() {
  searchQuery.value = ''
  searchInput.value?.focus()
}

async function refresh() {
  const request = ++listRequest
  loading.value = true
  listError.value = ''
  favoriteError.value = ''
  try {
    const result = await listTracks()
    if (request === listRequest) {
      tracks.value = result.map(track => favoriting.value.has(track.id)
        ? { ...track, favorite: tracks.value.find(item => item.id === track.id)?.favorite ?? track.favorite } : track)
      const updated = current.value && tracksById.value.get(current.value.id)
      if (updated && updated.createdAt === current.value?.createdAt) current.value = updated
      restorePlaybackPosition()
    }
  }
  catch (error) { if (request === listRequest) listError.value = fromError(error, '曲库加载失败，请重试。') }
  finally { if (request === listRequest) loading.value = false }
}

async function toggleFavorite(track: Track) {
  if (favoriting.value.has(track.id) || deleting.value || renaming.value || pendingDelete.value || pendingRename.value) return
  favoriting.value.add(track.id)
  favoriteError.value = ''
  notice.value = ''
  ++listRequest
  loading.value = false
  try {
    const updated = await setTrackFavorite(track.id, !track.favorite)
    ++listRequest // Ignore refreshes that began before this save completed.
    loading.value = false
    tracks.value = tracks.value.map(item => item.id === updated.id ? { ...item, favorite: updated.favorite } : item)
    if (current.value?.id === updated.id) current.value = { ...current.value, favorite: updated.favorite }
    notice.value = message(updated.favorite ? '已收藏「{title}」。' : '已取消「{title}」的收藏，歌曲仍保留在曲库。', { title: track.title })
  } catch (error) {
    favoriteError.value = fromError(error, '收藏状态保存失败，请重试。')
  } finally { favoriting.value.delete(track.id) }
}

function startCollection(shuffle: boolean) {
  const collection = viewTracks.value
  const candidates = shuffle && collection.length > 1
    ? collection.filter(track => track.id !== current.value?.id) : collection
  const first = candidates[shuffle ? Math.floor(Math.random() * candidates.length) : 0]
  if (!first) return
  if (current.value?.id === first.id && audio.value) {
    pendingSeek = undefined
    audio.value.currentTime = 0
    playbackTime.value = 0
  }
  notice.value = ''
  resetHistory()
  playbackMode.value = shuffle ? 'shuffle' : 'sequential'
  selectFromView(first)
  if (shuffle) prepareUpcoming()
}

function selectFromView(track: Track) {
  if (queueScope.value !== view.value || view.value === 'library' && queueSort.value !== librarySort.value) {
    resetHistory()
    playlistPosition.value = undefined
  }
  if (view.value === 'library') queueSort.value = librarySort.value
  // Replaying history changes the most recent timestamps, not the listening order.
  if (view.value === 'recent') recentOrder.value = viewTracks.value.map(item => item.id)
  queueScope.value = view.value
  resetQueue()
  recordSelection(track)
  void select(track)
}

function playNext(track: Track) {
  if (!current.value) { selectFromView(track); return }
  enqueueNext(track)
  notice.value = message('「{title}」将下一首播放。', { title: track.title })
}

async function refreshCapacity() {
  const request = ++capacityRequest
  capacityLoading.value = true
  capacityError.value = ''
  try { const value = await getStorageStatus(); if (request === capacityRequest) capacity.value = value }
  catch (error) { if (request === capacityRequest) capacityError.value = fromError(error, '容量信息暂不可用，请重试。') }
  finally { if (request === capacityRequest) capacityLoading.value = false }
}

async function select(track: Track) {
  const request = ++playRequest
  playerError.value = ''
  positionToRestore = undefined
  persistProgress = true
  if (current.value?.id !== track.id) {
    pendingSeek = undefined
    playbackTime.value = 0
    duration.value = 0
    rememberPosition(track, 0, true)
  }
  recordOnPlay = current.value?.id !== track.id || !!audio.value?.paused || !!audio.value?.ended
  current.value = track
  await nextTick()
  if (request !== playRequest || !audio.value) return
  if (audio.value.error) audio.value.load()
  try { await audio.value.play() }
  catch {
    if (request === playRequest) {
      playing.value = false
      buffering.value = false
      playerError.value = '暂时无法播放，请检查连接后重试。'
    }
  }
}

function onPlaying() {
  playing.value = true
  buffering.value = false
  if (recordOnPlay && current.value && currentAudio()) {
    recordOnPlay = false
    heard(current.value)
  }
}

function restorePlaybackPosition() {
  const position = positionToRestore
  positionToRestore = undefined
  if (!position) return
  const track = tracksById.value.get(position.trackId)
  if (track?.createdAt !== position.createdAt) {
    forgetPlaybackPosition(position.trackId, position.createdAt)
    saveLocal(SESSION_KEY, undefined)
    return
  }
  current.value = track
  pendingSeek = { time: position.time, restartAtEnd: true }
  const saved = readSession(track)
  if (!saved) return recordSelection(track)
  queueScope.value = saved.scope
  queueSort.value = saved.sort
  recentOrder.value = saved.recent ?? []
  playlistPosition.value = saved.playlistPosition
  restore(saved.queue, track)
}

function currentAudio() {
  const element = audio.value
  if (!element || !current.value || element.getAttribute('src') !== current.value.audioUrl) return
  if (!element.currentSrc || element.currentSrc === element.src) return element
}

function rememberPosition(track: Track, time: number, exact: boolean) {
  if (!Number.isFinite(time) || time < 0) return
  if (lastSavedPosition?.trackId === track.id && lastSavedPosition.createdAt === track.createdAt) {
    const difference = Math.abs(lastSavedPosition.time - time)
    if (exact ? difference === 0 : difference < 1) return
  }
  lastSavedPosition = { trackId: track.id, createdAt: track.createdAt, time }
  writePlaybackPosition(lastSavedPosition)
}

function updateTime(exact = false) {
  const element = currentAudio()
  if (!element || pendingSeek !== undefined) return
  const value = element.currentTime
  playbackTime.value = Number.isFinite(value) ? Math.max(0, value) : 0
  if (persistProgress && current.value && element.readyState >= 1 && !element.error) {
    rememberPosition(current.value, value, exact)
  }
}

function savePositionOnExit() { updateTime(true) }

function savePositionWhenHidden() {
  if (document.visibilityState === 'hidden') savePositionOnExit()
}

function updateMetadata() {
  const element = currentAudio()
  if (!element) return
  const value = element.duration
  duration.value = Number.isFinite(value) && value > 0 ? value : 0
  if (pendingSeek !== undefined && element.readyState >= 1 && duration.value > 0) {
    // A track already played to its end starts from the beginning on the next visit.
    element.currentTime = pendingSeek.restartAtEnd && pendingSeek.time >= duration.value
      ? 0 : Math.min(pendingSeek.time, duration.value)
    pendingSeek = undefined
  }
  updateTime()
}

function seekTo(value: number) {
  const element = currentAudio()
  if (!element || !Number.isFinite(value) || duration.value <= 0) return
  persistProgress = true
  element.currentTime = Math.max(0, Math.min(duration.value, value))
  updateTime(true)
}

async function togglePlayback() {
  if (!current.value || !audio.value) return
  if (!audio.value.paused && !audio.value.ended) {
    ++playRequest
    audio.value.pause()
    playing.value = false
    buffering.value = false
    updateTime(true)
  } else await select(current.value)
}

function keyboardPlayback(event: KeyboardEvent) {
  if (event.defaultPrevented) return
  if (picker.value) {
    if (event.key === 'Escape' && !playlistBusy.value) closePicker(true)
    return
  }
  if (event.key === 'Escape' && drawerOpen.value && !document.querySelector('dialog[open]:not(.queue-panel), [role="menu"]')) {
    if (queueOpen.value) closeQueue()
    else closeSettings()
    return
  }
  if (!shortcutsEnabled.value) return
  const action = shortcutAction(event)
  if (!action) return
  const target = event.target instanceof Element ? event.target : document.activeElement
  const space = event.key === ' ' || event.code === 'Space'
  const modal = Array.from(document.querySelectorAll('dialog[open]:not(.queue-panel)')).at(-1)
  if (modal && modal.id !== 'now-playing-view' || document.querySelector('[role="menu"]')) return
  const editing = space ? 'input:not([type="range"]),textarea,select,[role="textbox"],[role="combobox"],[contenteditable]:not([contenteditable="false"])'
    : 'input,textarea,select,[role="textbox"],[role="combobox"],[role="slider"],[role="spinbutton"],[contenteditable]:not([contenteditable="false"])'
  if (target?.closest(editing)) return
  if (space) {
    const control = target?.closest('button,a,[role="button"],[role="menuitem"]')
    if (control && !control.matches('.track-button[aria-current="true"]')) return
  }
  if (action !== 'search' && action !== 'help' && !current.value) return
  if ((action === 'backward' || action === 'forward') && (duration.value <= 0 || pendingSeek)) return
  if (action === 'previous' && !canPrevious.value || action === 'next' && !canNext.value) return
  event.preventDefault()
  if (event.repeat && !['backward', 'forward', 'quieter', 'louder'].includes(action)) return
  if (action === 'toggle') void togglePlayback()
  else if (action === 'previous') adjacent(-1)
  else if (action === 'next') adjacent(1)
  else if (action === 'backward' || action === 'forward') seekTo((audio.value?.currentTime ?? playbackTime.value) + (action === 'backward' ? -5 : 5))
  else if (action === 'quieter' || action === 'louder') {
    const base = muted.value ? 0 : volume.value
    setVolume(Math.round(Math.max(0, Math.min(1, base + (action === 'quieter' ? -.05 : .05))) * 100) / 100)
  } else if (action === 'mute') toggleMute()
  else if (action === 'help') shortcutsOpen.value = true
  else focusSearch()
}

function setShortcutsEnabled(value: boolean) {
  shortcutsEnabled.value = value
  saveShortcutsEnabled(value)
}

async function focusSearch() {
  if (overlaySettings.value && drawerOpen.value) {
    settingsOpen.value = false
    queueOpen.value = false
    await nextTick()
  }
  if (nowPlayingOpen.value) {
    searchAfterClose = true
    nowPlayingOpen.value = false
    return
  }
  searchInput.value?.focus()
  searchInput.value?.select()
}

function nowPlayingClosed() {
  if (!searchAfterClose) return
  searchAfterClose = false
  focusSearch()
}

function setVolume(value: number) {
  if (!audio.value || !Number.isFinite(value)) return
  audio.value.volume = Math.max(0, Math.min(1, value))
  if (value > 0) audio.value.muted = false
  syncVolume()
}

function toggleMute() {
  const element = audio.value
  if (!element) return
  if (element.muted || element.volume === 0) {
    element.muted = false
    if (element.volume === 0) element.volume = audibleVolume
  } else element.muted = true
  syncVolume()
}
function syncVolume() {
  if (!audio.value) return
  volume.value = audio.value.volume
  muted.value = audio.value.muted
  if (volume.value > 0) audibleVolume = volume.value
}

function adjacent(direction: -1 | 1) {
  playTarget(step(direction))
}

function playTarget(target?: Track) {
  if (!target) return
  if (target.id === current.value?.id && audio.value) {
    pendingSeek = undefined
    audio.value.currentTime = 0
    playbackTime.value = 0
  }
  void select(target)
}

function ended() {
  playing.value = false
  buffering.value = false
  if (!persistProgress || !current.value) return
  if (playbackMode.value === 'repeat-one' && !hasQueuedTracks.value) {
    if (currentIndex.value < 0 && !manualActive.value) return
    if (audio.value) audio.value.currentTime = 0
    playbackTime.value = 0
    void select(current.value)
  } else adjacent(1)
}

function audioFailed() {
  if (!current.value) return
  buffering.value = false
  playing.value = false
  playerError.value = '音频加载失败，请检查后端与文件，然后重试。'
}

function requestDelete(track: Track) {
  if (deleting.value || pendingRename.value || favoriting.value.has(track.id)) return
  pendingDelete.value = track
  deleteError.value = ''
  notice.value = ''
}

function requestRename(track: Track) {
  if (renaming.value || pendingDelete.value || favoriting.value.has(track.id)) return
  pendingRename.value = track
  renameError.value = ''
  notice.value = ''
}

async function saveRename(title: string, artist: string, album: string, cover?: File, removeCover = false) {
  const track = pendingRename.value
  if (!track || renaming.value) return
  renaming.value = true
  renameError.value = ''
  try {
    const updated = await renameTrack(track.id, title, artist, album, cover, removeCover)
    ++listRequest // A refresh started before this save must not restore the old title.
    loading.value = false
    listError.value = ''
    tracks.value = tracks.value.map(item => item.id === updated.id ? updated : item)
    if (current.value?.id === updated.id) current.value = { ...current.value, title: updated.title, artist: updated.artist, album: updated.album, coverUrl: updated.coverUrl, durationSeconds: updated.durationSeconds, favorite: updated.favorite }
    pendingRename.value = undefined
    notice.value = message('已更新「{title}」的歌曲信息。', { title: updated.title })
  } catch (error) {
    renameError.value = fromError(error, '歌曲信息保存失败，请重试。')
  } finally { renaming.value = false }
}

async function confirmDelete() {
  const track = pendingDelete.value
  if (!track || deleting.value) return
  deleting.value = true
  deleteError.value = ''
  const snapshot = current.value?.id === track.id ? {
    track: current.value,
    seek: pendingSeek ?? { time: audio.value?.currentTime ?? 0 },
    wasPlaying: !!audio.value && !audio.value.paused,
  } : undefined
  const request = snapshot ? ++playRequest : playRequest
  if (snapshot) {
    pendingSeek = undefined
    current.value = undefined
    playing.value = false
    buffering.value = false
    playerError.value = ''
    audio.value?.pause()
    audio.value?.removeAttribute('src')
    audio.value?.load() // Release the stream before Windows removes this one file.
    playbackTime.value = 0
    duration.value = 0
  }
  try {
    await deleteTrack(track.id)
    forgetPlaybackPosition(track.id, track.createdAt)
    forget(track.id)
    if (snapshot && !current.value) saveLocal(SESSION_KEY, undefined)
    ++listRequest // Ignore a list response that started before this deletion completed.
    loading.value = false
    tracks.value = tracks.value.filter(item => item.id !== track.id)
    listError.value = ''
    pendingDelete.value = undefined
    notice.value = message('已删除「{title}」。', { title: track.title })
    void refreshCapacity()
    void refreshPlaylists()
  } catch (error) {
    deleteError.value = fromError(error, '删除失败，请重试。')
    if (snapshot && request === playRequest && !current.value) {
      pendingSeek = snapshot.seek
      current.value = snapshot.track
      await nextTick()
      const element = audio.value
      if (element && request === playRequest) {
        if (element.readyState >= 1) updateMetadata()
        if (snapshot.wasPlaying) {
          try { await element.play() }
          catch { if (request === playRequest) playerError.value = '歌曲已保留，暂时无法恢复播放，请重试。' }
        }
      }
    }
  } finally { deleting.value = false }
}

onMounted(() => {
  if (audio.value) {
    audio.value.volume = volume.value
    audio.value.muted = muted.value
  }
  refreshVisible()
  void refreshCapacity()
  narrowSettings?.addEventListener('change', syncSettingsLayout)
  window.addEventListener('focus', refreshCapacity)
  window.addEventListener('keydown', keyboardPlayback)
  window.addEventListener('pagehide', savePositionOnExit)
  document.addEventListener('visibilitychange', savePositionWhenHidden)
})
onBeforeUnmount(() => {
  savePositionOnExit()
  ++listRequest
  narrowSettings?.removeEventListener('change', syncSettingsLayout)
  window.removeEventListener('focus', refreshCapacity)
  window.removeEventListener('keydown', keyboardPlayback)
  window.removeEventListener('pagehide', savePositionOnExit)
  document.removeEventListener('visibilitychange', savePositionWhenHidden)
})
</script>

<template>
  <div class="app-shell" :class="{ 'settings-open': drawerOpen }">
    <aside class="sidebar" :inert="overlaySettings && drawerOpen">
      <a class="brand" href="/" :aria-label="t('{app} 首页', { app: appName })" @click.prevent="changeView('library')">
        <svg class="brand-mark" viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="4.3" stroke-linecap="round" aria-hidden="true">
          <path d="M4 19v4M10.4 12v16M16.8 5v30M23.2 11v17M29.6 8v22M36 16v8"/>
        </svg>
        <span class="brand-name" lang="en">{{ appName }}</span>
      </a>
      <nav class="library-navigation" :aria-label="t('音乐导航')">
        <button class="nav-item" :class="{ active: view === 'library' }" :aria-current="view === 'library' ? 'page' : undefined" @click="changeView('library')">
          <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="4" height="16" rx="1"/><path d="M11 4v16M15 5l4-1 3 15-4 1z"/></svg>
          {{ t('我的曲库') }} <span class="library-total visually-hidden">{{ tracks.length }}</span>
        </button>
        <button class="nav-item" :class="{ active: view === 'favorites' }" :aria-current="view === 'favorites' ? 'page' : undefined" @click="changeView('favorites')"><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M20.7 4.9a5.3 5.3 0 0 0-7.5 0L12 6.1l-1.2-1.2a5.3 5.3 0 0 0-7.5 7.5L12 21l8.7-8.6a5.3 5.3 0 0 0 0-7.5Z" /></svg> {{ t('我喜欢的音乐') }} <span class="favorite-count visually-hidden">{{ favoriteTracks.length }}</span></button>
        <button class="nav-item recent-toggle" :class="{ active: view === 'recent' }"
          :aria-current="view === 'recent' ? 'page' : undefined" @click="changeView('recent')">
          <PhClockCounterClockwise aria-hidden="true" />{{ t('最近播放') }}
        </button>
      </nav>
      <section class="playlist-navigation" aria-labelledby="playlist-navigation-title">
        <div class="playlist-navigation-heading">
          <h2 id="playlist-navigation-title">{{ t('我的歌单') }}</h2>
          <button type="button" class="text-button playlist-create" :aria-label="t('新建歌单')" :title="t('新建歌单')" :disabled="playlistBusy || playlistsLoading" @click="openPlaylistPrompt({ kind: 'create' })"><PhPlus aria-hidden="true" /></button>
        </div>
        <p v-if="playlistsLoadError" class="playlist-load-error" role="status">{{ text(playlistsLoadError) }} <button type="button" @click="refreshPlaylists">{{ t('重试') }}</button></p>
        <p v-else-if="playlistsLoading && !playlists.length" class="playlist-load-error">{{ t('正在读取歌单…') }}</p>
        <nav v-if="playlists.length" :aria-label="t('歌单列表')">
          <button v-for="playlist in playlists" :key="playlist.id" type="button" class="nav-item playlist-nav-item" :class="{ active: view === playlist.id }" :aria-current="view === playlist.id ? 'page' : undefined" :title="playlist.name" @click="changeView(playlist.id)">
            <PlaylistCover :id="playlist.id" />
            <span class="playlist-nav-name">{{ playlist.name }}</span><span class="favorite-count visually-hidden">{{ playlist.entries.filter(entry => tracksById.has(entry.trackId)).length }}</span>
          </button>
        </nav>
      </section>
      <button ref="settingsToggle" class="nav-item settings-toggle" :class="{ active: settingsOpen }"
        aria-controls="settings-panel" :aria-expanded="settingsOpen" :aria-label="t('设置')" @click="toggleSettings">
        <PhGearSix :weight="settingsOpen ? 'fill' : 'regular'" aria-hidden="true" /><span>{{ t('设置') }}</span>
      </button>
    </aside>

    <main :inert="overlaySettings && drawerOpen">
      <section class="library" :class="{ 'recent-view': view === 'recent' }" aria-labelledby="library-title"
        @dragover.prevent="view === 'library' && importer?.dragOver($event)"
        @dragleave="importer?.dragLeave($event)" @drop.prevent="view === 'library' && importer?.drop($event)">
        <div class="library-hero">
          <div class="library-tools" :class="{ 'without-import': view !== 'library' }">
            <UploadPanel v-show="view === 'library'" ref="importer" :blocked="capacity?.uploadAllowed === false" @uploaded="refresh" @storage-change="refreshCapacity" />
            <form class="library-search" role="search" :aria-label="t('曲库搜索')" @submit.prevent>
              <label class="visually-hidden" for="track-search">{{ view === 'recent' ? t('搜索播放记录') : t('搜索歌名、歌手或专辑') }}</label>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5" /><path d="m16 16 4.5 4.5" /></svg>
              <input id="track-search" ref="searchInput" v-model="searchQuery" type="search" :placeholder="view === 'recent' ? t('搜索播放记录') : view === 'favorites' ? t('搜索收藏中的歌曲、歌手或专辑') : t('搜索歌名、歌手或专辑')" autocomplete="off" aria-controls="track-results" aria-describedby="search-summary" @keydown.esc.prevent="clearSearch" />
              <span class="search-key" v-if="!searchQuery && shortcutsEnabled" aria-hidden="true">/</span>
              <button v-if="searchQuery" type="button" class="search-clear" :aria-label="t('清空搜索')" :title="t('清空搜索')" @click="clearSearch">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg>
              </button>
            </form>
          </div>
          <LibraryBanner :recent="view === 'recent'" :class="{ 'searching': searching }" :title="viewTitle" :tracks="viewTracks" :favorites="view === 'favorites'" :disabled="!!listError" @start="startCollection" />
        </div>
        <p id="search-summary" class="search-summary" :class="{ 'visually-hidden': !searching && !listError && (!loading || tracks.length > 0) }" role="status">{{ listError ? t('曲库读取失败，请重试。') : loading && !tracks.length ? t('正在读取曲库…') : searching ? t('找到 {count} 首，共 {total} 首', { count: visibleTracks.length, total: viewTracks.length }) : view === 'favorites' ? t('已收藏 {count} 首歌曲', { count: favoriteTracks.length }) : t('共 {count} 首歌曲', { count: viewTracks.length }) }}</p>
        <div v-if="view !== 'recent'" class="list-heading">
          <h2>{{ searching ? t('搜索结果') : view === 'favorites' ? t('已收藏') : selectedPlaylist ? t('歌单曲目') : t('全部歌曲') }}</h2>
          <div class="playlist-view-actions">
            <button v-if="selectedPlaylist" type="button" class="text-button" :disabled="playlistBusy" @click="openPlaylistPrompt({ kind: 'rename', playlist: selectedPlaylist })">{{ t('修改歌单名称') }}</button>
            <button v-if="selectedPlaylist" type="button" class="text-button playlist-delete" :disabled="playlistBusy" aria-haspopup="dialog" @click="openPlaylistPrompt({ kind: 'delete', playlist: selectedPlaylist })">{{ t('删除歌单') }}</button>
            <button class="text-button refresh-library" @click="refreshVisible" :disabled="loading" :aria-label="t('刷新曲库')" :title="t('刷新曲库')">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 5v6h-6m6 0a8 8 0 1 0-1.6 6"/></svg>
            </button>
            <label v-if="view === 'library' && tracks.length" class="sort-tracks">
              <span>{{ t(sortOptions[librarySort]) }}</span>
              <PhArrowDown :class="{ ascending: librarySort !== 'latest' }" aria-hidden="true" />
              <select v-model="librarySort" :aria-label="t('歌曲排序')">
                <option v-for="(label, key) in sortOptions" :key="key" :value="key">{{ t(label) }}</option>
              </select>
            </label>
          </div>
        </div>
        <div id="track-results">
          <p v-if="listError" class="state error" role="alert">{{ text(listError) }} <button @click="refresh">{{ t('重试') }}</button></p>
          <p v-else-if="loading && !tracks.length" class="state" role="status">{{ t('正在连接你的曲库…') }}</p>
          <div v-else-if="view === 'favorites' && !favoriteTracks.length" class="empty-state favorites-empty"><span aria-hidden="true">♡</span><h3>{{ t('还没有收藏的音乐') }}</h3><p>{{ t('在歌曲旁点亮爱心，就能在这里找到它。') }}</p><button type="button" class="search-reset" @click="changeView('library')">{{ t('去曲库选歌') }}</button></div>
          <div v-else-if="selectedPlaylist && !viewTracks.length" class="empty-state favorites-empty"><span aria-hidden="true">♫</span><h3>{{ t('这个歌单还是空的') }}</h3><p>{{ t('选择「加入歌单」即可把歌曲添加到这里。') }}</p><button type="button" class="search-reset" @click="changeView('library')">{{ t('去曲库选歌') }}</button></div>
          <div v-else-if="view === 'recent' && !recent.length" class="empty-state favorites-empty">
            <PhClockCounterClockwise :size="40" aria-hidden="true" />
            <h3>{{ t('还没有播放记录') }}</h3>
            <p>{{ t('播放过的歌曲会显示在这里。') }}</p>
            <button type="button" class="search-reset" @click="changeView('library')">{{ t('去曲库选歌') }}</button>
          </div>
          <div v-else-if="!tracks.length" class="empty-state"><span aria-hidden="true">♫</span><h3>{{ t('第一首，留给你喜欢的歌。') }}</h3><p>{{ t('上传第一首音频，然后从曲库开始播放。') }}</p></div>
          <div v-else-if="!visibleTracks.length" class="empty-state search-empty"><span aria-hidden="true">⌕</span><h3>{{ t('没有匹配的歌曲') }}</h3><p>{{ view === 'recent' ? t('换个关键词试试，或者清空搜索查看全部播放记录。') : view === 'favorites' ? t('换个歌名或歌手试试，或者清空搜索查看全部收藏。') : selectedPlaylist ? t('换个歌名或歌手试试，或者清空搜索查看整个歌单。') : t('换个歌名或歌手试试，或者清空搜索查看全部曲库。') }}</p><button type="button" class="search-reset" @click="clearSearch">{{ view === 'recent' ? t('查看全部记录') : view === 'favorites' ? t('查看全部收藏') : t('查看全部歌曲') }}</button></div>
          <template v-else>
            <template v-for="(section, index) in sections" :key="section.day">
              <div v-if="view === 'recent'" class="list-heading recent-day">
                <h2>{{ section.label }}</h2>
                <button v-if="!index && !searching" type="button" class="clear-recent" @click="clearDialog?.showModal()">
                  <PhTrash aria-hidden="true" />{{ t('清空记录') }}
                </button>
              </div>
              <TrackList :tracks="section.tracks" :label="section.label" :times="view === 'recent' ? times : undefined"
                :current-id="current?.id" :playing="playing" :deleting="deleting || renaming || playlistBusy"
                :favoriting="favoriting" :in-playlist="!!selectedPlaylist" :picker-id="picker?.fromPlayer ? undefined : picker?.track.id"
                :playlists-loading="playlistsLoading" @add="togglePicker" @select="selectFromView" @delete="requestDelete"
                @rename="requestRename" @favorite="toggleFavorite" @remove-from-playlist="removeTrackFromPlaylist" @play-next="playNext" />
            </template>
          </template>
        </div>
        <p v-if="favoriteError" class="favorite-error error" role="alert">{{ text(favoriteError) }} <button type="button" @click="refresh">{{ t('刷新曲库') }}</button></p>
        <p class="library-note visually-hidden">{{ libraryNote }}</p>
      </section>
      <div v-if="playlistError && !playlistPrompt && !picker" class="library-notice favorite-error error" role="alert">
        {{ text(playlistError) }}
        <button type="button" @click="playlistError = ''">{{ t('关闭') }}</button>
      </div>
      <p v-else-if="notice" class="library-notice success" role="status">{{ text(notice) }}</p>
    </main>

    <dialog v-if="view === 'recent'" ref="clearDialog" class="delete-dialog clear-dialog" aria-labelledby="clear-title">
      <h2 id="clear-title">{{ t('清空播放记录？') }}</h2>
      <p>{{ t('只清除这台设备的播放记录，不会删除音乐或中断播放。') }}</p>
      <div class="delete-dialog-actions">
        <button type="button" class="dialog-cancel" autofocus @click="clearDialog?.close()">{{ t('取消') }}</button>
        <button type="button" class="dialog-confirm" @click="confirmClear">{{ t('清空记录') }}</button>
      </div>
    </dialog>
    <div v-if="drawerOpen && overlaySettings" class="settings-scrim" aria-hidden="true" @click="queueOpen ? closeQueue() : closeSettings()"></div>
    <SettingsPanel :open="settingsOpen" :overlay="overlaySettings" :capacity="capacity" :loading="capacityLoading" :error="capacityError"
      :shortcuts-open="shortcutsOpen" :shortcuts-enabled="shortcutsEnabled"
      @close="closeSettings" @refresh="refreshCapacity" @shortcuts="shortcutsOpen = true" />

    <footer class="player-bar" :inert="drawerOpen && overlaySettings" :aria-label="t('音乐播放器')">
      <div class="now-playing">
        <button type="button" class="now-playing-art-button" :disabled="!current" :aria-label="current ? t('展开正在播放：{title}', { title: current.title }) : t('展开正在播放')" aria-haspopup="dialog" aria-controls="now-playing-view" :aria-expanded="nowPlayingOpen" @click="nowPlayingOpen = true">
          <TrackArtwork class="player-art" :class="{ active: playing }" :url="current?.coverUrl" :track-id="current?.id" />
        </button>
        <div class="now-playing-copy">
          <div class="now-playing-title">
            <button v-if="current" type="button" class="now-playing-title-button" :aria-label="t('展开正在播放：{title}', { title: current.title })" aria-haspopup="dialog" aria-controls="now-playing-view" :aria-expanded="nowPlayingOpen" @click="nowPlayingOpen = true"><strong :title="current.title">{{ current.title }}</strong></button>
            <strong v-else>{{ t('还没有正在播放的音乐') }}</strong>
            <div v-if="current" class="now-playing-actions" role="group" :aria-label="t('当前歌曲操作')">
              <FavoriteButton :title="current.title" :favorite="current.favorite" :busy="favoriting.has(current.id) || deleting || renaming || !!pendingDelete || !!pendingRename" @toggle="toggleFavorite(current)" />
              <button class="playlist-add-button" type="button" :aria-label="t('将当前歌曲加入歌单')" :title="t('加入歌单')" aria-haspopup="dialog"
                :disabled="playlistBusy || playlistsLoading || deleting || renaming || !!pendingDelete || !!pendingRename"
                :aria-expanded="!!picker?.fromPlayer" :aria-controls="picker?.fromPlayer ? 'playlist-picker' : undefined"
                @click="togglePicker(current, $event.currentTarget as HTMLElement, true)">
                <PhListPlus aria-hidden="true" />
              </button>
            </div>
          </div>
          <div v-if="current" class="player-details">
            <span class="player-artist" :title="current.artist || t('未知歌手')">{{ current.artist || t('未知歌手') }}</span>
            <span v-if="current.album" class="player-detail-separator" aria-hidden="true">·</span>
            <span v-if="current.album" class="player-album" :title="current.album || t('未知专辑')">{{ current.album || t('未知专辑') }}</span>
          </div>
          <span v-else class="player-artist">{{ t('从曲库选择一首歌') }}</span>
          <span v-if="current" class="player-state" :class="{ 'visually-hidden': !buffering }" role="status">{{ buffering ? t('正在加载…') : playing ? t('正在播放') : t('已暂停') }}</span>
        </div>
      </div>
      <PlayerControls :track-id="current?.id" :playing="playing" :time="playbackTime" :duration="duration" :can-previous="canPrevious" :can-next="canNext" @toggle="togglePlayback" @previous="adjacent(-1)" @next="adjacent(1)" @seek="seekTo" />
      <div class="player-settings">
        <PlaybackModeButton v-model:mode="playbackMode" />
        <button ref="queueToggle" class="queue-toggle" type="button" :aria-label="t('播放队列')" :title="t('播放队列')" aria-haspopup="dialog" :aria-expanded="queueOpen" aria-controls="playback-queue" @click="toggleQueue">
          <PhQueue aria-hidden="true" />
          <span v-if="hasQueuedTracks" class="queue-count">{{ queuedTracks.length }}</span>
        </button>
        <VolumeControls :volume="volume" :muted="muted" @volume="setVolume" @mute="toggleMute" />
        <button class="expand-player" :disabled="!current" :aria-label="t('展开正在播放')" :title="t('展开正在播放')" aria-haspopup="dialog"
          aria-controls="now-playing-view" :aria-expanded="nowPlayingOpen" @click="nowPlayingOpen = true">
          <PhArrowsOutSimple aria-hidden="true" />
        </button>
      </div>
      <audio ref="audio" hidden preload="metadata" :src="current?.audioUrl" :loop="!!current && playbackMode === 'repeat-one' && !hasQueuedTracks && (currentIndex >= 0 || manualActive)" @playing="onPlaying" @pause="playing = false; buffering = false; updateTime(true)" @timeupdate="updateTime()" @loadedmetadata="updateMetadata" @durationchange="updateMetadata" @emptied="playbackTime = 0; duration = 0" @volumechange="syncVolume" @waiting="buffering = true" @canplay="buffering = false" @ended="ended" @error="audioFailed">{{ t('你的浏览器不支持音频播放。') }}</audio>
      <p v-if="playerError" class="player-error" role="alert">{{ text(playerError) }} <button v-if="current" @click="select(current)">{{ t('重试播放') }}</button></p>
    </footer>
    <NowPlayingView :open="nowPlayingOpen" :shortcuts-open="shortcutsOpen" :shortcuts-enabled="shortcutsEnabled" :track="current" :playing="playing" :buffering="buffering" :time="playbackTime" :duration="duration"
      :can-previous="canPrevious" :can-next="canNext" :volume="volume" :muted="muted"
      :favorite-busy="!!current && (favoriting.has(current.id) || deleting || renaming || !!pendingDelete || !!pendingRename)"
      :player-error="playerError" :favorite-error="favoriteError" :return-label="view === 'recent' ? t('返回最近播放') : view === 'favorites' ? t('返回收藏') : selectedPlaylist ? t('返回歌单') : t('返回曲库')"
      @close="nowPlayingOpen = false" @closed="nowPlayingClosed" @shortcuts="shortcutsOpen = true" @toggle="togglePlayback" @previous="adjacent(-1)" @next="adjacent(1)" @seek="seekTo"
      @favorite="current && toggleFavorite(current)" @volume="setVolume" @mute="toggleMute" @retry="current && select(current)" />
    <PlaybackQueuePanel :open="queueOpen" :current="current" :queued="queuedTracks" :upcoming="sourceTracks" :source-title="queueTitle" :mode="playbackMode"
      :playing="playing" :overlay="overlaySettings" @close="closeQueue" @dismiss="queueOpen = false" @move="moveTrack" @remove="removeTrack"
      @reorder="reorder" @play="(id, queued) => playTarget(playEntry(id, queued))" @clear="clearManual" />
    <DeleteTrackDialog :track="pendingDelete" :busy="deleting" :error="deleteError" :is-current="pendingDelete?.id === current?.id" @cancel="pendingDelete = undefined" @confirm="confirmDelete" />
    <RenameTrackDialog :track="pendingRename" :busy="renaming" :error="renameError" @cancel="pendingRename = undefined" @save="saveRename" />
    <PlaylistPicker v-if="picker" :key="picker.track.id" :track="picker.track" :anchor="picker.anchor" :playlists="playlists"
      :busy="playlistBusy" :error="playlistError" :load-error="playlistsLoadError" :loading="playlistsLoading"
      @close="closePicker" @add="addTrackToPlaylist" @create="createWithTrack" @refresh="refreshPlaylists" />
    <PlaylistDialog :prompt="playlistPrompt" :busy="playlistBusy" :error="playlistError" @cancel="playlistPrompt = undefined; playlistError = ''" @name="savePlaylistName" @delete="confirmPlaylistDeletion" />
    <KeyboardShortcutsDialog :open="shortcutsOpen" :enabled="shortcutsEnabled" @close="shortcutsOpen = false" @enabled="setShortcutsEnabled" />
  </div>
</template>
