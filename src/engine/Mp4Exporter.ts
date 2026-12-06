import { ArrayBufferTarget, Muxer } from 'mp4-muxer';
import type { AudioAnalysisFrame } from '../types/audio';
import type { ExportProgress, ExportSettings, TrackItem } from '../types/project';
import type { AudioProviderConfig, LayerNode } from '../types/viz';
import type { AudioEngine } from './AudioEngine';
import { BeatAnalyzer } from './BeatAnalyzer';
import { Compositor, type RenderContextOptions } from './Compositor';
import { buildApiUrl, isJsonResponse } from '../utils/api';

export interface Mp4TrackSummary {
  handler: 'vide' | 'soun' | string;
  codec: string;
  timescale: number;
  durationSec: number;
  sampleCount: number;
  sttsDurationSec: number;
}

export interface Mp4InspectionResult {
  hasFtyp: boolean;
  hasMoov: boolean;
  hasMdat: boolean;
  mdatSize: number;
  containerDurationSec: number;
  videoTrack: Mp4TrackSummary | null;
  audioTrack: Mp4TrackSummary | null;
}

export interface ExportResult {
  blob: Blob;
  extension: 'mp4' | 'webm';
  method: 'webcodecs-mp4' | 'ffmpeg-mp4' | 'mediarecorder-webm';
  width: number;
  height: number;
  fps: number;
  durationSec: number;
  audioDurationSec?: number;
  videoCodec?: string;
  audioCodec?: string;
}

const H264_PROFILES = [
  'avc1.640032',
  'avc1.64002a',
  'avc1.640028',
  'avc1.4d002a',
  'avc1.42001f',
  'avc1.42E01E',
  'avc1.4d001f',
];

interface CachedDecodedAudio {
  audioBuffer: AudioBuffer;
  monoPcm: Float32Array;
}

const decodedAudioCache = new WeakMap<File, CachedDecodedAudio>();

async function decodeFileWithCache(file: File, audioEngine?: AudioEngine, trackId?: string): Promise<CachedDecodedAudio> {
  const cached = decodedAudioCache.get(file);
  if (cached) return cached;

  let audioBuffer: AudioBuffer;
  if (audioEngine && trackId) {
    audioBuffer = await audioEngine.decodeFileToBuffer(file, trackId);
  } else {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    try {
      const ab = await file.arrayBuffer();
      audioBuffer = await ctx.decodeAudioData(ab.slice(0));
    } finally {
      void ctx.close().catch(() => {});
    }
  }

  const monoPcm = buildMonoMix(audioBuffer);
  const entry = { audioBuffer, monoPcm };
  decodedAudioCache.set(file, entry);
  return entry;
}

async function findSupportedVideoConfig(
  width: number,
  height: number,
  bitrate: number,
  framerate: number
): Promise<VideoEncoderConfig | null> {
  if (typeof VideoEncoder === 'undefined') return null;

  // Prefer hardware acceleration first for much faster H.264 encoding
  for (const accel of ['prefer-hardware', 'no-preference'] as const) {
    for (const codec of H264_PROFILES) {
      const config: VideoEncoderConfig = {
        codec,
        width,
        height,
        bitrate,
        framerate,
        hardwareAcceleration: accel,
        latencyMode: 'quality',
      };
      try {
        const support = await VideoEncoder.isConfigSupported(config);
        if (support.supported) return config;
      } catch {
        // Try next profile
      }
    }
  }
  return null;
}

async function findSupportedAudioCodec(
  sampleRate: number,
  numberOfChannels: number,
  bitrate: number
): Promise<{ codec: 'aac' | 'opus'; encoderCodec: string; targetSampleRate: number; targetBitrate: number } | null> {
  if (typeof AudioEncoder === 'undefined') return null;

  const bitrateCandidates = Array.from(
    new Set([bitrate, Math.min(bitrate, 192_000), 128_000])
  );

  // MPEG-4 AAC supports standard sample rates (up to 96kHz); probe requested bitrate then safe fallbacks
  for (const candidateBitrate of bitrateCandidates) {
    try {
      const aacSupport = await AudioEncoder.isConfigSupported({
        codec: 'mp4a.40.2',
        sampleRate,
        numberOfChannels,
        bitrate: candidateBitrate,
      });
      if (aacSupport.supported) {
        return {
          codec: 'aac',
          encoderCodec: 'mp4a.40.2',
          targetSampleRate: sampleRate,
          targetBitrate: candidateBitrate,
        };
      }
    } catch {
      // Try next bitrate or codec
    }
  }

  const opusRate = [8000, 12000, 16000, 24000, 48000].includes(sampleRate) ? sampleRate : 48000;
  for (const candidateBitrate of bitrateCandidates) {
    try {
      const opusSupport = await AudioEncoder.isConfigSupported({
        codec: 'opus',
        sampleRate: opusRate,
        numberOfChannels,
        bitrate: candidateBitrate,
      });
      if (opusSupport.supported) {
        return {
          codec: 'opus',
          encoderCodec: 'opus',
          targetSampleRate: opusRate,
          targetBitrate: candidateBitrate,
        };
      }
    } catch {
      // Unavailable
    }
  }

  return null;
}

