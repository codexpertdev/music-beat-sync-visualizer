import type { AudioAnalysisFrame, AudioBandEnergies, BeatState } from '../types/audio';
import type { AudioProviderConfig } from '../types/viz';

/**
 * Pure-TypeScript Radix-2 Cooley-Tukey FFT + Spectral Flux Beat & BPM Analyzer.
 * Supports both real-time Web Audio AnalyserNode frames and deterministic offline
 * PCM frame analysis for frame-accurate MP4 video export.
 */
export class BeatAnalyzer {
  private readonly fftSize: number;
  private readonly hannWindow: Float32Array;
  private prevBins: Float32Array;
  private fluxHistory: number[] = [];
  private onsetTimes: number[] = [];
  private lastBeatTime = -1;
  private lastFrameTime = 0;
  private beatIntensity = 0;
  private bassBeat = 0;
  private beatPhase = 0;
  private beatCount = 0;
  private estimatedBpm = 120;
  private sensitivity = 1.45; // Lower = more sensitive
  private smoothBins: Float32Array;

  constructor(fftSize = 2048) {
    this.fftSize = fftSize;
    this.hannWindow = new Float32Array(fftSize);
    for (let i = 0; i < fftSize; i++) {
      this.hannWindow[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (fftSize - 1)));
    }
    this.prevBins = new Float32Array(fftSize / 2);
    this.smoothBins = new Float32Array(fftSize / 2);
  }

  public reset(): void {
    this.prevBins.fill(0);
    this.smoothBins.fill(0);
    this.fluxHistory = [];
    this.onsetTimes = [];
    this.lastBeatTime = -1;
    this.lastFrameTime = 0;
    this.beatIntensity = 0;
    this.bassBeat = 0;
    this.beatPhase = 0;
    this.beatCount = 0;
    this.estimatedBpm = 120;
  }

  public setSensitivity(multiplier: number): void {
    // User sensitivity 0.5..2.0 maps inversely to std-dev threshold 2.1..0.9
    const clamped = Math.max(0.4, Math.min(2.5, multiplier));
    this.sensitivity = Math.max(0.75, 2.2 - clamped * 0.55);
  }

  /**
   * Real-time analysis from Web Audio AnalyserNode byte spectrum + float waveform.
   */
  public analyzeRealtime(
    freqBytes: Uint8Array,
    waveform: Float32Array,
    sampleRate: number,
    timeSec: number,
    durationSec: number
  ): AudioAnalysisFrame {
    const binCount = freqBytes.length;
    const bins = new Float32Array(binCount);
    for (let i = 0; i < binCount; i++) {
      bins[i] = freqBytes[i] / 255;
    }
    return this.computeFrame(bins, waveform, sampleRate, timeSec, durationSec);
  }

  /**
   * Deterministic offline analysis from mono/mixed PCM buffer at exact timestamp.
   */
  public analyzeOfflineAtTime(
    pcm: Float32Array,
    sampleRate: number,
    timeSec: number,
    durationSec: number
  ): AudioAnalysisFrame {
    const n = this.fftSize;
    const centerSample = Math.floor(timeSec * sampleRate);
    const startSample = Math.max(0, centerSample - Math.floor(n / 2));

    const real = new Float32Array(n);
    const imag = new Float32Array(n);
    const waveform = new Float32Array(n);

    for (let i = 0; i < n; i++) {
      const idx = startSample + i;
      const sample = idx >= 0 && idx < pcm.length ? pcm[idx] : 0;
      waveform[i] = sample;
      real[i] = sample * this.hannWindow[i];
    }

    fftRadix2(real, imag);

    const binCount = n / 2;
    const rawBins = new Float32Array(binCount);
    // Match Web Audio AnalyserNode dB scaling (-100 dB to -30 dB)
    const minDb = -95;
    const maxDb = -25;
    const invRange = 1 / (maxDb - minDb);
    const normFactor = 2 / n;

    for (let i = 0; i < binCount; i++) {
      const mag = Math.hypot(real[i], imag[i]) * normFactor;
      const db = mag > 1e-9 ? 20 * Math.log10(mag) : minDb;
      const norm = Math.max(0, Math.min(1, (db - minDb) * invRange));
      // Temporal smoothing matching AnalyserNode smoothingTimeConstant ~ 0.78
      this.smoothBins[i] = this.smoothBins[i] * 0.76 + norm * 0.24;
      rawBins[i] = this.smoothBins[i];
    }

    return this.computeFrame(rawBins, waveform, sampleRate, timeSec, durationSec);
  }

  private computeFrame(
    bins: Float32Array,
    waveform: Float32Array,
    sampleRate: number,
    timeSec: number,
    durationSec: number
  ): AudioAnalysisFrame {
    const dt = Math.max(1 / 240, Math.min(0.1, timeSec - this.lastFrameTime || 1 / 60));
    this.lastFrameTime = timeSec;

    const bands = computeBandEnergies(bins, waveform, sampleRate, bins.length * 2);
    const beat = this.updateBeatState(bins, bands, sampleRate, timeSec, dt);

    return {
      timeSec,
      durationSec,
      sampleRate,
      fftSize: bins.length * 2,
      bins,
      waveform,
      bands,
      beat,
    };
  }

  private updateBeatState(
    bins: Float32Array,
    bands: AudioBandEnergies,
    sampleRate: number,
    timeSec: number,
    dt: number
  ): BeatState {
    const hzPerBin = sampleRate / (bins.length * 2);
    let weightedFlux = 0;
    let weightSum = 0;

    const maxBin = Math.min(bins.length, Math.ceil(6000 / hzPerBin));
    for (let i = 1; i < maxBin; i++) {
      const freq = i * hzPerBin;
      const diff = bins[i] - (this.prevBins[i] ?? 0);
      if (diff > 0) {
        const w = freq < 160 ? 2.4 : freq < 400 ? 1.5 : 0.75;
        weightedFlux += diff * w;
        weightSum += w;
      } else {
        const w = freq < 160 ? 2.4 : freq < 400 ? 1.5 : 0.75;
        weightSum += w;
      }
      this.prevBins[i] = bins[i];
    }

    const flux = weightSum > 0 ? (weightedFlux / weightSum) * 12 : 0;
    this.fluxHistory.push(flux);
    if (this.fluxHistory.length > 44) this.fluxHistory.shift();

    let mean = 0;
    for (let i = 0; i < this.fluxHistory.length; i++) mean += this.fluxHistory[i];
    mean /= this.fluxHistory.length || 1;

    let variance = 0;
    for (let i = 0; i < this.fluxHistory.length; i++) {
      const d = this.fluxHistory[i] - mean;
      variance += d * d;
    }
    const std = Math.sqrt(variance / (this.fluxHistory.length || 1));

    const threshold = mean + this.sensitivity * std + 0.045;
    const cooldownElapsed = this.lastBeatTime < 0 || timeSec - this.lastBeatTime >= 0.18;
    const hasEnergy = bands.bass > 0.14 || bands.rms > 0.04;

    let isBeat = false;
    if (flux > threshold && cooldownElapsed && hasEnergy && this.fluxHistory.length >= 8) {
      isBeat = true;
      this.lastBeatTime = timeSec;
      this.beatCount++;
      const strength = Math.min(1, 0.65 + (flux - threshold) * 1.4 + bands.bass * 0.35);
      this.beatIntensity = Math.max(this.beatIntensity, strength);
      this.bassBeat = Math.max(this.bassBeat, Math.min(1, bands.bass * 1.25));

      this.onsetTimes.push(timeSec);
      if (this.onsetTimes.length > 18) this.onsetTimes.shift();
      this.updateBpmEstimate();
      this.beatPhase = 0;
    } else {
      this.beatIntensity *= Math.exp(-dt * 8.5);
      this.bassBeat *= Math.exp(-dt * 10.5);
      this.beatPhase = (this.beatPhase + (this.estimatedBpm / 60) * dt) % 1;
    }

    return {
      isBeat,
      beatIntensity: Math.min(1, Math.max(0, this.beatIntensity)),
      bassBeat: Math.min(1, Math.max(bands.bass * 0.45, this.bassBeat)),
      flux,
      bpm: Math.round(this.estimatedBpm),
      beatPhase: this.beatPhase,
      beatCount: this.beatCount,
    };
  }

  private updateBpmEstimate(): void {
    if (this.onsetTimes.length < 4) return;
    const intervals: number[] = [];
    for (let i = 1; i < this.onsetTimes.length; i++) {
      let dt = this.onsetTimes[i] - this.onsetTimes[i - 1];
      if (dt < 0.2 || dt > 2.2) continue;
      let bpm = 60 / dt;
      while (bpm < 72) bpm *= 2;
      while (bpm > 172) bpm /= 2;
      intervals.push(bpm);
    }
    if (intervals.length < 3) return;
    intervals.sort((a, b) => a - b);
    const medianBpm = intervals[Math.floor(intervals.length / 2)];
    this.estimatedBpm = this.estimatedBpm * 0.72 + medianBpm * 0.28;
  }
}

