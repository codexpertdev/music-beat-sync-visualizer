# Music Visualizer Studio

Complete guide and manual deployment handbook for publishing **Music Visualizer Studio** (`music-beat-sync-visualizer`) to a **Hostinger subdomain** using Hostinger File Manager (no Git connection required).

> **Placeholder Domain Note:** Throughout this guide, `visualizer.example.com` and `example.com` are used as placeholder examples. Replace `example.com` with your actual domain name everywhere you see it.

---

## 1. Project Overview

**Music Visualizer Studio** (`Musico Studio`) is a browser-based music beat-sync visualizer and deterministic MP4 video renderer built with **React 19**, **TypeScript**, **Vite**, the **Web Audio API**, **HTML5 Canvas**, **WebCodecs**, and **mp4-muxer**.

Most of the studio—audio decoding, real-time FFT beat analysis, `.viz` template ZIP parsing, animated visualizer previews, RGB/HEX/HSL color customization, and hardware-accelerated H.264/AAC MP4 export—runs **100% client-side inside the user's browser**. This makes it compatible with static hosting on a **Hostinger subdomain** by uploading the compiled production `dist/` folder via **Hostinger File Manager**.

---

## 2. Main Features

- **Local Audio Import & Playback:** Upload and play local `.mp3`, `.wav`, `.m4a`, `.aac`, `.ogg`, `.flac`, `.opus`, and `.webm` files with Web Audio `AudioContext` playback, seek/pause/mute, and persistence of active project settings.
- **Real-Time Beat Detection & 6-Band Audio Analysis:** Pure TypeScript Radix-2 FFT spectral analyzer (`BeatAnalyzer`) tracking Sub-Bass, Bass, Low-Mid, Mid, High-Mid, Treble, flux beats, and BPM estimation.
- **Built-In Animated Templates & AVEE `.viz` Pack:**
  - Animated Studio visualizer templates (`src/visualizers/templates.ts`) with customizable artist photo frames and bundled SVG studio backgrounds (`src/visualizers/backgrounds.ts`).
  - **30 bundled `.viz` template packages** (`public/presets/viz-pack/01_Aurora_Wave.viz` – `30_Midnight_Aurora.viz`).
- **Full `.viz` / `.zip` Project Import:** Client-side ZIP decompression (`fflate`) parsing AVEE `scene.json` compositions, `AudioProvider` bindings, embedded images (with magic-byte MIME sniffing), and textures.
- **RGB / HEX / HSL Appearance Customization:** Live color customization (`ColorCustomizerPanel`) with `localStorage` persistence and instant canvas preview.
- **Independent Multi-Column Studio Layout:** Desktop viewport-locked Studio layout with independent vertical scrollbars for left sidebar, middle canvas/controls, and right inspector (`src/index.css`).
- **Deterministic Full-Duration MP4 Export & Preview:**
  - Client-side frame-by-frame offline rendering via **WebCodecs** (`VideoEncoder` H.264 + `AudioEncoder` AAC/Opus) muxed into an ISO BMFF `.mp4` container (`mp4-muxer`).
  - Built-in ISO BMFF MP4 container validation (`inspectMp4Container` / `validateExportedBlob`) checking `ftyp`, `moov`, `mdat`, and full-duration audio + video track lengths before completing export.
  - Platform aspect-ratio presets (`16:9`, `9:16`, `1:1`, `4:5`, Custom), rendered video preview player, and safe synchronous `Blob` download.
- **Media Downloader View (Optional Server-Assisted):** URL inspection and compliant direct media download (`/api/media-info`, `/api/authorized-download`) available when running Vite locally or with an optional Node.js backend (`VITE_API_BASE_URL`).

---

## 3. Technology Stack

