# Auvalys Web — unofficial music PWA

Aplikasi web independen yang membawa alur pemutar musik lokal dan discovery online ke Safari iPhone serta browser desktop. Ini **bukan aplikasi resmi Auvalys**, bukan konversi APK, dan tidak berafiliasi dengan DAPZ.DEV, Spotify, Google, YouTube, atau Apple.

## Fitur

### Musik lokal
- Impor file audio dari perangkat (MP3, M4A, AAC, WAV, FLAC, OGG/Opus, AIFF, CAF selama format didukung browser).
- File audio, metadata, playlist, dan riwayat disimpan secara lokal di IndexedDB.
- Player dengan play/pause, seek, next/previous, shuffle, repeat, queue, Media Session API bila didukung.
- Pustaka dengan pencarian, filter, sorting, favorit, playlist lokal, serta impor playlist `.m3u`, `.m3u8`, dan `.csv`.
- Lirik sinkron per baris dari `.lrc`; pencarian lirik opsional melalui LRCLIB.
- Editor progresi chord manual, transpose semitone, dan capo.
- Poster musik PNG: Story 9:16, Square 1:1, Portrait 4:5, custom background, foto, teks, dan Web Share API.
- Riwayat pemutaran, statistik, timer tidur, tema gelap/terang.
- Equalizer 5-band untuk file audio lokal melalui Web Audio API.

### Online music discovery
- Katalog Audius tanpa login/API key untuk menemukan dan memutar lagu penuh yang mengizinkan streaming publik.
- Spotify tetap tersedia sebagai layanan tambahan melalui Spotify Web API setelah Client ID dan OAuth diatur.
- Deezer hanya dipakai sebagai fallback preview 30 detik ketika katalog full-track tidak menemukan hasil.
- OAuth Authorization Code with PKCE; tidak menyimpan Client Secret di browser.
- Spotify Embed untuk pemutaran interaktif. Spotify Web Playback SDK juga disiapkan untuk pengguna yang memenuhi persyaratan akun Spotify Premium dan izin `streaming`.
- Pencarian video internal melalui YouTube Data API v3 (API key diperlukan) dan pemutaran melalui YouTube IFrame Player API resmi.
- Tanpa API key, pencarian tetap tersedia melalui tautan langsung ke hasil YouTube dan YouTube Music.
- Track Audius yang mengizinkan streaming diputar penuh melalui elemen audio browser dan dapat dipause/seek.
- Shortlist online untuk menyimpan tautan hasil Spotify/YouTube di browser.

## Menjalankan lokal

Tidak perlu Node.js atau proses build.

```bash
python -m http.server 8080
```

Buka `http://localhost:8080`. Jangan membuka `index.html` melalui `file://`; OAuth, service worker, Web Crypto, dan PWA memerlukan origin yang valid.

## Mengaktifkan Spotify