export function computeBandEnergies(
  bins: Float32Array,
  waveform: Float32Array,
  sampleRate: number,
  fftSize: number
): AudioBandEnergies {
  const hzPerBin = sampleRate / fftSize;
  const bandAvg = (loHz: number, hiHz: number): number => {
    const start = Math.max(0, Math.floor(loHz / hzPerBin));
    const end = Math.min(bins.length - 1, Math.ceil(hiHz / hzPerBin));
    if (end <= start) return bins[start] || 0;
    let sum = 0;
    let peak = 0;
    for (let i = start; i <= end; i++) {
      const v = bins[i];
      sum += v;
      if (v > peak) peak = v;
    }
    const avg = sum / (end - start + 1);
    return Math.min(1, avg * 0.65 + peak * 0.35);
  };

  let sumSq = 0;
  let peakAmp = 0;
  for (let i = 0; i < waveform.length; i++) {
    const s = Math.abs(waveform[i]);
    sumSq += s * s;
    if (s > peakAmp) peakAmp = s;
  }
  const rms = Math.min(1, Math.sqrt(sumSq / (waveform.length || 1)) * 2.2);

  const subBass = bandAvg(20, 60);
  const bass = bandAvg(60, 250);
  const lowMid = bandAvg(250, 500);
  const mid = bandAvg(500, 2000);
  const highMid = bandAvg(2000, 6000);
  const treble = bandAvg(6000, 16000);
  const overall = (subBass + bass + lowMid + mid + highMid + treble) / 6;

  return {
    subBass,
    bass,
    lowMid,
    mid,
    highMid,
    treble,
    overall,
    rms,
    peak: Math.min(1, peakAmp),
  };
}