| Layer | Technology / Library | Version | Purpose |
|---|---|---|---|
| UI Framework | React & React DOM | `^19.0.0` | Component UI & state management |
| Language | TypeScript | `^5.7.2` | Strict static typing |
| Build Tool & Dev Server | Vite & `@vitejs/plugin-react` | `^5.4.21` / `^4.3.4` | Bundling, static asset copy, optional dev `/api/*` middleware |
| Icons & Animations | `lucide-react`, `gsap`, `lottie-web` | `^0.468.0`, `^3.12.5`, `^5.12.2` | Studio icons, beat animations, Lottie layers |
| Archive Parsing | `fflate` | `^0.8.2` | Browser `.viz` / `.zip` decompression |
| MP4 Container Muxing | `mp4-muxer` | `^5.1.4` | Browser-side MP4 muxing from WebCodecs chunks |
| Test Runner | `vitest` | `^2.1.8` | Automated unit & MP4 container tests |
| Audio/Video Browser APIs | Web Audio API, Canvas 2D, WebCodecs, MediaRecorder | Native | Playback, FFT analysis, deterministic MP4 export |

---

## 4. Project Requirements

### Local Machine (for building the project)
- **Node.js:** v18.x, v20.x LTS, or v22.x LTS (`node -v`)
- **npm:** v9+ (`npm -v`)
- **Optional (local development fallback only):** `ffmpeg` installed on `PATH` for `/api/transcode-mp4`

### End-User Browser (for running the deployed app)
- **Recommended for full H.264/AAC MP4 Export:** Chrome 94+, Edge 94+, Brave, or Safari 16.4+ over **HTTPS** (WebCodecs requires a secure context).
- **Firefox / browsers without WebCodecs AAC/H.264:** Playback and beat visualization work natively; export automatically falls back to **WebM (`MediaRecorder`)** unless `VITE_API_BASE_URL` points to an external Node/FFmpeg server.

---

## 5. Local Development Setup

```bash
# 1. Open the project directory
cd "/Users/jaypaldhoriya/Workspace/JD_Workspace/Sunrise Graphics/music-beat-sync-visualizer"

# 2. Install dependencies
npm install

# 3. Start the local development server (http://localhost:5173)
npm run dev

# 4. Run unit and MP4 container tests
npm test
```

> **macOS note:** If `vite` exits during dev/build inside restricted terminal sandboxes with `SecItemCopyMatching failed -50`, run the command in your normal macOS terminal session.

---

## 6. Project Structure

```text
music-beat-sync-visualizer/
├── .env.example                 # Optional build-time environment variable template
├── .gitignore                   # Excludes node_modules/, dist/, and local .env files
├── index.html                   # App HTML entry point
├── package.json                 # Dependencies and scripts (dev, build, preview, test)
├── package-lock.json
├── public/
│   ├── .htaccess                # Apache SPA, MIME (.viz/.mp4/.webm), & cache config (copied to dist/)
│   └── presets/
│       └── viz-pack/            # 30 bundled .viz templates (01_Aurora_Wave.viz .. 30_Midnight_Aurora.viz)
├── src/
│   ├── App.tsx                  # Main Studio shell, views, audio playback, export workflow
│   ├── main.tsx                 # React 19 root mount
│   ├── index.css                # Dark theme, independent Studio column scrolling, modal styles
│   ├── components/
│   │   ├── AudioMetersPanel.tsx
│   │   ├── ColorCustomizerPanel.tsx
│   │   ├── ExportModal.tsx      # Export presets, preview player, validated Blob download
│   │   ├── LayerInspector.tsx
│   │   ├── MediaDownloaderView.tsx
│   │   └── TemplateBrowser.tsx
│   ├── engine/
│   │   ├── AnimationAssetLoader.ts
│   │   ├── AudioEngine.ts       # Web Audio playback graph, 5-band EQ, AudioBuffer decode
│   │   ├── BeatAnalyzer.ts      # Radix-2 FFT & flux beat detector
│   │   ├── BeatModulator.ts
│   │   ├── BuiltinPresets.ts    # Studio + VIZ pack preset definitions
│   │   ├── Compositor.ts        # Offscreen layer & blend-mode compositor
│   │   ├── InternalTextures.ts
│   │   ├── Mp4Exporter.ts       # WebCodecs H.264/AAC/Opus exporter + ISO BMFF validator
│   │   ├── VizParser.ts         # fflate .viz archive parser & MIME sniffing
│   │   └── __tests__/
│   ├── types/                   # TypeScript interfaces (appearance, audio, project, viz)
│   ├── utils/
│   │   ├── api.ts               # Optional VITE_API_BASE_URL helper & JSON response guard
│   │   └── mediaDownloader.ts   # YouTube/Instagram/Direct URL validation helpers
│   └── visualizers/
│       ├── backgrounds.ts       # Bundled SVG backgrounds & artist portrait silhouette
│       └── templates.ts         # Animated visualization templates
├── tsconfig.json
└── vite.config.ts               # Vite build config + dev-only /api/* middlewares
```

