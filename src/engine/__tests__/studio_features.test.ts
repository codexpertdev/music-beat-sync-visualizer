import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { zipSync } from 'fflate';
import { ArrayBufferTarget, Muxer } from 'mp4-muxer';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_APPEARANCE,
  clampByte,
  cssColorToHex,
  hexToRgb,
  hslToRgb,
  loadAppearanceSettings,
  normalizeHex,
  rgbToHex,
  rgbToHsl,
  saveAppearanceSettings,
} from '../../types/appearance';
import { EXPORT_PLATFORM_PRESETS, triggerBlobDownload } from '../../components/ExportModal';
import { inspectMp4Container, validateExportedBlob } from '../Mp4Exporter';
import { buildApiUrl, isJsonResponse } from '../../utils/api';
import {
  computeImagePlacement,
  drawBackgroundImageHighQuality,
  getIntrinsicDimensions,
} from '../../utils/imagePlacement';
import {
  validateDirectMediaUrl,
  validateInstagramUrl,
  validateYouTubeUrl,
} from '../../utils/mediaDownloader';
import { buildThemeFromAppearance } from '../../visualizers/templates';
import { parseVizArchive } from '../VizParser';

describe('Phase 2: RGB / HEX / HSL Appearance System', () => {
  it('validates and converts RGB <-> HEX <-> HSL accurately', () => {
    expect(clampByte(-12)).toBe(0);
    expect(clampByte(310)).toBe(255);
    expect(rgbToHex({ r: 255, g: 100, b: 50 })).toBe('#ff6432');
    expect(hexToRgb('#FF6432')).toEqual({ r: 255, g: 100, b: 50 });
    expect(normalizeHex('f63')).toBe('#ff6633');
    expect(normalizeHex('invalid')).toBeNull();
    expect(cssColorToHex('rgb(255, 100, 50)')).toBe('#ff6432');

    const hsl = rgbToHsl({ r: 255, g: 100, b: 50 });
    const roundtrip = hslToRgb(hsl);
    expect(Math.abs(roundtrip.r - 255)).toBeLessThanOrEqual(3);
    expect(Math.abs(roundtrip.g - 100)).toBeLessThanOrEqual(3);
    expect(Math.abs(roundtrip.b - 50)).toBeLessThanOrEqual(3);
  });

  it('builds live renderer theme and handles persistence gracefully', () => {
    const custom = {
      ...DEFAULT_APPEARANCE,
      primary: '#ff6432',
      secondary: '#00d5ff',
      spectrum: '#ff6432',
      waveform: '#31d6c5',
      particle: '#fde047',
      glow: '#ff6432',
      background: '#050811',
      gradientStart: '#ff6432',
      gradientEnd: '#00d5ff',
      useGradient: true,
    };
    const theme = buildThemeFromAppearance(custom);
    expect(theme.primary).toBe('#ff6432');
    expect(theme.secondary).toBe('#00d5ff');
    expect(theme.waveformColor).toBe('#31d6c5');
    expect(theme.particleColor).toBe('#fde047');
    expect(theme.bgBottom).toBe('#050811');

    // Persistence round-trip with mocked localStorage
    const store = new Map<string, string>();
    (globalThis as unknown as { localStorage: Storage }).localStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
      removeItem: (k: string) => store.delete(k),
      clear: () => store.clear(),
      key: () => null,
      length: 0,
    };
    saveAppearanceSettings(custom);
    expect(loadAppearanceSettings().primary).toBe('#ff6432');
  });
});

