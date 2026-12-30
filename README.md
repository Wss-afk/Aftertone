# Aftertone

[简体中文](README.zh-CN.md)

Aftertone is a personal music library and player that runs on your computer and opens in a desktop browser. Import your own audio files, organize them with favorites and playlists, and listen from one place. Audio stays on your disk, while MySQL stores track information, artwork, favorites, and playlists.

## Features

- **Batch import:** Drag in multiple files, follow each track’s progress, skip exact duplicates, and retry failed imports individually.
- **Automatic audio processing:** Keep valid MP3 files as-is. FFmpeg converts supported formats such as M4A, AAC, WAV, FLAC, and Ogg to MP3 for playback.
- **Library management:** Search across titles, artists, and albums. Imports read embedded tags and artwork. You can edit track details and replace covers. Tracks without artwork use one of four local illustrations without changing your music files.
- **Collection playback:** Start the library, favorites, or a playlist with Play all or Shuffle. The banner shows the combined duration when all track lengths are known. Search and sort the library by title, artist, or album. The queue keeps its order until you select a track or start the collection again.
- **Favorites and playlists:** Use the list-plus button beside any track or in the bottom player to choose a playlist or create one without interrupting playback. A check mark identifies playlists that already contain the track.
- **Playback controls** include sequential play, repeat one, shuffle, and repeat all. Hover over the seek bar to preview a time. On supported browsers, hardware media keys and system playback controls use the same queue.
- **Keyboard shortcuts:** Control playback, skip tracks, seek, adjust volume, and focus search. Press `?` or open Settings → Keyboard shortcuts for bilingual help and a saved on/off preference.
- **Full-window player:** Click the bottom player’s artwork, title, or expand button for a record sleeve and spinning vinyl label with playback controls, favorites, and volume. The label stops when paused and respects reduced motion. Return with the back button or Escape without interrupting playback or losing your place in the library.
- **Resume playback** restores the last track, position, source, queue, volume, mute state, playback mode and library sort in the same browser. Playback stays paused until you press Play.
- **Recently played** groups the last 200 distinct songs by local day. Search the history, replay a song or clear the records in this browser without interrupting playback.
- **Playback queue** opens from the bottom player. Drag a grip, use the arrows, play a song directly, remove it from the queue, or clear manual requests. Play Next takes priority over the source list. During the final 20 seconds, the player can preload the next track.
- **Visual themes:** Choose Rainy Night or Forest Green under Settings → Appearance. Your browser remembers the choice, and you can switch while listening.
- **Interface languages:** Switch between Simplified Chinese and English in Settings. The choice is saved in your browser. Playback, searches, queues, and pending imports continue while labels and messages update.
- **Storage protection:** See how much space your library uses and how much is free. Imports pause when the disk falls below the configured free-space threshold.

## Keyboard shortcuts

| Keys | Action |
| --- | --- |
| Space or K | Play / pause |
| P / N | Previous / next track |
| J / L | Back / forward 5 seconds |
| - / + or = | Volume down / up 5% |
| M | Mute / unmute |
| / | Focus search and select its current text |
| ? | Open keyboard help |

Shortcuts are enabled by default. The help panel saves your preference in the browser. You can reopen it from Settings or the full-window player even when shortcuts are disabled. Inputs, menus, action dialogs, and native slider navigation retain their own keys. Space activates a focused button normally. Seeking and volume support held keys; toggles and track skips trigger once per press. In Now Playing, `/` returns to the library view before focusing search, while playback continues.

## How it works

| Component | Technology |
| --- | --- |
| Browser interface | Vue 3, TypeScript, and Vite |
| API and audio streaming | Java 21, Spring Boot, and HTTP range requests |
| Library data | MySQL 8.4, Spring Data JPA, and Flyway |
| Audio inspection and conversion | FFprobe and FFmpeg |

## Run locally on Windows

Install **Java 21**, **MySQL 8.4**, and **npm**. Use Node.js **22.18+ in the 22.x series** or **24.12+**. If your Node.js version is older, run `./scripts/setup-node.ps1` from the project root to prepare a compatible project runtime. The backend uses the Maven Wrapper.

Run these commands from the project root in PowerShell:

```powershell
.\scripts\setup-ffmpeg.ps1
.\scripts\init-database.ps1 -Port 3306
.\scripts\start-backend.ps1
```

Replace `3306` with your MySQL port if it differs. Run the database initialization only for a fresh installation; it creates a dedicated database and application account. For an existing setup, use the database configuration described in the [Chinese guide](README.zh-CN.md#首次配置数据库--手动配置).

In another PowerShell window, run:

```powershell
.\scripts\start-frontend.ps1
```

Open [http://127.0.0.1:5173](http://127.0.0.1:5173) and import some audio. Open Settings from the gear icon to change the language, theme, or keyboard shortcuts and check storage. Settings and the playlist picker start closed. A fresh browser defaults to Simplified Chinese. The backend and frontend bind to localhost by default.

## Project layout

- `frontend/` — browser interface, player, and frontend tests
- `backend/` — API, audio processing, database migrations, and backend tests
- `scripts/` — Windows setup, startup, and verification scripts
- `docs/` — verification notes and design references

Aftertone is in local development. See the [changelog](CHANGELOG.md) and [roadmap](plan.md) for progress and planned work.