---

## 7. Production Build

Music Visualizer Studio uses **Vite** (`vite build`) paired with TypeScript compilation (`tsc -b`).

```bash
npm install
npm run build
```

- **Generated output directory:** `dist/`
- Vite compiles TypeScript types (`tsc -b`), bundles CSS & JS with content hashes inside `dist/assets/`, copies all 30 `.viz` templates into `dist/presets/viz-pack/`, copies `public/.htaccess` to `dist/.htaccess`, and generates `dist/index.html`.
- **Never upload** `src/`, `node_modules/`, `.git/`, `package.json`, or `vite.config.ts` to Hostinger static hosting—upload **only the contents inside `dist/`**.

---

## 8. Production Build Verification

Before uploading files to Hostinger, preview the **actual production `dist/` bundle** locally:

```bash
npm run build
npm run preview
```

Then open the URL printed in your terminal (typically `http://localhost:4173`) and confirm:
1. All 30 AVEE `.viz` presets load cleanly without HTTP 404s.
2. External Google Fonts (`DM Sans` / `Space Grotesk`) and canvas templates render without console errors.
3. Uploading an audio track, customizing colors, importing a `.viz` file, exporting an MP4, playing the preview, and downloading the MP4 all work.

> **Important difference during `npm run preview`:** `vite preview` does **not** load the dev-server middlewares (`/api/*`), so testing with `npm run preview` accurately simulates static Hostinger hosting!

---

## 9. Hostinger Hosting Requirements

### What Works Out of the Box on Static Hostinger Hosting (Shared / Web Hosting)
- **Full UI, Studio Layout, Library & Customizer** (`dist/` static files served by Hostinger Apache/LiteSpeed).
- **Audio Upload, Playback, 5-Band EQ & Beat Sync** (browser Web Audio API).
- **All 30 `.viz` Pack Templates & Custom `.viz`/`.zip` Imports** (`fetch('/presets/viz-pack/...')` + `fflate` decompression in browser).
- **Animated Backgrounds, Artist Frame, RGB/HEX/HSL Customization & Persistence** (`localStorage`).
- **Full-Duration Synchronized MP4 Export, Preview & Download** in WebCodecs-capable browsers over HTTPS (Chrome, Edge, Safari 16.4+, Brave).

### Features Requiring a Node.js Server (Do NOT Run on Static Shared Hosting Alone)
In development (`npm run dev`), `vite.config.ts` mounts server-side middlewares that are **not** part of the static `dist/` folder:

| Endpoint | Used For | Behavior on Static Hostinger Hosting | How to Enable in Production (Optional) |
|---|---|---|---|
| `/api/ffmpeg-health` & `/api/transcode-mp4` | Secondary FFmpeg fallback if browser WebCodecs H.264/AAC is unsupported (e.g., Firefox) | Safely skipped; browser falls back to **WebM (`MediaRecorder`)** | Host a separate Node.js + FFmpeg backend (e.g., Hostinger **VPS** with Node + FFmpeg installed) and set `VITE_API_BASE_URL` at build time |
| `/api/media-info` & `/api/authorized-download` | **Media Downloader** tab (YouTube oEmbed metadata lookup & direct URL download proxy) | Static hosting displays a clear notice directing users to upload local audio files instead | Host an Express/Node server exposing these endpoints and set `VITE_API_BASE_URL` at build time |

> **Hosting Plan Note:** A standard Hostinger Shared/Cloud Web Hosting plan is completely sufficient for running Music Visualizer Studio's static React build with client-side WebCodecs MP4 export. Only if you require server-side FFmpeg transcoding or the `/api/media-info` proxy do you need a Node.js-capable plan (such as a **Hostinger VPS**) plus `VITE_API_BASE_URL`.

---

## 10. Creating a Hostinger Subdomain

