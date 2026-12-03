import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { BeatAnalyzer, sampleAudioProvider } from '../BeatAnalyzer';
import { evaluateLayerModulation } from '../BeatModulator';
import { aveeColorToCss, parseVizArchive, sniffImageMime } from '../VizParser';
import type { LayerNode } from '../../types/viz';

describe('BeatAnalyzer FFT & Beat Detection', () => {
  it('detects beats and estimates BPM on a synthetic 120 BPM kick + bass signal', () => {
    const sampleRate = 44100;
    const durationSec = 5.0;
    const pcm = new Float32Array(sampleRate * durationSec);

    // Synthesize 120 BPM kick drums (every 0.5s) at 75 Hz with fast exponential decay + light 2kHz hi-hat
    for (let beatIdx = 0; beatIdx < 10; beatIdx++) {
      const startSample = Math.floor(beatIdx * 0.5 * sampleRate);
      for (let i = 0; i < Math.floor(0.22 * sampleRate) && startSample + i < pcm.length; i++) {
        const t = i / sampleRate;
        const env = Math.exp(-t * 18);
        pcm[startSample + i] += Math.sin(2 * Math.PI * 75 * t) * env * 0.85;
      }
    }

    const analyzer = new BeatAnalyzer(2048);
    let beatsDetected = 0;
    let maxBass = 0;
    let lastBpm = 0;

    for (let f = 0; f < 150; f++) {
      const timeSec = f / 30;
      const frame = analyzer.analyzeOfflineAtTime(pcm, sampleRate, timeSec, durationSec);
      if (frame.beat.isBeat) beatsDetected++;
      if (frame.bands.bass > maxBass) maxBass = frame.bands.bass;
      lastBpm = frame.beat.bpm;
    }

    expect(beatsDetected).toBeGreaterThanOrEqual(5);
    expect(maxBass).toBeGreaterThan(0.45);
    expect(lastBpm).toBeGreaterThanOrEqual(105);
    expect(lastBpm).toBeLessThanOrEqual(135);
  });

  it('samples AudioProvider frequency range and mirror mode accurately', () => {
    const analyzer = new BeatAnalyzer(2048);
    const pcm = new Float32Array(44100);
    for (let i = 0; i < pcm.length; i++) {
      pcm[i] = Math.sin((2 * Math.PI * 120 * i) / 44100) * 0.6;
    }
    const frame = analyzer.analyzeOfflineAtTime(pcm, 44100, 0.5, 1.0);
    const out = sampleAudioProvider(frame, {
      sampleProvider: 'Spectrum2',
      sampleOutCount: 32,
      lowerHz: 40,
      higherHz: 4000,
      hzLinearFactor: 0.5,
      mirrorSamples: true,
      repeatSamples: 1,
      smooth: 0.8,
      outputMultiplier: 0.5,
      beatSmooth: 0.2,
      beatRangeBarFirst: 0,
      beatRangeBarLast: 0.3,
    });

    expect(out.length).toBe(32);
    expect(out[1]).toBeGreaterThan(0.1);
    // Mirrored symmetry check
    expect(Math.abs(out[0] - out[31])).toBeLessThan(0.15);
  });
});

describe('VizParser & Avee Color / MIME Handling', () => {
  it('sniffs PNG and JPEG magic bytes for extensionless assets', () => {
    expect(sniffImageMime(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a]))).toBe('image/png');
    expect(sniffImageMime(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]))).toBe('image/jpeg');
    expect(sniffImageMime(new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]))).toBe(
      'image/webp'
    );
  });

  it('converts signed 32-bit crgba ints and chsla4f strings to CSS colors', () => {
    expect(aveeColorToCss(-1)).toBe('#ffffff');
    expect(aveeColorToCss(-16711936)).toBe('#00ff00');
    expect(aveeColorToCss('0.5 1.0 0.5 1.0')).toBe('hsla(180, 100%, 50%, 1.000)');
  });

  it('parses bundled 01_Aurora_Wave.viz cleanly', async () => {
    const presetPath = fileURLToPath(
      new URL('../../../public/presets/viz-pack/01_Aurora_Wave.viz', import.meta.url)
    );
    const buf = fs.readFileSync(presetPath);
    const pkg = await parseVizArchive(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), '01_Aurora_Wave.viz');

    expect(pkg.compositionsCount).toBe(2);
    expect(pkg.audioProviders.length).toBeGreaterThanOrEqual(4);
    const hasBars = pkg.layers.some(
      (l) => l.type === 'Bars' || l.children?.some((c) => c.type === 'Bars')
    );
    expect(hasBars).toBe(true);
  });

  it('parses complex real-world viz file 264.viz and viz file 262.viz.zip with extensionless images', async () => {
    const viz264Path = '/Users/jaypaldhoriya/Downloads/MUSIC VISUALIZER STUDIO/viz file 264.viz';
    const buf = fs.readFileSync(viz264Path);
    const pkg = await parseVizArchive(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), 'viz file 264.viz');

    expect(pkg.compositionsCount).toBe(16);
    expect(Object.keys(pkg.assets).length).toBeGreaterThanOrEqual(15);
    expect(pkg.assets['7']?.mime).toBe('image/jpeg');
    expect(pkg.assets['48928']?.mime).toBe('image/png');
  });
});

describe('BeatModulator', () => {
  it('applies scale, shake, rotation, and glow bindings deterministically', () => {
    const layer: LayerNode = {
      id: 'test-layer',
      type: 'Image',
      name: 'Test Graphic',
      visible: true,
      blendMode: 'Alpha',
      positionX: 0.5,
      positionY: 0.5,
      scaleX: 0.5,
      scaleY: 0.5,
      rotation: 10,
      opacity: 1,
      glow: 10,
      bindings: [
        { id: 'b1', source: 'bass', target: 'scale', amount: 0.4 },
        { id: 'b2', source: 'beatIntensity', target: 'glow', amount: 0.5 },
        { id: 'b3', source: 'mid', target: 'rotation', amount: 20 },
      ],
    };

    const frame = {
      timeSec: 1.25,
      durationSec: 10,
      sampleRate: 44100,
      fftSize: 2048,
      bins: new Float32Array(1024),
      waveform: new Float32Array(2048),
      bands: {
        subBass: 0.5,
        bass: 0.8,
        lowMid: 0.4,
        mid: 0.5,
        highMid: 0.2,
        treble: 0.1,
        overall: 0.4,
        rms: 0.5,
        peak: 0.8,
      },
      beat: {
        isBeat: true,
        beatIntensity: 1.0,
        bassBeat: 0.9,
        flux: 0.8,
        bpm: 120,
        beatPhase: 0,
        beatCount: 3,
      },
    };

    const mod = evaluateLayerModulation(layer, frame, 1.0);
    expect(mod.scaleX).toBeCloseTo(0.5 * (1 + 0.8 * 0.4), 4);
    expect(mod.rotationDeg).toBeCloseTo(10 + 0.5 * 20, 4);
    expect(mod.glowBonus).toBeCloseTo(22.5, 4);
  });
});
