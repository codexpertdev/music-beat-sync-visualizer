# Component & Asset Provenance

This project is a clean-room React + TypeScript application inspired by Avee Player's beat-reactive visualization pipeline.
The original directory `/Users/jaypaldhoriya/Downloads/MUSIC VISUALIZER STUDIO` was left completely unmodified.

## Reused / Adapted Components

1. **Built-in `.viz` Template Pack (`public/presets/viz-pack/*.viz`)**
   - **Origin:** `MUSIC VISUALIZER STUDIO/AuralisStudio_Upgrade/assets/viz-pack/` (30 declarative JSON `.viz` templates: `01_Aurora_Wave.viz` through `30_Midnight_Aurora.viz`).
   - **Usage:** Copied untouched as static preset assets loaded on demand via `fetch()`.

2. **Avee `.viz` `scene.json` Parser (`src/engine/VizParser.ts`)**
   - **Origin:** Pattern adapted from `AuralisStudio_Upgrade/src/app.js` (`unzipViz`, `vizToLayers`) and `Musico_Studio_Premium_v1_1_1_FIXED/Musico_Studio_Clone/app/app.js` (`importVizProject`).
   - **Changes:** Rewritten in strict TypeScript using `fflate` for cross-browser ZIP decompression, magic-byte MIME sniffing for extensionless binary images (`PNG`, `JPEG`, `WebP`), signed 32-bit `crgba` / `chsla4f` color decoding, `ShapePath` / `Segment1` parsing, `AudioProvider` frequency & beat range parsing, and `MeasurePos`/`measureScale`/`measureRot` beat-modulator mapping.

3. **5-Band Web Audio Equalizer (`src/engine/AudioEngine.ts`)**
   - **Origin:** Filter frequencies (60 Hz lowshelf, 250 Hz / 1 kHz / 4 kHz peaking, 12 kHz highshelf) adapted from `AuralisStudio_Upgrade/src/app.js` (`applyEq`).
   - **Changes:** Encapsulated in a typed `AudioEngine` class with clean gain/pan/analyser routing and `decodeAudioData` PCM extraction for offline beat analysis and deterministic MP4 export.

4. **FFmpeg MP4 Transcode Parameters (`vite.config.ts`)**
   - **Origin:** Transcode flags (`libx264`, `yuv420p`, `aac`, `+faststart`) adapted from `Musico_Studio_Clone/main.js`.
   - **Changes:** Primary MP4 export now runs 100% client-side via deterministic WebCodecs (`VideoEncoder` + `AudioEncoder`) and `mp4-muxer`; the local FFmpeg dev endpoint serves only as a fallback for browsers without WebCodecs H.264/AAC encoding.

## Components Built from Scratch
- `src/engine/BeatAnalyzer.ts` — Pure TypeScript Radix-2 FFT, 6-band frequency energy extraction, adaptive spectral flux beat detector, and autocorrelation/interval BPM tracker.
- `src/engine/InternalTextures.ts` — Procedural generators for Avee `internalres:*` textures (`particle_circle_blur4`, `particle_blur01`, `vignette80`, `lens_flare`, `rainbow128`, `white`, `black`).
- `src/engine/AnimationAssetLoader.ts` — Unified uploader & controller for `.viz`, Lottie `.json`, SVG, PNG/JPG/WebP/GIF images, and MP4/WebM videos.
- `src/engine/BeatModulator.ts` — Evaluates beat-reactive bindings (`Beat`, `BeatCamShakeMore`, `TotalTimeAndBeat`, custom user beat rigs) with GSAP/spring decay envelopes.
- `src/engine/Compositor.ts` — Multi-pass offscreen canvas compositor supporting nested `Composition` rendering, `Bars`, `Waveform`, `Particles`, `Image`, `Lottie`, `Video`, `Text`, `BlurEffect`, `MotionBlurEffect`, `RgbSplitEffect`, and `MirrorEffect`.
- `src/engine/Mp4Exporter.ts` — Frame-accurate deterministic MP4 exporter (`VideoEncoder` + `AudioEncoder` + `mp4-muxer`) with `MediaRecorder` + optional FFmpeg fallback.
