# Auvalys Web PWA

An unofficial, independent, browser-based music player and discovery app designed for Safari on iPhone. This is **not** an APK-to-IPA conversion or a native iOS app, and it is not affiliated with the Auvalys developer, Spotify, Google, YouTube, or Apple.

## Included
- Local music library: import audio from Files/device storage, search, favourites, sorting, playlists, M3U/M3U8/CSV playlist import.
- Audio player: queue, shuffle, repeat, seek, playback history/statistics and Media Session controls where supported by the browser.
- Synchronized LRC lyrics, LRCLIB lookup, manual chord progression editor, semitone transposition and capo.
- Poster Studio exports PNG artwork (Story, Square, Portrait and custom ratios).
- Five-band equalizer for locally imported audio through Web Audio.
- Spotify catalogue discovery (tracks, artists, albums and playlists) using OAuth Authorization Code + PKCE; Spotify Embed playback and optional Web Playback SDK.
- YouTube Data API search and official YouTube IFrame embedded playback.
- PWA installability, offline app shell, sleep timer, themes and local backup/restore.

## Run locally
Serve this directory over localhost or HTTPS; do not open it with `file://`.

```bash
python -m http.server 8080
```

Then visit `http://localhost:8080`.

## Configure online providers
The app does not ship with API credentials.

### Spotify
1. Create an app in the Spotify Developer Dashboard.
2. Add this exact Redirect URI for GitHub Pages: `https://munggar.github.io/spiffy/`.
3. Copy the Client ID into Settings → Spotify Client ID; save the same redirect URI.
4. Connect Spotify and approve the requested scopes.
5. Search tracks, artists, albums and playlists in Explore.

Do not enter a Spotify Client Secret in the browser. PKCE is used instead. Full streaming through Spotify Web Playback SDK requires an eligible Spotify Premium account and the relevant SDK permissions; Spotify Embed remains subject to Spotify's availability, product and playback restrictions.

### YouTube
1. Create a Google Cloud project and enable YouTube Data API v3.
2. Create an API key, restrict it to the deployed HTTP referrer (`https://munggar.github.io/*`) and restrict the key to YouTube Data API v3.
3. Enter the key in Settings → YouTube Data API key.
4. Search and play videos using the official embedded player.

The app does not extract YouTube audio streams or provide unofficial downloads. Search quota and embed availability are controlled by Google/YouTube and video owners.

## Install on iPhone
1. Open `https://munggar.github.io/spiffy/` in Safari.
2. Tap Share → Add to Home Screen.
3. Enable Open as Web App if shown, then tap Add.
4. Launch Auvalys Web from the Home Screen.

Use HTTPS. Keep the app updated by reloading after a new deployment; the service worker caches the application shell, not music files.

## Important differences from the Android APK
This PWA cannot provide exact parity with native Android. It does not implement Android overlay/Dynamic Island services, Android widgets, Android Auto, Shazam-native background recognition, system-wide EQ, native notification controls, local ONNX model inference, automatic AI chord detection, AI background removal, or video poster rendering. Browser background audio, autoplay and lock-screen behaviour depend on Safari/iOS policies and need physical-device testing.

Spotify/YouTube catalogue and playback use their official APIs and embedded players. Availability, sign-in, subscription requirements, region and quota limits remain with the providers. Local audio formats depend on iOS Safari decoding support. The app has not been validated on every iPhone/iOS version.

## Privacy and security
- No project-owned backend, analytics or bundled credentials.
- Local files, metadata, playlists, history and preferences are stored in browser IndexedDB/localStorage on the current origin/device.
- Spotify tokens use browser session storage; a new session may require reconnecting.
- Spotify Client ID and YouTube API key are stored in browser localStorage. Restrict the YouTube key by referrer and API.
- Imported audio is not uploaded to this repository or a project server.
- Never add API secrets or personal tokens to Git.

## Repository and license
This is independent PWA code licensed under the MIT License. The name Auvalys is used only to identify the Android app that inspired this compatibility project; all third-party trademarks and content remain with their respective owners.