describe('Phase 3: VIZ Import Ordering, Diagnostics & Error Handling', () => {
  it('orders background-only compositions before foreground visualizers in 262.viz.zip', async () => {
    const viz262Path = '/Users/jaypaldhoriya/Downloads/MUSIC VISUALIZER STUDIO/viz file 262.viz.zip';
    const buf = fs.readFileSync(viz262Path);
    const pkg = await parseVizArchive(
      buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength),
      'viz file 262.viz.zip'
    );

    expect(pkg.compositionsCount).toBe(6);
    expect(Object.keys(pkg.assets)).toContain('24856');
    expect(Object.keys(pkg.assets)).toContain('2099');
    // Comp 1 (background 24856 + vignettes) must precede Comp 0 (index 0) and Comp 4 (Bars/Particles)
    const firstLayer = pkg.layers[0];
    expect(firstLayer.sourceComposition).toBe(1);
    expect(pkg.diagnostics?.resolvedAssetsCount).toBeGreaterThanOrEqual(2);
  });

  it('rejects empty, corrupted, and XML configs while reporting missing assets & unsupported types', async () => {
    await expect(parseVizArchive(new ArrayBuffer(0), 'empty.viz')).rejects.toThrow(/empty/i);
    await expect(
      parseVizArchive(new Uint8Array([1, 2, 3, 4]).buffer, 'broken.viz')
    ).rejects.toThrow(/corrupted|invalid/i);

    const xmlBytes = new TextEncoder().encode('<avee><scene/></avee>');
    await expect(parseVizArchive(xmlBytes.buffer, 'legacy.viz')).rejects.toThrow(/XML/i);

    const syntheticScene = {
      ver: '10',
      compositions: [
        {
          _name: 'Main',
          elements: [
            { objType: 'UnknownCustomShader', _name: 'AlienShader' },
            { objType: 'Image', _name: 'MissingBg', customImage: { v: 'local:missing_photo.png' } },
          ],
        },
      ],
    };
    const zipped = zipSync({
      'scene.json': new TextEncoder().encode(JSON.stringify(syntheticScene)),
    });
    const pkg = await parseVizArchive(
      zipped.buffer.slice(zipped.byteOffset, zipped.byteOffset + zipped.byteLength),
      'warnings.viz'
    );
    expect(pkg.diagnostics?.unsupportedComponents).toContain('UnknownCustomShader');
    expect(pkg.diagnostics?.missingAssets).toContain('missing_photo.png');
    expect(pkg.diagnostics?.warnings.length).toBeGreaterThanOrEqual(2);
  });

  it('parses all 30 bundled viz-pack templates cleanly', async () => {
    const packDir = fileURLToPath(new URL('../../../public/presets/viz-pack', import.meta.url));
    const files = fs.readdirSync(packDir).filter((f) => f.endsWith('.viz')).sort();
    expect(files).toHaveLength(30);

    for (const f of files) {
      const buf = fs.readFileSync(path.join(packDir, f));
      const pkg = await parseVizArchive(
        buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength),
        f
      );
      expect(pkg.layers.length).toBeGreaterThan(0);
      expect(pkg.audioProviders.length).toBeGreaterThan(0);
    }
  });
});

describe('Phase 4: Export Platform & Aspect Ratio Presets', () => {
  it('provides all 8 required export presets including 16:9, 9:16, 1:1, 4:5, and Custom', () => {
    expect(EXPORT_PLATFORM_PRESETS.map((p) => p.label)).toEqual([
      'YouTube Landscape',
      'YouTube Shorts',
      'Instagram Reels',
      'Instagram Post',
      'Instagram Landscape',
      'Square Video',
      'Portrait Video',
      'Custom',
    ]);
    const portrait = EXPORT_PLATFORM_PRESETS.find((p) => p.id === 'portrait-video');
    expect(portrait?.aspectRatio).toBe('4:5');
    expect(portrait?.width).toBe(1080);
    expect(portrait?.height).toBe(1350);
  });
});