1. Log in to your **Hostinger hPanel**.
2. Click **Websites** in the top/left navigation menu.
3. Click **Manage** (or **Dashboard**) next to your hosting plan for `example.com`.
4. In the left sidebar, open **Domains** → **Subdomains**.
5. Enter your desired subdomain prefix—for example, `visualizer` to create:
   - `visualizer.example.com`
6. Check the **Custom folder for subdomain** option (or note the default document root shown by Hostinger; see Section 11).
7. Click **Create**.

*(Remember: `visualizer.example.com` is an example—replace `example.com` with your real domain.)*

---

## 11. Configuring the Subdomain Document Root

Hostinger assigns a specific folder (document root) to each subdomain, commonly either:
- `public_html/visualizer` (folder inside `public_html`), **or**
- `domains/visualizer.example.com/public_html` (depending on your Hostinger plan and whether custom folder was selected).

Verify your exact document root before uploading:
1. In **Websites** → **Dashboard** → **Domains** → **Subdomains**, locate `visualizer.example.com` in the **List of Current Subdomains** table.
2. Check the **Directory / Document Root** column shown for `visualizer.example.com`.
3. Open **File Manager** → verify that folder exists. Keep `index.html` and `.htaccess` directly inside **that exact root directory** (not inside an extra nested `dist/` subfolder!).

> **Important:** Make sure the subdomain does **not** have a default Hostinger placeholder `default.php` or old `index.html` left behind in its document root—delete `default.php` if present so Apache loads your React `index.html`.

---

## 12. Building the React Application

Run these exact commands on your computer inside the project root:

```bash
# Step 1: Ensure all dependencies are installed
npm install

# Step 2: Run automated tests to verify export & studio logic
npm test

# Step 3: Build the production bundle into dist/
npm run build
```

After `npm run build` succeeds, verify the generated `dist/` folder contains:

```text
dist/
├── .htaccess
├── index.html
├── assets/
│   ├── index-<hash>.js
│   └── index-<hash>.css
└── presets/
    └── viz-pack/
        ├── 01_Aurora_Wave.viz
        ├── ...
        └── 30_Midnight_Aurora.viz
```

*(Tip: On macOS Finder, files starting with a dot like `.htaccess` are hidden by default. Press **`Cmd + Shift + .`** in Finder, or zip the contents **inside** `dist/` from terminal cleanly—excluding any `.DS_Store` junk—before uploading.)*

To create a clean upload archive from inside `dist/` (optional fast upload method):

```bash
cd dist
zip -r ../musico-dist.zip . -x "*.DS_Store"
cd ..
```

---

## 13. Uploading Files Through Hostinger File Manager

### Option A: Upload via ZIP archive (Fastest & avoids missing `.htaccess`)
1. In **Hostinger hPanel** → **Websites** → **Manage** → click **File Manager**.
2. Navigate into your subdomain's document root (for example `domains/example.com/public_html/visualizer` or the exact folder shown in Section 11).
3. Remove any Hostinger placeholder file such as `default.php` (back up any custom files you already placed there first).
4. Click **Upload** (top-right toolbar) → **File** → select `musico-dist.zip`.
5. Right-click `musico-dist.zip` inside File Manager → click **Extract** → extract into `.` (current document root folder).
6. Confirm `index.html`, `.htaccess`, `assets/`, and `presets/` sit **directly** inside the subdomain root (not inside `musico-dist/` or `dist/`).
7. Delete `musico-dist.zip` from the server once extraction finishes.

### Option B: Direct folder/file upload
1. Open the subdomain document root in **Hostinger File Manager**.
2. Enable viewing hidden files in File Manager settings if `.htaccess` is hidden.
3. Upload everything **inside** local `dist/`:
   - `index.html`
   - `.htaccess`
   - `assets/` folder
   - `presets/` folder
4. **Do NOT upload:** `node_modules/`, `src/`, `.git/`, `package-lock.json`, `tsconfig.json`, or `vite.config.ts`.

### Expected Deployed Structure on Hostinger

```text
<subdomain-document-root>/
├── .htaccess
├── index.html
├── assets/
│   ├── index-<hash>.js
│   └── index-<hash>.css
└── presets/
    └── viz-pack/
        ├── 01_Aurora_Wave.viz
        └── ... (all 30 .viz files)
```

