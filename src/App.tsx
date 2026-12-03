import React, { useCallback, useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import {
  Download,
  ImagePlus,
  Maximize2,
  Music,
  Pause,
  Play,
  RotateCcw,
  Square,
  Upload,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { AudioMetersPanel } from './components/AudioMetersPanel';
import { ExportModal } from './components/ExportModal';
import { LayerInspector } from './components/LayerInspector';
import { TemplateBrowser } from './components/TemplateBrowser';
import { loadAnimationFile } from './engine/AnimationAssetLoader';
import { AudioEngine, DEFAULT_EQ_BANDS } from './engine/AudioEngine';
import { createIdleAnalysisFrame } from './engine/BeatAnalyzer';
import { BUILTIN_STUDIO_PRESETS } from './engine/BuiltinPresets';
import { Compositor } from './engine/Compositor';
import { exportVisualizationVideo } from './engine/Mp4Exporter';
import { parseVizArchive } from './engine/VizParser';
import type { AudioAnalysisFrame, EqBand } from './types/audio';
import type {
  ExportProgress,
  ExportSettings,
  StudioPresetSummary,
  TrackItem,
  UploadedAnimationAsset,
} from './types/project';
import type { AudioProviderConfig, LayerNode } from './types/viz';

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '00:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function updateLayerTree(
  nodes: LayerNode[],
  id: string,
  updater: (l: LayerNode) => LayerNode
): LayerNode[] {
  return nodes.map((n) => {
    if (n.id === id) return updater(n);
    if (n.children) return { ...n, children: updateLayerTree(n.children, id, updater) };
    return n;
  });
}

function deleteFromLayerTree(nodes: LayerNode[], id: string): LayerNode[] {
  return nodes
    .filter((n) => n.id !== id)
    .map((n) => (n.children ? { ...n, children: deleteFromLayerTree(n.children, id) } : n));
}

function moveInLayerTree(nodes: LayerNode[], id: string, dir: -1 | 1): LayerNode[] {
  const idx = nodes.findIndex((n) => n.id === id);
  if (idx >= 0) {
    const nextIdx = idx + dir;
    if (nextIdx < 0 || nextIdx >= nodes.length) return nodes;
    const copy = [...nodes];
    [copy[idx], copy[nextIdx]] = [copy[nextIdx], copy[idx]];
    return copy;
  }
  return nodes.map((n) => (n.children ? { ...n, children: moveInLayerTree(n.children, id, dir) } : n));
}

export const App: React.FC = () => {
  const audioEngineRef = useRef<AudioEngine | null>(null);
  const compositorRef = useRef<Compositor | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const previewBoxRef = useRef<HTMLDivElement>(null);
  const beatBadgeRef = useRef<HTMLDivElement>(null);
  const audioInputRef = useRef<HTMLInputElement>(null);
  const artworkInputRef = useRef<HTMLInputElement>(null);
  const exportAbortRef = useRef<AbortController | null>(null);

  if (!audioEngineRef.current) audioEngineRef.current = new AudioEngine();
  if (!compositorRef.current) compositorRef.current = new Compositor();

  const [track, setTrack] = useState<TrackItem | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(0.85);
  const [muted, setMuted] = useState(false);
  const [eqBands, setEqBands] = useState<EqBand[]>(() => DEFAULT_EQ_BANDS.map((b) => ({ ...b })));
  const [sensitivity, setSensitivity] = useState(1.1);

  const [songTitle, setSongTitle] = useState('BeatSync Studio');
  const [artistName, setArtistName] = useState('Upload a track to start');
  const [artworkUrl, setArtworkUrl] = useState<string | undefined>(undefined);

  const [activePresetId, setActivePresetId] = useState<string>(BUILTIN_STUDIO_PRESETS[0].id);
  const [loadingPresetId, setLoadingPresetId] = useState<string | null>(null);
  const [layers, setLayers] = useState<LayerNode[]>(() => BUILTIN_STUDIO_PRESETS[0].buildLayers?.() || []);
  const [audioProviders, setAudioProviders] = useState<AudioProviderConfig[]>([]);
  const [selectedLayerId, setSelectedLayerId] = useState<string | null>(null);
  const [uploadedAssets, setUploadedAssets] = useState<UploadedAnimationAsset[]>([]);

  const [previewResolution, setPreviewResolution] = useState('1280x720');
  const [bgColor, setBgColor] = useState('#03060e');
  const [globalIntensity, setGlobalIntensity] = useState(1.0);
  const [globalGlow, setGlobalGlow] = useState(75);
  const [audioDragging, setAudioDragging] = useState(false);

  const [liveFrame, setLiveFrame] = useState<AudioAnalysisFrame>(() => createIdleAnalysisFrame(0));
  const [toast, setToast] = useState<{ msg: string; error?: boolean } | null>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [exportProgress, setExportProgress] = useState<ExportProgress>({
    phase: 'idle',
    progress: 0,
    message: '',
  });

  const showToast = useCallback((msg: string, error = false) => {
    setToast({ msg, error });
    window.setTimeout(() => {
      setToast((curr) => (curr?.msg === msg ? null : curr));
    }, 3400);
  }, []);

  // Wire HTMLAudioElement lifecycle listeners
  useEffect(() => {
    const engine = audioEngineRef.current!;
    const el = engine.audio;

    const onTime = () => setCurrentTime(el.currentTime || 0);
    const onMeta = () => {
      const d = Number.isFinite(el.duration) ? el.duration : 0;
      setDuration(d);
    };
    const onEnded = () => setIsPlaying(false);
    const onPlay = () => setIsPlaying(true);
    const onPause = () => setIsPlaying(false);
    const onError = () => {
      setIsPlaying(false);
      showToast('Audio playback failed: unsupported format or corrupted file.', true);
    };

    el.addEventListener('timeupdate', onTime);
    el.addEventListener('loadedmetadata', onMeta);
    el.addEventListener('ended', onEnded);
    el.addEventListener('play', onPlay);
    el.addEventListener('pause', onPause);
    el.addEventListener('error', onError);

    return () => {
      el.removeEventListener('timeupdate', onTime);
      el.removeEventListener('loadedmetadata', onMeta);
      el.removeEventListener('ended', onEnded);
      el.removeEventListener('play', onPlay);
      el.removeEventListener('pause', onPause);
      el.removeEventListener('error', onError);
    };
  }, [showToast]);

  // Real-time render loop
  const stateRef = useRef({
    layers,
    audioProviders,
    bgColor,
    globalIntensity,
    globalGlow,
    songTitle,
    artistName,
    artworkUrl,
  });
  stateRef.current = {
    layers,
    audioProviders,
    bgColor,
    globalIntensity,
    globalGlow,
    songTitle,
    artistName,
    artworkUrl,
  };

  useEffect(() => {
    let raf = 0;
    let lastUiUpdate = 0;
    const engine = audioEngineRef.current!;
    const compositor = compositorRef.current!;

    const loop = (now: number) => {
      const canvas = canvasRef.current;
      const frame = engine.getRealtimeFrame(now);
      const st = stateRef.current;

      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          compositor.render(ctx, st.layers, st.audioProviders, frame, {
            width: canvas.width,
            height: canvas.height,
            backgroundColor: st.bgColor,
            globalIntensity: st.globalIntensity,
            globalGlow: st.globalGlow,
            songTitle: st.songTitle,
            artistName: st.artistName,
            artworkUrl: st.artworkUrl,
          });
        }
      }

      if (frame.beat.isBeat && beatBadgeRef.current) {
        gsap.fromTo(
          beatBadgeRef.current,
          { scale: 1.12 },
          { scale: 1, duration: 0.22, ease: 'power2.out', overwrite: 'auto' }
        );
      }

      // Throttle React meter re-renders to ~30 Hz for smooth CPU efficiency
      if (now - lastUiUpdate > 32) {
        lastUiUpdate = now;
        setLiveFrame(frame);
      }

      raf = requestAnimationFrame(loop);
    };

    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  // Update preview canvas pixel size when resolution changes
  useEffect(() => {
    const [w, h] = previewResolution.split('x').map(Number);
    if (canvasRef.current && w && h) {
      canvasRef.current.width = w;
      canvasRef.current.height = h;
    }
  }, [previewResolution]);

  const handleAudioFiles = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;

    const ext = (file.name.split('.').pop() || '').toLowerCase();
    if (!file.type.startsWith('audio/') && !['mp3', 'wav', 'm4a', 'aac', 'ogg', 'flac', 'webm', 'opus'].includes(ext)) {
      showToast(`Unsupported audio format "${file.name}". Please upload MP3, WAV, M4A, OGG, or FLAC.`, true);
      return;
    }

    const url = URL.createObjectURL(file);
    const id = `track-${Date.now()}`;
    const baseName = file.name.replace(/\.[^.]+$/, '');
    const nextTrack: TrackItem = {
      id,
      title: baseName,
      artist: 'Local Audio',
      format: ext.toUpperCase() || 'AUDIO',
      duration: 0,
      url,
      file,
    };

    setTrack(nextTrack);
    setSongTitle(baseName);
    setArtistName(`${nextTrack.format} · Local Track`);
    await audioEngineRef.current!.loadTrack(url, id);
    showToast(`Loaded "${baseName}" — press Play to start beat sync.`);
  };

  const handleTogglePlay = async () => {
    if (!track) {
      showToast('Please upload an audio file first.', true);
      return;
    }
    const engine = audioEngineRef.current!;
    if (engine.audio.paused) {
      try {
        await engine.play();
      } catch {
        showToast('Could not start playback. Check browser audio format support.', true);
      }
    } else {
      engine.pause();
    }
  };

  const handleStop = () => {
    audioEngineRef.current!.stop();
    setCurrentTime(0);
    setIsPlaying(false);
  };

  const handleRestart = async () => {
    if (!track) return;
    audioEngineRef.current!.seek(0);
    await audioEngineRef.current!.play().catch(() => {});
  };

  const handleSelectPreset = async (preset: StudioPresetSummary) => {
    if (preset.kind === 'builtin-studio' && preset.buildLayers) {
      const built = preset.buildLayers();
      setLayers(built);
      setAudioProviders(built.filter((l) => l.audioProvider).map((l) => l.audioProvider!));
      setActivePresetId(preset.id);
      setSelectedLayerId(built[0]?.id ?? null);
      showToast(`Loaded "${preset.name}"`);
      return;
    }

    if (preset.kind === 'viz-pack' && preset.url) {
      try {
        setLoadingPresetId(preset.id);
        const resp = await fetch(preset.url);
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        const buf = await resp.arrayBuffer();
        const pkg = await parseVizArchive(buf, `${preset.name}.viz`);
        compositorRef.current!.registerVizAssets(pkg.assets);
        setLayers(pkg.layers);
        setAudioProviders(pkg.audioProviders);
        setActivePresetId(preset.id);
        setSelectedLayerId(pkg.layers[0]?.id ?? null);
        showToast(`Loaded AVEE template "${preset.name}" (${pkg.layers.length} top layers)`);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to load preset';
        showToast(`Could not load "${preset.name}": ${msg}`, true);
      } finally {
        setLoadingPresetId(null);
      }
    }
  };

  const handleUploadAnimation = async (files: FileList) => {
    for (const file of Array.from(files)) {
      try {
        const result = await loadAnimationFile(file);
        if (result.asset.kind === 'viz' && result.asset.vizPackage) {
          const pkg = result.asset.vizPackage;
          compositorRef.current!.registerVizAssets(pkg.assets);
          setUploadedAssets((prev) => [result.asset, ...prev]);
          setLayers(pkg.layers);
          setAudioProviders(pkg.audioProviders);
          setActivePresetId(result.asset.id);
          setSelectedLayerId(pkg.layers[0]?.id ?? null);
          showToast(`Imported .viz "${pkg.name}" (${pkg.compositionsCount} compositions)`);
        } else if (result.layer) {
          if (result.imageUrl) {
            compositorRef.current!.registerAssetUrl(result.asset.id, result.imageUrl);
          }
          if (result.videoEl) {
            compositorRef.current!.registerVideoElement(result.asset.id, result.videoEl);
          }
          setUploadedAssets((prev) => [result.asset, ...prev]);
          setLayers((prev) => [result.layer!, ...prev]);
          setSelectedLayerId(result.layer.id);
          showToast(`Added beat-reactive "${result.asset.name}" layer!`);
        }
      } catch (err) {
        showToast(err instanceof Error ? err.message : `Failed to load ${file.name}`, true);
      }
    }
  };

  const handleActivateAsset = (asset: UploadedAnimationAsset) => {
    if (asset.kind === 'viz' && asset.vizPackage) {
      compositorRef.current!.registerVizAssets(asset.vizPackage.assets);
      setLayers(asset.vizPackage.layers);
      setAudioProviders(asset.vizPackage.audioProviders);
      setActivePresetId(asset.id);
      setSelectedLayerId(asset.vizPackage.layers[0]?.id ?? null);
      showToast(`Activated "${asset.name}"`);
    } else if (asset.layerId) {
      setSelectedLayerId(asset.layerId);
      showToast(`Selected "${asset.name}" in Layer Inspector`);
    }
  };

  const handleAddLayer = (type: LayerNode['type']) => {
    const id = `custom-${Date.now()}`;
    const node: LayerNode = {
      id,
      type,
      name: `${type} ${layers.length + 1}`,
      visible: true,
      blendMode: type === 'Bars' || type === 'Particles' ? 'Add' : 'Alpha',
      positionX: 0.5,
      positionY: 0.5,
      scaleX: type === 'Bars' ? 0.36 : 0.8,
      scaleY: type === 'Bars' ? 0.36 : 0.8,
      rotation: 0,
      opacity: 1,
      glow: 24,
      bindings: [{ id: `${id}-b`, source: 'beatIntensity', target: 'scale', amount: 0.2 }],
      ...(type === 'Bars'
        ? {
            bars: {
              shapePath: 'Circle',
              segmentStyle: 'RoundBars',
              radius: 1,
              gap: 0,
              colorFrom: '#00d5ff',
              colorTo: '#a855f7',
              heightScale: 1.25,
              minHeightScale: 0.02,
              maxHeightScale: 1,
              barHeightMultiplier: 1,
              mirror: false,
              flipEveryOther: false,
              audioProviderIndex: 0,
              softness: 0,
            },
          }
        : {}),
      ...(type === 'Waveform'
        ? {
            bars: {
              shapePath: 'HorizontalLine',
              segmentStyle: 'Line',
              radius: 1,
              gap: 0,
              colorFrom: '#38bdf8',
              colorTo: '#34d399',
              heightScale: 1.1,
              minHeightScale: 0.01,
              maxHeightScale: 1,
              barHeightMultiplier: 1,
              mirror: false,
              flipEveryOther: false,
              audioProviderIndex: 0,
              softness: 0,
            },
          }
        : {}),
      ...(type === 'Particles'
        ? {
            particles: {
              count: 110,
              particleScale: 2,
              spawnTime: 0.02,
              color: '#38bdf8',
              internalRes: 'internalres:particle_circle_blur4',
              mirrorX: false,
              speed: 1,
            },
          }
        : {}),
      ...(type === 'Text' ? { text: { text: '{title}', color: '#ffffff', fontSize: 32 } } : {}),
      ...(type === 'RgbSplitEffect' || type === 'MirrorEffect' || type === 'MotionBlurEffect'
        ? { effect: { strength: 0.45, splitAmount: 8, mirrorMode: 'Horizontal' } }
        : {}),
    };
    setLayers((prev) => [...prev, node]);
    setSelectedLayerId(id);
  };

  const handleStartExport = async (settings: ExportSettings) => {
    if (!track || !canvasRef.current) {
      showToast('Upload an audio track before exporting video.', true);
      return;
    }
    const ctrl = new AbortController();
    exportAbortRef.current = ctrl;
    audioEngineRef.current!.pause();

    try {
      const result = await exportVisualizationVideo({
        track,
        audioEngine: audioEngineRef.current!,
        compositor: compositorRef.current!,
        layers,
        audioProviders,
        renderOpts: {
          backgroundColor: bgColor,
          globalIntensity,
          globalGlow,
          songTitle,
          artistName,
          artworkUrl,
        },
        settings,
        beatSensitivity: sensitivity,
        liveCanvas: canvasRef.current,
        signal: ctrl.signal,
        onProgress: setExportProgress,
      });

      const url = URL.createObjectURL(result.blob);
      const a = document.createElement('a');
      a.href = url;
      const safeName = settings.fileName.replace(/[^a-z0-9-_ ]/gi, '').trim().replace(/\s+/g, '_');
      a.download = `${safeName || 'visualizer'}.${result.extension}`;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
      showToast(`Export ready (${result.extension.toUpperCase()})!`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Export failed';
      setExportProgress({ phase: 'error', progress: 0, message: msg });
      showToast(msg, true);
    } finally {
      exportAbortRef.current = null;
    }
  };

  const [prevW, prevH] = previewResolution.split('x').map(Number);
  const aspectRatio = prevW && prevH ? `${prevW} / ${prevH}` : '16 / 9';

  return (
    <div style={{ maxWidth: 1560, margin: '0 auto', padding: '16px 20px 36px' }}>
      {/* Header */}
      <header
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          marginBottom: 16,
          flexWrap: 'wrap',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div
            ref={beatBadgeRef}
            style={{
              width: 42,
              height: 42,
              borderRadius: 12,
              background: 'linear-gradient(135deg, #00d5ff, #4f46e5)',
              display: 'grid',
              placeItems: 'center',
              fontWeight: 900,
              color: '#04131f',
              boxShadow: '0 0 28px rgba(0, 213, 255, 0.35)',
            }}
          >
            BS
          </div>
          <div>
            <div style={{ fontWeight: 700, fontSize: 15, letterSpacing: '0.08em' }}>
              BEATSYNC VISUALIZER STUDIO
            </div>
            <div style={{ fontSize: 11, color: '#8b9bb4' }}>
              Avee-Inspired Beat Engine · Lottie / SVG / VIZ Sync · Client-Side MP4 Export
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <button className="btn" onClick={() => audioInputRef.current?.click()}>
            <Upload size={14} /> Upload Audio
          </button>
          <button
            className="btn"
            onClick={() => {
              const el = previewBoxRef.current;
              if (!document.fullscreenElement) el?.requestFullscreen?.();
              else document.exitFullscreen?.();
            }}
          >
            <Maximize2 size={14} /> Fullscreen
          </button>
          <button
            className="btn btn-primary"
            disabled={!track}
            onClick={() => {
              setExportProgress({ phase: 'idle', progress: 0, message: '' });
              setExportOpen(true);
            }}
          >
            <Download size={14} /> Export MP4
          </button>
        </div>
      </header>

      <input
        ref={audioInputRef}
        type="file"
        hidden
        accept="audio/*,.mp3,.wav,.m4a,.aac,.ogg,.flac"
        onChange={(e) => {
          handleAudioFiles(e.target.files);
          e.target.value = '';
        }}
      />
      <input
        ref={artworkInputRef}
        type="file"
        hidden
        accept="image/*"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (!f) return;
          if (artworkUrl) URL.revokeObjectURL(artworkUrl);
          setArtworkUrl(URL.createObjectURL(f));
        }}
      />

      {/* Main Studio Grid */}
      <div className="studio-grid">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16, minWidth: 0 }}>
          {/* Audio Drop & Preview Stage */}
          <section className="panel" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setAudioDragging(true);
              }}
              onDragLeave={() => setAudioDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setAudioDragging(false);
                handleAudioFiles(e.dataTransfer.files);
              }}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
                padding: '10px 12px',
                borderRadius: 12,
                border: `1px dashed ${audioDragging ? '#00d5ff' : '#2a3c58'}`,
                background: audioDragging ? 'rgba(0,213,255,0.08)' : '#0a101b',
                flexWrap: 'wrap',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                <div
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: 9,
                    background: '#132033',
                    display: 'grid',
                    placeItems: 'center',
                    color: '#00d5ff',
                  }}
                >
                  <Music size={17} />
                </div>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 600, fontSize: 12.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {track ? `${track.title} (${track.format})` : 'Drop audio file here (MP3, WAV, M4A, OGG, FLAC)'}
                  </div>
                  <div style={{ fontSize: 11, color: '#8b9bb4' }}>
                    {track ? 'Local Web Audio graph + offline PCM beat analyzer ready' : 'Processed 100% locally in your browser'}
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <select
                  className="select-dark"
                  style={{ width: 'auto', fontSize: 11, padding: '6px 8px' }}
                  value={previewResolution}
                  onChange={(e) => setPreviewResolution(e.target.value)}
                  title="Preview canvas resolution"
                >
                  <option value="1280x720">Preview 720p (16:9)</option>
                  <option value="1920x1080">Preview 1080p (16:9)</option>
                  <option value="1080x1920">Preview Reel (9:16)</option>
                  <option value="1080x1080">Preview Square (1:1)</option>
                </select>
                <button className="btn" onClick={() => artworkInputRef.current?.click()} title="Upload track cover art">
                  <ImagePlus size={14} /> Cover
                </button>
              </div>
            </div>

            {/* Canvas Stage */}
            <div
              ref={previewBoxRef}
              style={{
                position: 'relative',
                width: '100%',
                maxHeight: '64vh',
                aspectRatio,
                margin: '0 auto',
                background: '#02050b',
                borderRadius: 12,
                overflow: 'hidden',
                border: '1px solid #223047',
              }}
            >
              <canvas
                ref={canvasRef}
                width={1280}
                height={720}
                style={{ width: '100%', height: '100%', display: 'block', objectFit: 'contain' }}
              />
              <div
                style={{
                  position: 'absolute',
                  top: 12,
                  right: 12,
                  padding: '4px 10px',
                  borderRadius: 999,
                  background: 'rgba(6, 12, 22, 0.72)',
                  border: '1px solid rgba(255,255,255,0.14)',
                  fontSize: 10,
                  letterSpacing: '0.12em',
                  color: '#bae6fd',
                  pointerEvents: 'none',
                }}
              >
                {isPlaying ? 'LIVE BEAT SYNC' : 'PREVIEW IDLE'} · {liveFrame.beat.bpm} BPM
              </div>
              {artworkUrl && (
                <img
                  src={artworkUrl}
                  alt="Cover artwork"
                  style={{
                    position: 'absolute',
                    left: 16,
                    bottom: 16,
                    width: 48,
                    height: 48,
                    borderRadius: 8,
                    objectFit: 'cover',
                    border: '1px solid rgba(255,255,255,0.25)',
                    pointerEvents: 'none',
                  }}
                />
              )}
            </div>

            {/* Transport Controls */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <button className="btn btn-primary" disabled={!track} onClick={handleTogglePlay} aria-label="Play or Pause">
                {isPlaying ? <Pause size={15} /> : <Play size={15} />}
              </button>
              <button className="btn" disabled={!track} onClick={handleStop} title="Stop">
                <Square size={14} />
              </button>
              <button className="btn" disabled={!track} onClick={handleRestart} title="Restart">
                <RotateCcw size={14} />
              </button>

              <span style={{ fontSize: 11.5, color: '#94a3b8', fontVariantNumeric: 'tabular-nums' }}>
                {formatTime(currentTime)}
              </span>
              <input
                type="range"
                min={0}
                max={Math.max(1, duration)}
                step={0.1}
                value={currentTime}
                disabled={!track}
                style={{ flex: 1, minWidth: 120 }}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  setCurrentTime(val);
                  audioEngineRef.current!.seek(val);
                }}
              />
              <span style={{ fontSize: 11.5, color: '#94a3b8', fontVariantNumeric: 'tabular-nums' }}>
                {formatTime(duration)}
              </span>

              <button
                className="btn"
                style={{ padding: 7 }}
                onClick={() => {
                  const nextMuted = !muted;
                  setMuted(nextMuted);
                  audioEngineRef.current!.setMuted(nextMuted);
                }}
                title={muted ? 'Unmute' : 'Mute'}
              >
                {muted ? <VolumeX size={14} /> : <Volume2 size={14} />}
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={volume}
                style={{ width: 82 }}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  setVolume(v);
                  audioEngineRef.current!.setVolume(v);
                }}
              />
            </div>
          </section>

          {/* Templates & Animation Upload */}
          <TemplateBrowser
            activePresetId={activePresetId}
            uploadedAssets={uploadedAssets}
            loadingPresetId={loadingPresetId}
            onSelectPreset={handleSelectPreset}
            onUploadAnimation={handleUploadAnimation}
            onActivateAsset={handleActivateAsset}
          />
        </div>

        {/* Right Sidebar */}
        <aside style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <AudioMetersPanel
            frame={liveFrame}
            sensitivity={sensitivity}
            onSensitivityChange={(v) => {
              setSensitivity(v);
              audioEngineRef.current!.analyzer.setSensitivity(v);
            }}
            eqBands={eqBands}
            onEqChange={(idx, gain) => {
              setEqBands((prev) => prev.map((b, i) => (i === idx ? { ...b, gain } : b)));
              audioEngineRef.current!.setEqBand(idx, gain);
            }}
            onEqReset={() => {
              setEqBands(DEFAULT_EQ_BANDS.map((b) => ({ ...b, gain: 0 })));
              DEFAULT_EQ_BANDS.forEach((_, idx) => audioEngineRef.current!.setEqBand(idx, 0));
            }}
          />

          {/* Scene & Overlay Controls */}
          <section className="panel" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <strong style={{ fontSize: 12, letterSpacing: '0.1em', textTransform: 'uppercase' }}>
              Scene & Track Metadata
            </strong>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <label style={{ fontSize: 11, color: '#8b9bb4', gridColumn: '1 / -1' }}>
                Song Title
                <input className="input-dark" value={songTitle} onChange={(e) => setSongTitle(e.target.value)} />
              </label>
              <label style={{ fontSize: 11, color: '#8b9bb4' }}>
                Artist
                <input className="input-dark" value={artistName} onChange={(e) => setArtistName(e.target.value)} />
              </label>
              <label style={{ fontSize: 11, color: '#8b9bb4' }}>
                Background
                <input
                  type="color"
                  value={bgColor}
                  onChange={(e) => setBgColor(e.target.value)}
                  style={{ width: '100%', height: 32, background: '#0b111c', border: '1px solid #232f46', borderRadius: 8 }}
                />
              </label>
              <label style={{ fontSize: 11, color: '#8b9bb4' }}>
                Beat Intensity ({Math.round(globalIntensity * 100)}%)
                <input
                  type="range"
                  min={0.3}
                  max={2.0}
                  step={0.05}
                  value={globalIntensity}
                  style={{ width: '100%' }}
                  onChange={(e) => setGlobalIntensity(Number(e.target.value))}
                />
              </label>
              <label style={{ fontSize: 11, color: '#8b9bb4' }}>
                Glow ({globalGlow}%)
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={1}
                  value={globalGlow}
                  style={{ width: '100%' }}
                  onChange={(e) => setGlobalGlow(Number(e.target.value))}
                />
              </label>
            </div>
          </section>

          <LayerInspector
            layers={layers}
            selectedLayerId={selectedLayerId}
            onSelectLayer={setSelectedLayerId}
            onUpdateLayer={(id, updater) => setLayers((prev) => updateLayerTree(prev, id, updater))}
            onMoveLayer={(id, dir) => setLayers((prev) => moveInLayerTree(prev, id, dir))}
            onDeleteLayer={(id) => {
              setLayers((prev) => deleteFromLayerTree(prev, id));
              if (selectedLayerId === id) setSelectedLayerId(null);
            }}
            onAddLayer={handleAddLayer}
          />
        </aside>
      </div>

      <ExportModal
        isOpen={exportOpen}
        defaultTitle={songTitle}
        durationSec={duration}
        progress={exportProgress}
        onClose={() => setExportOpen(false)}
        onStartExport={handleStartExport}
        onCancelExport={() => exportAbortRef.current?.abort()}
      />

      {toast && (
        <div
          style={{
            position: 'fixed',
            bottom: 20,
            left: '50%',
            transform: 'translateX(-50%)',
            padding: '10px 16px',
            borderRadius: 12,
            background: toast.error ? '#451a1a' : '#132438',
            border: `1px solid ${toast.error ? '#ef4444' : '#00d5ff'}`,
            color: '#f8fafc',
            fontSize: 12.5,
            zIndex: 60,
            boxShadow: '0 12px 35px rgba(0,0,0,0.45)',
          }}
        >
          {toast.msg}
        </div>
      )}
    </div>
  );
};

export default App;