describe('Phases 5-6: Compliant YouTube, Instagram & Direct URL Validators', () => {
  it('validates YouTube watch, youtu.be, and Shorts URLs and rejects invalid ones', () => {
    expect(validateYouTubeUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ').valid).toBe(true);
    expect(validateYouTubeUrl('https://youtu.be/dQw4w9WgXcQ').mediaId).toBe('dQw4w9WgXcQ');
    expect(validateYouTubeUrl('https://www.youtube.com/shorts/abc12345').valid).toBe(true);
    expect(validateYouTubeUrl('https://vimeo.com/12345').valid).toBe(false);
    expect(validateYouTubeUrl('not-a-url').valid).toBe(false);
  });

  it('validates Instagram Reel/Post URLs and rejects invalid ones', () => {
    expect(validateInstagramUrl('https://www.instagram.com/reel/CxYz12345/').valid).toBe(true);
    expect(validateInstagramUrl('https://instagram.com/reels/CxYz12345/').mediaId).toBe('CxYz12345');
    expect(validateInstagramUrl('https://www.instagram.com/explore/').valid).toBe(false);
    expect(validateInstagramUrl('https://tiktok.com/@user/video/123').valid).toBe(false);
  });

  it('validates direct HTTP/HTTPS media URLs', () => {
    expect(validateDirectMediaUrl('https://cdn.example.com/track.mp3').valid).toBe(true);
    expect(validateDirectMediaUrl('ftp://cdn.example.com/track.mp3').valid).toBe(false);
    expect(validateDirectMediaUrl('').valid).toBe(false);
  });
});

describe('Studio Scrolling & MP4 Export Validation', () => {
  it('configures independent vertical scroll containers on studio columns in src/index.css', () => {
    const cssPath = path.resolve(
      path.dirname(fileURLToPath(import.meta.url)),
      '../../index.css'
    );
    const css = fs.readFileSync(cssPath, 'utf8');
    expect(css).toContain('.shell.studio-active');
    expect(css).toContain('overscroll-behavior: contain');
    expect(css).toMatch(/\.sidebar\s*\{[^}]*overflow-y:\s*auto/);
    expect(css).toMatch(/\.shell\.studio-active\s+#visualizerView\s+\.editor-main\s*\{[^}]*overflow-y:\s*auto/);
    expect(css).toMatch(/\.shell\.studio-active\s+#visualizerView\s+\.inspector\s*\{[^}]*overflow-y:\s*auto/);
  });

  it('rejects empty, truncated, or malformed MP4/WebM containers in validateExportedBlob', async () => {
    await expect(
      validateExportedBlob(new Blob([], { type: 'video/mp4' }), 'mp4')
    ).rejects.toThrow();

    await expect(
      validateExportedBlob(new Blob([new Uint8Array(64)], { type: 'video/mp4' }), 'mp4')
    ).rejects.toThrow();

    const invalidMp4 = new Uint8Array(256);
    invalidMp4.set(new TextEncoder().encode('not-an-mp4'), 0);
    await expect(
      validateExportedBlob(new Blob([invalidMp4], { type: 'video/mp4' }), 'mp4')
    ).rejects.toThrow();

    const invalidWebm = new Uint8Array(256);
    await expect(
      validateExportedBlob(new Blob([invalidWebm], { type: 'video/webm' }), 'webm')
    ).rejects.toThrow();
  });

  it('builds and validates full-duration MP4 containers across 15s, 30s, 60s, 120s, and 180s', async () => {
    const buildMuxedMp4 = (opts: {
      videoDurationSec: number;
      audioDurationSec: number;
      fps?: number;
      sampleRate?: number;
      samplesPerAudioPacket?: number;
      audioCodec?: 'aac' | 'opus';
    }) => {
      const fps = opts.fps ?? 30;
      const sampleRate = opts.sampleRate ?? 48000;
      const samplesPerPacket = opts.samplesPerAudioPacket ?? 1024;
      const audioCodec = opts.audioCodec ?? 'aac';
      const totalFrames = Math.ceil(opts.videoDurationSec * fps);
      const maxAudioSamples = Math.ceil(opts.audioDurationSec * sampleRate);
      const minSamplesPerPacket = Math.max(240, Math.min(480, Math.floor(sampleRate * 0.01)));
      const expectedAudioChunks =
        Math.max(
          Math.ceil((opts.videoDurationSec * sampleRate) / minSamplesPerPacket),
          Math.ceil(opts.videoDurationSec * 120)
        ) + 512;
      const expectedVideoChunks = Math.ceil(totalFrames * 1.5) + 256;

      const target = new ArrayBufferTarget();
      const muxer = new Muxer({
        target,
        video: { codec: 'avc', width: 1280, height: 720, frameRate: fps },
        audio: { codec: audioCodec, numberOfChannels: 2, sampleRate },
        fastStart: { expectedVideoChunks, expectedAudioChunks },
        firstTimestampBehavior: 'offset',
      });

      const dummyVideo = new Uint8Array([0, 0, 0, 2, 0x65, 0x88]);
      const dummyAudio = new Uint8Array(16).fill(0x21);
      let audioOffset = 0;

      for (let i = 0; i < totalFrames; i++) {
        const frameStartUs = Math.round((i * 1_000_000) / fps);
        const frameEndUs = Math.round(((i + 1) * 1_000_000) / fps);
        const videoMeta =
          i === 0
            ? {
                decoderConfig: {
                  codec: 'avc1.640028',
                  description: new Uint8Array([1, 0x64, 0, 0x28, 0xff, 0xe1, 0, 1, 0x67, 1, 0, 1, 0x68]),
                },
              }
            : undefined;
        muxer.addVideoChunkRaw(
          dummyVideo,
          i % (fps * 2) === 0 ? 'key' : 'delta',
          frameStartUs,
          Math.max(1, frameEndUs - frameStartUs),
          videoMeta
        );

        const targetSamples = Math.min(
          maxAudioSamples,
          Math.ceil(((i + 1) / fps) * sampleRate)
        );
        while (audioOffset < targetSamples) {
          const tsUs = Math.round((audioOffset * 1_000_000) / sampleRate);
          const durUs = Math.round((samplesPerPacket * 1_000_000) / sampleRate);
          muxer.addAudioChunkRaw(dummyAudio, 'key', tsUs, durUs);
          audioOffset += samplesPerPacket;
        }
      }

      muxer.finalize();
      return new Blob([target.buffer], { type: 'video/mp4' });
    };

    for (const durSec of [15, 30, 60, 120, 180]) {
      const mp4Blob = buildMuxedMp4({
        videoDurationSec: durSec,
        audioDurationSec: durSec,
        fps: durSec === 180 ? 60 : 30,
        sampleRate: durSec === 30 ? 44100 : 48000,
        samplesPerAudioPacket: durSec === 60 ? 960 : 1024,
        audioCodec: durSec === 60 ? 'opus' : 'aac',
      });
      const inspection = await validateExportedBlob(mp4Blob, 'mp4', {
        expectedDurationSec: durSec,
        expectAudio: true,
        fps: durSec === 180 ? 60 : 30,
      });
      expect(inspection?.hasFtyp).toBe(true);
      expect(inspection?.hasMoov).toBe(true);
      expect(inspection?.hasMdat).toBe(true);
      expect(inspection?.videoTrack?.durationSec).toBeGreaterThanOrEqual(durSec - 0.5);
      expect(inspection?.audioTrack?.durationSec).toBeGreaterThanOrEqual(durSec - 0.5);
    }

    // Verify 8-second truncated audio on a 3-minute (180s) video fails validation loudly
    const truncatedAudioMp4 = buildMuxedMp4({
      videoDurationSec: 180,
      audioDurationSec: 8,
      fps: 30,
      sampleRate: 48000,
    });
    const truncatedInfo = await inspectMp4Container(truncatedAudioMp4);
    expect(truncatedInfo.videoTrack?.durationSec).toBeGreaterThan(175);
    expect(truncatedInfo.audioTrack?.durationSec).toBeLessThan(9);
    await expect(
      validateExportedBlob(truncatedAudioMp4, 'mp4', {
        expectedDurationSec: 180,
        expectAudio: true,
        fps: 30,
      })
    ).rejects.toThrow(/truncated/i);

    const validWebm = new Uint8Array(256);
    validWebm.set([0x1a, 0x45, 0xdf, 0xa3], 0);
    await expect(
      validateExportedBlob(new Blob([validWebm], { type: 'video/webm' }), 'webm')
    ).resolves.toBeNull();
  });

  it('rejects empty blobs when triggering download', () => {
    expect(() =>
      triggerBlobDownload(new Blob([], { type: 'video/mp4' }), 'empty.mp4')
    ).toThrow();
  });

  it('includes Apache .htaccess SPA/MIME configuration and production API helpers', () => {
    const htaccessPath = path.resolve(
      path.dirname(fileURLToPath(import.meta.url)),
      '../../../public/.htaccess'
    );
    const htaccess = fs.readFileSync(htaccessPath, 'utf8');
    expect(htaccess).toContain('RewriteEngine On');
    expect(htaccess).toContain('AddType application/zip .viz');
    expect(htaccess).toContain('RewriteRule ^ index.html [L]');

    expect(buildApiUrl('/api/ffmpeg-health')).toBe('/api/ffmpeg-health');
    expect(buildApiUrl('api/media-info')).toBe('/api/media-info');
    expect(isJsonResponse(new Response('{}', { headers: { 'content-type': 'application/json' } }))).toBe(true);
    expect(isJsonResponse(new Response('<!doctype html>', { headers: { 'content-type': 'text/html' } }))).toBe(false);
  });
});

describe('Image Resolution Preservation (1376 x 768 Source)', () => {
  it('reads authoritative intrinsic naturalWidth/naturalHeight instead of display attributes', () => {
    const fakeImg = {
      complete: true,
      width: 640,
      height: 360,
      naturalWidth: 1376,
      naturalHeight: 768,
    } as unknown as HTMLImageElement;

    expect(getIntrinsicDimensions(fakeImg)).toEqual({ width: 1376, height: 768 });
  });

  it('preserves 1376x768 aspect ratio across 1920x1080, 1280x720, 1080x1920, and 1080x1080 exports', () => {
    const srcRatio = 1376 / 768;

    const fullHdCover = computeImagePlacement(1376, 768, 1920, 1080, 'cover');
    expect(fullHdCover.dw / fullHdCover.dh).toBeCloseTo(srcRatio, 5);
    expect(fullHdCover.dh).toBe(1080);
    expect(fullHdCover.dw).toBeGreaterThanOrEqual(1920);

    const hdContain = computeImagePlacement(1376, 768, 1280, 720, 'contain');
    expect(hdContain.dw / hdContain.dh).toBeCloseTo(srcRatio, 5);
    expect(hdContain.dw).toBe(1280);
    expect(hdContain.dh).toBeLessThanOrEqual(720);

    const reelContain = computeImagePlacement(1376, 768, 1080, 1920, 'contain');
    expect(reelContain.dw / reelContain.dh).toBeCloseTo(srcRatio, 5);
    expect(reelContain.dw).toBe(1080);
    expect(reelContain.dh).toBeCloseTo(1080 / srcRatio, 3);

    const squareCover = computeImagePlacement(1376, 768, 1080, 1080, 'cover');
    expect(squareCover.dw / squareCover.dh).toBeCloseTo(srcRatio, 5);
    expect(squareCover.dh).toBe(1080);
    expect(squareCover.dw).toBeGreaterThan(1080);
  });

  it('draws background from full 1376x768 intrinsic rect with high smoothing quality', () => {
    const drawCalls: Array<unknown[]> = [];
    const fillAlphas: number[] = [];
    const ctx = {
      imageSmoothingEnabled: false,
      imageSmoothingQuality: 'low' as ImageSmoothingQuality,
      globalAlpha: 1,
      fillStyle: '',
      save() {},
      restore() {},
      fillRect() {
        fillAlphas.push(this.globalAlpha);
      },
      createRadialGradient() {
        return { addColorStop() {} };
      },
      drawImage(...args: unknown[]) {
        drawCalls.push(args);
      },
    } as unknown as CanvasRenderingContext2D;

    const fakeImg = {
      complete: true,
      width: 1376,
      height: 768,
      naturalWidth: 1376,
      naturalHeight: 768,
    } as unknown as HTMLImageElement;

    drawBackgroundImageHighQuality(ctx, fakeImg, 1920, 1080, 'cover');

    expect(ctx.imageSmoothingEnabled).toBe(true);
    expect(ctx.imageSmoothingQuality).toBe('high');
    expect(drawCalls.length).toBe(1);
    expect(drawCalls[0].slice(1, 5)).toEqual([0, 0, 1376, 768]);
    // Confirm no 0.56 opaque center wash-out fill was painted
    expect(fillAlphas).not.toContain(0.56);
  });
});