async function resampleAudioBuffer(
  buffer: AudioBuffer,
  targetSampleRate: number,
  targetChannels: number
): Promise<AudioBuffer> {
  if (buffer.sampleRate === targetSampleRate && buffer.numberOfChannels >= targetChannels) {
    return buffer;
  }
  const OfflineCtx =
    window.OfflineAudioContext ||
    (window as unknown as { webkitOfflineAudioContext: typeof OfflineAudioContext })
      .webkitOfflineAudioContext;
  if (!OfflineCtx) {
    return buffer;
  }
  const frameCount = Math.max(1, Math.ceil(buffer.duration * targetSampleRate));
  const offline = new OfflineCtx(targetChannels, frameCount, targetSampleRate);
  const src = offline.createBufferSource();
  src.buffer = buffer;
  src.connect(offline.destination);
  src.start(0);
  return offline.startRendering();
}

function buildMonoMix(buffer: AudioBuffer): Float32Array {
  const len = buffer.length;
  const mono = new Float32Array(len);
  const chCount = buffer.numberOfChannels;
  for (let ch = 0; ch < chCount; ch++) {
    const data = buffer.getChannelData(ch);
    for (let i = 0; i < len; i++) {
      mono[i] += data[i] / chCount;
    }
  }
  return mono;
}

export interface ValidateExportOptions {
  expectedDurationSec?: number;
  expectAudio?: boolean;
  fps?: number;
}

function readU32(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset] << 24) >>> 0) |
    (bytes[offset + 1] << 16) |
    (bytes[offset + 2] << 8) |
    bytes[offset + 3]
  ) >>> 0;
}

function readU64(bytes: Uint8Array, offset: number): number {
  const hi = readU32(bytes, offset);
  const lo = readU32(bytes, offset + 4);
  return hi * 4294967296 + lo;
}

function readFourCC(bytes: Uint8Array, offset: number): string {
  return String.fromCharCode(
    bytes[offset] || 0,
    bytes[offset + 1] || 0,
    bytes[offset + 2] || 0,
    bytes[offset + 3] || 0
  );
}

function iterateBoxes(
  bytes: Uint8Array,
  start: number,
  end: number,
  cb: (type: string, boxStart: number, payloadStart: number, boxEnd: number) => void
): void {
  let offset = start;
  while (offset + 8 <= end) {
    let size = readU32(bytes, offset);
    const type = readFourCC(bytes, offset + 4);
    let headerSize = 8;
    if (size === 1) {
      if (offset + 16 > end) break;
      size = readU64(bytes, offset + 8);
      headerSize = 16;
    } else if (size === 0) {
      size = end - offset;
    }
    if (size < headerSize || offset + size > end) break;
    cb(type, offset, offset + headerSize, offset + size);
    offset += size;
  }
}

function parseMp4MoovBox(moovBytes: Uint8Array): {
  containerDurationSec: number;
  videoTrack: Mp4TrackSummary | null;
  audioTrack: Mp4TrackSummary | null;
} {
  let containerDurationSec = 0;
  let videoTrack: Mp4TrackSummary | null = null;
  let audioTrack: Mp4TrackSummary | null = null;

  iterateBoxes(moovBytes, 8, moovBytes.length, (type, boxStart, payloadStart, boxEnd) => {
    if (type === 'mvhd') {
      const version = moovBytes[payloadStart];
      if (version === 0 && boxStart + 28 <= boxEnd) {
        const timescale = readU32(moovBytes, boxStart + 20);
        const duration = readU32(moovBytes, boxStart + 24);
        if (timescale > 0) containerDurationSec = duration / timescale;
      } else if (version === 1 && boxStart + 40 <= boxEnd) {
        const timescale = readU32(moovBytes, boxStart + 28);
        const duration = readU64(moovBytes, boxStart + 32);
        if (timescale > 0) containerDurationSec = duration / timescale;
      }
      return;
    }

    if (type !== 'trak') return;

    let handler = '';
    let codec = '';
    let timescale = 0;
    let durationSec = 0;
    let sampleCount = 0;
    let sttsTicks = 0;

    iterateBoxes(moovBytes, payloadStart, boxEnd, (trakChildType, _b, mdiaPayload, mdiaEnd) => {
      if (trakChildType !== 'mdia') return;
      iterateBoxes(moovBytes, mdiaPayload, mdiaEnd, (mdiaChildType, mBoxStart, mPayload, mEnd) => {
        if (mdiaChildType === 'mdhd') {
          const version = moovBytes[mPayload];
          if (version === 0 && mBoxStart + 28 <= mEnd) {
            timescale = readU32(moovBytes, mBoxStart + 20);
            const dur = readU32(moovBytes, mBoxStart + 24);
            if (timescale > 0) durationSec = dur / timescale;
          } else if (version === 1 && mBoxStart + 40 <= mEnd) {
            timescale = readU32(moovBytes, mBoxStart + 28);
            const dur = readU64(moovBytes, mBoxStart + 32);
            if (timescale > 0) durationSec = dur / timescale;
          }
        } else if (mdiaChildType === 'hdlr' && mBoxStart + 20 <= mEnd) {
          handler = readFourCC(moovBytes, mBoxStart + 16);
        } else if (mdiaChildType === 'minf') {
          iterateBoxes(moovBytes, mPayload, mEnd, (minfChildType, _sb, stblPayload, stblEnd) => {
            if (minfChildType !== 'stbl') return;
            iterateBoxes(moovBytes, stblPayload, stblEnd, (stblChildType, sBoxStart, _sp, sEnd) => {
              if (stblChildType === 'stsd' && sBoxStart + 24 <= sEnd) {
                codec = readFourCC(moovBytes, sBoxStart + 20);
              } else if (stblChildType === 'stsz' && sBoxStart + 20 <= sEnd) {
                sampleCount = readU32(moovBytes, sBoxStart + 16);
              } else if (stblChildType === 'stts' && sBoxStart + 16 <= sEnd) {
                const entryCount = readU32(moovBytes, sBoxStart + 12);
                const maxEntries = Math.min(entryCount, Math.floor((sEnd - (sBoxStart + 16)) / 8));
                for (let idx = 0; idx < maxEntries; idx++) {
                  const pos = sBoxStart + 16 + idx * 8;
                  const count = readU32(moovBytes, pos);
                  const delta = readU32(moovBytes, pos + 4);
                  sttsTicks += count * delta;
                }
              }
            });
          });
        }
      });
    });

    const sttsDurationSec = timescale > 0 ? sttsTicks / timescale : durationSec;
    const summary: Mp4TrackSummary = {
      handler,
      codec,
      timescale,
      durationSec: durationSec || sttsDurationSec,
      sampleCount,
      sttsDurationSec,
    };
    if (handler === 'vide' && !videoTrack) videoTrack = summary;
    else if (handler === 'soun' && !audioTrack) audioTrack = summary;
  });

  return { containerDurationSec, videoTrack, audioTrack };
}

