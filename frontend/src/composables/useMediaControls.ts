import { onBeforeUnmount, watch, type Ref } from 'vue'
import type { Track } from '../api/tracks'

type PlaybackControls = {
  current: Ref<Track | undefined>
  audio: Ref<HTMLAudioElement | undefined>
  playing: Ref<boolean>
  duration: Ref<number>
  time: Ref<number>
  play: () => void
  pause: () => void
  skip: (direction: 1 | -1) => void
  seek: (time: number) => void
}

// Some browsers expose only a subset of Media Session actions.
export function useMediaControls(player: PlaybackControls) {
  const session = navigator.mediaSession
  if (!session) return
  const registered: MediaSessionAction[] = []
  function bind(action: MediaSessionAction, handler: MediaSessionActionHandler) {
    try {
      session.setActionHandler(action, handler)
      registered.push(action)
    } catch { /* Leave unsupported actions to the browser. */ }
  }
  bind('play', player.play)
  bind('pause', player.pause)
  bind('previoustrack', () => player.skip(-1))
  bind('nexttrack', () => player.skip(1))
  bind('seekto', ({ seekTime }) => { if (seekTime != null) player.seek(seekTime) })
  bind('seekbackward', ({ seekOffset }) => player.seek((player.audio.value?.currentTime ?? 0) - (seekOffset ?? 5)))
  bind('seekforward', ({ seekOffset }) => player.seek((player.audio.value?.currentTime ?? 0) + (seekOffset ?? 5)))
  watch(player.current, track => {
    if (typeof MediaMetadata === 'undefined') return
    const metadata = track && { title: track.title, artist: track.artist, album: track.album }
    try {
      session.metadata = track ? new MediaMetadata({
        ...metadata, artwork: track.coverUrl ? [{ src: track.coverUrl }] : [{ src: '/aftertone.svg', type: 'image/svg+xml' }],
      }) : null
    } catch {
      try { session.metadata = metadata ? new MediaMetadata(metadata) : null } catch { /* Optional metadata. */ }
    }
  }, { immediate: true })
  watch([player.current, player.playing], ([track, playing]) => {
    session.playbackState = !track ? 'none' : playing ? 'playing' : 'paused'
  }, { immediate: true })
  watch([player.duration, () => Math.floor(player.time.value), player.playing], ([duration]) => {
    try {
      if (duration > 0) session.setPositionState?.({ duration, position: Math.min(duration, player.time.value), playbackRate: 1 })
      else session.setPositionState?.()
    } catch { /* Browsers without position reporting still support play and pause. */ }
  })
  onBeforeUnmount(() => {
    for (const action of registered) session.setActionHandler(action, null)
    session.metadata = null
    session.playbackState = 'none'
    try { session.setPositionState?.() } catch { /* Optional position reporting. */ }
  })
}

export function useNextTrackPreload(options: {
  current: Ref<Track | undefined>
  playing: Ref<boolean>
  time: Ref<number>
  duration: Ref<number>
  next: Ref<Track | undefined>
  prepare: () => void
}) {
  // Warm just one local media URL, late enough to avoid downloading skipped tracks.
  const nearEnd = () => options.playing.value && options.duration.value > 0
    && options.duration.value - options.time.value <= 20
  // Resolve a shuffle order before opening a request, so preparing the order
  // cannot cancel and restart the same preload in the next update.
  watch([nearEnd, options.current], ([active]) => { if (active) options.prepare() })
  watch([nearEnd, options.current, options.next], ([active, , next], _, onCleanup) => {
    if (!active) return
    if (!next || next.id === options.current.value?.id) return
    const preload = new Audio()
    preload.preload = 'auto'
    preload.muted = true
    preload.src = next.audioUrl
    onCleanup(() => {
      preload.removeAttribute('src')
      preload.load()
    })
  }, { flush: 'post' })
}