1. Buat aplikasi di [Spotify Developer Dashboard](https://developer.spotify.com/dashboard).
2. Tambahkan Redirect URI **persis sama** dengan URL aplikasi yang sedang dibuka. Untuk situs Netlify ini: `https://spiffy-kvn1.netlify.app/`. Bila domain berubah, gunakan URL HTTPS aktif di kolom Pengaturan.
3. Salin Spotify Client ID ke Pengaturan → Koneksi layanan musik → Spotify Client ID.
4. Pastikan Redirect URI di PWA sama, lalu pilih **Hubungkan Spotify** dan setujui izin yang diperlukan.
5. Cari lagu/artis/album pada halaman Jelajah.

Katalog Audius mengembalikan stream penuh hanya untuk track yang mengizinkan akses streaming; konten berbayar/terkunci tidak diputar. Katalog ini tidak menjamin semua rilis mainstream tersedia. Deezer hanya memberikan preview 30 detik. Spotify Client Secret **tidak boleh** dimasukkan ke PWA. OAuth berjalan dengan PKCE. Spotify Web Playback SDK mensyaratkan akun Premium untuk streaming penuh; Spotify Embed tetap mengikuti batasan dan kebijakan Spotify. Kebijakan dan batas akses API ditentukan Spotify dan dapat berubah.

## Mengaktifkan YouTube

1. Buat project di [Google Cloud Console](https://console.cloud.google.com/).
2. Aktifkan **YouTube Data API v3** dan buat API key.
3. Batasi API key dengan HTTP referrer ke domain hosting PWA dan batasi API hanya ke YouTube Data API v3.
4. Masukkan API key pada Pengaturan → YouTube Data API key.
5. Gunakan halaman Jelajah untuk mencari video musik dan putar melalui YouTube embed.

API key browser bukan rahasia; pembatasan referrer/API wajib dilakukan. Kuota pencarian mengikuti kuota project Google Cloud. Tidak ada ekstraksi stream/audio atau unduhan dari YouTube.

## Deploy ke GitHub Pages

Situs produksi saat ini berada di `https://spiffy-kvn1.netlify.app/` dan terhubung ke repository GitHub. Setiap push ke branch `main` memperbarui deploy Netlify secara otomatis. Workflow GitHub Actions di repository menjalankan pemeriksaan sintaks JavaScript, manifest, dan aset statis. Untuk memasang di iPhone, buka situs Netlify di Safari lalu pilih Share → Add to Home Screen.

## Batasan teknis dibandingkan aplikasi Android

PWA ini bukan port 1:1 dan tidak bisa menjalankan APK. Beberapa kemampuan native Android tidak tersedia identik di Safari:

- Tidak ada integrasi login/sinkronisasi YouTube Music menggunakan API privat; online search memakai Spotify Web API dan YouTube Data API resmi.
- Pemutaran Spotify penuh melalui Web Playback SDK memerlukan Spotify Premium; Spotify Embed mengikuti batas penggunaan Spotify.
- YouTube diputar di player embed resmi; video dapat tidak tersedia untuk embed atau dibatasi wilayah/pemilik hak.
- Tidak ada pengenalan lagu Shazam native, dynamic island overlay, widget Android, Android Auto, akses equalizer sistem, pemisahan latar/model AI lokal, auto chord recognition, atau ekspor poster video ber-audio.
- Lirik otomatis memakai LRCLIB jika tersedia; hasil dapat tidak ditemukan dan perlu diperiksa pengguna.
- Audio background, autoplay, dan playback saat layar terkunci tunduk pada kebijakan Safari/iOS dan harus diuji di iPhone fisik.

## Privasi

- Tidak ada backend, analytics, atau API key bawaan proyek.
- File musik dan metadata lokal disimpan di IndexedDB pada origin/perangkat tempat aplikasi dipakai.
- Spotify access/refresh token disimpan di `sessionStorage`; sesi dapat meminta login ulang setelah browser/PWA ditutup.
- Spotify Client ID, YouTube API key, equalizer, dan shortlist disimpan di `localStorage` perangkat.
- Service worker menyimpan app shell saja; file musik tidak masuk cache service worker.
- Jangan memasukkan kredensial sensitif atau API key yang tidak dibatasi.

## Struktur

- `index.html` — UI PWA.
- `styles.css` — tema dan layout responsif.
- `app.js` — pustaka, pemutar lokal, IndexedDB, lirik, chord, poster, playlist, riwayat.
- `online.js` — Spotify PKCE/API/SDK, YouTube API/Embed, LRCLIB, equalizer.
- `manifest.webmanifest` — metadata PWA.
- `sw.js` — cache app shell.
- `assets/` — ikon PWA.

## Lisensi

Kode PWA independen ini dirilis dengan MIT License. Nama “Auvalys” digunakan secara nominatif untuk mengidentifikasi aplikasi acuan; merek dan hak atas aplikasi Auvalys tetap milik pemiliknya. Tidak ada kode proprietary dari APK yang disalin ke proyek ini.
