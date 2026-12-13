'use strict';

const DB_NAME = 'auvalys-web-local';
const DB_VERSION = 1;
const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const audio = $('#audioElement');

const state = {
  db: null,
  tracks: [],
  playlists: [],
  history: [],
  tab: 'home',
  libraryFilter: 'all',
  sort: 'recent',
  search: '',
  activePlaylistId: null,
  currentTrackId: null,
  queue: [],
  queueIndex: -1,
  currentObjectUrl: null,
  posterImage: null,
  posterImageUrl: null,
  posterRatio: 'story',
  posterBackground: 'aurora',
  transpose: 0,
  repeat: 0,
  shuffle: false,
  sleepTimer: null,
  sleepTimerLabel: '',
  currentHistoryId: null,
  lastAudioTime: 0,
  listenedSeconds: Number(localStorage.getItem('auvalys-listened-seconds') || 0),
  favoriteIds: new Set(JSON.parse(localStorage.getItem('auvalys-favorites') || '[]')),
};

const palette = {
  aurora: ['#17182f', '#3d397a', '#1f5b5b'],
  night: ['#070e1b', '#172c45', '#24384a'],
  sunset: ['#48283d', '#b45e69', '#e9a86d'],
  forest: ['#0e302d', '#28645b', '#99a66e'],
  paper: ['#b59a7c', '#dfc8a8', '#f4e8d5'],
};