/**
 * Inspects an MP4 Blob using top-level ISO BMFF box headers without copying large mdat payloads into memory.
 */
export async function inspectMp4Container(blob: Blob): Promise<Mp4InspectionResult> {
  let hasFtyp = false;
  let hasMoov = false;
  let hasMdat = false;
  let mdatSize = 0;
  let containerDurationSec = 0;
  let videoTrack: Mp4TrackSummary | null = null;
  let audioTrack: Mp4TrackSummary | null = null;

  let offset = 0;
  while (offset + 8 <= blob.size) {
    const hdrBuf = new Uint8Array(await blob.slice(offset, Math.min(blob.size, offset + 16)).arrayBuffer());
    if (hdrBuf.length < 8) break;
    let size = readU32(hdrBuf, 0);
    const type = readFourCC(hdrBuf, 4);
    let headerSize = 8;
    if (size === 1) {
      if (hdrBuf.length < 16) break;
      size = readU64(hdrBuf, 8);
      headerSize = 16;
    } else if (size === 0) {
      size = blob.size - offset;
    }
    if (size < headerSize || offset + size > blob.size) break;

    if (type === 'ftyp') hasFtyp = true;
    else if (type === 'mdat') {
      hasMdat = true;
      mdatSize += Math.max(0, size - headerSize);
    } else if (type === 'moov') {
      hasMoov = true;
      const moovBytes = new Uint8Array(await blob.slice(offset, offset + size).arrayBuffer());
      const parsed = parseMp4MoovBox(moovBytes);
      containerDurationSec = parsed.containerDurationSec;
      videoTrack = parsed.videoTrack;
      audioTrack = parsed.audioTrack;
    }

    offset += size;
  }

  return {
    hasFtyp,
    hasMoov,
    hasMdat,
    mdatSize,
    containerDurationSec,
    videoTrack,
    audioTrack,
  };
}

/**
 * Validates that an exported video Blob is non-empty, structurally valid, and—when expectedDurationSec / expectAudio
 * are supplied—contains full-duration synchronized audio and video tracks matching expected playback length.
 */