---

## 14. React Routing Configuration

The repository includes a production-ready [public/.htaccess](public/.htaccess) that Vite automatically copies into `dist/.htaccess` during `npm run build`:

```apache
Options -Indexes

<IfModule mod_mime.c>
  AddType application/zip .viz
  AddType video/mp4 .mp4
  AddType video/webm .webm
</IfModule>

<IfModule mod_headers.c>
  Header always set X-Content-Type-Options "nosniff"
  Header always set Referrer-Policy "strict-origin-when-cross-origin"

  <FilesMatch "^index\.html$">
    Header set Cache-Control "no-cache, no-store, must-revalidate"
    Header set Pragma "no-cache"
    Header set Expires "0"
  </FilesMatch>

  <FilesMatch "\.(js|css|woff2|svg|png|jpg|jpeg|webp)$">
    Header set Cache-Control "public, max-age=604800"
  </FilesMatch>
</IfModule>

<IfModule mod_deflate.c>
  AddOutputFilterByType DEFLATE text/html text/css application/javascript application/json image/svg+xml application/zip
</IfModule>

<IfModule mod_rewrite.c>
  RewriteEngine On
  RewriteBase /

  # Return 404 for absent static /api/* routes instead of HTML
  RewriteCond %{REQUEST_URI} ^/api/ [NC]
  RewriteRule ^ - [R=404,L]

  # Serve existing static files, JS/CSS chunks, and .viz presets directly
  RewriteCond %{REQUEST_FILENAME} -f [OR]
  RewriteCond %{REQUEST_FILENAME} -d
  RewriteRule ^ - [L]

  # Route any client-side SPA paths back to index.html
  RewriteRule ^ index.html [L]
</IfModule>
```

Why this `.htaccess` matters:
- Refreshing or directly opening a nested URL (e.g., `https://visualizer.example.com/studio`) loads `index.html` cleanly instead of Apache `404`.
- Existing bundles (`assets/*`) and `.viz` presets (`presets/viz-pack/*.viz`) bypass the rewrite rule and load directly with proper MIME headers.
- `index.html` is never aggressively cached (`no-cache, no-store`), preventing blank white screens after manual updates.
- All directives are wrapped inside `<IfModule>` blocks so Hostinger plans with stricter Apache modules never fail with `500 Internal Server Error`.

---

## 15. Environment Variables

Vite reads environment variables prefixed with `VITE_` at **build time** (when you run `npm run build`) and bakes them into the compiled JavaScript inside `dist/assets/`.

See `.env.example` in the project root:

```dotenv
# Subdomain base path (use / when deploying to subdomain root like visualizer.example.com)
VITE_BASE_PATH=/

# Optional Node.js + FFmpeg backend URL (leave empty for pure static Hostinger deployment)
VITE_API_BASE_URL=
```

### Build-Time vs. Runtime vs. Secrets
- **Build-time (`VITE_*`):** Read only during `npm run build`. Uploading a `.env` file manually into Hostinger File Manager **will not** change a pre-built React app—you must rebuild (`npm run build`) locally after editing `.env.production.local`, then re-upload `dist/`.
- **Runtime variables:** Static Apache hosting does not inject Node.js `process.env` variables at runtime.
- **Secrets & API Keys:** Never put private API tokens, database passwords, or service keys in `VITE_*` variables or frontend files—anything in `dist/assets/*.js` is publicly readable by every visitor.
- **Warning:** Do **not** upload `.env` files to Hostinger `public_html` / subdomain root.

---

## 16. HTTPS and SSL Configuration

Web Audio, WebCodecs (`VideoEncoder`/`AudioEncoder`), Fullscreen API, and modern browser media features work reliably only over **HTTPS**.