function uid(prefix = 'id') {
  return `${prefix}-${crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`}`;
}
function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('tracks')) db.createObjectStore('tracks', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('playlists')) db.createObjectStore('playlists', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('history')) db.createObjectStore('history', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('settings')) db.createObjectStore('settings', { keyPath: 'key' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Database gagal dibuka.'));
  });
}
function tx(store, mode = 'readonly') { return state.db.transaction(store, mode).objectStore(store); }
function dbGetAll(store) {
  return new Promise((resolve, reject) => {
    const request = tx(store).getAll();
    request.onsuccess = () => resolve(request.result || []);
    request.onerror = () => reject(request.error);
  });
}
function dbGet(store, key) {
  return new Promise((resolve, reject) => {
    const request = tx(store).get(key);
    request.onsuccess = () => resolve(request.result || null);
    request.onerror = () => reject(request.error);
  });
}
function dbPut(store, value) {
  return new Promise((resolve, reject) => {
    const request = tx(store, 'readwrite').put(value);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
function dbDelete(store, key) {
  return new Promise((resolve, reject) => {
    const request = tx(store, 'readwrite').delete(key);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
}
function dbClear(store) {
  return new Promise((resolve, reject) => {
    const request = tx(store, 'readwrite').clear();
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
}
function escapeText(value = '') {
  return String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
}
function formatTime(seconds = 0) {
  if (!Number.isFinite(seconds) || seconds < 0) seconds = 0;
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${String(secs).padStart(2, '0')}`;
}
function titleFromFileName(name) {
  const base = name.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').trim();
  const parts = base.split(/\s[-–—]\s/);
  return parts.length > 1
    ? { artist: parts[0].trim() || 'Artis tidak diketahui', title: parts.slice(1).join(' - ').trim() }
    : { artist: 'Artis tidak diketahui', title: base || 'Tanpa judul' };
}
function toast(message) {
  const element = $('#toast');
  element.textContent = message;
  element.classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => element.classList.remove('show'), 2800);
}
function setTab(tab) {
  state.tab = tab;
  state.activePlaylistId = null;
  $$('.view').forEach((view) => view.classList.toggle('active', view.id === `view-${tab}`));
  $$('[data-tab]').forEach((button) => button.classList.toggle('active', button.dataset.tab === tab));
  const labels = { home: 'Beranda', discover: 'Jelajah musik', library: 'Pustaka', lyrics: 'Lirik & Chord', poster: 'Poster Studio', history: 'Riwayat', settings: 'Pengaturan' };
  $('#breadcrumbCurrent').textContent = labels[tab] || 'Beranda';
  if (tab === 'discover') window.AuvalysOnline?.onTab?.();
  if (tab === 'lyrics') renderLyricsStudio();
  if (tab === 'poster') renderPosterTrackOptions();
  if (tab === 'history') renderHistory();
  window.scrollTo({ top: 0, behavior: document.body.classList.contains('reduce-motion') ? 'auto' : 'smooth' });
}
function getCurrentTrack() { return state.tracks.find((track) => track.id === state.currentTrackId) || null; }
function getTrack(id) { return state.tracks.find((track) => track.id === id) || null; }
function makeArt(title = '') {
  const palettes = [
    ['#51458b', '#244d56'], ['#8e536c', '#393b70'], ['#b17b52', '#4f456a'],
    ['#277267', '#283e64'], ['#594777', '#a56f58'], ['#2d536b', '#6961a8'],
  ];
  let hash = 0;
  for (const character of title) hash = (hash * 31 + character.charCodeAt(0)) | 0;
  const [a, b] = palettes[Math.abs(hash) % palettes.length];
  return `linear-gradient(140deg,${a},${b})`;
}
function trackRow(track, index, options = {}) {
  const row = document.createElement('div');
  row.className = 'track-row';
  row.dataset.trackId = track.id;
  const title = escapeText(track.title || 'Tanpa judul');
  const artist = escapeText(track.artist || 'Artis tidak diketahui');
  row.innerHTML = `
    <span class="track-index">${String(index + 1).padStart(2, '0')}</span>
    <div class="track-art" style="background:${makeArt(track.title)}">♫</div>
    <div class="track-main"><b>${title}</b><small>${artist}</small></div>
    <span class="track-album">${escapeText(track.album || 'File lokal')}</span>
    <span class="track-duration">${formatTime(track.duration || 0)}</span>
    <button class="track-play" data-action="play" data-id="${track.id}" title="Putar">${state.currentTrackId === track.id && !audio.paused ? 'Ⅱ' : '▶'}</button>
    <button class="track-more" data-action="more" data-id="${track.id}" title="Opsi">•••</button>`;
  if (options.history) row.querySelector('.track-index').textContent = '↗';
  return row;
}
function renderTrackList(target, tracks, options = {}) {
  target.replaceChildren();
  if (!tracks.length) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    const title = options.emptyTitle || 'Belum ada lagu';
    const description = options.emptyDescription || 'Pilih file audio untuk menambahkannya ke pustaka.';
    empty.innerHTML = `<div class="empty-disc">♫</div><b>${escapeText(title)}</b><p>${escapeText(description)}</p>${options.showImport === false ? '' : '<button class="outline-button" data-action="import">＋ Pilih file audio</button>'}`;
    target.append(empty);
    return;
  }
  tracks.forEach((track, index) => target.append(trackRow(track, index, options)));
}
function filterTrackList(tracks) {
  const term = state.search.trim().toLowerCase();
  if (!term) return tracks;
  return tracks.filter((track) => `${track.title} ${track.artist} ${track.album}`.toLowerCase().includes(term));
}
function renderHome() {
  $('#statTracks').textContent = state.tracks.length;
  $('#statPlaylists').textContent = state.playlists.length;
  $('#statMinutes').textContent = `${Math.floor(state.listenedSeconds / 60)}m`;
  $('#statPlays').textContent = state.history.length;
  const recentlyAdded = [...state.tracks].sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0)).slice(0, 5);
  renderTrackList($('#recentTracks'), recentlyAdded, { emptyTitle: 'Pustakamu masih kosong', emptyDescription: 'Tambahkan file audio dari perangkat. File akan disimpan di browser ini agar bisa diputar lagi tanpa memilih ulang.', showImport: true });
  renderSidebarPlaylists();
  renderPlayer();
  renderStorage();
}
function renderSidebarPlaylists() {
  const target = $('#sidebarPlaylists');
  target.replaceChildren();
  if (!state.playlists.length) {
    const empty = document.createElement('div');
    empty.className = 'empty-side';
    empty.textContent = 'Playlist kamu akan muncul di sini.';
    target.append(empty);
    return;
  }
  state.playlists.forEach((playlist) => {
    const button = document.createElement('button');
    button.className = 'playlist-link';
    button.textContent = `♫  ${playlist.name} (${playlist.trackIds.length})`;
    button.title = playlist.name;
    button.addEventListener('click', () => openPlaylist(playlist.id));
    target.append(button);
  });
}
function renderLibrary() {
  let tracks = [...state.tracks];
  const playlist = state.activePlaylistId ? state.playlists.find((item) => item.id === state.activePlaylistId) : null;
  if (playlist) {
    const order = new Map(playlist.trackIds.map((id, index) => [id, index]));
    tracks = tracks.filter((track) => order.has(track.id)).sort((a, b) => order.get(a.id) - order.get(b.id));
  } else if (state.libraryFilter === 'recent') {
    tracks.sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0));
  } else if (state.sort === 'title') {
    tracks.sort((a, b) => a.title.localeCompare(b.title));
  } else if (state.sort === 'artist') {
    tracks.sort((a, b) => a.artist.localeCompare(b.artist));
  } else {
    tracks.sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0));
  }
  tracks = filterTrackList(tracks);
  if (playlist) {
    $('#view-library').querySelector('.page-heading h1').innerHTML = `${escapeText(playlist.name)} <em>.</em>`;
    $('#view-library').querySelector('.page-heading .muted').textContent = `${playlist.trackIds.length} lagu dalam playlist ini.`;
  } else {
    $('#view-library').querySelector('.page-heading h1').innerHTML = 'Pustaka <em>musik.</em>';
    $('#view-library').querySelector('.page-heading .muted').textContent = 'Semua file audio yang kamu impor tersimpan di perangkat ini.';
  }
  $('#libraryCount').textContent = `${tracks.length} lagu`;
  renderTrackList($('#libraryTracks'), tracks, { emptyTitle: playlist ? 'Playlist ini masih kosong' : 'Belum ada musik di pustaka', emptyDescription: playlist ? 'Tambahkan lagu dari menu opsi pada sebuah track.' : 'Tambahkan file audio dari perangkat untuk mulai mendengarkan.' });
}
function renderPlayer() {
  const track = getCurrentTrack();
  $('#playerTitle').textContent = track?.title || 'Belum ada lagu';
  $('#playerArtist').textContent = track?.artist || 'Tambahkan musik untuk mulai';
  $('#fullPlayerTitle').textContent = track?.title || 'Belum ada lagu';
  $('#fullPlayerArtist').textContent = track?.artist || 'Tambahkan musik untuk mulai';
  $('#lyricsTrackTitle').textContent = track?.title || 'Belum ada lagu diputar';
  $('#lyricsTrackArtist').textContent = track?.artist || 'Pilih lagu untuk mulai.';
  $('#playerPlay').textContent = audio.paused ? '▶' : 'Ⅱ';
  $('#fullPlay').textContent = audio.paused ? '▶' : 'Ⅱ';
  $('#favoriteButton').textContent = track && state.favoriteIds.has(track.id) ? '♥' : '♡';
  $('#playerArt').style.background = makeArt(track?.title || 'Auvalys');
  $('#fullPlayerArt').style.background = makeArt(track?.title || 'Auvalys');
  $('#playerArt').textContent = '♫';
  $('#fullPlayerArt').textContent = '♫';
  const duration = Number.isFinite(audio.duration) ? audio.duration : track?.duration || 0;
  $('#playerDuration').textContent = formatTime(duration);
  $('#fullDuration').textContent = formatTime(duration);
  const current = Number.isFinite(audio.currentTime) ? audio.currentTime : 0;
  $('#playerElapsed').textContent = formatTime(current);
  $('#fullElapsed').textContent = formatTime(current);
  const progress = duration > 0 ? current / duration * 1000 : 0;
  $('#progressRange').value = progress;
  $('#fullProgressRange').value = progress;
  $('#shuffleButton').style.color = state.shuffle ? '#b6aaff' : '';
  $('#repeatButton').textContent = state.repeat === 1 ? '↻ Repeat one' : state.repeat === 2 ? '↻ Repeat all' : '↻ Repeat off';
  $('#repeatButton').style.color = state.repeat ? '#b6aaff' : '';
}
function parseLrc(text) {
  const lines = [];
  for (const raw of String(text || '').split(/\r?\n/)) {
    const matches = [...raw.matchAll(/\[(\d{1,2}):(\d{2})(?:[.:](\d{1,3}))?\]/g)];
    const lyric = raw.replace(/\[[^\]]+\]/g, '').trim();
    if (!matches.length || !lyric) continue;
    for (const match of matches) {
      const centis = match[3] ? Number(match[3].padEnd(2, '0').slice(0, 3)) / (match[3].length === 3 ? 1000 : 100) : 0;
      lines.push({ time: Number(match[1]) * 60 + Number(match[2]) + centis, text: lyric });
    }
  }
  return lines.sort((a, b) => a.time - b.time);
}
function renderLyricsStudio() {
  const track = getCurrentTrack();
  const text = track?.lyrics || '';
  if ($('#lyricsText').value !== text) $('#lyricsText').value = text;
  if (state.currentTrackId && !text && $('#lyricsText').value.trim() === '') {
    $('#lyricViewer').innerHTML = '<div class="lyrics-placeholder"><span>≋</span><b>Lirik belum ditambahkan</b><p>Impor file .LRC atau tempel lirik bertimestamp.</p></div>';
  }
  renderSyncedLyrics(true);
  $('#lyricsTrackTitle').textContent = track?.title || 'Belum ada lagu diputar';
  $('#lyricsTrackArtist').textContent = track?.artist || 'Pilih lagu untuk mulai.';
}
function renderSyncedLyrics(force = false) {
  const track = getCurrentTrack();
  const lines = parseLrc(track?.lyrics || $('#lyricsText').value || '');
  const viewer = $('#lyricViewer');
  if (!lines.length) {
    if (force || !viewer.querySelector('.lyrics-placeholder')) {
      viewer.innerHTML = '<div class="lyrics-placeholder"><span>≋</span><b>Lirik akan tampil di sini</b><p>Impor file .LRC atau tempel lirik bertimestamp.</p></div>';
    }
    return;
  }
  if (force || viewer.dataset.trackId !== (track?.id || 'editor')) {
    viewer.dataset.trackId = track?.id || 'editor';
    viewer.replaceChildren();
    lines.forEach((line, index) => {
      const div = document.createElement('div');
      div.className = 'lyric-line';
      div.dataset.time = line.time;
      div.dataset.index = index;
      div.textContent = line.text;
      viewer.append(div);
    });
  }
  const current = Number.isFinite(audio.currentTime) ? audio.currentTime : 0;
  let active = -1;
  lines.forEach((line, index) => { if (line.time <= current + 0.12) active = index; });
  const elements = $$('.lyric-line', viewer);
  elements.forEach((element, index) => element.classList.toggle('active', index === active));
  if (active >= 0 && (force || Number(viewer.dataset.lastActive) !== active)) {
    elements[active]?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }
  viewer.dataset.lastActive = String(active);
}
function chordNoteIndex(note) {
  const map = { C: 0, 'B#': 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, Fb: 4, 'E#': 5, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11, Cb: 11 };
  return map[note] ?? null;
}
const sharpNotes = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const flatNotes = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
function transposeChordToken(token, semitones) {
  const match = token.match(/^([A-G](?:#|b)?)(.*)$/);
  if (!match) return token;
  const sourceNote = match[1];
  const suffix = match[2];
  const index = chordNoteIndex(sourceNote);
  if (index === null) return token;
  const next = ((index + semitones) % 12 + 12) % 12;
  const useFlats = sourceNote.includes('b') || /^(Bb|Eb|Ab|Db)$/.test(sourceNote);
  return `${(useFlats ? flatNotes : sharpNotes)[next]}${suffix}`;
}
function transposeChordString(value, semitones) {
  return String(value || '').replace(/(^|[^A-Za-z])([A-G](?:#|b)?(?:m|maj|min|dim|aug|sus|add)?\d*(?:\([^)]*\))?(?:\/[A-G](?:#|b)?)?)(?=$|[^A-Za-z])/g, (whole, before, token) => {
    const parts = token.split('/');
    return before + parts.map((part) => transposeChordToken(part, semitones)).join('/');
  });
}
function renderTransposedChords() {
  const input = $('#chordInput').value.trim();
  const capo = Number($('#capoSelect').value || 0);
  const effectiveShift = state.transpose - capo;
  const value = transposeChordString(input, effectiveShift);
  const shiftLabel = `${state.transpose > 0 ? '+' : ''}${state.transpose} semitone`;
  $('#transposeValue').textContent = capo ? `${shiftLabel} · Capo ${capo}` : shiftLabel;
  $('#transposeRange').value = state.transpose;
  const tokens = value.match(/[A-G](?:#|b)?(?:m|maj|min|dim|aug|sus|add)?\d*(?:\([^)]*\))?(?:\/[A-G](?:#|b)?)?/g) || [];
  $('#transposedChords').replaceChildren();
  if (!tokens.length) {
    const note = document.createElement('span');
    note.className = 'muted tiny-text';
    note.textContent = 'Masukkan chord untuk melihat hasil transposisi.';
    $('#transposedChords').append(note);
  } else {
    tokens.forEach((token) => {
      const badge = document.createElement('span');
      badge.className = 'chord-token';
      badge.textContent = token;
      $('#transposedChords').append(badge);
    });
  }
}
async function saveTrackMetadata(track) {
  await dbPut('tracks', track);
  const index = state.tracks.findIndex((item) => item.id === track.id);
  if (index >= 0) state.tracks[index] = track;
}
async function importAudioFiles(files) {
  const list = [...files].filter((file) => file.type.startsWith('audio/') || /\.(mp3|m4a|aac|wav|flac|ogg|opus|aiff|caf)$/i.test(file.name));
  if (!list.length) return toast('Tidak menemukan file audio yang didukung.');
  let imported = 0;
  let failed = 0;
  for (const file of list) {
    try {
      const metadata = titleFromFileName(file.name);
      const track = {
        id: uid('track'), title: metadata.title, artist: metadata.artist, album: 'File lokal',
        fileName: file.name, mimeType: file.type || 'audio/mpeg', size: file.size,
        duration: 0, addedAt: Date.now(), plays: 0, lastPlayedAt: null, lyrics: '', blob: file,
      };
      await dbPut('tracks', track);
      state.tracks.push(track);
      imported += 1;
    } catch (error) {
      failed += 1;
      console.error('Gagal mengimpor file:', file.name, error);
    }
  }
  $('#audioInput').value = '';
  renderAll();
  toast(failed ? `${imported} file tersimpan, ${failed} gagal. Periksa ruang penyimpanan browser.` : `${imported} file audio berhasil ditambahkan ke pustaka.`);
  if (imported) setTab('library');
}
async function playTrack(trackId, queue = null) {
  const track = getTrack(trackId);
  if (!track) return toast('File lagu tidak ditemukan di pustaka.');
  if (queue) {
    state.queue = [...queue];
    state.queueIndex = state.queue.indexOf(trackId);
  } else if (!state.queue.includes(trackId)) {
    state.queue = [trackId];
    state.queueIndex = 0;
  } else {
    state.queueIndex = state.queue.indexOf(trackId);
  }
  // File/Blob is already cached in the in-memory track record loaded from IndexedDB.
  // Avoid an asynchronous IndexedDB read before audio.play(): iOS Safari may drop
  // the transient user activation while awaiting the database.
  const stored = track;
  if (!stored?.blob) return toast('File audio ini tidak tersedia. Impor ulang file tersebut.');
  if (state.currentObjectUrl) URL.revokeObjectURL(state.currentObjectUrl);
  state.currentObjectUrl = URL.createObjectURL(stored.blob);
  state.currentTrackId = trackId;
  state.lastAudioTime = 0;
  localStorage.setItem('auvalys-last-track', trackId);
  audio.src = state.currentObjectUrl;
  audio.load();
  try {
    await audio.play();
    startHistory(track);
    track.plays = (track.plays || 0) + 1;
    track.lastPlayedAt = Date.now();
    await saveTrackMetadata(track);
    renderPlayer();
    renderLyricsStudio();
    renderHome();
    updateMediaSession(track);
  } catch (error) {
    console.warn(error);
    renderPlayer();
    toast('Browser belum mengizinkan pemutaran. Tekan tombol play sekali lagi.');
  }
}
function startHistory(track) {
  const item = { id: uid('play'), trackId: track.id, title: track.title, artist: track.artist, playedAt: Date.now(), listenedSeconds: 0 };
  state.currentHistoryId = item.id;
  state.history.unshift(item);
  dbPut('history', item).catch(console.error);
  renderHome();
}
async function accountListening(delta) {
  if (!Number.isFinite(delta) || delta <= 0 || delta > 5) return;
  state.listenedSeconds += delta;
  localStorage.setItem('auvalys-listened-seconds', String(state.listenedSeconds));
  const entry = state.history.find((item) => item.id === state.currentHistoryId);
  if (entry) {
    entry.listenedSeconds = (entry.listenedSeconds || 0) + delta;
    await dbPut('history', entry).catch(console.error);
  }
}
function updateMediaSession(track) {
  if (!('mediaSession' in navigator)) return;
  try {
    if ('MediaMetadata' in window) navigator.mediaSession.metadata = new MediaMetadata({ title: track.title, artist: track.artist, album: track.album || 'Auvalys Web' });
    navigator.mediaSession.setActionHandler('play', () => audio.play());
    navigator.mediaSession.setActionHandler('pause', () => audio.pause());
    navigator.mediaSession.setActionHandler('previoustrack', previousTrack);
    navigator.mediaSession.setActionHandler('nexttrack', nextTrack);
    navigator.mediaSession.setActionHandler('seekbackward', (details) => { audio.currentTime = Math.max(0, audio.currentTime - (details.seekOffset || 10)); });
    navigator.mediaSession.setActionHandler('seekforward', (details) => { audio.currentTime = Math.min(audio.duration || Infinity, audio.currentTime + (details.seekOffset || 10)); });
  } catch (error) { console.info('Media Session action belum didukung penuh:', error); }
}
function previousTrack() {
  if (audio.currentTime > 4) { audio.currentTime = 0; return; }
  if (!state.queue.length) return;
  const nextIndex = state.queueIndex > 0 ? state.queueIndex - 1 : (state.repeat === 2 ? state.queue.length - 1 : 0);
  playTrack(state.queue[nextIndex], state.queue);
}
function nextTrack() {
  if (!state.queue.length) return;
  let nextIndex;
  if (state.shuffle && state.queue.length > 1) {
    do { nextIndex = Math.floor(Math.random() * state.queue.length); } while (nextIndex === state.queueIndex);
  } else if (state.queueIndex < state.queue.length - 1) nextIndex = state.queueIndex + 1;
  else if (state.repeat === 2) nextIndex = 0;
  else { audio.pause(); audio.currentTime = 0; renderPlayer(); return; }
  playTrack(state.queue[nextIndex], state.queue);
}
function openFullPlayer() {
  $('#fullPlayer').classList.add('open');
  $('#fullPlayer').setAttribute('aria-hidden', 'false');
  renderQueue();
}
function closeFullPlayer() {
  $('#fullPlayer').classList.remove('open');
  $('#fullPlayer').setAttribute('aria-hidden', 'true');
}
function renderQueue() {
  const target = $('#queueItems');
  target.replaceChildren();
  const queue = state.queue.map((id) => getTrack(id)).filter(Boolean);
  queue.forEach((track) => {
    const row = document.createElement('div');
    row.className = 'queue-item';
    const art = document.createElement('div');
    art.className = 'track-art'; art.style.width = '32px'; art.style.height = '32px'; art.textContent = '♫'; art.style.background = makeArt(track.title);
    const meta = document.createElement('div'); meta.style.flex = '1';
    const name = document.createElement('b'); name.textContent = track.title;
    const artist = document.createElement('small'); artist.textContent = track.artist;
    meta.append(name, artist); row.append(art, meta);
    if (track.id === state.currentTrackId) row.style.color = '#b8adff';
    row.addEventListener('click', () => playTrack(track.id, state.queue));
    target.append(row);
  });
  if (!queue.length) target.textContent = 'Belum ada antrean.';
}
function openModal(title, html, onSave) {
  $('#modalTitle').textContent = title;
  $('#modalBody').innerHTML = html;
  $('#modalBackdrop').classList.add('open');
  const saveButton = $('#modalBody [data-modal-save]');
  if (saveButton) saveButton.addEventListener('click', () => onSave?.());
}
function closeModal() { $('#modalBackdrop').classList.remove('open'); }
async function createPlaylist(name) {
  const playlist = { id: uid('playlist'), name: name.trim(), trackIds: [], createdAt: Date.now() };
  if (!playlist.name) return toast('Nama playlist belum diisi.');
  await dbPut('playlists', playlist);
  state.playlists.push(playlist);
  renderHome(); renderLibrary();
  toast(`Playlist “${playlist.name}” dibuat.`);
}
function showCreatePlaylistModal() {
  openModal('Buat playlist', `<label for="playlistName">Nama playlist</label><input id="playlistName" maxlength="48" placeholder="Misalnya: Late Night Drive"><div class="modal-actions"><button class="outline-button" data-modal-cancel>Batal</button><button class="primary-button" data-modal-save>Buat playlist</button></div>`, async () => {
    const name = $('#playlistName').value;
    if (!name.trim()) return toast('Masukkan nama playlist terlebih dahulu.');
    await createPlaylist(name);
    closeModal();
  });
  $('[data-modal-cancel]')?.addEventListener('click', closeModal);
  setTimeout(() => $('#playlistName')?.focus(), 50);
}
function openPlaylist(playlistId) {
  setTab('library');
  state.activePlaylistId = playlistId;
  renderLibrary();
}
function showTrackMenu(trackId) {
  const track = getTrack(trackId);
  if (!track) return;
  let html = `<p class="muted small-copy">${escapeText(track.title)} — ${escapeText(track.artist)}</p>`;
  if (state.playlists.length) {
    html += '<label for="addToPlaylistSelect">Tambahkan ke playlist</label><select id="addToPlaylistSelect" class="select-control wide-select">' + state.playlists.map((playlist) => `<option value="${playlist.id}">${escapeText(playlist.name)}</option>`).join('') + '</select><div class="modal-actions"><button class="outline-button" data-modal-cancel>Tutup</button><button class="primary-button" id="addToPlaylistConfirm">Tambahkan</button></div>';
  } else {
    html += '<p class="muted small-copy">Kamu belum memiliki playlist. Buat playlist baru untuk mengelompokkan lagu.</p><div class="modal-actions"><button class="outline-button" data-modal-cancel>Tutup</button><button class="primary-button" id="makePlaylistFromMenu">＋ Buat playlist</button></div>';
  }
  html += `<div style="border-top:1px solid var(--line);padding-top:13px;margin-top:13px"><button class="danger-button" id="deleteTrackButton">Hapus file ini dari pustaka</button></div>`;
  openModal('Opsi lagu', html);
  $('[data-modal-cancel]')?.addEventListener('click', closeModal);
  $('#addToPlaylistConfirm')?.addEventListener('click', async () => {
    const playlist = state.playlists.find((item) => item.id === $('#addToPlaylistSelect').value);
    if (!playlist) return;
    if (!playlist.trackIds.includes(trackId)) playlist.trackIds.push(trackId);
    await dbPut('playlists', playlist);
    renderHome(); closeModal(); toast(`Lagu ditambahkan ke ${playlist.name}.`);
  });
  $('#makePlaylistFromMenu')?.addEventListener('click', () => { closeModal(); showCreatePlaylistModal(); });
  $('#deleteTrackButton')?.addEventListener('click', async () => {
    if (!confirm(`Hapus “${track.title}” dari pustaka lokal?`)) return;
    await dbDelete('tracks', trackId);
    state.tracks = state.tracks.filter((item) => item.id !== trackId);
    for (const playlist of state.playlists) {
      playlist.trackIds = playlist.trackIds.filter((id) => id !== trackId);
      await dbPut('playlists', playlist);
    }
    if (state.currentTrackId === trackId) {
      audio.pause(); audio.removeAttribute('src'); audio.load(); state.currentTrackId = null;
      if (state.currentObjectUrl) URL.revokeObjectURL(state.currentObjectUrl);
      state.currentObjectUrl = null;
    }
    closeModal(); renderAll(); toast('File dihapus dari pustaka lokal.');
  });
}
async function importLyricsFile(file) {
  if (!file) return;
  const text = await file.text();
  $('#lyricsText').value = text;
  const lines = parseLrc(text);
  if (!lines.length) toast('Format .LRC tidak terbaca. Periksa timestamp seperti [00:12.30].');
  else toast(`${lines.length} baris lirik berhasil dibaca.`);
  if (state.currentTrackId) {
    const track = getCurrentTrack();
    if (track) { track.lyrics = text; await saveTrackMetadata(track); }
  }
  renderSyncedLyrics(true);
  $('#lyricsInput').value = '';
}
async function saveLyrics() {
  if (!state.currentTrackId) return toast('Putar atau pilih lagu terlebih dahulu.');
  const text = $('#lyricsText').value;
  if (text.trim() && !parseLrc(text).length) return toast('Timestamp .LRC belum valid. Gunakan [00:12.30] di awal baris.');
  const track = getCurrentTrack();
  track.lyrics = text;
  await saveTrackMetadata(track);
  renderSyncedLyrics(true);
  toast('Lirik disimpan untuk lagu ini.');
}
function renderPosterTrackOptions() {
  const select = $('#posterTrack');
  const selected = select.value;
  select.replaceChildren();
  const currentOption = new Option('Lagu yang sedang diputar', 'current');
  select.append(currentOption);
  state.tracks.forEach((track) => select.append(new Option(`${track.title} — ${track.artist}`, track.id)));
  if ([...select.options].some((option) => option.value === selected)) select.value = selected;
  drawPoster();
}
function posterTrack() {
  const id = $('#posterTrack').value;
  return id && id !== 'current' ? getTrack(id) : getCurrentTrack();
}
function drawPoster() {
  const canvas = $('#posterCanvas');
  if (!canvas) return;
  const sizes = { story: [900, 1600], square: [1000, 1000], portrait: [1000, 1250] };
  const [width, height] = sizes[state.posterRatio];
  if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
  const ctx = canvas.getContext('2d');
  const colors = palette[state.posterBackground] || palette.aurora;
  const gradient = ctx.createLinearGradient(0, 0, width, height);
  gradient.addColorStop(0, colors[0]); gradient.addColorStop(.54, colors[1]); gradient.addColorStop(1, colors[2]);
  ctx.fillStyle = gradient; ctx.fillRect(0, 0, width, height);
  const bloom = ctx.createRadialGradient(width * .74, height * .24, 2, width * .74, height * .24, width * .7);
  bloom.addColorStop(0, 'rgba(255,255,255,.20)'); bloom.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = bloom; ctx.fillRect(0, 0, width, height);
  if (state.posterImage) {
    const image = state.posterImage;
    const scale = Math.max(width / image.width, height / image.height);
    const drawWidth = image.width * scale, drawHeight = image.height * scale;
    ctx.save(); ctx.globalAlpha = .24; ctx.filter = 'blur(1px) saturate(.8)';
    ctx.drawImage(image, (width - drawWidth) / 2, (height - drawHeight) / 2, drawWidth, drawHeight);
    ctx.restore();
    ctx.fillStyle = 'rgba(6,9,19,.34)'; ctx.fillRect(0, 0, width, height);
  }
  for (let i = 0; i < 7; i += 1) {
    ctx.beginPath(); ctx.arc(width * (.15 + i * .13), height * (.18 + (i % 3) * .09), width * .13, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255,255,255,.045)'; ctx.lineWidth = 2; ctx.stroke();
  }
  const textColor = $('#posterFontColor').value || '#ffffff';
  const track = posterTrack();
  const title = track?.title || 'A song for this moment';
  const artist = track?.artist || 'Your personal soundtrack';
  const margin = width * .1;
  ctx.fillStyle = textColor; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
  ctx.globalAlpha = .82; ctx.font = `700 ${Math.round(width * .022)}px Manrope, sans-serif`; ctx.fillText('A U V A L Y S   /   W E B', margin, height * .085); ctx.globalAlpha = 1;
  const artSize = width * .58;
  const artX = (width - artSize) / 2;
  const artY = height * .23;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,.35)'; ctx.shadowBlur = 55; ctx.shadowOffsetY = 20;
  const artGradient = ctx.createLinearGradient(artX, artY, artX + artSize, artY + artSize);
  const art = palette[state.posterBackground] || palette.aurora;
  artGradient.addColorStop(0, art[2]); artGradient.addColorStop(1, art[0]);
  ctx.fillStyle = artGradient;
  roundedRect(ctx, artX, artY, artSize, artSize, width * .045); ctx.fill();
  ctx.restore();
  if (state.posterImage) {
    const image = state.posterImage;
    const scale = Math.max(artSize / image.width, artSize / image.height);
    const dw = image.width * scale, dh = image.height * scale;
    ctx.save(); roundedRect(ctx, artX, artY, artSize, artSize, width * .045); ctx.clip();
    ctx.drawImage(image, artX + (artSize - dw) / 2, artY + (artSize - dh) / 2, dw, dh);
    ctx.fillStyle = 'rgba(8,10,20,.20)'; ctx.fillRect(artX, artY, artSize, artSize); ctx.restore();
  } else {
    ctx.fillStyle = 'rgba(255,255,255,.11)';
    for (let i = 1; i < 7; i += 1) { ctx.beginPath(); ctx.arc(width / 2, artY + artSize / 2, artSize * i / 8, 0, Math.PI * 2); ctx.strokeStyle = 'rgba(255,255,255,.10)'; ctx.lineWidth = 2; ctx.stroke(); }
    ctx.fillStyle = 'rgba(255,255,255,.9)'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = `700 ${Math.round(width * .14)}px Manrope, sans-serif`; ctx.fillText('♫', width / 2, artY + artSize / 2);
  }
  ctx.fillStyle = textColor; ctx.textAlign = 'left'; ctx.textBaseline = 'top';
  const titleSize = Math.round(width * .065);
  ctx.font = `800 ${titleSize}px Manrope, sans-serif`;
  wrapCanvasText(ctx, title, margin, height * .68, width - margin * 2, titleSize * 1.2, 2);
  ctx.globalAlpha = .72; ctx.font = `600 ${Math.round(width * .032)}px Manrope, sans-serif`; ctx.fillText(artist, margin, height * .68 + titleSize * 2.45); ctx.globalAlpha = 1;
  const quote = $('#posterQuote').value.trim();
  if (quote) {
    ctx.globalAlpha = .82; ctx.font = `500 ${Math.round(width * .027)}px Manrope, sans-serif`;
    wrapCanvasText(ctx, `“${quote}”`, margin, height * .79, width - margin * 2, Math.round(width * .04), 3); ctx.globalAlpha = 1;
  }
  ctx.fillStyle = textColor; ctx.globalAlpha = .58; ctx.font = `700 ${Math.round(width * .018)}px Manrope, sans-serif`;
  ctx.fillText('LISTEN CLOSELY. FEEL EVERYTHING.', margin, height * .93);
  ctx.textAlign = 'right'; ctx.fillText('AUVALYS WEB', width - margin, height * .93); ctx.globalAlpha = 1;
}
function roundedRect(ctx, x, y, width, height, radius) {
  ctx.beginPath(); ctx.roundRect(x, y, width, height, radius);
}
function wrapCanvasText(ctx, text, x, y, maxWidth, lineHeight, maxLines = 2) {
  const words = String(text).split(/\s+/); let line = ''; let count = 0;
  for (let index = 0; index < words.length; index += 1) {
    const trial = line ? `${line} ${words[index]}` : words[index];
    if (ctx.measureText(trial).width > maxWidth && line) {
      ctx.fillText(line, x, y + count * lineHeight); count += 1; line = words[index];
      if (count >= maxLines - 1) break;
    } else line = trial;
  }
  if (line && count < maxLines) {
    let finalLine = line;
    while (ctx.measureText(finalLine).width > maxWidth && finalLine.length > 4) finalLine = `${finalLine.slice(0, -4)}…`;
    ctx.fillText(finalLine, x, y + count * lineHeight);
  }
}
function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a'); link.href = url; link.download = filename;
  document.body.append(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
}
async function exportPoster(share = false) {
  drawPoster();
  const canvas = $('#posterCanvas');
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png', 0.95));
  if (!blob) return toast('Poster gagal diekspor.');
  const file = new File([blob], 'auvalys-poster.png', { type: 'image/png' });
  if (share && navigator.canShare?.({ files: [file] }) && navigator.share) {
    try { await navigator.share({ files: [file], title: 'Poster musik' }); return; }
    catch (error) { if (error.name === 'AbortError') return; }
  }
  downloadBlob(blob, 'auvalys-poster.png');
  toast('Poster PNG berhasil dibuat.');
}
function renderHistory() {
  const sessions = state.history;
  const totalMinutes = Math.floor(sessions.reduce((sum, item) => sum + (item.listenedSeconds || 0), 0) / 60);
  const uniqueSongs = new Set(sessions.map((item) => item.trackId)).size;
  $('#historySummary').innerHTML = `<div class="history-metric"><span>${sessions.length}</span><small>Sesi pemutaran</small></div><div class="history-metric"><span>${totalMinutes}m</span><small>Waktu tercatat di riwayat</small></div><div class="history-metric"><span>${uniqueSongs}</span><small>Lagu berbeda</small></div>`;
  const target = $('#historyTracks'); target.replaceChildren();
  if (!sessions.length) {
    target.innerHTML = '<div class="empty-state"><div class="empty-disc">◷</div><b>Belum ada riwayat</b><p>Riwayat akan terisi saat kamu mulai memutar musik.</p></div>';
    return;
  }
  const tracks = sessions.slice(0, 30).map((item) => getTrack(item.trackId) || { id: item.trackId, title: item.title, artist: item.artist, duration: item.listenedSeconds || 0 });
  renderTrackList(target, tracks, { history: true, showImport: false });
}
function renderAll() { renderHome(); renderLibrary(); renderLyricsStudio(); renderPosterTrackOptions(); renderPlayer(); }
function renderStorage() {
  $('#storageTrackCount').textContent = `${state.tracks.length} file audio`;
  const totalBytes = state.tracks.reduce((sum, track) => sum + (track.size || 0), 0);
  const mb = totalBytes / (1024 * 1024);
  $('#storageEstimate').textContent = `± ${mb.toFixed(mb >= 100 ? 0 : 1)} MB · IndexedDB`;
  const estimatedUsage = navigator.storage?.estimate ? null : undefined;
  if (estimatedUsage === null) navigator.storage.estimate().then((info) => {
    const percent = info.quota ? Math.min(100, info.usage / info.quota * 100) : 0;
    $('#storageMeterFill').style.width = `${percent}%`;
  }).catch(() => {});
}
function changeTheme(light) {
  document.body.classList.toggle('light', light);
  $('#darkModeSwitch').checked = !light;
  localStorage.setItem('auvalys-theme', light ? 'light' : 'dark');
}
function setSleepTimer(minutes) {
  clearTimeout(state.sleepTimer);
  state.sleepTimerLabel = `${minutes} menit`;
  state.sleepTimer = setTimeout(() => {
    audio.pause();
    state.sleepTimer = null;
    state.sleepTimerLabel = '';
    renderPlayer();
    toast('Timer tidur selesai. Musik dijeda.');
  }, minutes * 60 * 1000);
  toast(`Timer tidur aktif selama ${minutes} menit.`);
}
function showSleepTimer() {
  openModal('Timer tidur', `<p class="muted small-copy">Musik akan dijeda otomatis setelah durasi dipilih. Timer berjalan selama halaman ini tetap terbuka.</p><div class="ratio-options" style="grid-template-columns:repeat(4,1fr)"><button class="ratio-btn" data-minutes="15">15 min</button><button class="ratio-btn" data-minutes="30">30 min</button><button class="ratio-btn" data-minutes="45">45 min</button><button class="ratio-btn" data-minutes="60">60 min</button></div><div class="modal-actions"><button class="outline-button" id="cancelSleep">Batalkan timer</button></div>`);
  $$('[data-minutes]').forEach((button) => button.addEventListener('click', () => { setSleepTimer(Number(button.dataset.minutes)); closeModal(); }));
  $('#cancelSleep').addEventListener('click', () => { clearTimeout(state.sleepTimer); state.sleepTimer = null; state.sleepTimerLabel = ''; closeModal(); toast('Timer tidur dibatalkan.'); });
}
function parsePlaylistText(text, filename) {
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  let name = filename.replace(/\.(m3u8?|csv)$/i, '').replace(/[_-]+/g, ' ');
  let titles = [];
  if (/\.m3u8?$/i.test(filename)) {
    let pendingTitle = '';
    for (const line of lines) {
      if (line.startsWith('#EXTINF:')) { pendingTitle = line.slice(line.indexOf(',') + 1).trim(); continue; }
      if (line.startsWith('#')) continue;
      const basename = line.split(/[\\/]/).pop().replace(/\.[^.]+$/, '');
      titles.push(pendingTitle || basename); pendingTitle = '';
    }
  } else {
    const delimiter = lines[0]?.includes(';') ? ';' : lines[0]?.includes('\t') ? '\t' : ',';
    const rows = lines.map((line) => line.split(delimiter).map((cell) => cell.replace(/^"|"$/g, '').trim()));
    const header = rows[0].map((cell) => cell.toLowerCase());
    const titleIndex = header.findIndex((cell) => ['title', 'track', 'song', 'judul', 'name'].includes(cell));
    const artistIndex = header.findIndex((cell) => ['artist', 'artis', 'performer'].includes(cell));
    const hasHeader = titleIndex >= 0;
    for (const row of rows.slice(hasHeader ? 1 : 0)) {
      const title = row[hasHeader ? titleIndex : 0];
      const artist = artistIndex >= 0 ? row[artistIndex] : '';
      if (title) titles.push(artist ? `${artist} - ${title}` : title);
    }
  }
  return { name, titles };
}
async function importPlaylistFile(file) {
  const parsed = parsePlaylistText(await file.text(), file.name);
  const matches = parsed.titles.map((title) => {
    const normalized = title.toLowerCase().replace(/\.[^.]+$/, '').trim();
    const found = state.tracks.find((track) => track.title.toLowerCase() === normalized || `${track.artist} - ${track.title}`.toLowerCase() === normalized);
    return found?.id;
  }).filter(Boolean);
  const playlist = { id: uid('playlist'), name: parsed.name || 'Playlist impor', trackIds: [...new Set(matches)], createdAt: Date.now() };
  await dbPut('playlists', playlist); state.playlists.push(playlist);
  renderHome(); renderLibrary();
  toast(`Playlist diimpor. ${matches.length} dari ${parsed.titles.length} entri cocok dengan file di pustaka.`);
  $('#playlistInput').value = '';
}
async function exportBackup() {
  const safeTracks = state.tracks.map(({ blob, ...track }) => track);
  const data = { app: 'Auvalys Web', version: '0.1.0', exportedAt: new Date().toISOString(), tracks: safeTracks, playlists: state.playlists, history: state.history };
  downloadBlob(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }), 'auvalys-web-library-backup.json');
  toast('Backup daftar pustaka diekspor. Audio tidak disertakan dalam file JSON.');
}
async function clearAllData() {
  const ok = confirm('Hapus seluruh audio, playlist, dan riwayat dari browser ini? Tindakan ini tidak bisa dibatalkan.');
  if (!ok) return;
  audio.pause(); audio.removeAttribute('src'); audio.load();
  if (state.currentObjectUrl) URL.revokeObjectURL(state.currentObjectUrl);
  state.currentObjectUrl = null; state.currentTrackId = null; state.queue = []; state.queueIndex = -1;
  await Promise.all(['tracks', 'playlists', 'history'].map(dbClear));
  state.tracks = []; state.playlists = []; state.history = []; state.listenedSeconds = 0;
  localStorage.removeItem('auvalys-listened-seconds'); localStorage.removeItem('auvalys-favorites'); state.favoriteIds.clear();
  renderAll(); renderHistory(); toast('Data lokal berhasil dihapus.');
}
function setupPosterControls() {
  $('#posterQuote').addEventListener('input', drawPoster);
  $('#posterFontColor').addEventListener('input', drawPoster);
  $('#posterTrack').addEventListener('change', drawPoster);
  $$('[data-ratio]').forEach((button) => button.addEventListener('click', () => {
    state.posterRatio = button.dataset.ratio;
    $$('[data-ratio]').forEach((item) => item.classList.toggle('active', item === button)); drawPoster();
  }));
  $$('[data-bg]').forEach((button) => button.addEventListener('click', () => {
    state.posterBackground = button.dataset.bg;
    $$('[data-bg]').forEach((item) => item.classList.toggle('active', item === button)); drawPoster();
  }));
  $('#posterImageInput').addEventListener('change', async (event) => {
    const file = event.target.files?.[0]; if (!file) return;
    if (state.posterImageUrl) URL.revokeObjectURL(state.posterImageUrl);
    state.posterImageUrl = URL.createObjectURL(file);
    const image = new Image(); image.onload = () => { state.posterImage = image; drawPoster(); toast('Foto latar berhasil dimuat.'); }; image.onerror = () => toast('Foto tidak dapat dibaca.'); image.src = state.posterImageUrl;
  });
  $('#exportPoster').addEventListener('click', () => exportPoster(false));
  $('#sharePoster').addEventListener('click', () => exportPoster(true));
}
function installEvents() {
  $$('[data-tab]').forEach((button) => button.addEventListener('click', () => setTab(button.dataset.tab)));
  $$('[data-goto]').forEach((button) => button.addEventListener('click', () => setTab(button.dataset.goto)));
  $('#addMusicHero').addEventListener('click', () => $('#audioInput').click());
  $('#heroImport').addEventListener('click', () => $('#audioInput').click());
  $('#addMusicEmpty').addEventListener('click', () => $('#audioInput').click());
  $('#addMusicLibrary').addEventListener('click', () => $('#audioInput').click());
  $('#audioInput').addEventListener('change', (event) => importAudioFiles(event.target.files || []));
  $('#createPlaylistSide').addEventListener('click', showCreatePlaylistModal);
  $('#globalSearch').addEventListener('input', (event) => {
    state.search = event.target.value;
    if (state.search.trim() && state.tab !== 'library') setTab('library');
    renderLibrary();
  });
  $('#globalSearch').addEventListener('keydown', (event) => { if (event.key === 'Escape') { event.target.value = ''; state.search = ''; renderLibrary(); } });
  document.addEventListener('keydown', (event) => {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); $('#globalSearch').focus(); }
    if (event.key === 'Escape') { closeFullPlayer(); closeModal(); }
  });
  $('#themeToggle').addEventListener('click', () => changeTheme(!document.body.classList.contains('light')));
  $('#darkModeSwitch').addEventListener('change', (event) => changeTheme(!event.target.checked));
  $('#motionSwitch').addEventListener('change', (event) => document.body.classList.toggle('reduce-motion', !event.target.checked));
  $('#sortLibrary').addEventListener('change', (event) => { state.sort = event.target.value; renderLibrary(); });
  $$('[data-library-filter]').forEach((button) => button.addEventListener('click', () => {
    state.libraryFilter = button.dataset.libraryFilter;
    state.activePlaylistId = null;
    $$('[data-library-filter]').forEach((item) => item.classList.toggle('active', item === button));
    renderLibrary();
  }));
  document.addEventListener('click', (event) => {
    const actionButton = event.target.closest('[data-action]');
    if (actionButton) {
      const { action, id } = actionButton.dataset;
      if (action === 'play') {
        let source = state.activePlaylistId ? state.playlists.find((item) => item.id === state.activePlaylistId)?.trackIds || [] : state.search ? filterTrackList(state.tracks).map((track) => track.id) : state.tracks.map((track) => track.id);
        if (!source.includes(id)) source = state.tracks.map((track) => track.id);
        playTrack(id, source);
      }
      if (action === 'more') showTrackMenu(id);
      if (action === 'import') $('#audioInput').click();
    }
  });
  $('#playerPlay').addEventListener('click', togglePlay);
  $('#fullPlay').addEventListener('click', togglePlay);
  $('#playerPrev').addEventListener('click', previousTrack);
  $('#fullPrev').addEventListener('click', previousTrack);
  $('#playerNext').addEventListener('click', nextTrack);
  $('#fullNext').addEventListener('click', nextTrack);
  $('#playerTrackOpen').addEventListener('click', openFullPlayer);
  $('#expandPlayer').addEventListener('click', openFullPlayer);
  $('#closeFullPlayer').addEventListener('click', closeFullPlayer);
  $('#fullPlayerMore').addEventListener('click', () => showSleepTimer());
  $('#playerLyrics').addEventListener('click', () => setTab('lyrics'));
  $('#sleepTimerButton').addEventListener('click', showSleepTimer);
  $('#shuffleButton').addEventListener('click', () => { state.shuffle = !state.shuffle; renderPlayer(); toast(state.shuffle ? 'Acak antrean aktif.' : 'Acak antrean nonaktif.'); });
  $('#repeatButton').addEventListener('click', () => { state.repeat = (state.repeat + 1) % 3; renderPlayer(); });
  $('#queueButton').addEventListener('click', () => { $('#queuePanel').classList.toggle('open'); renderQueue(); });
  $('#closeQueue').addEventListener('click', () => $('#queuePanel').classList.remove('open'));
  $('#favoriteButton').addEventListener('click', () => {
    const track = getCurrentTrack(); if (!track) return;
    if (state.favoriteIds.has(track.id)) state.favoriteIds.delete(track.id); else state.favoriteIds.add(track.id);
    localStorage.setItem('auvalys-favorites', JSON.stringify([...state.favoriteIds])); renderPlayer();
  });
  const seek = (event) => { if (audio.duration) audio.currentTime = Number(event.target.value) / 1000 * audio.duration; };
  $('#progressRange').addEventListener('input', seek);
  $('#fullProgressRange').addEventListener('input', seek);
  $('#saveLyrics').addEventListener('click', saveLyrics);
  $('#lyricsInput').addEventListener('change', (event) => importLyricsFile(event.target.files?.[0]));
  $('#chordInput').addEventListener('input', renderTransposedChords);
  $('#capoSelect').addEventListener('change', renderTransposedChords);
  $('#transposeRange').addEventListener('input', (event) => { state.transpose = Number(event.target.value); renderTransposedChords(); });
  $('#transposeDown').addEventListener('click', () => { state.transpose = Math.max(-6, state.transpose - 1); renderTransposedChords(); });
  $('#transposeUp').addEventListener('click', () => { state.transpose = Math.min(6, state.transpose + 1); renderTransposedChords(); });
  $('#clearHistory').addEventListener('click', async () => { if (!confirm('Hapus riwayat pemutaran?')) return; await dbClear('history'); state.history = []; state.currentHistoryId = null; renderHistory(); renderHome(); toast('Riwayat dihapus.'); });
  $('#exportBackup').addEventListener('click', exportBackup);
  $('#clearLibrary').addEventListener('click', clearAllData);
  $('#closeModal').addEventListener('click', closeModal);
  $('#modalBackdrop').addEventListener('click', (event) => { if (event.target === $('#modalBackdrop')) closeModal(); });
  $('#exportBackup').insertAdjacentHTML('afterend', '<button class="outline-button" id="importPlaylistAction">Impor playlist .M3U / .CSV</button>');
  $('#importPlaylistAction').addEventListener('click', () => $('#playlistInput').click());
  $('#playlistInput').addEventListener('change', (event) => { if (event.target.files?.[0]) importPlaylistFile(event.target.files[0]); });
  $('#profileButton').addEventListener('click', () => { setTab('settings'); toast('Semua data tersimpan lokal di browser ini.'); });
  setupPosterControls();
}
function togglePlay() {
  if (!state.currentTrackId) {
    const first = state.tracks[0];
    if (first) playTrack(first.id, state.tracks.map((track) => track.id));
    else toast('Tambahkan file audio terlebih dahulu.');
    return;
  }
  if (audio.paused) audio.play().catch(() => toast('Tekan tombol play untuk mengaktifkan audio.'));
  else audio.pause();
}
function setupAudioEvents() {
  audio.addEventListener('play', () => { renderPlayer(); });
  audio.addEventListener('pause', () => { renderPlayer(); });
  audio.addEventListener('loadedmetadata', async () => {
    const track = getCurrentTrack();
    if (track && Number.isFinite(audio.duration)) { track.duration = audio.duration; await saveTrackMetadata(track); }
    renderPlayer();
    renderLyricsStudio();
  });
  audio.addEventListener('timeupdate', () => {
    renderPlayer(); renderSyncedLyrics();
    const currentTime = audio.currentTime;
    if (!audio.paused && state.lastAudioTime > 0) accountListening(currentTime - state.lastAudioTime);
    state.lastAudioTime = currentTime;
  });
  audio.addEventListener('seeking', () => { state.lastAudioTime = audio.currentTime; });
  audio.addEventListener('ended', () => { if (state.repeat === 1 && state.currentTrackId) { audio.currentTime = 0; audio.play(); } else nextTrack(); });
  audio.addEventListener('error', () => { if (state.currentTrackId) toast('Format audio ini tidak didukung browser. Coba MP3, M4A, atau WAV.'); });
}
async function restoreLastTrack() {
  const id = localStorage.getItem('auvalys-last-track');
  if (!id || !getTrack(id)) return;
  const stored = await dbGet('tracks', id);
  if (!stored?.blob) return;
  state.currentTrackId = id;
  state.queue = state.tracks.map((track) => track.id);
  state.queueIndex = state.queue.indexOf(id);
  state.currentObjectUrl = URL.createObjectURL(stored.blob);
  audio.src = state.currentObjectUrl;
  audio.load();
  renderPlayer();
}
async function init() {
  try {
    state.db = await openDatabase();
    [state.tracks, state.playlists, state.history] = await Promise.all([dbGetAll('tracks'), dbGetAll('playlists'), dbGetAll('history')]);
    state.tracks.sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0));
    state.history.sort((a, b) => (b.playedAt || 0) - (a.playedAt || 0));
    const theme = localStorage.getItem('auvalys-theme');
    if (theme === 'light') changeTheme(true);
    else changeTheme(false);
    installEvents(); setupAudioEvents(); renderTransposedChords(); renderAll(); await restoreLastTrack();
    if (location.hash === '#discover') setTab('discover');
    if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
      navigator.serviceWorker.register('./sw.js').catch((error) => console.warn('Service worker tidak aktif:', error));
    }
    if (navigator.storage?.persist) navigator.storage.persist().catch(() => {});
    if (navigator.storage?.estimate) navigator.storage.estimate().then((info) => {
      const percent = info.quota ? Math.min(100, info.usage / info.quota * 100) : 0;
      $('#storageMeterFill').style.width = `${percent}%`;
    }).catch(() => {});
  } catch (error) {
    console.error(error);
    toast('Penyimpanan browser gagal dibuka. Coba gunakan Safari atau Chrome versi terbaru.');
  }
}

window.addEventListener('beforeunload', () => {
  if (state.currentObjectUrl) URL.revokeObjectURL(state.currentObjectUrl);
  if (state.posterImageUrl) URL.revokeObjectURL(state.posterImageUrl);
});
window.addEventListener('pagehide', () => { state.lastAudioTime = audio.currentTime || 0; });

init();