export async function validateExportedBlob(
  blob: Blob,
  extension: 'mp4' | 'webm',
  options?: ValidateExportOptions
): Promise<Mp4InspectionResult | null> {
  if (!blob || blob.size < 128) {
    throw new Error('Export failed: generated video file is empty or too small.');
  }

  if (extension === 'webm') {
    const headBytes = new Uint8Array(await blob.slice(0, Math.min(blob.size, 64)).arrayBuffer());
    const hasEbml =
      headBytes.length >= 4 &&
      headBytes[0] === 0x1a &&
      headBytes[1] === 0x45 &&
      headBytes[2] === 0xdf &&
      headBytes[3] === 0xa3;
    if (!hasEbml) {
      throw new Error('Export validation failed: WebM header is invalid.');
    }
    return null;
  }

  const inspection = await inspectMp4Container(blob);
  if (!inspection.hasFtyp) {
    throw new Error('Export validation failed: invalid MP4 container (missing ftyp box).');
  }
  if (!inspection.hasMoov || !inspection.hasMdat || inspection.mdatSize <= 0) {
    throw new Error('Export validation failed: MP4 container is missing valid moov or mdat media data.');
  }

  if (!inspection.videoTrack || inspection.videoTrack.sampleCount <= 0) {
    throw new Error('Export validation failed: MP4 contains no encoded video frames.');
  }

  const expectedSec = options?.expectedDurationSec ?? 0;
  const frameSlack = options?.fps ? Math.max(0.75, 3 / options.fps) : 0.75;
  const durationSlack = Math.min(Math.max(0.75, expectedSec * 0.02), Math.max(1.5, frameSlack));

  if (expectedSec > 1 && inspection.videoTrack.durationSec + durationSlack < expectedSec) {
    throw new Error(
      `Export validation failed: video stream duration (${inspection.videoTrack.durationSec.toFixed(2)}s) is shorter than expected (${expectedSec.toFixed(2)}s).`
    );
  }

  if (options?.expectAudio) {
    if (!inspection.audioTrack || inspection.audioTrack.sampleCount <= 0) {
      throw new Error('Export failed: generated MP4 does not contain an audio stream.');
    }
    const audioDur = Math.max(
      inspection.audioTrack.durationSec,
      inspection.audioTrack.sttsDurationSec
    );
    const minAudioExpected = Math.max(
      0.25,
      Math.max(expectedSec, inspection.videoTrack.durationSec) - durationSlack
    );
    if (audioDur < minAudioExpected) {
      throw new Error(
        `Export failed: audio track was truncated at ${audioDur.toFixed(2)}s (expected ${Math.max(expectedSec, inspection.videoTrack.durationSec).toFixed(2)}s).`
      );
    }
  }

  return inspection;
}

/**
 * Exports a synchronized music visualization video.
 * Primary path: Deterministic offline frame-by-frame WebCodecs (H.264 + AAC/Opus) + mp4-muxer.
 * Fallback path: MediaRecorder capture -> local FFmpeg MP4 transcode (if available) or WebM.
 */
export async function exportVisualizationVideo(
  params: {
    track: TrackItem;
    audioEngine?: AudioEngine;
    audioElement?: HTMLAudioElement | null;
    fallbackAudioTracks?: MediaStreamTrack[];
    compositor: Compositor;
    layers: LayerNode[];
    audioProviders: AudioProviderConfig[];
    renderOpts: Omit<RenderContextOptions, 'width' | 'height'>;
    renderFrame?: (
      ctx: CanvasRenderingContext2D,
      width: number,
      height: number,
      frame: AudioAnalysisFrame
    ) => void;
    settings: ExportSettings;
    beatSensitivity: number;
    liveCanvas: HTMLCanvasElement;
    signal?: AbortSignal;
    onProgress: (p: ExportProgress) => void;
  }
): Promise<ExportResult> {
  const {
    track,
    audioEngine,
    audioElement,
    fallbackAudioTracks,
    compositor,
    layers,
    audioProviders,
    renderOpts,
    renderFrame,
    settings,
    beatSensitivity,
    liveCanvas,
    signal,
    onProgress,
  } = params;

  // Ensure even dimensions for H.264 YUV420p compatibility
  const width = Math.max(16, settings.width & ~1);
  const height = Math.max(16, settings.height & ~1);
  const fps = Math.max(1, Math.min(60, settings.fps));
  const videoBitrate = Math.max(1_000_000, settings.videoBitrateMbps * 1_000_000);
  const audioBitrate = Math.max(64_000, settings.audioBitrateKbps * 1_000);

  onProgress({
    phase: 'decoding',
    progress: 0.03,
    message: 'Preparing audio & analyzing beat energy…',
  });
  const { audioBuffer, monoPcm } = await decodeFileWithCache(track.file, audioEngine, track.id);

  const startSec = Math.max(0, Math.min(settings.startSec, Math.max(0, audioBuffer.duration - 0.5)));
  const endSec = Math.min(
    audioBuffer.duration,
    Math.max(startSec + 0.5, settings.endSec > 0 ? settings.endSec : audioBuffer.duration)
  );
  const clipDuration = endSec - startSec;

  onProgress({
    phase: 'initializing',
    progress: 0.07,
    message: `Initializing ${width}×${height} @ ${fps} FPS renderer…`,
  });

  const videoConfig = await findSupportedVideoConfig(width, height, videoBitrate, fps);
  const audioCodecInfo = !settings.includeAudio
    ? null
    : await findSupportedAudioCodec(
        audioBuffer.sampleRate,
        Math.min(2, audioBuffer.numberOfChannels),
        audioBitrate
      );

  const canUseWebCodecs =
    Boolean(videoConfig) &&
    typeof VideoFrame !== 'undefined' &&
    (!settings.includeAudio || Boolean(audioCodecInfo));

  if (videoConfig && canUseWebCodecs) {
    let encodingAudioBuffer = audioBuffer;
    if (
      settings.includeAudio &&
      audioCodecInfo &&
      audioCodecInfo.targetSampleRate !== audioBuffer.sampleRate
    ) {
      onProgress({
        phase: 'encoding',
        progress: 0.09,
        method: 'webcodecs-mp4',
        message: `Resampling audio (${audioBuffer.sampleRate} Hz → ${audioCodecInfo.targetSampleRate} Hz)…`,
      });
      encodingAudioBuffer = await resampleAudioBuffer(
        audioBuffer,
        audioCodecInfo.targetSampleRate,
        Math.min(2, audioBuffer.numberOfChannels)
      );
    }

    return runWebCodecsMp4Export({
      analysisBuffer: audioBuffer,
      encodingBuffer: encodingAudioBuffer,
      monoPcm,
      videoConfig,
      audioCodecInfo,
      width,
      height,
      fps,
      startSec,
      endSec,
      clipDuration,
      includeAudio: settings.includeAudio,
      compositor,
      layers,
      audioProviders,
      renderOpts,
      renderFrame,
      beatSensitivity,
      signal,
      onProgress,
    });
  }

  // Fallback: Real-time MediaRecorder + local FFmpeg MP4 transcoding
  return runFallbackExport({
    audioEngine,
    audioElement,
    fallbackAudioTracks,
    track,
    audioBuffer,
    monoPcm,
    beatSensitivity,
    renderFrame,
    liveCanvas,
    width,
    height,
    fps,
    videoBitrate,
    audioBitrate,
    startSec,
    endSec,
    clipDuration,
    includeAudio: settings.includeAudio,
    signal,
    onProgress,
  });
}