/**
 * Samples an AudioAnalysisFrame according to an Avee AudioProvider configuration
 * (lowerHz, higherHz, hzLinearFactor, mirrorSamples, repeatSamples, outputMultiplier).
 */
export function sampleAudioProvider(
  frame: AudioAnalysisFrame,
  provider?: AudioProviderConfig
): Float32Array {
  const count = Math.max(8, Math.min(512, provider?.sampleOutCount ?? 72));
  const out = new Float32Array(count);

  if (provider?.sampleProvider === 'Waveform') {
    const wave = frame.waveform;
    for (let i = 0; i < count; i++) {
      const idx = Math.floor((i / count) * wave.length);
      out[i] = Math.min(1, Math.abs(wave[idx] || 0) * 1.4);
    }
    return out;
  }

  const lowerHz = Math.max(20, provider?.lowerHz ?? 40);
  const higherHz = Math.max(lowerHz + 50, Math.min(frame.sampleRate / 2, provider?.higherHz ?? 14000));
  const linearFactor = provider?.hzLinearFactor ?? 0.35;
  const hzPerBin = frame.sampleRate / frame.fftSize;
  const repeat = Math.max(1, provider?.repeatSamples ?? 1);
  const effectiveCount = Math.max(4, Math.floor(count / repeat));
  const mult = Math.max(0.25, (provider?.outputMultiplier ?? 0.35) * 2.8);

  for (let i = 0; i < effectiveCount; i++) {
    let t = effectiveCount > 1 ? i / (effectiveCount - 1) : 0;
    if (provider?.mirrorSamples) {
      t = t <= 0.5 ? t * 2 : (1 - t) * 2;
    }
    const linHz = lowerHz + (higherHz - lowerHz) * t;
    const logHz = lowerHz * Math.pow(higherHz / lowerHz, t);
    const targetHz = linHz * linearFactor + logHz * (1 - linearFactor);
    const binFloat = targetHz / hzPerBin;
    const b0 = Math.max(0, Math.min(frame.bins.length - 1, Math.floor(binFloat)));
    const b1 = Math.max(0, Math.min(frame.bins.length - 1, b0 + 1));
    const frac = binFloat - b0;
    const v = (frame.bins[b0] * (1 - frac) + frame.bins[b1] * frac) * mult;
    out[i] = Math.min(1.2, Math.max(0, v));
  }

  if (repeat > 1) {
    for (let i = effectiveCount; i < count; i++) {
      out[i] = out[i % effectiveCount];
    }
  }

  return out;
}

