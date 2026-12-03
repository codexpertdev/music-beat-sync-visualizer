import { ArrayBufferTarget, Muxer } from 'mp4-muxer';
import type { ExportProgress, ExportSettings, TrackItem } from '../types/project';
import type { AudioProviderConfig, LayerNode } from '../types/viz';
import type { AudioEngine } from './AudioEngine';
import { BeatAnalyzer } from './BeatAnalyzer';
import { Compositor, type RenderContextOptions } from './Compositor';

export interface ExportResult {
  blob: Blob;
  extension: 'mp4' | 'webm';
  method: 'webcodecs-mp4' | 'ffmpeg-mp4' | 'mediarecorder-webm';
}

const H264_PROFILES = ['avc1.640028', 'avc1.4d002a', 'avc1.42001f'];

async function findSupportedVideoCodec(
  width: number,
  height: number,
  bitrate: number,
  framerate: number
): Promise<string | null> {
  if (typeof VideoEncoder === 'undefined') return null;
  for (const codec of H264_PROFILES) {
    try {
      const support = await VideoEncoder.isConfigSupported({
        codec,
        width,
        height,
        bitrate,
        framerate,
      });
      if (support.supported) return codec;
    } catch {
      // Try next profile
    }
  }
  return null;
}

async function isAacSupported(sampleRate: number, numberOfChannels: number, bitrate: number): Promise<boolean> {
  if (typeof AudioEncoder === 'undefined') return false;
  try {
    const support = await AudioEncoder.isConfigSupported({
      codec: 'mp4a.40.2',
      sampleRate,
      numberOfChannels,
      bitrate,
    });
    return !!support.supported;
  } catch {
    return false;
  }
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

/**
 * Exports a synchronized music visualization video.
 * Primary path: Deterministic offline frame-by-frame WebCodecs (H.264 + AAC) + mp4-muxer.
 * Fallback path: MediaRecorder capture -> local FFmpeg MP4 transcode (if available) or WebM.
 */
export async function exportVisualizationVideo(
  params: {
    track: TrackItem;
    audioEngine: AudioEngine;
    compositor: Compositor;
    layers: LayerNode[];
    audioProviders: AudioProviderConfig[];
    renderOpts: Omit<RenderContextOptions, 'width' | 'height'>;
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
    compositor,
    layers,
    audioProviders,
    renderOpts,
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

  onProgress({ phase: 'decoding', progress: 0.04, message: 'Decoding audio for frame-accurate beat analysis…' });
  const audioBuffer = await audioEngine.decodeFileToBuffer(track.file, track.id);

  const startSec = Math.max(0, Math.min(settings.startSec, Math.max(0, audioBuffer.duration - 0.5)));
  const endSec = Math.min(audioBuffer.duration, Math.max(startSec + 0.5, settings.endSec || audioBuffer.duration));
  const clipDuration = endSec - startSec;

  const h264Codec = await findSupportedVideoCodec(width, height, videoBitrate, fps);
  const aacOk = !settings.includeAudio
    ? true
    : await isAacSupported(audioBuffer.sampleRate, Math.min(2, audioBuffer.numberOfChannels), audioBitrate);

  if (h264Codec && aacOk && typeof VideoFrame !== 'undefined') {
    return runWebCodecsMp4Export({
      audioBuffer,
      h264Codec,
      width,
      height,
      fps,
      videoBitrate,
      audioBitrate,
      startSec,
      endSec,
      clipDuration,
      includeAudio: settings.includeAudio,
      compositor,
      layers,
      audioProviders,
      renderOpts,
      beatSensitivity,
      signal,
      onProgress,
    });
  }

  // Fallback: Real-time MediaRecorder + optional local FFmpeg MP4 transcoding
  return runFallbackExport({
    audioEngine,
    liveCanvas,
    width,
    height,
    fps,
    videoBitrate,
    audioBitrate,
    startSec,
    endSec,
    includeAudio: settings.includeAudio,
    signal,
    onProgress,
  });
}

async function runWebCodecsMp4Export(opts: {
  audioBuffer: AudioBuffer;
  h264Codec: string;
  width: number;
  height: number;
  fps: number;
  videoBitrate: number;
  audioBitrate: number;
  startSec: number;
  endSec: number;
  clipDuration: number;
  includeAudio: boolean;
  compositor: Compositor;
  layers: LayerNode[];
  audioProviders: AudioProviderConfig[];
  renderOpts: Omit<RenderContextOptions, 'width' | 'height'>;
  beatSensitivity: number;
  signal?: AbortSignal;
  onProgress: (p: ExportProgress) => void;
}): Promise<ExportResult> {
  const {
    audioBuffer,
    h264Codec,
    width,
    height,
    fps,
    videoBitrate,
    audioBitrate,
    startSec,
    endSec,
    clipDuration,
    includeAudio,
    compositor,
    layers,
    audioProviders,
    renderOpts,
    beatSensitivity,
    signal,
    onProgress,
  } = opts;

  const channels = Math.min(2, audioBuffer.numberOfChannels);
  const sampleRate = audioBuffer.sampleRate;
  const target = new ArrayBufferTarget();
  const muxer = new Muxer({
    target,
    video: { codec: 'avc', width, height, frameRate: fps },
    audio: includeAudio ? { codec: 'aac', numberOfChannels: channels, sampleRate } : undefined,
    fastStart: 'in-memory',
  });

  let encoderError: Error | null = null;

  const videoEncoder = new VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
    error: (e) => {
      encoderError = e instanceof Error ? e : new Error(String(e));
    },
  });
  videoEncoder.configure({
    codec: h264Codec,
    width,
    height,
    bitrate: videoBitrate,
    framerate: fps,
  });

  let audioEncoder: AudioEncoder | null = null;
  if (includeAudio) {
    audioEncoder = new AudioEncoder({
      output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
      error: (e) => {
        encoderError = e instanceof Error ? e : new Error(String(e));
      },
    });
    audioEncoder.configure({
      codec: 'mp4a.40.2',
      sampleRate,
      numberOfChannels: channels,
      bitrate: audioBitrate,
    });
  }

  // Encode audio chunks first
  if (includeAudio && audioEncoder) {
    onProgress({
      phase: 'rendering',
      progress: 0.1,
      method: 'webcodecs-mp4',
      message: 'Encoding AAC audio track…',
    });
    const startSample = Math.floor(startSec * sampleRate);
    const endSample = Math.min(audioBuffer.length, Math.floor(endSec * sampleRate));
    const chunkFrames = 1024;
    const channelArrays = Array.from({ length: channels }, (_, ch) =>
      audioBuffer.getChannelData(Math.min(ch, audioBuffer.numberOfChannels - 1))
    );

    for (let offset = startSample; offset < endSample; offset += chunkFrames) {
      if (signal?.aborted) throw new Error('Export canceled by user.');
      if (encoderError) throw encoderError;

      const count = Math.min(chunkFrames, endSample - offset);
      const planar = new Float32Array(count * channels);
      for (let ch = 0; ch < channels; ch++) {
        planar.set(channelArrays[ch].subarray(offset, offset + count), ch * count);
      }

      const timestampUs = Math.round(((offset - startSample) / sampleRate) * 1_000_000);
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

      if (audioEncoder.encodeQueueSize > 16) {
        await new Promise((r) => setTimeout(r, 4));
      }
    }
  }

  // Render & encode video frames deterministically
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not initialize 2D export canvas.');

  const monoPcm = buildMonoMix(audioBuffer);
  const offlineAnalyzer = new BeatAnalyzer(2048);
  offlineAnalyzer.setSensitivity(beatSensitivity);

  const totalFrames = Math.max(1, Math.ceil(clipDuration * fps));
  const frameDurationUs = Math.round(1_000_000 / fps);

  for (let i = 0; i < totalFrames; i++) {
    if (signal?.aborted) {
      videoEncoder.close();
      audioEncoder?.close();
      throw new Error('Export canceled by user.');
    }
    if (encoderError) throw encoderError;

    const timeSec = startSec + i / fps;
    const frameAnalysis = offlineAnalyzer.analyzeOfflineAtTime(
      monoPcm,
      sampleRate,
      timeSec,
      audioBuffer.duration
    );

    compositor.render(ctx, layers, audioProviders, frameAnalysis, {
      ...renderOpts,
      width,
      height,
    });

    const videoFrame = new VideoFrame(canvas, {
      timestamp: i * frameDurationUs,
      duration: frameDurationUs,
    });
    videoEncoder.encode(videoFrame, { keyFrame: i % (fps * 2) === 0 });
    videoFrame.close();

    if (videoEncoder.encodeQueueSize > 6 || i % 4 === 0) {
      onProgress({
        phase: 'rendering',
        progress: 0.14 + (i / totalFrames) * 0.8,
        method: 'webcodecs-mp4',
        message: `Rendering MP4 frame ${i + 1} / ${totalFrames} (${width}×${height} @ ${fps} fps)`,
      });
      await new Promise((r) => setTimeout(r, 0));
    }
  }

  onProgress({
    phase: 'muxing',
    progress: 0.96,
    method: 'webcodecs-mp4',
    message: 'Finalizing MP4 container…',
  });

  await videoEncoder.flush();
  videoEncoder.close();
  if (audioEncoder) {
    await audioEncoder.flush();
    audioEncoder.close();
  }
  if (encoderError) throw encoderError;

  muxer.finalize();
  const blob = new Blob([target.buffer], { type: 'video/mp4' });
  onProgress({
    phase: 'done',
    progress: 1,
    method: 'webcodecs-mp4',
    outputSizeBytes: blob.size,
    message: `MP4 export complete (${(blob.size / (1024 * 1024)).toFixed(2)} MB)`,
  });

  return { blob, extension: 'mp4', method: 'webcodecs-mp4' };
}

