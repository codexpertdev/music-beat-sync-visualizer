import type { AudioAnalysisFrame, EqBand } from '../types/audio';
import { BeatAnalyzer, createIdleAnalysisFrame } from './BeatAnalyzer';

export const DEFAULT_EQ_BANDS: EqBand[] = [
  { freq: 60, label: '60 Hz', gain: 0 },
  { freq: 250, label: '250 Hz', gain: 0 },
  { freq: 1000, label: '1 kHz', gain: 0 },
  { freq: 4000, label: '4 kHz', gain: 0 },
  { freq: 12000, label: '12 kHz', gain: 0 },
];

/**
 * Manages HTMLAudioElement playback, Web Audio graph (AnalyserNode + 5-band EQ + GainNode),
 * real-time FFT/beat extraction, and full-track PCM decoding for deterministic MP4 export.
 */
export class AudioEngine {
  public readonly audio: HTMLAudioElement;
  public readonly analyzer: BeatAnalyzer;

  private ctx: AudioContext | null = null;
  private source: MediaElementAudioSourceNode | null = null;
  private analyser: AnalyserNode | null = null;
  private filters: BiquadFilterNode[] = [];
  private gainNode: GainNode | null = null;
  private streamDest: MediaStreamAudioDestinationNode | null = null;

  private freqBytes: Uint8Array<ArrayBuffer> = new Uint8Array(1024);
  private timeFloat: Float32Array<ArrayBuffer> = new Float32Array(2048);
  private volume = 0.85;
  private muted = false;
  private eqGains: number[] = [0, 0, 0, 0, 0];

  private decodedBuffer: AudioBuffer | null = null;
  private decodedFileId: string | null = null;

  constructor() {
    this.audio = new Audio();
    this.audio.preload = 'auto';
    this.audio.crossOrigin = 'anonymous';
    this.analyzer = new BeatAnalyzer(2048);
  }

  public ensureGraph(): void {
    if (this.ctx) return;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    this.ctx = new AudioCtx();
    this.source = this.ctx.createMediaElementSource(this.audio);
    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 2048;
    this.analyser.smoothingTimeConstant = 0.78;
    this.analyser.minDecibels = -95;
    this.analyser.maxDecibels = -25;

    this.filters = DEFAULT_EQ_BANDS.map((band, idx) => {
      const f = this.ctx!.createBiquadFilter();
      f.type = idx === 0 ? 'lowshelf' : idx === DEFAULT_EQ_BANDS.length - 1 ? 'highshelf' : 'peaking';
      f.frequency.value = band.freq;
      f.Q.value = 1.0;
      f.gain.value = this.eqGains[idx] || 0;
      return f;
    });

    this.gainNode = this.ctx.createGain();
    this.gainNode.gain.value = this.muted ? 0 : this.volume;
    this.streamDest = this.ctx.createMediaStreamDestination();

    this.source.connect(this.analyser);
    let node: AudioNode = this.analyser;
    for (const filter of this.filters) {
      node.connect(filter);
      node = filter;
    }
    node.connect(this.gainNode);
    this.gainNode.connect(this.ctx.destination);
    this.gainNode.connect(this.streamDest);

    this.freqBytes = new Uint8Array(this.analyser.frequencyBinCount);
    this.timeFloat = new Float32Array(this.analyser.fftSize);
  }

  public async loadTrack(url: string, trackId: string): Promise<void> {
    this.audio.pause();
    this.audio.src = url;
    this.audio.load();
    this.analyzer.reset();
    if (this.decodedFileId !== trackId) {
      this.decodedBuffer = null;
      this.decodedFileId = null;
    }
  }

  public async play(): Promise<void> {
    this.ensureGraph();
    if (this.ctx && this.ctx.state === 'suspended') {
      await this.ctx.resume();
    }
    await this.audio.play();
  }

  public pause(): void {
    this.audio.pause();
  }

  public stop(): void {
    this.audio.pause();
    this.audio.currentTime = 0;
    this.analyzer.reset();
  }

  public seek(timeSec: number): void {
    if (!Number.isFinite(this.audio.duration)) return;
    this.audio.currentTime = Math.max(0, Math.min(this.audio.duration, timeSec));
  }

  public setVolume(v: number): void {
    this.volume = Math.max(0, Math.min(1, v));
    if (this.gainNode && this.ctx) {
      this.gainNode.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.015);
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    this.setVolume(this.volume);
  }

  public setEqBand(index: number, gainDb: number): void {
    this.eqGains[index] = Math.max(-12, Math.min(12, gainDb));
    if (this.filters[index]) {
      this.filters[index].gain.value = this.eqGains[index];
    }
  }

  public getMediaStreamAudioTracks(): MediaStreamTrack[] {
    this.ensureGraph();
    return this.streamDest ? this.streamDest.stream.getAudioTracks() : [];
  }

  public getRealtimeFrame(nowMs: number): AudioAnalysisFrame {
    if (!this.analyser || !this.ctx || !this.audio.src || this.audio.paused) {
      // If paused with loaded track at a position, still show idle breathing
      return createIdleAnalysisFrame(nowMs / 1000);
    }
    this.analyser.getByteFrequencyData(this.freqBytes);
    this.analyser.getFloatTimeDomainData(this.timeFloat);
    return this.analyzer.analyzeRealtime(
      this.freqBytes,
      this.timeFloat,
      this.ctx.sampleRate,
      this.audio.currentTime,
      this.audio.duration || 0
    );
  }

  /**
   * Decodes an audio File into a PCM AudioBuffer (cached by trackId) for deterministic offline export.
   */
  public async decodeFileToBuffer(file: File, trackId: string): Promise<AudioBuffer> {
    if (this.decodedBuffer && this.decodedFileId === trackId) {
      return this.decodedBuffer;
    }
    this.ensureGraph();
    const arrayBuffer = await file.arrayBuffer();
    const decoded = await this.ctx!.decodeAudioData(arrayBuffer.slice(0));
    this.decodedBuffer = decoded;
    this.decodedFileId = trackId;
    return decoded;
  }
}