/**
 * In-place iterative Radix-2 Cooley-Tukey FFT. Length must be a power of 2.
 */
function fftRadix2(real: Float32Array, imag: Float32Array): void {
  const n = real.length;
  let j = 0;
  for (let i = 0; i < n; i++) {
    if (i < j) {
      [real[i], real[j]] = [real[j], real[i]];
      [imag[i], imag[j]] = [imag[j], imag[i]];
    }
    let m = n >> 1;
    while (m >= 1 && j >= m) {
      j -= m;
      m >>= 1;
    }
    j += m;
  }

  for (let size = 2; size <= n; size <<= 1) {
    const half = size >> 1;
    const angleStep = (-2 * Math.PI) / size;
    const wRealStep = Math.cos(angleStep);
    const wImagStep = Math.sin(angleStep);

    for (let i = 0; i < n; i += size) {
      let wReal = 1;
      let wImag = 0;
      for (let k = 0; k < half; k++) {
        const evenIdx = i + k;
        const oddIdx = evenIdx + half;
        const tReal = wReal * real[oddIdx] - wImag * imag[oddIdx];
        const tImag = wReal * imag[oddIdx] + wImag * real[oddIdx];

        real[oddIdx] = real[evenIdx] - tReal;
        imag[oddIdx] = imag[evenIdx] - tImag;
        real[evenIdx] += tReal;
        imag[evenIdx] += tImag;

        const nextWReal = wReal * wRealStep - wImag * wImagStep;
        wImag = wReal * wImagStep + wImag * wRealStep;
        wReal = nextWReal;
      }
    }
  }
}

/**
 * Synthesizes an idle/demo frame when no audio is playing so presets remain alive to preview.
 */
export function createIdleAnalysisFrame(timeSec: number): AudioAnalysisFrame {
  const bins = new Float32Array(1024);
  const waveform = new Float32Array(2048);
  const pulse = Math.pow(Math.max(0, Math.sin(timeSec * Math.PI * 2)), 4);

  for (let i = 0; i < bins.length; i++) {
    const lowRoll = Math.exp(-i / 140);
    bins[i] = Math.min(
      1,
      Math.max(0.02, lowRoll * (0.28 + 0.32 * pulse) + 0.08 * Math.sin(i * 0.08 - timeSec * 4))
    );
  }
  for (let i = 0; i < waveform.length; i++) {
    waveform[i] =
      Math.sin(i * 0.04 + timeSec * 6) * (0.14 + 0.12 * pulse) +
      Math.sin(i * 0.11 - timeSec * 3) * 0.05;
  }

  return {
    timeSec,
    durationSec: 0,
    sampleRate: 44100,
    fftSize: 2048,
    bins,
    waveform,
    bands: {
      subBass: 0.25 + 0.35 * pulse,
      bass: 0.3 + 0.42 * pulse,
      lowMid: 0.22 + 0.2 * pulse,
      mid: 0.18 + 0.12 * Math.sin(timeSec * 3) * 0.5,
      highMid: 0.12,
      treble: 0.09,
      overall: 0.2 + 0.18 * pulse,
      rms: 0.18 + 0.22 * pulse,
      peak: 0.32 + 0.3 * pulse,
    },
    beat: {
      isBeat: false,
      beatIntensity: pulse * 0.55,
      bassBeat: pulse * 0.65,
      flux: pulse * 0.4,
      bpm: 120,
      beatPhase: (timeSec * 2) % 1,
      beatCount: Math.floor(timeSec * 2),
    },
  };
}