1. In **Hostinger hPanel** → open **Websites** → **Manage** for `example.com`.
2. Go to **Security** → **SSL**.
3. Locate your subdomain `visualizer.example.com` and install/enable SSL (Hostinger usually issues Let's Encrypt certificates automatically or via **Install SSL**; exact UI depends on your Hostinger plan).
4. Once SSL status shows **Active**, enable **Force HTTPS** (or **HTTPS enforcement**) for the subdomain if offered in hPanel.
5. Visit `https://visualizer.example.com` in Chrome/Edge/Safari, click the padlock icon, and verify:
   - Valid HTTPS certificate.
   - Zero **Mixed Content** warnings in Chrome DevTools (`F12` → **Console** / **Security**). *(Note: Google Fonts in `src/index.css` already use `https://`.)*

---

## 17. Post-Deployment Testing

Open `https://visualizer.example.com` in Chrome/Edge (desktop and mobile viewport) and complete **every** verification check below before sharing your subdomain:

| Feature | How to Test | Expected Result |
|---|---|---|
| Application loading | Open `https://visualizer.example.com` | Dark Studio UI loads cleanly, no blank screen |
| Navigation | Switch across Home, Music Library, Visualizer Studio, Default Visualizers, Playlists | All views switch cleanly |
| Refresh | Open `https://visualizer.example.com/studio` and press Reload (`Cmd+R` / `Ctrl+R`) | App reloads via `.htaccess` without `404` |
| Assets & fonts | Open DevTools (`F12`) → **Network** tab | All JS, CSS, Google Fonts, and SVGs return HTTP `200` |
| `.viz` pack fetch | Open Default Visualizers → click any AVEE `.viz` preset (e.g. `Aurora Wave`) | Fetches `/presets/viz-pack/*.viz` (`200`), loads layers cleanly |
| Music upload | Upload local `.mp3` / `.wav` / `.m4a` audio | Track loads in library and plays back |
| Audio playback | Let audio play past 10s, 30s, seek forward/back | Full-duration audio plays smoothly without glitches |
| Beat detection | Watch canvas bars/glow & beat badge during playback | Bars, particles, and camera react accurately to beats |
| `.viz` custom import | Drop a custom `.viz` / `.zip` project | Extracts images/layers cleanly and previews immediately |
| Color customization | Edit Primary/Secondary/BG colors using RGB inputs and HEX picker | Canvas updates live; persists across page refresh |
| MP4 export (15s) | Export a 15-second clip (`16:9` 30 FPS) | Completes progress phases, passes validation, opens preview |
| MP4 export (30s) | Export a 30-second track (`9:16` 30 FPS) | Audio plays for entire 30s in preview & downloaded `.mp4` |
| MP4 export (60s) | Export a 60-second track (`1:1` 60 FPS) | Smooth animation & audio for full 60s |
| MP4 export (2m–3m) | Export a 2–3 minute track (`1920x1080` 30 FPS) | Full 2–3 minute A/V duration; audio does **not** cut off at 8s |
| MP4 preview & download | Play preview video (seek/pause/resume), then click **Download MP4** | Browser downloads valid `.mp4` playable in QuickTime/VLC/Chrome |
| Independent scrolling | Scroll middle controls and right inspector separately in Studio | Columns scroll independently without moving entire page |
| Responsive layout | Resize browser below `900px` and `650px` | Layout stacks cleanly with no horizontal overflow |
| Browser console | Inspect Chrome DevTools Console | Zero uncaught errors or runtime exceptions |

---

## 18. Updating the Website Manually

Whenever you edit the React code on your computer and want to publish updates without Git:

1. **Modify code locally** inside `/Users/jaypaldhoriya/Workspace/JD_Workspace/Sunrise Graphics/music-beat-sync-visualizer`.
2. **Test and build locally:**
   ```bash
   npm test
   npm run build
   npm run preview
   ```
3. **Back up the current live deployment** on Hostinger (see Section 21).
4. **Zip the new `dist/` contents locally** (or upload files individually):
   ```bash
   cd dist && zip -r ../musico-dist-update.zip . -x "*.DS_Store" && cd ..
   ```
5. **Safely replace files in Hostinger File Manager:**
   - Delete the old `assets/` folder on Hostinger so outdated hashed `.js`/`.css` files do not accumulate (note: if you customized `.htaccess` directly on the server, preserve your `.htaccess` or verify `dist/.htaccess` matches what you want).
   - Upload and extract `musico-dist-update.zip` into the subdomain document root, overwriting `index.html`, `presets/`, and creating the fresh `assets/` folder.
   - Delete `musico-dist-update.zip` after extracting.
6. **Hard-refresh your browser** (`Cmd + Shift + R` on macOS, `Ctrl + Shift + R` on Windows/Linux) to verify the updated site.

---

## 19. Common Deployment Errors and Solutions

| Error / Symptom | Likely Cause | Solution |
|---|---|---|
| **Blank white page after upload** | Uploaded outer `dist/` folder itself instead of its contents, OR `VITE_BASE_PATH` mismatch | Ensure `index.html` and `assets/` are directly inside the subdomain root and `VITE_BASE_PATH=/`. |
| **404 on refreshing a URL path** | Missing `.htaccess` (hidden dotfile skipped by Finder/OS during drag-and-drop) | Re-upload `public/.htaccess` / extract from ZIP and enable **Show hidden files** in Hostinger File Manager. |
| **500 Internal Server Error** | Unsupported or malformed directive in `.htaccess` | Use the exact `<IfModule>`-guarded `.htaccess` in `public/.htaccess`; check File Manager error logs (`error_log`). |
| **Hostinger default placeholder page appears** | `default.php` still exists in the subdomain document root | Delete `default.php` via File Manager. |
| **30 AVEE `.viz` presets fail to load** | `presets/viz-pack/` folder missing or uploaded under a nested subfolder | Confirm `<root>/presets/viz-pack/01_Aurora_Wave.viz` exists via direct URL in browser. |
| **Media Downloader returns `/api/media-info` unavailable notice** | Normal behavior on static hosting (`vite.config.ts` dev server is not running) | Upload local audio in Studio, or host the Node backend separately and set `VITE_API_BASE_URL`. |
| **Export exports `.webm` instead of `.mp4`** | Browser lacks WebCodecs H.264/AAC (`VideoEncoder`/`AudioEncoder`) or site loaded over `http://` | Always access via `https://visualizer.example.com` in Chrome, Edge, or Safari 16.4+. |
| **Old UI still shows after update** | Browser cached old `index.html` | Hard-refresh (`Cmd+Shift+R`) and confirm `.htaccess` sets `no-cache` on `index.html`. |

---

## 20. Troubleshooting

- **Check Network & Console first:** Press `F12` in Chrome → **Console** and **Network** tabs → reload the page. Look for any red `404` URLs (shows exact missing file paths) or `Mixed Content` warnings.
- **Check WebCodecs support:** In DevTools Console, evaluate `typeof VideoEncoder` and `typeof AudioEncoder`. Both must print `'function'` over `https://` for client-side H.264/AAC MP4 export.
- **Large 3-minute 1080p/2K MP4 exports on low-RAM devices:** Video muxing holds the output buffer in browser RAM (`ArrayBufferTarget`). If a mobile browser runs low on memory during a long 2K/60 FPS export, switch Export Modal resolution to `1280×720` or `30 FPS`.

---

## 21. Backup and Rollback

Before replacing files during any manual update:
1. Open **Hostinger File Manager** → navigate to your subdomain document root.
2. Select all files (`index.html`, `.htaccess`, `assets/`, `presets/`).
3. Click **Archive** (or **Compress** → `.zip`) and name it with the date, e.g., `backup-visualizer-YYYYMMDD.zip`.
4. Download that backup `.zip` to your computer (or keep a backup folder outside the web root, e.g., `backups/` above `public_html`).
5. **To roll back:** Delete the faulty `assets/` and `index.html` in the subdomain root, re-upload and extract your `backup-visualizer-YYYYMMDD.zip`, and delete the temporary `.zip` afterward.

---

## 22. Important Security Notes

- **Never upload** `.env`, `.env.local`, `.env.production.local`, `.git/`, or source `.ts`/`.tsx` files to your public subdomain directory.
- **Never store secrets in `VITE_*` variables:** All `VITE_*` values are compiled into plaintext client JavaScript visible to anyone using browser DevTools.
- **Always use HTTPS (`https://`):** Browser WebCodecs video encoding and media security policies rely on a secure origin.
- **Keep `Options -Indexes` in `.htaccess`:** Prevents visitors from browsing raw directory listings in `assets/` or `presets/`.
- **Avoid placing backup `.zip` archives permanently inside the public document root:** Move backup archives offline to your computer or outside `public_html` so nobody can download archived site bundles publicly.
