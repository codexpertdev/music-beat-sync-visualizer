import type { LayerNode, VizPackage } from './viz';

export interface TrackItem {
  id: string;
  title: string;
  artist: string;
  format: string;
  duration: number;
  url: string;
  file: File;
  artworkUrl?: string;
}

export interface UploadedAnimationAsset {
  id: string;
  name: string;
  kind: 'viz' | 'lottie' | 'image' | 'svg' | 'video';
  previewUrl?: string;
  layerId?: string;
  vizPackage?: VizPackage;
  createdAt: number;
}

export interface StudioPresetSummary {
  id: string;
  name: string;
  kind: 'builtin-studio' | 'viz-pack' | 'user-viz';
  url?: string;
  primaryColor: string;
  secondaryColor: string;
  styleTag: string;
  buildLayers?: () => LayerNode[];
}

export interface ExportSettings {
  width: number;
  height: number;
  fps: number;
  videoBitrateMbps: number;
  audioBitrateKbps: number;
  includeAudio: boolean;
  startSec: number;
  endSec: number;
  fileName: string;
  presetId?: string;
  aspectRatio?: string;
  backgroundId?: string;
}

export interface ExportProgress {
  phase:
    | 'idle'
    | 'decoding'
    | 'initializing'
    | 'rendering'
    | 'encoding'
    | 'muxing'
    | 'transcoding'
    | 'done'
    | 'error';
  progress: number; // 0..1
  message: string;
  method?: 'webcodecs-mp4' | 'ffmpeg-mp4' | 'mediarecorder-webm';
  outputSizeBytes?: number;
}
