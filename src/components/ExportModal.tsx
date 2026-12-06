import React, { useEffect, useState } from 'react';
import { Download, Film, Play, X } from 'lucide-react';
import type { ExportProgress, ExportSettings } from '../types/project';
import { DEFAULT_BACKGROUNDS } from '../visualizers/backgrounds';

export interface ExportPlatformPreset {
  id: string;
  label: string;
  aspectRatio: string;
  width: number;
  height: number;
  resolutions: Array<{ label: string; width: number; height: number }>;
}

export const EXPORT_PLATFORM_PRESETS: ReadonlyArray<ExportPlatformPreset> = [
  {
    id: 'youtube-landscape',
    label: 'YouTube Landscape',
    aspectRatio: '16:9',
    width: 1920,
    height: 1080,
    resolutions: [
      { label: '1920 × 1080 (Full HD)', width: 1920, height: 1080 },
      { label: '1280 × 720 (HD)', width: 1280, height: 720 },
      { label: '2560 × 1440 (2K QHD)', width: 2560, height: 1440 },
    ],
  },
  {
    id: 'youtube-shorts',
    label: 'YouTube Shorts',
    aspectRatio: '9:16',
    width: 1080,
    height: 1920,
    resolutions: [
      { label: '1080 × 1920 (Full HD Vertical)', width: 1080, height: 1920 },
      { label: '720 × 1280 (HD Vertical)', width: 720, height: 1280 },
    ],
  },
  {
    id: 'instagram-reels',
    label: 'Instagram Reels',
    aspectRatio: '9:16',
    width: 1080,
    height: 1920,
    resolutions: [
      { label: '1080 × 1920 (Reels Standard)', width: 1080, height: 1920 },
      { label: '720 × 1280 (Fast Upload)', width: 720, height: 1280 },
    ],
  },
  {
    id: 'instagram-post',
    label: 'Instagram Post',
    aspectRatio: '1:1',
    width: 1080,
    height: 1080,
    resolutions: [
      { label: '1080 × 1080 (Square HD)', width: 1080, height: 1080 },
      { label: '720 × 720 (Compact)', width: 720, height: 720 },
    ],
  },
  {
    id: 'instagram-landscape',
    label: 'Instagram Landscape',
    aspectRatio: '16:9',
    width: 1920,
    height: 1080,
    resolutions: [
      { label: '1920 × 1080 (Full HD)', width: 1920, height: 1080 },
      { label: '1280 × 720 (HD)', width: 1280, height: 720 },
    ],
  },
  {
    id: 'square-video',
    label: 'Square Video',
    aspectRatio: '1:1',
    width: 1080,
    height: 1080,
    resolutions: [
      { label: '1080 × 1080 (Square HD)', width: 1080, height: 1080 },
      { label: '1440 × 1440 (Square 2K)', width: 1440, height: 1440 },
    ],
  },
  {
    id: 'portrait-video',
    label: 'Portrait Video',
    aspectRatio: '4:5',
    width: 1080,
    height: 1350,
    resolutions: [
      { label: '1080 × 1350 (4:5 Feed Portrait)', width: 1080, height: 1350 },
      { label: '864 × 1080 (4:5 Compact)', width: 864, height: 1080 },
    ],
  },
  {
    id: 'custom',
    label: 'Custom',
    aspectRatio: 'Custom',
    width: 1920,
    height: 1080,
    resolutions: [],
  },
];

export interface ExportPreviewMedia {
  blob: Blob;
  url: string;
  fileName: string;
  extension: 'mp4' | 'webm';
  method: string;
  sizeBytes: number;
  width: number;
  height: number;
  fps: number;
  durationSec?: number;
  audioDurationSec?: number;
  videoCodec?: string;
  audioCodec?: string;
}

export function triggerBlobDownload(blob: Blob, fileName: string): void {
  if (!blob || blob.size === 0) {
    throw new Error('Generated video file is empty or unavailable.');
  }
  const downloadUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.style.display = 'none';
  link.href = downloadUrl;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  // Defer revocation so the browser download stream has plenty of time to complete
  window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 60_000);
}

interface ExportModalProps {
  isOpen: boolean;
  defaultTitle: string;
  durationSec: number;
  defaultBackgroundId: string;
  progress: ExportProgress;
  previewMedia: ExportPreviewMedia | null;
  onClose: () => void;
  onStartExport: (settings: ExportSettings) => void;
  onCancelExport: () => void;
}

