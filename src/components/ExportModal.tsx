import React, { useState } from 'react';
import { Download, X } from 'lucide-react';
import type { ExportProgress, ExportSettings } from '../types/project';

interface ExportModalProps {
  isOpen: boolean;
  defaultTitle: string;
  durationSec: number;
  progress: ExportProgress;
  onClose: () => void;
  onStartExport: (settings: ExportSettings) => void;
  onCancelExport: () => void;
}

const RES_OPTIONS = [
  { label: '1080p Full HD (16:9)', w: 1920, h: 1080 },
  { label: '720p HD (16:9)', w: 1280, h: 720 },
  { label: 'Reels / Shorts (9:16)', w: 1080, h: 1920 },
  { label: 'Square (1:1)', w: 1080, h: 1080 },
];

export const ExportModal: React.FC<ExportModalProps> = ({
  isOpen,
  defaultTitle,
  durationSec,
  progress,
  onClose,
  onStartExport,
  onCancelExport,
}) => {
  const [resIdx, setResIdx] = useState(0);
  const [fps, setFps] = useState(30);
  const [videoBitrateMbps, setVideoBitrateMbps] = useState(12);
  const [audioBitrateKbps, setAudioBitrateKbps] = useState(256);
  const [includeAudio, setIncludeAudio] = useState(true);
  const [startSec, setStartSec] = useState(0);
  const [endSec, setEndSec] = useState(() => Math.max(1, Math.round(durationSec || 30)));
  const [fileName, setFileName] = useState(defaultTitle || 'beat-sync-visualizer');

  if (!isOpen) return null;

  const busy = ['decoding', 'rendering', 'muxing', 'transcoding'].includes(progress.phase);
  const res = RES_OPTIONS[resIdx] || RES_OPTIONS[0];

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(2, 6, 14, 0.8)',
        backdropFilter: 'blur(6px)',
        display: 'grid',
        placeItems: 'center',
        zIndex: 50,
        padding: 16,
      }}
    >
      <div className="panel" style={{ width: 'min(520px, 100%)', display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <strong style={{ fontSize: 15 }}>Export Synchronized MP4 Video</strong>
          <button
            className="btn"
            style={{ padding: 5 }}
            disabled={busy}
            onClick={onClose}
            aria-label="Close export modal"
          >
            <X size={16} />
          </button>
        </div>

        <label style={{ fontSize: 11, color: '#8b9bb4' }}>
          Output File Name
          <input
            className="input-dark"
            value={fileName}
            disabled={busy}
            onChange={(e) => setFileName(e.target.value)}
            style={{ marginTop: 4 }}
          />
        </label>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          <label style={{ fontSize: 11, color: '#8b9bb4' }}>
            Resolution
            <select
              className="select-dark"
              value={resIdx}
              disabled={busy}
              onChange={(e) => setResIdx(Number(e.target.value))}
              style={{ marginTop: 4 }}
            >
              {RES_OPTIONS.map((r, i) => (
                <option key={r.label} value={i}>
                  {r.label}
                </option>
              ))}
            </select>
          </label>
          <label style={{ fontSize: 11, color: '#8b9bb4' }}>
            Frame Rate (FPS)
            <select
              className="select-dark"
              value={fps}
              disabled={busy}
              onChange={(e) => setFps(Number(e.target.value))}
              style={{ marginTop: 4 }}
            >
              <option value={24}>24 FPS (Cinema)</option>
              <option value={30}>30 FPS (Standard)</option>
              <option value={60}>60 FPS (Smooth)</option>
            </select>
          </label>
          <label style={{ fontSize: 11, color: '#8b9bb4' }}>
            Video Bitrate (Mbps)
            <input
              type="number"
              className="input-dark"
              min={2}
              max={40}
              value={videoBitrateMbps}
              disabled={busy}
              onChange={(e) => setVideoBitrateMbps(Number(e.target.value))}
              style={{ marginTop: 4 }}
            />
          </label>
          <label style={{ fontSize: 11, color: '#8b9bb4' }}>
            Audio Bitrate (kbps)
            <input
              type="number"
              className="input-dark"
              min={96}
              max={320}
              step={32}
              value={audioBitrateKbps}
              disabled={busy}
              onChange={(e) => setAudioBitrateKbps(Number(e.target.value))}
              style={{ marginTop: 4 }}
            />
          </label>
          <label style={{ fontSize: 11, color: '#8b9bb4' }}>
            Start (sec)
            <input
              type="number"
              className="input-dark"
              min={0}
              max={Math.max(0, Math.floor(durationSec - 1))}
              value={startSec}
              disabled={busy}
              onChange={(e) => setStartSec(Number(e.target.value))}
              style={{ marginTop: 4 }}
            />
          </label>
          <label style={{ fontSize: 11, color: '#8b9bb4' }}>
            End (sec · max {Math.round(durationSec)}s)
            <input
              type="number"
              className="input-dark"
              min={1}
              max={Math.max(1, Math.ceil(durationSec))}
              value={endSec}
              disabled={busy}
              onChange={(e) => setEndSec(Number(e.target.value))}
              style={{ marginTop: 4 }}
            />
          </label>
        </div>

        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12 }}>
          <input
            type="checkbox"
            checked={includeAudio}
            disabled={busy}
            onChange={(e) => setIncludeAudio(e.target.checked)}
          />
          Include synchronized audio track (AAC)
        </label>

        {/* Progress readout */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ height: 7, background: '#090e18', borderRadius: 99, overflow: 'hidden', border: '1px solid #1e293b' }}>
            <div
              style={{
                height: '100%',
                width: `${Math.round(progress.progress * 100)}%`,
                background:
                  progress.phase === 'error'
                    ? '#ef4444'
                    : 'linear-gradient(90deg, #00d5ff, #6366f1)',
                transition: 'width 0.15s',
              }}
            />
          </div>
          <div style={{ fontSize: 11, color: progress.phase === 'error' ? '#fca5a5' : '#94a3b8' }}>
            {progress.message || 'Deterministic offline frame rendering ensures exact audio/video sync.'}
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          {busy ? (
            <button className="btn btn-danger" onClick={onCancelExport}>
              Cancel Export
            </button>
          ) : (
            <button className="btn" onClick={onClose}>
              Close
            </button>
          )}
          <button
            className="btn btn-primary"
            disabled={busy}
            onClick={() =>
              onStartExport({
                width: res.w,
                height: res.h,
                fps,
                videoBitrateMbps,
                audioBitrateKbps,
                includeAudio,
                startSec,
                endSec: Math.min(durationSec || endSec, endSec),
                fileName: fileName.trim() || 'beat-sync-visualizer',
              })
            }
          >
            <Download size={14} /> {busy ? 'Exporting…' : 'Export MP4'}
          </button>
        </div>
      </div>
    </div>
  );
};