async function runWebCodecsMp4Export(opts: {
  analysisBuffer: AudioBuffer;
  encodingBuffer: AudioBuffer;
  monoPcm: Float32Array;
  videoConfig: VideoEncoderConfig;
  audioCodecInfo: {
    codec: 'aac' | 'opus';
    encoderCodec: string;
    targetSampleRate: number;
    targetBitrate: number;
  } | null;
  width: number;
  height: number;
  fps: number;
  startSec: number;
  endSec: number;
  clipDuration: number;
  includeAudio: boolean;
  compositor: Compositor;
  layers: LayerNode[];
  audioProviders: AudioProviderConfig[];
  renderOpts: Omit<RenderContextOptions, 'width' | 'height'>;
  renderFrame?: (
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    frame: AudioAnalysisFrame
  ) => void;
  beatSensitivity: number;
  signal?: AbortSignal;
  onProgress: (p: ExportProgress) => void;
}): Promise<ExportResult> {
  const {
    analysisBuffer,
    encodingBuffer,
    monoPcm,
    videoConfig,
    audioCodecInfo,
    width,
    height,
    fps,
    startSec,
    endSec,
    clipDuration,
    includeAudio,
    compositor,
    layers,
    audioProviders,
    renderOpts,
    renderFrame,
    beatSensitivity,
    signal,
    onProgress,
  } = opts;

  const channels = Math.min(2, encodingBuffer.numberOfChannels);
  const sampleRate = encodingBuffer.sampleRate;
  const analysisSampleRate = analysisBuffer.sampleRate;
  const totalFrames = Math.max(1, Math.ceil(clipDuration * fps));
  const startSample = Math.floor(startSec * sampleRate);
  const endSample = Math.min(encodingBuffer.length, Math.round(endSec * sampleRate));
  const audioChunkFrames = 2048;

  // Estimate upper bound from ENCODED packet rate (AAC <= 1024 samples/packet, Opus <= 960 samples/packet),
  // never raw input block size, so mp4-muxer fastStart reservation never truncates audio mid-track.
  const minSamplesPerEncodedPacket = Math.max(240, Math.min(480, Math.floor(sampleRate * 0.01)));
  const expectedAudioChunks =
    includeAudio && audioCodecInfo
      ? Math.max(
          Math.ceil((endSample - startSample) / minSamplesPerEncodedPacket),
          Math.ceil(clipDuration * 120)
        ) + 512
      : 0;
  // Reserve 1.5x video entries so optional H.264 B-frame ctts entries fit comfortably before mdat.
  const expectedVideoChunks = Math.ceil(totalFrames * 1.5) + 256;

  const target = new ArrayBufferTarget();
  const muxer = new Muxer({
    target,
    video: { codec: 'avc', width, height, frameRate: fps },
    audio:
      includeAudio && audioCodecInfo
        ? { codec: audioCodecInfo.codec, numberOfChannels: channels, sampleRate }
        : undefined,
    fastStart: {
      expectedVideoChunks,
      expectedAudioChunks,
    },
    firstTimestampBehavior: 'offset',
  });

  let encoderError: Error | null = null;
  let videoClosed = false;
  let audioClosed = false;
  let encodedVideoChunks = 0;
  let encodedAudioChunks = 0;
  let firstAudioTsUs: number | null = null;
  let lastAudioEndUs = 0;

  const videoEncoder = new VideoEncoder({
    output: (chunk, meta) => {
      try {
        muxer.addVideoChunk(chunk, meta);
        encodedVideoChunks++;
      } catch (err) {
        encoderError = err instanceof Error ? err : new Error(String(err));
      }
    },
    error: (e) => {
      encoderError = e instanceof Error ? e : new Error(String(e));
    },
  });
  videoEncoder.configure(videoConfig);

  let audioEncoder: AudioEncoder | null = null;
  if (includeAudio && audioCodecInfo) {
    audioEncoder = new AudioEncoder({
      output: (chunk, meta) => {
        try {
          muxer.addAudioChunk(chunk, meta);
          encodedAudioChunks++;
          if (firstAudioTsUs === null) firstAudioTsUs = chunk.timestamp;
          const chunkEnd = chunk.timestamp + (chunk.duration ?? 0);
          if (chunkEnd > lastAudioEndUs) lastAudioEndUs = chunkEnd;
        } catch (err) {
          encoderError = err instanceof Error ? err : new Error(String(err));
        }
      },
      error: (e) => {
        encoderError = e instanceof Error ? e : new Error(String(e));
      },
    });
    audioEncoder.configure({
      codec: audioCodecInfo.encoderCodec,
      sampleRate,
      numberOfChannels: channels,
      bitrate: audioCodecInfo.targetBitrate,
    });
  }

  try {
    const channelArrays =
      includeAudio && audioEncoder
        ? Array.from({ length: channels }, (_, ch) =>
            encodingBuffer.getChannelData(Math.min(ch, encodingBuffer.numberOfChannels - 1))
          )
        : [];
    let audioOffset = startSample;

    const encodeAudioUpToSample = async (targetSample: number) => {
      if (!audioEncoder || channelArrays.length === 0) return;
      const limit = Math.min(endSample, targetSample);
      while (audioOffset < limit) {
        if (signal?.aborted) throw new Error('Export canceled by user.');
        if (encoderError) throw encoderError;

        const count = Math.min(audioChunkFrames, endSample - audioOffset);
        if (count <= 0) break;

        const planar = new Float32Array(count * channels);
        for (let ch = 0; ch < channels; ch++) {
          planar.set(channelArrays[ch].subarray(audioOffset, audioOffset + count), ch * count);
        }

        const timestampUs = Math.round(((audioOffset - startSample) * 1_000_000) / sampleRate);
        const audioData = new AudioData({
          format: 'f32-planar',
          sampleRate,
          numberOfFrames: count,
          numberOfChannels: channels,
          timestamp: timestampUs,
          data: planar,
        });
        audioEncoder.encode(audioData);
        audioData.close();
        audioOffset += count;

        if (audioEncoder.encodeQueueSize > 16) {
          await new Promise((r) => setTimeout(r, 0));
        }
      }
    };

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('Could not initialize 2D export canvas.');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    const offlineAnalyzer = new BeatAnalyzer(2048);
    offlineAnalyzer.setSensitivity(beatSensitivity);

    let lastUiTick = performance.now();

    // Render & interleave video frames + audio chunks across the timeline
    for (let i = 0; i < totalFrames; i++) {
      if (signal?.aborted) throw new Error('Export canceled by user.');
      if (encoderError) throw encoderError;

      const timeSec = startSec + i / fps;
      const frameStartUs = Math.round((i * 1_000_000) / fps);
      const frameEndUs = Math.round(((i + 1) * 1_000_000) / fps);

      if (audioEncoder) {
        const targetAudioSample = startSample + Math.ceil(((i + 1) / fps) * sampleRate);
        await encodeAudioUpToSample(targetAudioSample);
      }

      const frameAnalysis = offlineAnalyzer.analyzeOfflineAtTime(
        monoPcm,
        analysisSampleRate,
        timeSec,
        analysisBuffer.duration
      );

      if (renderFrame) {
        renderFrame(ctx, width, height, frameAnalysis);
      } else {
        compositor.render(ctx, layers, audioProviders, frameAnalysis, {
          ...renderOpts,
          width,
          height,
        });
      }

      const videoFrame = new VideoFrame(canvas, {
        timestamp: frameStartUs,
        duration: Math.max(1, frameEndUs - frameStartUs),
      });
      videoEncoder.encode(videoFrame, { keyFrame: i % (fps * 2) === 0 });
      videoFrame.close();

      const now = performance.now();
      if (videoEncoder.encodeQueueSize > 10 || now - lastUiTick >= 100 || i === totalFrames - 1) {
        lastUiTick = now;
        onProgress({
          phase: 'rendering',
          progress: 0.1 + ((i + 1) / totalFrames) * 0.82,
          method: 'webcodecs-mp4',
          message: `Rendering & encoding frame ${i + 1} / ${totalFrames} (${width}×${height} @ ${fps} fps)`,
        });
        await new Promise((r) => setTimeout(r, 0));
      }
    }

    // Flush any tail audio samples beyond the last video frame boundary
    if (audioEncoder) {
      await encodeAudioUpToSample(endSample);
    }

    onProgress({
      phase: 'muxing',
      progress: 0.95,
      method: 'webcodecs-mp4',
      message: 'Validating tracks & finalizing MP4 container…',
    });

    await videoEncoder.flush();
    videoEncoder.close();
    videoClosed = true;

    if (audioEncoder) {
      await audioEncoder.flush();
      audioEncoder.close();
      audioClosed = true;
    }
    if (encoderError) throw encoderError;

    const processedAudioSec = (audioOffset - startSample) / sampleRate;
    const encodedAudioSec =
      firstAudioTsUs !== null ? Math.max(0, lastAudioEndUs - firstAudioTsUs) / 1_000_000 : 0;

    if (audioEncoder) {
      const minAcceptable = Math.max(0.25, clipDuration - Math.max(0.75, clipDuration * 0.02));
      if (encodedAudioChunks === 0 || encodedAudioSec < minAcceptable) {
        throw new Error(
          `Audio encoding ended early at ${encodedAudioSec.toFixed(2)}s (processed ${processedAudioSec.toFixed(2)}s, expected ${clipDuration.toFixed(2)}s).`
        );
      }
    }

    muxer.finalize();
    const blob = new Blob([target.buffer], { type: 'video/mp4' });
    const inspection = await validateExportedBlob(blob, 'mp4', {
      expectedDurationSec: clipDuration,
      expectAudio: Boolean(audioEncoder),
      fps,
    });

    onProgress({
      phase: 'done',
      progress: 1,
      method: 'webcodecs-mp4',
      outputSizeBytes: blob.size,
      message: `Export completed (${(blob.size / (1024 * 1024)).toFixed(2)} MB · Validated MP4 · ${clipDuration.toFixed(1)}s A/V)`,
    });

    return {
      blob,
      extension: 'mp4',
      method: 'webcodecs-mp4',
      width,
      height,
      fps,
      durationSec: inspection?.videoTrack?.durationSec || clipDuration,
      audioDurationSec: inspection?.audioTrack?.durationSec,
      videoCodec: inspection?.videoTrack?.codec || videoConfig.codec,
      audioCodec: inspection?.audioTrack?.codec || audioCodecInfo?.codec,
    };
  } finally {
    if (!videoClosed) {
      try {
        videoEncoder.close();
      } catch {
        // already closed
      }
    }
    if (audioEncoder && !audioClosed) {
      try {
        audioEncoder.close();
      } catch {
        // already closed
      }
    }
  }
}