async function runFallbackExport(opts: {
  audioEngine: AudioEngine;
  liveCanvas: HTMLCanvasElement;
  width: number;
  height: number;
  fps: number;
  videoBitrate: number;
  audioBitrate: number;
  startSec: number;
  endSec: number;
  includeAudio: boolean;
  signal?: AbortSignal;
  onProgress: (p: ExportProgress) => void;
}): Promise<ExportResult> {
  const {
    audioEngine,
    liveCanvas,
    width,
    height,
    fps,
    videoBitrate,
    audioBitrate,
    startSec,
    endSec,
    includeAudio,
    signal,
    onProgress,
  } = opts;

  if (!liveCanvas.captureStream || typeof MediaRecorder === 'undefined') {
    throw new Error('Neither WebCodecs nor MediaRecorder video export is supported in this browser.');
  }

  const prevSize = { w: liveCanvas.width, h: liveCanvas.height };
  liveCanvas.width = width;
  liveCanvas.height = height;

  const stream = liveCanvas.captureStream(fps);
  if (includeAudio) {
    audioEngine.getMediaStreamAudioTracks().forEach((t) => stream.addTrack(t));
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

  const webmBlob = await new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: mime }));
    recorder.onerror = () => reject(new Error('MediaRecorder failed during capture.'));

    audioEngine.seek(startSec);
    recorder.start(400);
    audioEngine.play().catch(reject);

    const timer = window.setInterval(() => {
      if (signal?.aborted) {
        window.clearInterval(timer);
        if (recorder.state !== 'inactive') recorder.stop();
        audioEngine.pause();
        reject(new Error('Export canceled.'));
        return;
      }
      const now = audioEngine.audio.currentTime;
      const pct = Math.max(0.05, Math.min(0.85, (now - startSec) / Math.max(0.5, endSec - startSec)));
      onProgress({
        phase: 'rendering',
        progress: pct,
        method: 'mediarecorder-webm',
        message: `Capturing real-time playback (${Math.round(pct * 100)}%)…`,
      });
      if (now >= endSec || audioEngine.audio.ended) {
        window.clearInterval(timer);
        if (recorder.state !== 'inactive') recorder.stop();
        audioEngine.pause();
      }
    }, 150);
  }).finally(() => {
    liveCanvas.width = prevSize.w;
    liveCanvas.height = prevSize.h;
  });

  // Attempt local FFmpeg transcode to MP4 if dev middleware is available
  try {
    const health = await fetch('/api/ffmpeg-health');
    if (health.ok) {
      const data = (await health.json()) as { available?: boolean };
      if (data.available) {
        onProgress({
          phase: 'transcoding',
          progress: 0.9,
          method: 'ffmpeg-mp4',
          message: 'Transcoding capture to H.264 MP4 via local FFmpeg…',
        });
        const resp = await fetch(`/api/transcode-mp4?w=${width}&h=${height}&fps=${fps}`, {
          method: 'POST',
          body: webmBlob,
        });
        if (resp.ok) {
          const mp4Blob = await resp.blob();
          onProgress({
            phase: 'done',
            progress: 1,
            method: 'ffmpeg-mp4',
            outputSizeBytes: mp4Blob.size,
            message: `MP4 export complete (${(mp4Blob.size / (1024 * 1024)).toFixed(2)} MB)`,
          });
          return { blob: mp4Blob, extension: 'mp4', method: 'ffmpeg-mp4' };
        }
      }
    }
  } catch {
    // Fall back to WebM cleanly
  }

  onProgress({
    phase: 'done',
    progress: 1,
    method: 'mediarecorder-webm',
    outputSizeBytes: webmBlob.size,
    message: `WebM export complete (${(webmBlob.size / (1024 * 1024)).toFixed(2)} MB)`,
  });
  return { blob: webmBlob, extension: 'webm', method: 'mediarecorder-webm' };
}
