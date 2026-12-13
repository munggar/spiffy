'use strict';

(() => {
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const STORE = {
    spotifyClientId: 'auvalys-spotify-client-id',
    spotifyRedirectUri: 'auvalys-spotify-redirect-uri',
    spotifyToken: 'auvalys-spotify-token',
    youtubeKey: 'auvalys-youtube-key',
    onlineSaved: 'auvalys-online-saved',
    eq: 'auvalys-eq-settings'
  };
  const SPOTIFY_SCOPES = [
    'streaming', 'user-read-private', 'user-read-email', 'user-read-playback-state',
    'user-modify-playback-state', 'user-read-currently-playing', 'playlist-read-private',
    'playlist-read-collaborative', 'user-library-read', 'user-library-modify'
  ].join(' ');
  const online = {
    source: 'all', query: '', spotifyToken: null, spotifyPlayer: null, spotifyDeviceId: null,
    spotifySdkPromise: null, youtubePlayer: null, youtubeReady: null, youtubeLoadPromise: null,
    saved: [], audiusAudio: null, deezerAudio: null, eqContext: null, eqSource: null, eqFilters: [], eqReady: false
  };

  function toast(message) {
    const node = $('#toast');
    if (!node) return;
    node.textContent = message;
    node.classList.add('show');
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => node.classList.remove('show'), 3200);
  }
  function safeText(value, fallback = '') { return typeof value === 'string' && value.trim() ? value.trim() : fallback; }
  function formatDuration(ms) {
    if (!Number.isFinite(ms) || ms <= 0) return '';
    const total = Math.floor(ms / 1000);
    return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
  }
  function create(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }
  function imageUrl(url) {
    return typeof url === 'string' && /^https:\/\//i.test(url) ? url : '';
  }
  function addResultImage(parent, url, alt, placeholder = '♫') {
    const wrap = create('div', 'online-result-art');
    const safeUrl = imageUrl(url);
    if (safeUrl) {
      const img = document.createElement('img');
      img.src = safeUrl; img.alt = alt || ''; img.loading = 'lazy'; img.referrerPolicy = 'no-referrer';
      img.onerror = () => { wrap.replaceChildren(create('span', '', placeholder)); };
      wrap.append(img);
    } else wrap.append(create('span', '', placeholder));
    parent.append(wrap);
  }
  function readStoredToken() {
    try {
      const token = JSON.parse(sessionStorage.getItem(STORE.spotifyToken) || 'null');
      if (token && token.access_token) return token;
    } catch (_) { /* discard malformed token */ }
    return null;
  }
  function getClientId() { return localStorage.getItem(STORE.spotifyClientId) || ''; }
  function getRedirectUri() {
    const input = $('#spotifyRedirectUri');
    return (input?.value || localStorage.getItem(STORE.spotifyRedirectUri) || `${location.origin}${location.pathname}`).trim();
  }
  function getYoutubeKey() { return localStorage.getItem(STORE.youtubeKey) || ''; }
  function setStatus(id, message, ok = false) {
    const node = $(id);
    if (!node) return;
    node.textContent = message;
    node.classList.toggle('status-ok', ok);
    node.classList.toggle('status-warn', !ok);
  }

  async function sha256Base64Url(value) {
    const data = new TextEncoder().encode(value);
    const digest = await crypto.subtle.digest('SHA-256', data);
    let binary = '';
    new Uint8Array(digest).forEach((byte) => { binary += String.fromCharCode(byte); });
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
  }
  function randomVerifier(length = 64) {
    const bytes = new Uint8Array(length);
    crypto.getRandomValues(bytes);
    return [...bytes].map((byte) => (byte % 36).toString(36)).join('').slice(0, 64);
  }
  async function beginSpotifyAuth() {
    const clientId = getClientId();
    const redirectUri = getRedirectUri();
    if (!clientId) { toast('Masukkan Spotify Client ID terlebih dahulu.'); return; }
    if (!/^https:\/\//i.test(redirectUri) && !/^http:\/\/localhost(?::\d+)?\//i.test(redirectUri)) {
      toast('Spotify Redirect URI harus HTTPS atau localhost.'); return;
    }
    if (!crypto?.subtle) { toast('Browser ini tidak mendukung Web Crypto untuk login Spotify.'); return; }
    const verifier = randomVerifier();
    const challenge = await sha256Base64Url(verifier);
    const oauthState = randomVerifier(24);
    sessionStorage.setItem('auvalys-spotify-verifier', verifier);
    sessionStorage.setItem('auvalys-spotify-state', oauthState);
    const params = new URLSearchParams({
      client_id: clientId, response_type: 'code', redirect_uri: redirectUri,
      code_challenge_method: 'S256', code_challenge: challenge, state: oauthState,
      scope: SPOTIFY_SCOPES, show_dialog: 'false'
    });
    location.assign(`https://accounts.spotify.com/authorize?${params.toString()}`);
  }
  async function exchangeSpotifyCode() {
    const params = new URLSearchParams(location.search);
    const code = params.get('code');
    const returnedState = params.get('state');
    const error = params.get('error');
    if (error) {
      history.replaceState({}, document.title, location.pathname + location.hash);
      toast(`Login Spotify dibatalkan: ${error}`);
      return;
    }
    if (!code) return;
    const expectedState = sessionStorage.getItem('auvalys-spotify-state');
    const verifier = sessionStorage.getItem('auvalys-spotify-verifier');
    const redirectUri = localStorage.getItem(STORE.spotifyRedirectUri) || `${location.origin}${location.pathname}`;
    history.replaceState({}, document.title, location.pathname + location.hash);
    sessionStorage.removeItem('auvalys-spotify-state');
    sessionStorage.removeItem('auvalys-spotify-verifier');
    if (!expectedState || returnedState !== expectedState || !verifier) {
      toast('Validasi login Spotify gagal. Silakan hubungkan ulang.'); return;
    }
    const body = new URLSearchParams({
      client_id: getClientId(), grant_type: 'authorization_code', code,
      redirect_uri: redirectUri, code_verifier: verifier
    });
    const response = await fetch('https://accounts.spotify.com/api/token', {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error_description || data.error || 'Token Spotify tidak berhasil diterima.');
    online.spotifyToken = { ...data, expires_at: Date.now() + Number(data.expires_in || 3600) * 1000 };
    sessionStorage.setItem(STORE.spotifyToken, JSON.stringify(online.spotifyToken));
    toast('Spotify berhasil dihubungkan.');
    await bootSpotifySdk();
    updateIntegrationStatus();
  }
  async function refreshSpotifyToken() {
    const token = online.spotifyToken || readStoredToken();
    if (!token?.refresh_token) throw new Error('Sesi Spotify berakhir. Hubungkan akun kembali.');
    const body = new URLSearchParams({
      client_id: getClientId(), grant_type: 'refresh_token', refresh_token: token.refresh_token
    });
    const response = await fetch('https://accounts.spotify.com/api/token', {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error_description || 'Tidak dapat memperbarui sesi Spotify.');
    online.spotifyToken = {
      ...token, ...data, refresh_token: data.refresh_token || token.refresh_token,
      expires_at: Date.now() + Number(data.expires_in || 3600) * 1000
    };
    sessionStorage.setItem(STORE.spotifyToken, JSON.stringify(online.spotifyToken));
    return online.spotifyToken.access_token;
  }
  async function spotifyAccessToken() {
    if (!online.spotifyToken) online.spotifyToken = readStoredToken();
    if (!online.spotifyToken?.access_token) throw new Error('Hubungkan akun Spotify terlebih dahulu.');
    if (online.spotifyToken.expires_at < Date.now() + 60000) return refreshSpotifyToken();
    return online.spotifyToken.access_token;
  }
  async function spotifyFetch(path, options = {}, retry = true) {
    const token = await spotifyAccessToken();
    const response = await fetch(`https://api.spotify.com/v1${path}`, {
      ...options, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...(options.headers || {}) }
    });
    if (response.status === 401 && retry) {
      await refreshSpotifyToken();
      return spotifyFetch(path, options, false);
    }
    let data = null;
    if (response.status !== 204) data = await response.json().catch(() => ({}));
    if (!response.ok) {
      const message = data?.error?.message || data?.error_description || `Spotify API error (${response.status})`;
      throw new Error(message);
    }
    return data;
  }
  function loadSpotifySdk() {
    if (window.Spotify) return Promise.resolve();
    if (online.spotifySdkPromise) return online.spotifySdkPromise;
    online.spotifySdkPromise = new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Spotify Web Playback SDK tidak berhasil dimuat.')), 15000);
      window.onSpotifyWebPlaybackSDKReady = () => { clearTimeout(timeout); resolve(); };
      const script = document.createElement('script');
      script.src = 'https://sdk.scdn.co/spotify-player.js'; script.async = true;
      script.onerror = () => { clearTimeout(timeout); reject(new Error('Gagal memuat Spotify Web Playback SDK.')); };
      document.head.append(script);
    });
    return online.spotifySdkPromise;
  }
  async function bootSpotifySdk() {
    if (online.spotifyPlayer) return;
    try {
      await loadSpotifySdk();
      const player = new Spotify.Player({
        name: 'Auvalys Web Player', volume: 0.8,
        getOAuthToken: async (callback) => callback(await spotifyAccessToken())
      });
      player.addListener('ready', async ({ device_id }) => {
        online.spotifyDeviceId = device_id;
        try {
          await spotifyFetch('/me/player', { method: 'PUT', body: JSON.stringify({ device_ids: [device_id], play: false }) });
          toast('Spotify Player siap. Jika akun Premium tersedia, pemutaran penuh bisa dialihkan ke sini.');
        } catch (error) { console.info('Transfer device Spotify belum aktif:', error.message); }
      });
      player.addListener('not_ready', () => { online.spotifyDeviceId = null; });
      player.addListener('initialization_error', ({ message }) => setStatus('#spotifyConnectionStatus', `SDK: ${message}`));
      player.addListener('authentication_error', ({ message }) => setStatus('#spotifyConnectionStatus', `Auth: ${message}`));
      player.addListener('account_error', ({ message }) => setStatus('#spotifyConnectionStatus', `Akun: ${message}`));
      player.connect();
      online.spotifyPlayer = player;
    } catch (error) { console.warn(error); }
  }
  async function playSpotifyTrack(track) {
    stopAudiusAudio();
    stopDeezerAudio();
    $('#audiusPlayerMount').hidden = true;
    $('#deezerPreviewMount').hidden = true;
    $('#deezerPreviewMount').hidden = true;
    const id = track.id;
    const uri = track.uri || `spotify:track:${id}`;
    $('#onlinePlayerPanel').hidden = false;
    $('#onlinePlayerProvider').textContent = 'SPOTIFY PLAYER';
    $('#onlinePlayerTitle').textContent = track.name || 'Spotify track';
    $('#onlinePlayerSubtitle').textContent = (track.artists || []).map((item) => item.name).join(', ');
    $('#youtubePlayerMount').hidden = true;
    const mount = $('#spotifyEmbedMount');
    mount.hidden = false; mount.replaceChildren();
    const iframe = document.createElement('iframe');
    iframe.src = `https://open.spotify.com/embed/track/${encodeURIComponent(id)}?utm_source=generator&theme=0`;
    iframe.title = `Spotify player: ${track.name || 'track'}`;
    iframe.loading = 'lazy';
    iframe.allow = 'autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture';
    iframe.referrerPolicy = 'strict-origin-when-cross-origin';
    iframe.style.width = '100%'; iframe.style.height = '152px'; iframe.style.border = '0'; iframe.style.borderRadius = '12px';
    mount.append(iframe);
    $('#onlinePlayerPanel').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    if (online.spotifyDeviceId && online.spotifyPlayer) {
      try {
        await spotifyFetch(`/me/player/play?device_id=${encodeURIComponent(online.spotifyDeviceId)}`, {
          method: 'PUT', body: JSON.stringify({ uris: [uri] })
        });
        toast('Permintaan pemutaran dikirim ke Auvalys Player.');
      } catch (error) {
        toast(`Spotify Embed aktif. SDK penuh: ${error.message}`);
      }
    } else toast('Spotify Embed siap. Pemutaran penuh via SDK membutuhkan Spotify Premium.');
  }
  function spotifyImage(images = []) { return images.find((item) => item?.url)?.url || ''; }
  function renderSpotifyTrack(track, index) {
    const row = create('article', 'online-result-row');
    addResultImage(row, spotifyImage(track.album?.images), track.name);
    const content = create('div', 'online-result-copy');
    content.append(create('b', '', safeText(track.name, 'Untitled')));
    content.append(create('small', '', `${(track.artists || []).map((artist) => artist.name).join(', ')} · ${safeText(track.album?.name, 'Single')}`));
    const meta = create('span', 'online-result-meta', `${formatDuration(track.duration_ms)}${track.explicit ? ' · Explicit' : ''}`);
    content.append(meta);
    const actions = create('div', 'online-result-actions');
    const play = create('button', 'online-play-button', 'Putar');
    play.type = 'button'; play.addEventListener('click', () => playSpotifyTrack(track));
    const save = create('button', 'online-save-button', '＋'); save.type = 'button'; save.title = 'Simpan ke shortlist';
    save.addEventListener('click', () => saveOnlineItem({ provider: 'spotify', kind: 'track', id: track.id, title: track.name, subtitle: (track.artists || []).map((x) => x.name).join(', '), image: spotifyImage(track.album?.images), url: track.external_urls?.spotify }));
    actions.append(play, save); row.append(content, actions);
    return row;
  }
  function renderSpotifyEntity(item, kind) {
    const row = create('article', 'online-result-row online-result-entity');
    const images = item.images || item.album?.images || [];
    addResultImage(row, spotifyImage(images), item.name, kind === 'artist' ? '♬' : '▤');
    const content = create('div', 'online-result-copy');
    content.append(create('b', '', safeText(item.name, 'Untitled')));
    let subtitle = kind === 'artist' ? 'Artist' : (item.release_date ? `${item.release_date.slice(0, 4)} · ` : '') + (item.total_tracks ? `${item.total_tracks} tracks` : kind);
    if (kind === 'playlist') subtitle = `${item.tracks?.total || 0} tracks · Playlist`;
    content.append(create('small', '', subtitle));
    const actions = create('div', 'online-result-actions');
    const open = create('a', 'online-open-link', 'Buka ↗');
    open.href = item.external_urls?.spotify || `https://open.spotify.com/${kind}/${item.id}`;
    open.target = '_blank'; open.rel = 'noopener noreferrer';
    const save = create('button', 'online-save-button', '＋'); save.type = 'button';
    save.addEventListener('click', () => saveOnlineItem({ provider: 'spotify', kind, id: item.id, title: item.name, subtitle, image: spotifyImage(images), url: item.external_urls?.spotify }));
    actions.append(open, save); row.append(content, actions);
    return row;
  }

  function deezerJsonp(path, params = {}) {
    return new Promise((resolve, reject) => {
      const callbackName = '__auvalys_deezer_' + Date.now() + '_' + Math.random().toString(36).slice(2);
      const url = new URL('https://api.deezer.com' + path);
      Object.entries(params).forEach(([key, value]) => url.searchParams.set(key, String(value)));
      url.searchParams.set('output', 'jsonp');
      url.searchParams.set('callback', callbackName);

      const script = document.createElement('script');
      let settled = false;
      const cleanup = () => {
        clearTimeout(timer);
        script.remove();
        try { delete window[callbackName]; } catch (_) { window[callbackName] = undefined; }
      };
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(new Error('Katalog Deezer tidak merespons. Coba ulang beberapa saat lagi.'));
      }, 15000);

      window[callbackName] = (data) => {
        if (settled) return;
        settled = true;
        cleanup();
        if (data?.error) reject(new Error(data.error.message || 'Deezer API mengembalikan error.'));
        else resolve(data || {});
      };
      script.async = true;
      script.referrerPolicy = 'strict-origin-when-cross-origin';
      script.onerror = () => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(new Error('Tidak dapat menghubungi katalog Deezer.'));
      };
      script.src = url.toString();
      document.head.append(script);
    });
  }

  function setCatalogProvider(label) {
    const badge = $('#catalogProviderPill');
    if (badge) badge.textContent = label;
  }


  function stopAudiusAudio() {
    if (!online.audiusAudio) return;
    try {
      online.audiusAudio.pause();
      online.audiusAudio.removeAttribute('src');
      online.audiusAudio.load();
    } catch (_) { /* audio may already be detached */ }
    online.audiusAudio = null;
  }

  function audiusTrackUrl(track) {
    const permalink = safeText(track.permalink, '');
    return permalink ? 'https://audius.co' + (permalink.startsWith('/') ? permalink : '/' + permalink) : 'https://audius.co';
  }

  async function playAudiusTrack(track) {
    const streamUrl = imageUrl(track.stream?.url);
    const hasPermission = track.is_streamable === true &&
      track.access?.stream !== false &&
      track.is_stream_gated !== true;
    if (!streamUrl || !hasPermission) {
      toast('Lagu ini tidak mengizinkan streaming publik. Pilih lagu lain atau buka halaman artis.');
      return;
    }

    stopAudiusAudio();
    stopDeezerAudio();
    $('#onlinePlayerPanel').hidden = false;
    $('#onlinePlayerProvider').textContent = 'AUDIUS · FULL TRACK';
    $('#onlinePlayerTitle').textContent = safeText(track.title, 'Audius track');
    const artist = safeText(track.user?.name || track.user?.handle || track.artist?.name, 'Independent artist');
    $('#onlinePlayerSubtitle').textContent = artist + ' · ' + safeText(track.genre, 'Music');
    $('#youtubePlayerMount').hidden = true;
    $('#spotifyEmbedMount').hidden = true;
    $('#deezerPreviewMount').hidden = true;

    const mount = $('#audiusPlayerMount');
    mount.hidden = false;
    mount.replaceChildren();
    const audio = document.createElement('audio');
    audio.className = 'audius-full-audio';
    audio.controls = true;
    audio.autoplay = true;
    audio.preload = 'metadata';
    audio.playsInline = true;
    audio.src = streamUrl;
    audio.addEventListener('error', () => toast('Stream Audius gagal dimuat. Coba lagu lain atau buka langsung di Audius.'));
    audio.addEventListener('playing', () => toast('Memutar lagu penuh dari Audius.'));
    online.audiusAudio = audio;

    const note = create('p', 'provider-note', 'Streaming penuh dari Audius. Durasi dan ketersediaan mengikuti izin pemilik lagu.');
    const open = create('a', 'online-open-link', 'Buka di Audius ↗');
    open.href = audiusTrackUrl(track);
    open.target = '_blank';
    open.rel = 'noopener noreferrer';
    mount.append(audio, note, open);
    audio.play().catch(() => toast('Tekan tombol Play pada kontrol pemutar untuk mulai.'));
    $('#onlinePlayerPanel').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  function renderAudiusTrack(track) {
    const row = create('article', 'online-result-row');
    const artwork = track.artwork || {};
    const image = artwork['150x150'] || artwork['480x480'] || artwork['1000x1000'] || '';
    addResultImage(row, image, track.title, '♫');

    const artist = safeText(track.user?.name || track.user?.handle || track.artist?.name, 'Independent artist');
    const copy = create('div', 'online-result-copy');
    copy.append(create('b', '', safeText(track.title, 'Untitled')));
    copy.append(create('small', '', artist + ' · ' + safeText(track.genre, 'Audius')));
    copy.append(create('span', 'online-result-meta', formatDuration(Number(track.duration || 0) * 1000) + ' · Full track'));

    const actions = create('div', 'online-result-actions');
    const play = create('button', 'online-play-button', 'Putar penuh');
    play.type = 'button';
    play.addEventListener('click', () => playAudiusTrack(track));

    const open = create('a', 'online-open-link', 'Buka ↗');
    open.href = audiusTrackUrl(track);
    open.target = '_blank';
    open.rel = 'noopener noreferrer';

    const save = create('button', 'online-save-button', '＋');
    save.type = 'button';
    save.title = 'Simpan ke shortlist';
    save.addEventListener('click', () => saveOnlineItem({
      provider: 'audius', kind: 'track', id: String(track.id),
      title: track.title, subtitle: artist, image, url: audiusTrackUrl(track)
    }));

    actions.append(play, open, save);
    row.append(copy, actions);
    return row;
  }

  async function searchAudius(query) {
    const target = $('#spotifyResults');
    target.replaceChildren(create('div', 'online-empty', 'Mencari katalog full-track Audius...'));
    setCatalogProvider('Audius · full track');
    try {
      const params = new URLSearchParams({
        query, limit: '25', app_name: 'auvalys'
      });
      const response = await fetch('https://discoveryprovider.audius.co/v1/tracks/search?' + params.toString(), {
        headers: { Accept: 'application/json' },
        cache: 'no-store'
      });
      if (!response.ok) throw new Error('Audius API (' + response.status + ')');
      const payload = await response.json();
      const items = Array.isArray(payload.data) ? payload.data : [];
      const playable = items.filter((track) =>
        track &&
        track.is_streamable === true &&
        track.access?.stream !== false &&
        track.is_stream_gated !== true &&
        typeof track.stream?.url === 'string' &&
        track.stream.url.startsWith('https://')
      );

      const tokens = query.toLocaleLowerCase('id').split(/\\s+/).filter(Boolean);
      const score = (track) => {
        const title = safeText(track.title).toLocaleLowerCase('id');
        const artist = safeText(track.user?.name || track.user?.handle).toLocaleLowerCase('id');
        const haystack = [title, artist, safeText(track.tags), safeText(track.genre)].join(' ').toLocaleLowerCase('id');
        let value = 0;
        if (artist === query.toLocaleLowerCase('id')) value += 100;
        if (title === query.toLocaleLowerCase('id')) value += 90;
        if (artist.includes(query.toLocaleLowerCase('id'))) value += 45;
        if (title.includes(query.toLocaleLowerCase('id'))) value += 35;
        tokens.forEach((token) => { if (haystack.includes(token)) value += 5; });
        return value + (Number(track.play_count) || 0) / 100000;
      };
      playable.sort((a, b) => score(b) - score(a));

      target.replaceChildren();
      if (playable.length) {
        target.append(create('div', 'online-group-label', 'AUDIUS · FULL-LENGTH STREAMING'));
        playable.slice(0, 12).forEach((track) => target.append(renderAudiusTrack(track)));
        target.append(create('p', 'provider-note', 'Lagu-lagu komunitas yang mengizinkan streaming penuh. Katalog mainstream tidak selalu tersedia.'));
        return;
      }

      await searchDeezer(query, 'Belum ada track full-length yang bisa diputar untuk kata kunci ini. Berikut alternatif preview 30 detik dari Deezer.');
    } catch (error) {
      console.warn('Audius search failed:', error);
      await searchDeezer(query, 'Katalog Audius tidak dapat dihubungi (' + error.message + '). Menampilkan alternatif preview Deezer.');
    }
  }

  function stopDeezerAudio() {
    if (!online.deezerAudio) return;
    try {
      online.deezerAudio.pause();
      online.deezerAudio.removeAttribute('src');
      online.deezerAudio.load();
    } catch (_) { /* audio may already be detached */ }
    online.deezerAudio = null;
  }

  function playDeezerPreview(track) {
    const preview = imageUrl(track.preview);
    if (!preview || !preview.startsWith('https://cdnt-preview.dzcdn.net/')) {
      toast('Preview lagu ini sedang tidak tersedia. Buka lagu di Deezer untuk pemutaran penuh.');
      return;
    }
    stopAudiusAudio();
    stopDeezerAudio();
    $('#audiusPlayerMount').hidden = true;
    $('#onlinePlayerPanel').hidden = false;
    $('#onlinePlayerProvider').textContent = 'DEEZER · 30-SECOND PREVIEW';
    $('#onlinePlayerTitle').textContent = safeText(track.title, 'Deezer track');
    $('#onlinePlayerSubtitle').textContent = safeText(track.artist?.name, 'Unknown artist') + ' · ' + safeText(track.album?.title, 'Single');
    $('#youtubePlayerMount').hidden = true;
    $('#spotifyEmbedMount').hidden = true;

    const mount = $('#deezerPreviewMount');
    mount.hidden = false;
    mount.replaceChildren();
    const audio = document.createElement('audio');
    audio.className = 'deezer-preview-audio';
    audio.controls = true;
    audio.autoplay = true;
    audio.preload = 'none';
    audio.playsInline = true;
    audio.src = preview;
    audio.addEventListener('error', () => toast('Preview Deezer gagal diputar. Coba lagi atau buka lagu penuh di Deezer.'));
    online.deezerAudio = audio;

    const note = create('p', 'provider-note', 'Cuplikan resmi 30 detik dari Deezer. Untuk lagu penuh, buka Deezer.');
    const open = create('a', 'online-open-link', 'Buka lagu penuh di Deezer ↗');
    open.href = imageUrl(track.link) || ('https://www.deezer.com/track/' + encodeURIComponent(track.id));
    open.target = '_blank';
    open.rel = 'noopener noreferrer';
    mount.append(audio, note, open);
    audio.play().catch(() => toast('Tekan tombol Play pada kontrol preview untuk mulai mendengarkan.'));
    $('#onlinePlayerPanel').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  function renderDeezerTrack(track) {
    const row = create('article', 'online-result-row');
    const image = track.album?.cover_medium || track.album?.cover || '';
    addResultImage(row, image, track.title, '♫');
    const copy = create('div', 'online-result-copy');
    copy.append(create('b', '', safeText(track.title, 'Untitled')));
    copy.append(create('small', '', safeText(track.artist?.name, 'Unknown artist') + ' · ' + safeText(track.album?.title, 'Single')));
    copy.append(create('span', 'online-result-meta', formatDuration(Number(track.duration || 0) * 1000) + ' · Preview 30 detik'));
    const actions = create('div', 'online-result-actions');

    const play = create('button', 'online-play-button', track.preview ? 'Preview' : 'Buka');
    play.type = 'button';
    play.disabled = !track.preview;
    play.addEventListener('click', () => playDeezerPreview(track));

    const open = create('a', 'online-open-link', 'Deezer ↗');
    open.href = imageUrl(track.link) || ('https://www.deezer.com/track/' + encodeURIComponent(track.id));
    open.target = '_blank';
    open.rel = 'noopener noreferrer';

    const save = create('button', 'online-save-button', '＋');
    save.type = 'button';
    save.title = 'Simpan ke shortlist';
    save.addEventListener('click', () => saveOnlineItem({
      provider: 'deezer', kind: 'track', id: String(track.id), title: track.title,
      subtitle: track.artist?.name || '', image, url: track.link || ('https://www.deezer.com/track/' + track.id)
    }));

    actions.append(play, open, save);
    row.append(copy, actions);
    return row;
  }

  async function searchDeezer(query, fallbackNote = '') {
    const target = $('#spotifyResults');
    target.replaceChildren(create('div', 'online-empty', 'Mencari katalog musik...'));
    setCatalogProvider('Deezer · tanpa key');
    try {
      const data = await deezerJsonp('/search', { q: query, limit: 25 });
      const tracks = Array.isArray(data.data) ? data.data.slice() : [];
      const normalized = query.trim().toLocaleLowerCase('id');
      tracks.sort((a, b) => {
        const aArtist = safeText(a.artist?.name).toLocaleLowerCase('id');
        const bArtist = safeText(b.artist?.name).toLocaleLowerCase('id');
        const aMatch = aArtist === normalized ? 2 : (aArtist.includes(normalized) ? 1 : 0);
        const bMatch = bArtist === normalized ? 2 : (bArtist.includes(normalized) ? 1 : 0);
        return bMatch - aMatch || (Number(b.rank) || 0) - (Number(a.rank) || 0);
      });
      target.replaceChildren();
      if (fallbackNote) target.append(create('div', 'online-empty', fallbackNote));
      if (tracks.length) {
        target.append(create('div', 'online-group-label', 'DEEZER CATALOG · TRACKS'));
        tracks.slice(0, 12).forEach((track) => target.append(renderDeezerTrack(track)));
        target.append(create('div', 'provider-note', 'Preview yang tersedia berdurasi 30 detik. Pemutaran penuh dibuka di Deezer.'));
      } else {
        target.append(create('div', 'online-empty', 'Tidak ada lagu yang cocok di katalog Deezer. Coba judul lagu atau nama artis lain.'));
      }
    } catch (error) {
      setCatalogProvider('Catalog unavailable');
      target.replaceChildren(create('div', 'online-empty online-error', 'Katalog musik gagal dimuat: ' + error.message));
      console.error(error);
    }
  }

  async function searchSpotify(query) {
    const target = $('#spotifyResults');
    target.replaceChildren(create('div', 'online-empty', 'Mencari katalog musik...'));
    const hasSpotifySession = Boolean(getClientId() && (readStoredToken() || online.spotifyToken));
    if (!hasSpotifySession) {
      await searchAudius(query);
      return;
    }
    try {
      const params = new URLSearchParams({ q: query, type: 'track,artist,album,playlist', limit: '8' });
      const data = await spotifyFetch('/search?' + params);
      setCatalogProvider('Spotify');
      target.replaceChildren();
      const tracks = data.tracks?.items || [];
      const artists = data.artists?.items || [];
      const albums = data.albums?.items || [];
      const playlists = data.playlists?.items || [];
      if (tracks.length) {
        target.append(create('div', 'online-group-label', 'SPOTIFY SONGS'));
        tracks.slice(0, 8).forEach((track, index) => target.append(renderSpotifyTrack(track, index)));
      }
      if (artists.length) {
        target.append(create('div', 'online-group-label', 'ARTISTS'));
        artists.slice(0, 4).forEach((item) => target.append(renderSpotifyEntity(item, 'artist')));
      }
      if (albums.length) {
        target.append(create('div', 'online-group-label', 'ALBUMS'));
        albums.slice(0, 4).forEach((item) => target.append(renderSpotifyEntity(item, 'album')));
      }
      if (playlists.length) {
        target.append(create('div', 'online-group-label', 'PLAYLISTS'));
        playlists.slice(0, 3).forEach((item) => target.append(renderSpotifyEntity(item, 'playlist')));
      }
      if (!tracks.length && !artists.length && !albums.length && !playlists.length) {
        await searchAudius(query);
      }
    } catch (error) {
      console.warn('Spotify tidak tersedia, beralih ke katalog Deezer:', error);
      await searchAudius(query, 'Spotify belum bisa dipakai (' + error.message + '). Mencoba katalog Audius full-track.');
    }
  }

  function loadYoutubeApi() {
    if (window.YT?.Player) return Promise.resolve(window.YT);
    if (online.youtubeLoadPromise) return online.youtubeLoadPromise;
    online.youtubeLoadPromise = new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('YouTube IFrame API gagal dimuat.')), 15000);
      const previousCallback = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => {
        clearTimeout(timeout);
        if (typeof previousCallback === 'function') previousCallback();
        online.youtubeReady = true; resolve(window.YT);
      };
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api'; script.async = true;
      script.onerror = () => { clearTimeout(timeout); reject(new Error('Tidak dapat memuat YouTube IFrame API.')); };
      document.head.append(script);
    });
    return online.youtubeLoadPromise;
  }
  async function playYoutubeVideo(item) {
    stopAudiusAudio();
    stopDeezerAudio();
    $('#audiusPlayerMount').hidden = true;
    $('#deezerPreviewMount').hidden = true;
    $('#onlinePlayerPanel').hidden = false;
    $('#onlinePlayerProvider').textContent = 'YOUTUBE EMBEDDED PLAYER';
    $('#onlinePlayerTitle').textContent = item.snippet?.title || item.title || 'YouTube video';
    $('#onlinePlayerSubtitle').textContent = item.snippet?.channelTitle || item.subtitle || 'YouTube';
    $('#spotifyEmbedMount').hidden = true;
    const mount = $('#youtubePlayerMount'); mount.hidden = false; mount.replaceChildren();
    const mountNode = create('div', 'youtube-player-frame'); mountNode.id = 'youtubePlayerFrame'; mount.append(mountNode);
    try {
      const YT = await loadYoutubeApi();
      online.youtubePlayer = new YT.Player('youtubePlayerFrame', {
        width: '100%', height: '100%', videoId: item.id?.videoId || item.id,
        playerVars: { autoplay: 1, playsinline: 1, rel: 0, modestbranding: 1, origin: location.origin },
        events: { onError: (event) => toast(`YouTube tidak dapat memutar video ini (kode ${event.data}).`) }
      });
    } catch (error) {
      mount.replaceChildren();
      const iframe = document.createElement('iframe');
      iframe.src = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(item.id?.videoId || item.id)}?autoplay=1&playsinline=1&rel=0`;
      iframe.title = 'YouTube music player'; iframe.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share';
      iframe.allowFullscreen = true; iframe.referrerPolicy = 'strict-origin-when-cross-origin'; mount.append(iframe);
      console.warn(error);
    }
    $('#onlinePlayerPanel').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
  function renderYoutubeResult(item) {
    const row = create('article', 'online-result-row');
    const thumbnails = item.snippet?.thumbnails || {};
    addResultImage(row, thumbnails.medium?.url || thumbnails.default?.url, item.snippet?.title || 'YouTube', '▶');
    const content = create('div', 'online-result-copy');
    content.append(create('b', '', safeText(item.snippet?.title, 'Video tanpa judul')));
    content.append(create('small', '', safeText(item.snippet?.channelTitle, 'YouTube')));
    const desc = safeText(item.snippet?.description, '');
    if (desc) content.append(create('span', 'online-result-meta', desc.slice(0, 110)));
    const actions = create('div', 'online-result-actions');
    const play = create('button', 'online-play-button', 'Putar'); play.type = 'button';
    play.addEventListener('click', () => playYoutubeVideo(item));
    const save = create('button', 'online-save-button', '＋'); save.type = 'button'; save.title = 'Simpan ke shortlist';
    save.addEventListener('click', () => saveOnlineItem({ provider: 'youtube', kind: 'video', id: item.id.videoId, title: item.snippet?.title, subtitle: item.snippet?.channelTitle, image: thumbnails.medium?.url || thumbnails.default?.url, url: `https://www.youtube.com/watch?v=${item.id.videoId}` }));
    actions.append(play, save); row.append(content, actions); return row;
  }

  function showYoutubeSearchFallback(query, reason = '') {
    const target = $('#youtubeResults');
    target.replaceChildren();
    const box = create('div', 'online-empty');
    const message = create('p', 'youtube-fallback-copy', reason || 'Pencarian video YouTube bisa dibuka langsung tanpa API key.');
    const actions = create('div', 'online-result-actions online-search-links');
    const youtube = create('a', 'online-open-link', 'Cari di YouTube ↗');
    youtube.href = 'https://www.youtube.com/results?search_query=' + encodeURIComponent(query);
    youtube.target = '_blank';
    youtube.rel = 'noopener noreferrer';
    const youtubeMusic = create('a', 'online-open-link', 'YouTube Music ↗');
    youtubeMusic.href = 'https://music.youtube.com/search?q=' + encodeURIComponent(query);
    youtubeMusic.target = '_blank';
    youtubeMusic.rel = 'noopener noreferrer';
    actions.append(youtube, youtubeMusic);
    box.append(message, actions);
    target.append(box);
  }

  async function searchYoutube(query) {
    const target = $('#youtubeResults');
    target.replaceChildren(create('div', 'online-empty', 'Mencari video musik di YouTube...'));
    const key = getYoutubeKey();
    if (!key) {
      showYoutubeSearchFallback(query);
      return;
    }
    try {
      const params = new URLSearchParams({ part: 'snippet', type: 'video', videoEmbeddable: 'true', maxResults: '12', q: query, key, safeSearch: 'moderate' });
      const response = await fetch('https://www.googleapis.com/youtube/v3/search?' + params);
      const data = await response.json();
      if (!response.ok) throw new Error(data.error?.message || ('YouTube API error (' + response.status + ')'));
      target.replaceChildren();
      (data.items || []).forEach((item) => target.append(renderYoutubeResult(item)));
      if (!target.children.length) showYoutubeSearchFallback(query, 'YouTube API tidak menemukan video yang bisa di-embed. Coba buka hasil pencarian langsung.');
    } catch (error) {
      showYoutubeSearchFallback(query, 'Pencarian di dalam aplikasi gagal: ' + error.message + '. Kamu tetap bisa mencari langsung di YouTube.');
      console.error(error);
    }
  }

  async function runSearch(query = $('#onlineSearchInput')?.value || '') {
    const normalized = query.trim();
    if (normalized.length < 2) { toast('Masukkan minimal dua karakter untuk mencari musik.'); return; }
    online.query = normalized;
    $('#onlineSearchInput').value = normalized;
    $('#onlineSearchStatus').textContent = `Hasil pencarian untuk “${normalized}”`;
    $('#onlineSearchButton').disabled = true;
    const jobs = [];
    if (online.source !== 'youtube') jobs.push(searchSpotify(normalized));
    if (online.source !== 'spotify') jobs.push(searchYoutube(normalized));
    if (!jobs.length) jobs.push(searchSpotify(normalized), searchYoutube(normalized));
    await Promise.allSettled(jobs);
    $('#onlineSearchButton').disabled = false;
  }
  function setSource(source) {
    online.source = source;
    $$('[data-online-source]').forEach((button) => button.classList.toggle('active', button.dataset.onlineSource === source));
    $('.online-results-grid').classList.toggle('spotify-only', source === 'spotify');
    $('.online-results-grid').classList.toggle('youtube-only', source === 'youtube');
    if (online.query) runSearch(online.query);
  }
  function saveOnlineItem(item) {
    const index = online.saved.findIndex((saved) => saved.provider === item.provider && saved.id === item.id);
    if (index >= 0) { online.saved.splice(index, 1); toast('Dihapus dari shortlist.'); }
    else { online.saved.unshift({ ...item, savedAt: Date.now() }); toast('Disimpan ke shortlist.'); }
    localStorage.setItem(STORE.onlineSaved, JSON.stringify(online.saved)); renderSavedItems();
  }
  function renderSavedItems() {
    const target = $('#onlineSavedItems');
    if (!target) return;
    target.replaceChildren(); $('#onlineSavedCount').textContent = `${online.saved.length} item`;
    if (!online.saved.length) { target.append(create('div', 'online-empty', 'Simpan hasil pencarian untuk membuat shortlist musikmu.')); return; }
    online.saved.forEach((item) => {
      const row = create('article', 'online-saved-row');
      addResultImage(row, item.image, item.title);
      const copy = create('div', 'online-result-copy');
      copy.append(create('b', '', item.title || 'Untitled'), create('small', '', `${item.provider.toUpperCase()} · ${item.subtitle || item.kind}`));
      const actions = create('div', 'online-result-actions');
      const open = create('a', 'online-open-link', 'Buka ↗'); open.href = item.url || (item.provider === 'youtube' ? `https://www.youtube.com/watch?v=${item.id}` : `https://open.spotify.com/${item.kind}/${item.id}`); open.target = '_blank'; open.rel = 'noopener noreferrer';
      const remove = create('button', 'online-save-button', '−'); remove.type = 'button'; remove.title = 'Hapus dari shortlist'; remove.addEventListener('click', () => saveOnlineItem(item));
      actions.append(open, remove); row.append(copy, actions); target.append(row);
    });
  }
  function updateIntegrationStatus() {
    const connected = online.spotifyToken && online.spotifyToken.expires_at > Date.now();
    setStatus('#spotifyConnectionStatus', connected ? `Terhubung${online.spotifyDeviceId ? ' · Player siap' : ' · katalog aktif'}` : (getClientId() ? 'Client ID tersimpan · akun belum terhubung. Audius full-track tetap tersedia.' : 'Spotify opsional · Audius full-track tetap tersedia tanpa login.'), Boolean(connected));
    setStatus('#youtubeConnectionStatus', getYoutubeKey() ? 'API key tersimpan. Hasil dan embed YouTube aktif.' : 'API key belum diatur. Pencarian langsung ke YouTube tetap tersedia.', Boolean(getYoutubeKey()));
  }
  function initConfigInputs() {
    $('#spotifyClientId').value = getClientId();
    $('#spotifyRedirectUri').value = localStorage.getItem(STORE.spotifyRedirectUri) || `${location.origin}${location.pathname}`;
    $('#youtubeApiKey').value = getYoutubeKey();
    $('#spotifyClientId').addEventListener('change', () => localStorage.setItem(STORE.spotifyClientId, $('#spotifyClientId').value.trim()));
    $('#saveSpotifyConfig').addEventListener('click', () => {
      const id = $('#spotifyClientId').value.trim();
      const redirect = getRedirectUri();
      localStorage.setItem(STORE.spotifyClientId, id);
      localStorage.setItem(STORE.spotifyRedirectUri, redirect);
      toast('Konfigurasi Spotify disimpan. Tambahkan Redirect URI yang sama di Spotify Developer Dashboard.');
      updateIntegrationStatus();
    });
    $('#connectSpotify').addEventListener('click', async () => {
      localStorage.setItem(STORE.spotifyClientId, $('#spotifyClientId').value.trim());
      localStorage.setItem(STORE.spotifyRedirectUri, getRedirectUri());
      try { await beginSpotifyAuth(); } catch (error) { toast(error.message); }
    });
    $('#disconnectSpotify').addEventListener('click', async () => {
      online.spotifyToken = null; online.spotifyDeviceId = null;
      sessionStorage.removeItem(STORE.spotifyToken);
      if (online.spotifyPlayer) { try { await online.spotifyPlayer.disconnect(); } catch (_) {} online.spotifyPlayer = null; }
      updateIntegrationStatus(); toast('Koneksi Spotify diputuskan.');
    });
    $('#saveYoutubeConfig').addEventListener('click', () => {
      localStorage.setItem(STORE.youtubeKey, $('#youtubeApiKey').value.trim());
      updateIntegrationStatus(); toast('YouTube API key disimpan di browser ini.');
    });
    updateIntegrationStatus();
  }
  function setupSearch() {
    $('#onlineSearchForm').addEventListener('submit', (event) => { event.preventDefault(); runSearch(); });
    $('#clearOnlineSearch').addEventListener('click', () => {
      $('#onlineSearchInput').value = ''; online.query = '';
      $('#spotifyResults').replaceChildren(create('div', 'online-empty', 'Masukkan kata kunci untuk mencari katalog Spotify.'));
      $('#youtubeResults').replaceChildren(create('div', 'online-empty', 'Masukkan kata kunci untuk mencari video musik.'));
      $('#onlineSearchStatus').textContent = 'Pencarian dibersihkan.';
    });
    $$('[data-online-source]').forEach((button) => button.addEventListener('click', () => setSource(button.dataset.onlineSource)));
    $('#closeOnlinePlayer').addEventListener('click', () => {
      stopAudiusAudio();
      stopDeezerAudio();
      $('#audiusPlayerMount').hidden = true;
      $('#deezerPreviewMount').hidden = true;
      $('#onlinePlayerPanel').hidden = true;
      if (online.youtubePlayer?.stopVideo) online.youtubePlayer.stopVideo();
      if (online.spotifyPlayer?.pause) online.spotifyPlayer.pause().catch(() => {});
    });
  }
  async function fetchOnlineLyrics() {
    const title = $('#lyricsTrackTitle')?.textContent?.trim();
    const artist = $('#lyricsTrackArtist')?.textContent?.trim();
    if (!title || title === 'Belum ada lagu diputar') { toast('Putar lagu lokal terlebih dahulu agar judul dan artis terbaca.'); return; }
    const button = $('#fetchLyricsOnline'); button.disabled = true; button.textContent = 'Mencari...';
    try {
      const params = new URLSearchParams({ track_name: title, artist_name: artist || '' });
      let response = await fetch(`https://lrclib.net/api/get?${params}`);
      let data = response.ok ? await response.json() : null;
      if (!data) {
        const search = await fetch(`https://lrclib.net/api/search?${params}`);
        const results = search.ok ? await search.json() : [];
        data = Array.isArray(results) ? results.find((item) => item.syncedLyrics || item.plainLyrics) : null;
      }
      const lyrics = data?.syncedLyrics || data?.plainLyrics || '';
      if (!lyrics) throw new Error('Lirik tidak ditemukan untuk lagu ini.');
      $('#lyricsText').value = lyrics;
      toast(data.syncedLyrics ? 'Lirik tersinkron ditemukan. Tekan Simpan lirik.' : 'Lirik teks ditemukan (tanpa timestamp). Tekan Simpan lirik.');
    } catch (error) { toast(error.message || 'Gagal mengambil lirik online.'); }
    finally { button.disabled = false; button.textContent = 'Cari lirik online'; }
  }

  function ensureEqualizer() {
    if (online.eqReady) return true;
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) { toast('Web Audio API tidak tersedia di browser ini.'); return false; }
    try {
      online.eqContext = new AudioContextClass({ latencyHint: 'playback' });
      const audio = $('#audioElement');
      online.eqSource = online.eqContext.createMediaElementSource(audio);
      const setup = [
        { type: 'lowshelf', frequency: 60 }, { type: 'peaking', frequency: 230, Q: 0.9 },
        { type: 'peaking', frequency: 910, Q: 0.9 }, { type: 'peaking', frequency: 3600, Q: 0.9 },
        { type: 'highshelf', frequency: 14000 }
      ];
      online.eqFilters = setup.map((config) => {
        const filter = online.eqContext.createBiquadFilter();
        Object.assign(filter, config); filter.gain.value = 0; return filter;
      });
      let previous = online.eqSource;
      online.eqFilters.forEach((filter) => { previous.connect(filter); previous = filter; });
      previous.connect(online.eqContext.destination);
      online.eqReady = true;
      return true;
    } catch (error) { console.warn(error); toast(`Equalizer tidak dapat diaktifkan: ${error.message}`); return false; }
  }
  function applyEqualizer() {
    const enabled = $('#eqEnable').checked;
    const values = $$('[data-eq-band]').map((input) => Number(input.value));
    if (enabled && !ensureEqualizer()) { $('#eqEnable').checked = false; return; }
    if (online.eqContext && online.eqContext.state === 'suspended' && enabled) online.eqContext.resume().catch(() => {});
    online.eqFilters.forEach((filter, index) => { filter.gain.setTargetAtTime(enabled ? values[index] : 0, online.eqContext.currentTime, 0.025); });
    const sliders = $$('[data-eq-band]');
    sliders.forEach((input) => { input.nextElementSibling.textContent = `${Number(input.value) > 0 ? '+' : ''}${input.value} dB`; });
    localStorage.setItem(STORE.eq, JSON.stringify({ enabled, values }));
  }
  function setupEqualizer() {
    let config = { enabled: false, values: [0, 0, 0, 0, 0] };
    try { config = { ...config, ...(JSON.parse(localStorage.getItem(STORE.eq) || '{}')) }; } catch (_) {}
    $('#eqEnable').checked = Boolean(config.enabled);
    $$('[data-eq-band]').forEach((input, index) => { input.value = config.values?.[index] ?? 0; input.addEventListener('input', applyEqualizer); });
    $('#eqEnable').addEventListener('change', applyEqualizer);
    $('#audioElement').addEventListener('play', () => {
      if ($('#eqEnable').checked && online.eqContext?.state === 'suspended') online.eqContext.resume().catch(() => {});
    });
    $$('[data-eq-band]').forEach((input) => { input.nextElementSibling.textContent = `${Number(input.value) > 0 ? '+' : ''}${input.value} dB`; });
  }

  function initialize() {
    try { online.saved = JSON.parse(localStorage.getItem(STORE.onlineSaved) || '[]'); if (!Array.isArray(online.saved)) online.saved = []; } catch (_) { online.saved = []; }
    online.spotifyToken = readStoredToken();
    initConfigInputs(); setupSearch(); setupEqualizer(); renderSavedItems();
    $('#fetchLyricsOnline').addEventListener('click', fetchOnlineLyrics);
    exchangeSpotifyCode().then(() => {
      if (online.spotifyToken && getClientId()) bootSpotifySdk();
      updateIntegrationStatus();
    }).catch((error) => { console.error(error); toast(`Spotify: ${error.message}`); });
    if (online.spotifyToken && getClientId()) bootSpotifySdk();
  }

  window.AuvalysOnline = {
    onTab() { if (!online.query) $('#onlineSearchInput')?.focus({ preventScroll: true }); },
    search: runSearch
  };
  initialize();
})();