async function runFallbackExport(opts: {
  audioEngine?: AudioEngine;
  audioElement?: HTMLAudioElement | null;
  fallbackAudioTracks?: MediaStreamTrack[];
  track: TrackItem;
  audioBuffer: AudioBuffer;
  monoPcm: Float32Array;
  beatSensitivity: number;
  renderFrame?: (
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    frame: AudioAnalysisFrame
  ) => void;
  liveCanvas: HTMLCanvasElement;
  width: number;
  height: number;
  fps: number;
  videoBitrate: number;
  audioBitrate: number;
  startSec: number;
  endSec: number;
  clipDuration: number;
  includeAudio: boolean;
  signal?: AbortSignal;
  onProgress: (p: ExportProgress) => void;
}): Promise<ExportResult> {
  const {
    audioBuffer,
    monoPcm,
    beatSensitivity,
    renderFrame,
    liveCanvas,
    width,
    height,
    fps,
    videoBitrate,
    audioBitrate,
    startSec,
    clipDuration,
    includeAudio,
    signal,
    onProgress,
  } = opts;

  const targetCanvas = renderFrame ? document.createElement('canvas') : liveCanvas;
  const prevSize = { w: liveCanvas.width, h: liveCanvas.height };
  targetCanvas.width = width;
  targetCanvas.height = height;

  if (!targetCanvas.captureStream || typeof MediaRecorder === 'undefined') {
    throw new Error('Neither WebCodecs nor MediaRecorder video export is supported in this browser.');
  }

  // Dedicated AudioContext + AudioBufferSourceNode ensures unmuted, full-duration PCM feeding into
  // MediaStreamAudioDestinationNode regardless of player mute state or HTMLAudioElement lifecycle.
  let exportAudioCtx: AudioContext | null = null;
  let bufferSource: AudioBufferSourceNode | null = null;
  let keepAliveOsc: OscillatorNode | null = null;
  const stream = targetCanvas.captureStream(fps);

  if (includeAudio) {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    exportAudioCtx = new AudioCtx({ sampleRate: audioBuffer.sampleRate });
    if (exportAudioCtx.state === 'suspended') {
      await exportAudioCtx.resume();
    }
    const dest = exportAudioCtx.createMediaStreamDestination();
    const gain = exportAudioCtx.createGain();
    gain.gain.value = 1;
    gain.connect(dest);

    bufferSource = exportAudioCtx.createBufferSource();
    bufferSource.buffer = audioBuffer;
    bufferSource.connect(gain);

    // Near-inaudible keepalive prevents Chromium MediaRecorder from pausing the audio track during silence
    const oscGain = exportAudioCtx.createGain();
    oscGain.gain.value = 0.00001;
    keepAliveOsc = exportAudioCtx.createOscillator();
    keepAliveOsc.frequency.value = 1;
    keepAliveOsc.connect(oscGain);
    oscGain.connect(dest);

    dest.stream.getAudioTracks().forEach((t) => stream.addTrack(t));
  }

  const mime =
    ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'].find((m) =>
      MediaRecorder.isTypeSupported(m)
    ) || 'video/webm';

  const recorder = new MediaRecorder(stream, {
    mimeType: mime,
    videoBitsPerSecond: videoBitrate,
    audioBitsPerSecond: audioBitrate,
  });

  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };

  const offlineAnalyzer = new BeatAnalyzer(2048);
  offlineAnalyzer.setSensitivity(beatSensitivity);
  const targetCtx = renderFrame ? targetCanvas.getContext('2d', { alpha: false }) : null;

  const webmBlob = await new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: mime }));
    recorder.onerror = () => reject(new Error('MediaRecorder failed during capture.'));

    const startWallMs = performance.now();
    const ctxStartSec = exportAudioCtx ? exportAudioCtx.currentTime : 0;
    if (bufferSource && keepAliveOsc) {
      keepAliveOsc.start(ctxStartSec);
      bufferSource.start(ctxStartSec, startSec, clipDuration);
    }
    recorder.start(500);

    const intervalMs = Math.max(16, Math.round(1000 / fps));
    const timer = window.setInterval(() => {
      if (signal?.aborted) {
        window.clearInterval(timer);
        if (recorder.state !== 'inactive') recorder.stop();
        reject(new Error('Export canceled.'));
        return;
      }
      if (exportAudioCtx && exportAudioCtx.state === 'suspended') {
        void exportAudioCtx.resume();
      }
      const elapsedSec = exportAudioCtx
        ? Math.max(0, exportAudioCtx.currentTime - ctxStartSec)
        : (performance.now() - startWallMs) / 1000;
      const nowTime = Math.min(startSec + clipDuration, startSec + elapsedSec);

      if (renderFrame && targetCtx) {
        const frame = offlineAnalyzer.analyzeOfflineAtTime(
          monoPcm,
          audioBuffer.sampleRate,
          nowTime,
          audioBuffer.duration
        );
        renderFrame(targetCtx, width, height, frame);
      }
      const pct = Math.max(0.08, Math.min(0.84, elapsedSec / Math.max(0.5, clipDuration)));
      onProgress({
        phase: 'rendering',
        progress: pct,
        method: 'mediarecorder-webm',
        message: `Capturing synchronized playback (${Math.round(pct * 100)}%)…`,
      });
      if (elapsedSec >= clipDuration) {
        window.clearInterval(timer);
        if (recorder.state !== 'inactive') recorder.stop();
      }
    }, intervalMs);
  }).finally(() => {
    if (!renderFrame) {
      liveCanvas.width = prevSize.w;
      liveCanvas.height = prevSize.h;
    }
    try {
      bufferSource?.stop();
      keepAliveOsc?.stop();
    } catch {
      // already stopped
    }
    if (exportAudioCtx) {
      void exportAudioCtx.close().catch(() => {});
    }
  });

  // Attempt local FFmpeg transcode to H.264/AAC MP4
  try {
    const health = await fetch(buildApiUrl('/api/ffmpeg-health'));
    if (health.ok && isJsonResponse(health)) {
      const data = (await health.json()) as { available?: boolean };
      if (data.available) {
        onProgress({
          phase: 'transcoding',
          progress: 0.9,
          method: 'ffmpeg-mp4',
          message: 'Transcoding to H.264/AAC MP4 via local FFmpeg…',
        });
        const resp = await fetch(
          buildApiUrl(`/api/transcode-mp4?w=${width}&h=${height}&fps=${fps}`),
          {
            method: 'POST',
            body: webmBlob,
          }
        );
        if (resp.ok) {
          const mp4Blob = new Blob([await resp.arrayBuffer()], { type: 'video/mp4' });
          const inspection = await validateExportedBlob(mp4Blob, 'mp4', {
            expectedDurationSec: clipDuration,
            expectAudio: includeAudio,
            fps,
          });
          onProgress({
            phase: 'done',
            progress: 1,
            method: 'ffmpeg-mp4',
            outputSizeBytes: mp4Blob.size,
            message: `Export completed (${(mp4Blob.size / (1024 * 1024)).toFixed(2)} MB · Validated MP4 · ${clipDuration.toFixed(1)}s A/V)`,
          });
          return {
            blob: mp4Blob,
            extension: 'mp4',
            method: 'ffmpeg-mp4',
            width,
            height,
            fps,
            durationSec: inspection?.videoTrack?.durationSec || clipDuration,
            audioDurationSec: inspection?.audioTrack?.durationSec,
            videoCodec: inspection?.videoTrack?.codec,
            audioCodec: inspection?.audioTrack?.codec,
          };
        }
      }
    }
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('Export ')) {
      throw err;
    }
    // Fall back to validated WebM cleanly if FFmpeg server is unavailable
  }

  await validateExportedBlob(webmBlob, 'webm', {
    expectedDurationSec: clipDuration,
    expectAudio: includeAudio,
    fps,
  });
  onProgress({
    phase: 'done',
    progress: 1,
    method: 'mediarecorder-webm',
    outputSizeBytes: webmBlob.size,
    message: `Export completed (${(webmBlob.size / (1024 * 1024)).toFixed(2)} MB · WebM)`,
  });
  return {
    blob: webmBlob,
    extension: 'webm',
    method: 'mediarecorder-webm',
    width,
    height,
    fps,
    durationSec: clipDuration,
  };
}