export const ExportModal: React.FC<ExportModalProps> = ({
  isOpen,
  defaultTitle,
  durationSec,
  defaultBackgroundId,
  progress,
  previewMedia,
  onClose,
  onStartExport,
  onCancelExport,
}) => {
  const [presetId, setPresetId] = useState<string>('youtube-landscape');
  const [width, setWidth] = useState<number>(1920);
  const [height, setHeight] = useState<number>(1080);
  const [fps, setFps] = useState<number>(30);
  const [qualityPreset, setQualityPreset] = useState<'balanced' | 'high' | 'ultra' | 'custom'>('high');
  const [videoBitrateMbps, setVideoBitrateMbps] = useState<number>(12);
  const [audioBitrateKbps, setAudioBitrateKbps] = useState<number>(256);
  const [includeAudio, setIncludeAudio] = useState<boolean>(true);
  const [backgroundId, setBackgroundId] = useState<string>('keep');
  const [fullDuration, setFullDuration] = useState<boolean>(true);
  const [startSec, setStartSec] = useState<number>(0);
  const [endSec, setEndSec] = useState<number>(() => Math.max(1, Math.round(durationSec || 30)));
  const [fileName, setFileName] = useState<string>(defaultTitle || 'musico-visualizer');
  const [downloadError, setDownloadError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setFileName(defaultTitle || 'musico-visualizer');
      setDownloadError(null);
      const maxDur = Math.max(1, Math.round(durationSec || 30));
      setStartSec(0);
      setEndSec(maxDur);
    }
  }, [isOpen, defaultTitle, durationSec]);

  if (!isOpen) return null;

  const busy = [
    'decoding',
    'initializing',
    'rendering',
    'encoding',
    'muxing',
    'transcoding',
  ].includes(progress.phase);
  const activePreset =
    EXPORT_PLATFORM_PRESETS.find((p) => p.id === presetId) || EXPORT_PLATFORM_PRESETS[0];

  const handleDownloadPreview = () => {
    if (!previewMedia) return;
    setDownloadError(null);
    try {
      const targetName =
        (fileName.trim() || previewMedia.fileName.replace(/\.[^.]+$/, '')) +
        `.${previewMedia.extension}`;
      triggerBlobDownload(previewMedia.blob, targetName);
    } catch (err) {
      setDownloadError(
        err instanceof Error
          ? err.message
          : 'Something went wrong while downloading the file. Please try again.'
      );
    }
  };

  const handleSelectPreset = (nextId: string) => {
    setPresetId(nextId);
    const p = EXPORT_PLATFORM_PRESETS.find((item) => item.id === nextId);
    if (p && p.id !== 'custom') {
      setWidth(p.width);
      setHeight(p.height);
    }
  };

  const handleQualityChange = (q: 'balanced' | 'high' | 'ultra' | 'custom') => {
    setQualityPreset(q);
    if (q === 'balanced') setVideoBitrateMbps(8);
    else if (q === 'high') setVideoBitrateMbps(12);
    else if (q === 'ultra') setVideoBitrateMbps(20);
  };

  const normalizedWidth = Math.max(16, Math.min(3840, (Math.round(width) || 1280) & ~1));
  const normalizedHeight = Math.max(16, Math.min(3840, (Math.round(height) || 720) & ~1));
  const maxDur = Math.max(1, Math.ceil(durationSec || 30));
  const effectiveStart = fullDuration ? 0 : Math.max(0, Math.min(startSec, maxDur - 0.5));
  // Send endSec: 0 when fullDuration is checked so Mp4Exporter uses the exact decoded AudioBuffer duration
  const effectiveEnd = fullDuration
    ? 0
    : Math.min(durationSec || maxDur, Math.max(effectiveStart + 0.5, endSec));

  return (
    <div className="modal-backdrop">
      <div className="modal-panel">
        <div className="modal-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Film size={16} color="#a78bfa" />
            <strong>Export Synchronized MP4 Video</strong>
          </div>
          <button
            className="iconbtn"
            disabled={busy}
            onClick={onClose}
            aria-label="Close export modal"
          >
            <X size={16} />
          </button>
        </div>

        {/* Platform & Aspect Ratio Grid */}
        <div className="export-section">
          <label className="export-label">PLATFORM & ASPECT RATIO PRESET</label>
          <div className="export-preset-grid">
            {EXPORT_PLATFORM_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                disabled={busy}
                className={`export-preset-btn${presetId === p.id ? ' active' : ''}`}
                onClick={() => handleSelectPreset(p.id)}
              >
                <b>{p.label}</b>
                <small>
                  {p.aspectRatio} · {p.id === 'custom' ? `${normalizedWidth}×${normalizedHeight}` : `${p.width}×${p.height}`}
                </small>
              </button>
            ))}
          </div>
        </div>

        <div className="export-form-grid">
          <label className="export-field">
            <span>Output File Name</span>
            <input
              type="text"
              value={fileName}
              disabled={busy}
              onChange={(e) => setFileName(e.target.value)}
            />
          </label>

          {activePreset.id !== 'custom' && activePreset.resolutions.length > 0 ? (
            <label className="export-field">
              <span>Resolution ({activePreset.aspectRatio})</span>
              <select
                value={`${width}x${height}`}
                disabled={busy}
                onChange={(e) => {
                  const [w, h] = e.target.value.split('x').map(Number);
                  setWidth(w);
                  setHeight(h);
                }}
              >
                {activePreset.resolutions.map((r) => (
                  <option key={r.label} value={`${r.width}x${r.height}`}>
                    {r.label}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <div className="export-custom-dims">
              <label className="export-field">
                <span>Width (px)</span>
                <input
                  type="number"
                  min={256}
                  max={3840}
                  step={2}
                  value={width}
                  disabled={busy}
                  onChange={(e) => setWidth(Number(e.target.value))}
                />
              </label>
              <label className="export-field">
                <span>Height (px)</span>
                <input
                  type="number"
                  min={256}
                  max={3840}
                  step={2}
                  value={height}
                  disabled={busy}
                  onChange={(e) => setHeight(Number(e.target.value))}
                />
              </label>
            </div>
          )}

          <label className="export-field">
            <span>Frame Rate (FPS)</span>
            <select value={fps} disabled={busy} onChange={(e) => setFps(Number(e.target.value))}>
              <option value={24}>24 FPS (Cinema)</option>
              <option value={30}>30 FPS (Standard)</option>
              <option value={60}>60 FPS (Smooth)</option>
            </select>
          </label>

          <label className="export-field">
            <span>Video Quality</span>
            <select
              value={qualityPreset}
              disabled={busy}
              onChange={(e) =>
                handleQualityChange(e.target.value as 'balanced' | 'high' | 'ultra' | 'custom')
              }
            >
              <option value="balanced">Balanced (8 Mbps)</option>
              <option value="high">High Quality (12 Mbps)</option>
              <option value="ultra">Ultra HD (20 Mbps)</option>
              <option value="custom">Custom Bitrate</option>
            </select>
          </label>

          <label className="export-field">
            <span>Video Bitrate (Mbps)</span>
            <input
              type="number"
              min={2}
              max={40}
              value={videoBitrateMbps}
              disabled={busy}
              onChange={(e) => {
                setQualityPreset('custom');
                setVideoBitrateMbps(Number(e.target.value));
              }}
            />
          </label>

          <label className="export-field">
            <span>Audio Quality (AAC)</span>
            <select
              value={audioBitrateKbps}
              disabled={busy || !includeAudio}
              onChange={(e) => setAudioBitrateKbps(Number(e.target.value))}
            >
              <option value={128}>128 kbps</option>
              <option value={192}>192 kbps</option>
              <option value={256}>256 kbps (Studio)</option>
              <option value={320}>320 kbps (Max)</option>
            </select>
          </label>

          <label className="export-field" style={{ gridColumn: '1 / -1' }}>
            <span>Export Background</span>
            <select
              value={backgroundId}
              disabled={busy}
              onChange={(e) => setBackgroundId(e.target.value)}
            >
              <option value="keep">
                Keep Active Studio Background ({defaultBackgroundId === 'auto' ? 'Template Default / Custom' : defaultBackgroundId})
              </option>
              {DEFAULT_BACKGROUNDS.map((bg) => (
                <option key={bg.id} value={bg.id}>
                  {bg.name} ({bg.tag})
                </option>
              ))}
              <option value="none">Theme Gradient Only</option>
            </select>
          </label>
        </div>

        {/* Audio & Duration Controls */}
        <div className="export-toggles">
          <label className="checkline" style={{ marginTop: 0 }}>
            <input
              type="checkbox"
              checked={includeAudio}
              disabled={busy}
              onChange={(e) => setIncludeAudio(e.target.checked)}
            />
            Include synchronized audio track (AAC)
          </label>
          <label className="checkline" style={{ marginTop: 0 }}>
            <input
              type="checkbox"
              checked={fullDuration}
              disabled={busy}
              onChange={(e) => setFullDuration(e.target.checked)}
            />
            Export full track duration ({Math.round(durationSec)}s)
          </label>
        </div>

        {!fullDuration && (
          <div className="export-form-grid">
            <label className="export-field">
              <span>Start Time (sec)</span>
              <input
                type="number"
                min={0}
                max={Math.max(0, maxDur - 1)}
                value={startSec}
                disabled={busy}
                onChange={(e) => setStartSec(Number(e.target.value))}
              />
            </label>
            <label className="export-field">
              <span>End Time (sec · max {maxDur}s)</span>
              <input
                type="number"
                min={1}
                max={maxDur}
                value={endSec}
                disabled={busy}
                onChange={(e) => setEndSec(Number(e.target.value))}
              />
            </label>
          </div>
        )}

        {/* Progress readout */}
        <div className="export-progress-box">
          <div className="export-progress-track">
            <div
              className={`export-progress-fill${progress.phase === 'error' ? ' error' : ''}`}
              style={{ width: `${Math.round(progress.progress * 100)}%` }}
            />
          </div>
          <div className={`export-progress-msg${progress.phase === 'error' ? ' error' : ''}`}>
            {progress.message ||
              `Ready: ${normalizedWidth}×${normalizedHeight} (${activePreset.aspectRatio}) @ ${fps} FPS · H.264/AAC MP4`}
          </div>
        </div>

        {/* Rendered MP4 Preview & Download */}
        {previewMedia && !busy && (
          <div className="export-preview-card">
            <div className="export-preview-head">
              <div>
                <Play size={13} color="#3dd6a0" style={{ verticalAlign: 'middle', marginRight: 6 }} />
                <b>Rendered Output Preview</b>
                <small>
                  {previewMedia.fileName} · {previewMedia.width}×{previewMedia.height} @{' '}
                  {previewMedia.fps} FPS
                  {previewMedia.durationSec ? ` · ${previewMedia.durationSec.toFixed(1)}s` : ''}
                  {previewMedia.audioDurationSec
                    ? ` (Audio ${previewMedia.audioDurationSec.toFixed(1)}s)`
                    : ''}
                  {previewMedia.videoCodec || previewMedia.audioCodec
                    ? ` · ${[previewMedia.videoCodec, previewMedia.audioCodec].filter(Boolean).join('/')}`
                    : ''}{' '}
                  · {(previewMedia.sizeBytes / (1024 * 1024)).toFixed(2)} MB ({previewMedia.method})
                </small>
              </div>
              <button
                type="button"
                className="button primary"
                onClick={handleDownloadPreview}
              >
                <Download size={13} style={{ verticalAlign: 'middle', marginRight: 5 }} />
                Download {previewMedia.extension.toUpperCase()}
              </button>
            </div>
            {downloadError && (
              <div className="export-progress-msg error">{downloadError}</div>
            )}
            <video
              key={previewMedia.url}
              src={previewMedia.url}
              controls
              playsInline
              preload="auto"
              className="export-video-preview"
            />
          </div>
        )}

        <div className="modal-actions">
          {busy ? (
            <button type="button" className="button secondary" onClick={onCancelExport}>
              Cancel Export
            </button>
          ) : (
            <button type="button" className="button secondary" onClick={onClose}>
              Close
            </button>
          )}
          <button
            type="button"
            className="button primary"
            disabled={busy}
            onClick={() =>
              onStartExport({
                width: normalizedWidth,
                height: normalizedHeight,
                fps,
                videoBitrateMbps,
                audioBitrateKbps,
                includeAudio,
                startSec: effectiveStart,
                endSec: effectiveEnd,
                fileName: fileName.trim() || 'musico-visualizer',
                presetId,
                aspectRatio: activePreset.aspectRatio,
                backgroundId: backgroundId === 'keep' ? undefined : backgroundId,
              })
            }
          >
            <Download size={14} style={{ verticalAlign: 'middle', marginRight: 6 }} />
            {busy ? 'Exporting MP4…' : 'Export Video'}
          </button>
        </div>
      </div>
    </div>
  );
};
