import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ColorCustomizerPanel } from './components/ColorCustomizerPanel';
import { ExportModal, type ExportPreviewMedia } from './components/ExportModal';
import { MediaDownloaderView } from './components/MediaDownloaderView';
import { BeatAnalyzer, createIdleAnalysisFrame } from './engine/BeatAnalyzer';
import { VIZ_PACK_PRESETS } from './engine/BuiltinPresets';
import { Compositor } from './engine/Compositor';
import { exportVisualizationVideo } from './engine/Mp4Exporter';
import { parseVizArchive } from './engine/VizParser';
import {
  DEFAULT_APPEARANCE,
  loadAppearanceSettings,
  saveAppearanceSettings,
  type AppearanceSettings,
} from './types/appearance';
import type { AudioAnalysisFrame } from './types/audio';
import type {
  ExportProgress,
  ExportSettings,
  StudioPresetSummary,
  TrackItem,
} from './types/project';
import type { VizPackage } from './types/viz';
import type { ImageDimensions, ImageFitMode } from './utils/imagePlacement';
import {
  DEFAULT_BACKGROUNDS,
  getDefaultBackgroundImage,
} from './visualizers/backgrounds';
import {
  ARTIST_FRAME_STYLES,
  COLOR_THEMES,
  TEMPLATE_CATEGORIES,
  VISUALIZER_TEMPLATES,
  buildThemeFromAppearance,
  renderVisualizerFrame,
  type ArtistFrameStyle,
  type TemplateCategory,
} from './visualizers/templates';

type ViewId =
  | 'home'
  | 'library'
  | 'visualizer'
  | 'templates'
  | 'downloader'
  | 'playlists'
  | 'recent'
  | 'favorites';

interface LocalTrack {
  file: File;
  name: string;
  format: string;
  url: string;
  duration: number;
}

interface PlaylistItem {
  name: string;
  tracks: number[];
}

declare global {
  interface Window {
    musicoDesktop?: {
      exportMp4: (
        bytes: ArrayBuffer,
        width: number,
        height: number
      ) => Promise<{ canceled?: boolean; filePath?: string; error?: string }>;
    };
    webkitAudioContext?: typeof AudioContext;
  }
}

function fmt(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '00:00';
  return `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;
}

function getCrumbLabel(view: ViewId): string {
  if (view === 'home') return 'Overview';
  if (view === 'templates') return 'Default Visualizers';
  if (view === 'downloader') return 'Media Downloader';
  return view.charAt(0).toUpperCase() + view.slice(1);
}

function hasCustomGlobalColors(a: AppearanceSettings): boolean {
  return (
    a.primary !== DEFAULT_APPEARANCE.primary ||
    a.secondary !== DEFAULT_APPEARANCE.secondary ||
    a.background !== DEFAULT_APPEARANCE.background ||
    a.waveform !== DEFAULT_APPEARANCE.waveform ||
    a.spectrum !== DEFAULT_APPEARANCE.spectrum ||
    a.particle !== DEFAULT_APPEARANCE.particle ||
    a.glow !== DEFAULT_APPEARANCE.glow ||
    a.gradientStart !== DEFAULT_APPEARANCE.gradientStart ||
    a.gradientEnd !== DEFAULT_APPEARANCE.gradientEnd ||
    a.useGradient !== DEFAULT_APPEARANCE.useGradient
  );
}

function analysisFrameToByteBuffers(frame: AudioAnalysisFrame): {
  freqData: Uint8Array;
  timeData: Uint8Array;
} {
  const freqData = new Uint8Array(frame.bins.length);
  for (let i = 0; i < frame.bins.length; i++) {
    freqData[i] = Math.max(0, Math.min(255, Math.round(frame.bins[i] * 255)));
  }
  const timeData = new Uint8Array(frame.waveform.length);
  for (let i = 0; i < frame.waveform.length; i++) {
    timeData[i] = Math.max(0, Math.min(255, Math.round(frame.waveform[i] * 128 + 128)));
  }
  return { freqData, timeData };
}

export default function App() {
  const [view, setView] = useState<ViewId>('home');
  const [tracks, setTracks] = useState<LocalTrack[]>([]);
  const [current, setCurrent] = useState<number>(-1);
  const [playing, setPlaying] = useState<boolean>(false);
  const [muted, setMuted] = useState<boolean>(false);
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [totalTime, setTotalTime] = useState<number>(0);

  const [styleIndex, setStyleIndex] = useState<number>(0);
  const [activeCategory, setActiveCategory] = useState<TemplateCategory>('All');
  const [defaultGalleryCategory, setDefaultGalleryCategory] = useState<TemplateCategory>('All');
  const [importedVizProjects, setImportedVizProjects] = useState<VizPackage[]>([]);
  const [activeViz, setActiveViz] = useState<VizPackage | null>(null);
  const [activeVizPresetId, setActiveVizPresetId] = useState<string | null>(null);
  const [loadingVizId, setLoadingVizId] = useState<string | null>(null);
  const [vizDragging, setVizDragging] = useState<boolean>(false);
  const [vizError, setVizError] = useState<string | null>(null);
  const [vizImportStatus, setVizImportStatus] = useState<{ step: string; percent: number } | null>(null);
  const [appearance, setAppearance] = useState<AppearanceSettings>(() => loadAppearanceSettings());
  const [energyVal, setEnergyVal] = useState<number>(80);
  const [bands, setBands] = useState<number>(64);
  const [bgName, setBgName] = useState<string>('Upload background image');
  const [bgDims, setBgDims] = useState<ImageDimensions | null>(null);
  const [bgFit, setBgFit] = useState<ImageFitMode>('cover');
  const [defaultBgId, setDefaultBgId] = useState<string>('auto');
  const [coverName, setCoverName] = useState<string>('Upload artist / cover');
  const [coverDims, setCoverDims] = useState<ImageDimensions | null>(null);
  const [artistFrame, setArtistFrame] = useState<ArtistFrameStyle>('circle');
  const [customTitle, setCustomTitle] = useState<string>('');
  const [customArtist, setCustomArtist] = useState<string>('');
  const [format, setFormat] = useState<string>('1280x720');
  const [showTitle, setShowTitle] = useState<boolean>(true);
  const [showWave, setShowWave] = useState<boolean>(true);
  const [showProgress, setShowProgress] = useState<boolean>(true);

  const [playlists, setPlaylists] = useState<PlaylistItem[]>([]);
  const [favorites, setFavorites] = useState<Set<number>>(() => new Set());
  const [recent, setRecent] = useState<number[]>([]);
  const [search, setSearch] = useState<string>('');
  const [exportModalOpen, setExportModalOpen] = useState<boolean>(false);
  const [exportProgress, setExportProgress] = useState<ExportProgress>({
    phase: 'idle',
    progress: 0,
    message: '',
  });
  const [exportPreviewMedia, setExportPreviewMedia] = useState<ExportPreviewMedia | null>(null);
  const exportAbortRef = useRef<AbortController | null>(null);
  const exportPreviewUrlRef = useRef<string | null>(null);
  const exportInFlightRef = useRef<boolean>(false);

  const audioInputRef = useRef<HTMLInputElement | null>(null);
  const bgInputRef = useRef<HTMLInputElement | null>(null);
  const coverInputRef = useRef<HTMLInputElement | null>(null);
  const vizInputRef = useRef<HTMLInputElement | null>(null);
  const vizCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const heroCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const previewCanvasRefs = useRef<Record<string, HTMLCanvasElement | null>>({});

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const sourceRef = useRef<MediaElementAudioSourceNode | null>(null);
  const mediaDestRef = useRef<MediaStreamAudioDestinationNode | null>(null);
  const connectedElementsRef = useRef<WeakSet<HTMLAudioElement>>(new WeakSet());
  const bgImageRef = useRef<HTMLImageElement | null>(null);
  const bgFileRef = useRef<File | null>(null);
  const bgUrlRef = useRef<string | null>(null);
  const coverImageRef = useRef<HTMLImageElement | null>(null);
  const coverFileRef = useRef<File | null>(null);
  const coverUrlRef = useRef<string | null>(null);
  const tracksRef = useRef<LocalTrack[]>([]);
  const compositorRef = useRef<Compositor | null>(null);
  const beatAnalyzerRef = useRef<BeatAnalyzer | null>(null);
  const activeVizRef = useRef<VizPackage | null>(null);
  const importedVizRef = useRef<VizPackage[]>([]);
  const startClockRef = useRef<number>(Date.now());

  if (!compositorRef.current) compositorRef.current = new Compositor();
  if (!beatAnalyzerRef.current) beatAnalyzerRef.current = new BeatAnalyzer(2048);

  useEffect(() => {
    activeVizRef.current = activeViz;
  }, [activeViz]);

  useEffect(() => {
    importedVizRef.current = importedVizProjects;
  }, [importedVizProjects]);

  // Mirror latest render state into refs for the 60fps canvas animation loop
  const renderConfigRef = useRef({
    styleIndex: 0,
    appearance: DEFAULT_APPEARANCE,
    theme: buildThemeFromAppearance(DEFAULT_APPEARANCE),
    applyGlobalColorsToViz: false,
    energy: 0.8,
    bands: 64,
    defaultBgId: 'auto',
    bgFit: 'cover' as ImageFitMode,
    artistFrame: 'circle' as ArtistFrameStyle,
    showTitle: true,
    showWave: true,
    showProgress: true,
    isPlaying: false,
    progress: 0,
    currentTimeLabel: '00:00',
    totalTimeLabel: '00:00',
    trackName: 'YOUR MUSIC TITLE',
    artistName: 'MUSICO STUDIO',
  });

  useEffect(() => {
    tracksRef.current = tracks;
  }, [tracks]);

  useEffect(() => {
    saveAppearanceSettings(appearance);
  }, [appearance]);

  useEffect(() => {
    const theme = buildThemeFromAppearance(appearance);
    const activeName = current >= 0 && tracks[current] ? tracks[current].name : '';
    const progress = totalTime > 0 ? Math.min(1, Math.max(0, currentTime / totalTime)) : 0;

    renderConfigRef.current = {
      styleIndex,
      appearance,
      theme,
      applyGlobalColorsToViz: hasCustomGlobalColors(appearance),
      energy: energyVal / 100,
      bands,
      defaultBgId,
      bgFit,
      artistFrame,
      showTitle,
      showWave,
      showProgress,
      isPlaying: playing,
      progress,
      currentTimeLabel: fmt(currentTime),
      totalTimeLabel: fmt(totalTime),
      trackName: customTitle.trim() || activeName || 'YOUR MUSIC TITLE',
      artistName:
        customArtist.trim() ||
        (current >= 0 && tracks[current] ? `${tracks[current].format} · Local file` : 'MUSICO STUDIO'),
    };
  }, [
    styleIndex,
    appearance,
    energyVal,
    bands,
    defaultBgId,
    bgFit,
    artistFrame,
    showTitle,
    showWave,
    showProgress,
    playing,
    currentTime,
    totalTime,
    customTitle,
    customArtist,
    current,
    tracks,
  ]);

  const [canvasWidth, canvasHeight] = useMemo(() => {
    const parts = format.split('x').map(Number);
    return [parts[0] || 1280, parts[1] || 720];
  }, [format]);

  // Separate HiDPI preview backing size so uploaded high-res backgrounds stay crisp on Retina
  // displays without changing layout proportions or overwriting original export source resolution.
  const [previewWidth, previewHeight] = useMemo(() => {
    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    const maxEdge = Math.max(canvasWidth, canvasHeight);
    const bgMaxEdge = bgDims ? Math.max(bgDims.width, bgDims.height) : 0;
    const targetMaxEdge = Math.min(2560, Math.max(maxEdge * Math.min(2, dpr), bgMaxEdge));
    const scale = Math.max(1, targetMaxEdge / Math.max(1, maxEdge));
    return [
      Math.max(16, Math.round(canvasWidth * scale) & ~1),
      Math.max(16, Math.round(canvasHeight * scale) & ~1),
    ];
  }, [canvasWidth, canvasHeight, bgDims]);

  const resolutionLabel = useMemo(() => {
    const ratio =
      canvasWidth / canvasHeight === 1 ? '1:1' : canvasWidth < canvasHeight ? '9:16' : '16:9';
    return `${ratio} · ${canvasWidth} × ${canvasHeight}`;
  }, [canvasWidth, canvasHeight]);

  const setupAudioGraph = useCallback((el: HTMLAudioElement) => {
    try {
      if (!ctxRef.current) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;
        const audioCtx = new AudioCtx();
        const analyser = audioCtx.createAnalyser();
        analyser.fftSize = 2048;
        analyser.smoothingTimeConstant = 0.82;
        const mediaDest = audioCtx.createMediaStreamDestination();
        ctxRef.current = audioCtx;
        analyserRef.current = analyser;
        mediaDestRef.current = mediaDest;
      }

      const audioCtx = ctxRef.current;
      const analyser = analyserRef.current;
      const mediaDest = mediaDestRef.current;
      if (!audioCtx || !analyser || !mediaDest) return;

      if (!connectedElementsRef.current.has(el)) {
        if (sourceRef.current) {
          try {
            sourceRef.current.disconnect();
          } catch {
            // ignore disconnect errors on ended source
          }
        }
        const source = audioCtx.createMediaElementSource(el);
        source.connect(analyser);
        analyser.connect(audioCtx.destination);
        analyser.connect(mediaDest);
        sourceRef.current = source;
        connectedElementsRef.current.add(el);
      }

      if (audioCtx.state === 'suspended') {
        void audioCtx.resume();
      }
    } catch (err) {
      console.warn(err);
    }
  }, []);

  const playTrack = useCallback(
    (index: number, listOverride?: LocalTrack[]) => {
      const list = listOverride ?? tracksRef.current;
      const target = list[index];
      if (!target) return;

      if (audioRef.current) {
        audioRef.current.pause();
      }

      beatAnalyzerRef.current?.reset();

      const el = new Audio(target.url);
      el.preload = 'metadata';
      el.muted = muted;
      audioRef.current = el;
      setCurrent(index);
      setCurrentTime(0);
      setTotalTime(target.duration || 0);

      el.onloadedmetadata = () => {
        const dur = el.duration;
        setTotalTime(dur);
        setTracks((prev) =>
          prev.map((item, idx) => (idx === index ? { ...item, duration: dur } : item))
        );
      };

      el.ontimeupdate = () => {
        setCurrentTime(el.currentTime);
      };

      el.onplay = () => {
        setPlaying(true);
        setupAudioGraph(el);
      };

      el.onpause = () => {
        setPlaying(false);
      };

      el.onended = () => {
        const currentList = tracksRef.current;
        if (currentList.length) {
          playTrack((index + 1) % currentList.length);
        }
      };

      el.onerror = () => {
        alert('This audio format could not be played by this browser. Try MP3, WAV or M4A.');
      };

      setupAudioGraph(el);
      el.play()
        .then(() => {
          setPlaying(true);
          setupAudioGraph(el);
        })
        .catch(() => {
          setPlaying(false);
        });

      setRecent((prev) => [...prev, index].slice(-30));
    },
    [muted, setupAudioGraph]
  );

  const handleAudioFiles = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const added: LocalTrack[] = [];
    Array.from(fileList).forEach((f) => {
      if (
        !f.type.startsWith('audio/') &&
        !/\.(mp3|wav|m4a|aac|ogg|flac|opus|webm)$/i.test(f.name)
      ) {
        return;
      }
      added.push({
        file: f,
        name: f.name.replace(/\.[^.]+$/, ''),
        format: (f.name.split('.').pop() || 'AUDIO').toUpperCase(),
        url: URL.createObjectURL(f),
        duration: 0,
      });
    });

    if (!added.length) return;
    const nextTracks = [...tracksRef.current, ...added];
    tracksRef.current = nextTracks;
    setTracks(nextTracks);

    if (current < 0) {
      playTrack(0, nextTracks);
    }
  };

  const togglePlay = () => {
    const el = audioRef.current;
    if (!el) {
      if (tracks.length) playTrack(0);
      else audioInputRef.current?.click();
      return;
    }
    setupAudioGraph(el);
    if (el.paused) {
      el.play()
        .then(() => {
          setPlaying(true);
        })
        .catch(() => {
          setPlaying(false);
        });
    } else {
      el.pause();
      setPlaying(false);
    }
  };

  const handlePrev = () => {
    if (!tracks.length) return;
    playTrack(Math.max(0, current - 1));
  };

  const handleNext = () => {
    if (!tracks.length) return;
    playTrack((current + 1) % tracks.length);
  };

  const toggleFavorite = (index: number) => {
    if (index < 0) return;
    setFavorites((prev) => {
      const next = new Set(prev);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });
  };

  const handleSeek = (val: number) => {
    const el = audioRef.current;
    if (el && Number.isFinite(el.duration)) {
      beatAnalyzerRef.current?.reset();
      el.currentTime = el.duration * (val / 1000);
      setCurrentTime(el.currentTime);
    }
  };

  const toggleMute = () => {
    const nextMuted = !muted;
    setMuted(nextMuted);
    if (audioRef.current) {
      audioRef.current.muted = nextMuted;
    }
  };

  const handleBackgroundChange = (file: File | undefined) => {
    if (!file) return;
    if (bgUrlRef.current) {
      URL.revokeObjectURL(bgUrlRef.current);
    }
    const url = URL.createObjectURL(file);
    bgFileRef.current = file;
    bgUrlRef.current = url;
    const im = new Image();
    im.onload = () => {
      const ready = im.decode ? im.decode().catch(() => {}) : Promise.resolve();
      void ready.then(() => {
        if (bgUrlRef.current !== url) return;
        bgImageRef.current = im;
        setBgDims({
          width: im.naturalWidth || im.width,
          height: im.naturalHeight || im.height,
        });
      });
    };
    im.src = url;
    setBgName(file.name);
  };

  const clearBackground = () => {
    if (bgUrlRef.current) {
      URL.revokeObjectURL(bgUrlRef.current);
      bgUrlRef.current = null;
    }
    bgFileRef.current = null;
    bgImageRef.current = null;
    setBgDims(null);
    setBgName('Upload background image');
    if (bgInputRef.current) bgInputRef.current.value = '';
  };

  const handleCoverChange = (file: File | undefined) => {
    if (!file) return;
    if (coverUrlRef.current) {
      URL.revokeObjectURL(coverUrlRef.current);
    }
    const url = URL.createObjectURL(file);
    coverFileRef.current = file;
    coverUrlRef.current = url;
    const im = new Image();
    im.onload = () => {
      const ready = im.decode ? im.decode().catch(() => {}) : Promise.resolve();
      void ready.then(() => {
        if (coverUrlRef.current !== url) return;
        coverImageRef.current = im;
        setCoverDims({
          width: im.naturalWidth || im.width,
          height: im.naturalHeight || im.height,
        });
      });
    };
    im.src = url;
    setCoverName(file.name);
  };

  const clearCover = () => {
    if (coverUrlRef.current) {
      URL.revokeObjectURL(coverUrlRef.current);
      coverUrlRef.current = null;
    }
    coverFileRef.current = null;
    coverImageRef.current = null;
    setCoverDims(null);
    setCoverName('Upload artist / cover');
    if (coverInputRef.current) coverInputRef.current.value = '';
  };

  const resetColors = () => {
    setAppearance({ ...DEFAULT_APPEARANCE });
  };

  const resetSettings = () => {
    setStyleIndex(0);
    setActiveCategory('All');
    setAppearance({ ...DEFAULT_APPEARANCE });
    setEnergyVal(80);
    setBands(64);
    setDefaultBgId('auto');
    setArtistFrame('circle');
    setShowTitle(true);
    setShowWave(true);
    setShowProgress(true);
  };

  const shufflePreset = () => {
    setActiveViz(null);
    setActiveVizPresetId(null);
    setStyleIndex(Math.floor(Math.random() * VISUALIZER_TEMPLATES.length));
  };

  const applyBuiltinTemplate = (idx: number, navigateToStudio = false) => {
    setActiveViz(null);
    setActiveVizPresetId(null);
    setStyleIndex(idx);
    if (navigateToStudio) setView('visualizer');
  };

  const activateVizPackage = (pkg: VizPackage, presetId: string | null = null, navigateToStudio = false) => {
    compositorRef.current?.registerVizAssets(pkg.assets);
    setActiveViz(pkg);
    setActiveVizPresetId(presetId || pkg.id);
    if (navigateToStudio) setView('visualizer');
  };

  const handleVizFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setVizError(null);
    const loaded: VizPackage[] = [];
    for (const file of Array.from(fileList)) {
      if (!/\.(viz|zip)$/i.test(file.name)) {
        setVizError(`"${file.name}" is not a valid .viz or .zip Avee project file.`);
        continue;
      }
      try {
        setVizImportStatus({ step: `Reading "${file.name}" archive…`, percent: 25 });
        const buffer = await file.arrayBuffer();
        setVizImportStatus({ step: `Extracting assets & parsing compositions…`, percent: 65 });
        const pkg = await parseVizArchive(buffer, file.name);
        setVizImportStatus({ step: `Registering ${Object.keys(pkg.assets).length} textures & backgrounds…`, percent: 90 });
        compositorRef.current?.registerVizAssets(pkg.assets);
        loaded.push(pkg);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        setVizError(`Failed to import "${file.name}": ${msg}`);
      }
    }

    if (loaded.length) {
      setImportedVizProjects((prev) => [...loaded, ...prev]);
      activateVizPackage(loaded[0], loaded[0].id, false);
      setVizImportStatus({
        step: `Imported "${loaded[0].name}" (${loaded[0].compositionsCount} compositions, ${Object.keys(loaded[0].assets).length} embedded assets)`,
        percent: 100,
      });
      window.setTimeout(() => setVizImportStatus(null), 4000);
    } else {
      setVizImportStatus(null);
    }
  };

  const loadVizPackPreset = async (preset: StudioPresetSummary, navigateToStudio = false) => {
    if (!preset.url) return;
    setVizError(null);
    setLoadingVizId(preset.id);
    try {
      const res = await fetch(preset.url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const buffer = await res.arrayBuffer();
      const pkg = await parseVizArchive(buffer, `${preset.name}.viz`);
      activateVizPackage(pkg, preset.id, navigateToStudio);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setVizError(`Failed to load "${preset.name}": ${msg}`);
    } finally {
      setLoadingVizId(null);
    }
  };

  const toggleVizLayer = (layerId: string) => {
    setActiveViz((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        layers: prev.layers.map((l) => (l.id === layerId ? { ...l, visible: !l.visible } : l)),
      };
    });
  };

  // Continuous 60fps canvas painting for built-in templates AND imported .viz projects
  useEffect(() => {
    let rafId = 0;

    const draw = () => {
      const viz = vizCanvasRef.current;
      const hero = heroCanvasRef.current;
      const vg = viz?.getContext('2d');
      const hg = hero?.getContext('2d');

      const analyser = analyserRef.current;
      const freqData = new Uint8Array(analyser?.frequencyBinCount || 128);
      const timeData = new Uint8Array(analyser?.fftSize || 128);
      const floatWave = new Float32Array(analyser?.fftSize || 128);
      if (analyser) {
        analyser.getByteFrequencyData(freqData);
        analyser.getByteTimeDomainData(timeData);
        analyser.getFloatTimeDomainData(floatWave);
      }

      const cfg = renderConfigRef.current;
      const nowMs = Date.now();
      const relSec = (nowMs - startClockRef.current) / 1000;
      const vizPkg = activeVizRef.current;
      const el = audioRef.current;
      const livePlaying = Boolean(el && !el.paused);

      const selectedBg =
        bgImageRef.current ||
        (cfg.defaultBgId !== 'auto' && cfg.defaultBgId !== 'none'
          ? getDefaultBackgroundImage(cfg.defaultBgId)
          : null);

      if (viz && vg) {
        if (vizPkg && compositorRef.current && beatAnalyzerRef.current) {
          const timeSec = el && livePlaying ? el.currentTime : relSec;
          const durSec = el && Number.isFinite(el.duration) ? el.duration : 0;
          const frame =
            livePlaying && analyser
              ? beatAnalyzerRef.current.analyzeRealtime(
                  freqData,
                  floatWave,
                  ctxRef.current?.sampleRate || 44100,
                  timeSec,
                  durSec
                )
              : createIdleAnalysisFrame(relSec);

          compositorRef.current.render(vg, vizPkg.layers, vizPkg.audioProviders, frame, {
            width: viz.width,
            height: viz.height,
            backgroundColor: '#080a11',
            backgroundImage: selectedBg,
            backgroundFit: cfg.bgFit,
            globalIntensity: cfg.energy * 1.25,
            globalGlow: 1,
            songTitle: cfg.trackName,
            artistName: cfg.artistName,
            artworkUrl: coverUrlRef.current || undefined,
            showProgress: cfg.showProgress,
            colorOverrides: cfg.appearance,
            applyGlobalColors: cfg.applyGlobalColorsToViz,
          });
        } else {
          renderVisualizerFrame({
            ctx: vg,
            width: viz.width,
            height: viz.height,
            templateIndex: cfg.styleIndex,
            freqData,
            timeData,
            theme: cfg.theme,
            energy: cfg.energy,
            bands: cfg.bands,
            bgImage: selectedBg,
            bgFit: cfg.bgFit,
            disableDefaultBg: cfg.defaultBgId === 'none',
            coverImage: coverImageRef.current,
            artistFrame: cfg.artistFrame,
            trackTitle: cfg.trackName,
            artistName: cfg.artistName,
            progress: cfg.progress,
            currentTimeLabel: cfg.currentTimeLabel,
            totalTimeLabel: cfg.totalTimeLabel,
            showTitle: cfg.showTitle,
            showWave: cfg.showWave,
            showProgress: cfg.showProgress,
            isPlaying: livePlaying,
            heroMode: false,
            nowMs,
          });
        }
      }

      if (hero && hg) {
        renderVisualizerFrame({
          ctx: hg,
          width: hero.width,
          height: hero.height,
          templateIndex: cfg.styleIndex,
          freqData,
          timeData,
          theme: cfg.theme,
          energy: cfg.energy,
          bands: 48,
          bgImage: selectedBg,
          disableDefaultBg: cfg.defaultBgId === 'none',
          coverImage: coverImageRef.current,
          artistFrame: cfg.artistFrame,
          trackTitle: cfg.trackName,
          artistName: cfg.artistName,
          progress: cfg.progress,
          currentTimeLabel: cfg.currentTimeLabel,
          totalTimeLabel: cfg.totalTimeLabel,
          showTitle: false,
          showWave: false,
          showProgress: false,
          isPlaying: livePlaying,
          heroMode: true,
          nowMs,
        });
      }

      rafId = requestAnimationFrame(draw);
    };

    draw();
    return () => {
      cancelAnimationFrame(rafId);
    };
  }, []);

  // Lightweight ~24fps animated previews inside the Default Visualizers gallery
  useEffect(() => {
    if (view !== 'templates') return;
    let rafId = 0;
    let lastPaint = 0;
    const emptyFreq = new Uint8Array(128);
    const emptyTime = new Uint8Array(128).fill(128);

    const tick = (ts: number) => {
      if (ts - lastPaint >= 42) {
        lastPaint = ts;
        const analyser = analyserRef.current;
        const cfg = renderConfigRef.current;
        const el = audioRef.current;
        const livePlaying = Boolean(el && !el.paused);
        const freq = analyser && livePlaying ? new Uint8Array(analyser.frequencyBinCount) : emptyFreq;
        const time = analyser && livePlaying ? new Uint8Array(analyser.fftSize) : emptyTime;
        if (analyser && livePlaying) {
          analyser.getByteFrequencyData(freq);
          analyser.getByteTimeDomainData(time);
        }

        const nowMs = Date.now();
        VISUALIZER_TEMPLATES.forEach((tpl, idx) => {
          const canvas = previewCanvasRefs.current[tpl.id];
          const ctx = canvas?.getContext('2d');
          if (!canvas || !ctx) return;
          const cardTheme = COLOR_THEMES[idx % COLOR_THEMES.length];
          renderVisualizerFrame({
            ctx,
            width: canvas.width,
            height: canvas.height,
            templateIndex: idx,
            freqData: freq,
            timeData: time,
            theme: cardTheme,
            energy: 0.9,
            bands: 40,
            bgImage: null,
            disableDefaultBg: false,
            coverImage: coverImageRef.current,
            artistFrame: cfg.artistFrame,
            trackTitle: tpl.name,
            artistName: tpl.category,
            progress: 0.5,
            currentTimeLabel: '00:00',
            totalTimeLabel: '00:00',
            showTitle: false,
            showWave: false,
            showProgress: false,
            isPlaying: livePlaying,
            heroMode: true,
            nowMs,
          });
        });
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
    };
  }, [view]);

  // Cleanup object URLs & audio on unmount
  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
      }
      if (bgUrlRef.current) {
        URL.revokeObjectURL(bgUrlRef.current);
      }
      if (coverUrlRef.current) {
        URL.revokeObjectURL(coverUrlRef.current);
      }
      if (exportPreviewUrlRef.current) {
        URL.revokeObjectURL(exportPreviewUrlRef.current);
      }
      tracksRef.current.forEach((t) => URL.revokeObjectURL(t.url));
      importedVizRef.current.forEach((pkg) => {
        Object.values(pkg.assets).forEach((asset) => URL.revokeObjectURL(asset.url));
      });
    };
  }, []);

  const openExportModal = () => {
    if (!tracks.length || current < 0) {
      alert('Please import and select an audio track before exporting video.');
      return;
    }
    setExportProgress({ phase: 'idle', progress: 0, message: '' });
    setExportModalOpen(true);
  };

  const handleStartExport = async (settings: ExportSettings) => {
    if (exportInFlightRef.current) return;
    const active = current >= 0 ? tracks[current] : undefined;
    const canvas = vizCanvasRef.current;
    if (!active || !canvas || !compositorRef.current) {
      setExportProgress({
        phase: 'error',
        progress: 0,
        message: 'Import and select an audio track before exporting.',
      });
      return;
    }

    exportInFlightRef.current = true;
    if (exportPreviewUrlRef.current) {
      URL.revokeObjectURL(exportPreviewUrlRef.current);
      exportPreviewUrlRef.current = null;
    }
    setExportPreviewMedia(null);

    if (audioRef.current && !audioRef.current.paused) {
      audioRef.current.pause();
      setPlaying(false);
    }

    const abortController = new AbortController();
    exportAbortRef.current = abortController;

    const cfg = renderConfigRef.current;
    const vizPkg = activeVizRef.current;
    const resolvedExportBg =
      settings.backgroundId === 'none'
        ? null
        : settings.backgroundId
          ? getDefaultBackgroundImage(settings.backgroundId)
          : bgImageRef.current ||
            (cfg.defaultBgId !== 'auto' && cfg.defaultBgId !== 'none'
              ? getDefaultBackgroundImage(cfg.defaultBgId)
              : null);

    const disableDefBg = settings.backgroundId === 'none' || cfg.defaultBgId === 'none';

    const trackItem: TrackItem = {
      id: `track-${current}`,
      title: cfg.trackName,
      artist: cfg.artistName,
      format: active.format,
      duration: totalTime || active.duration || 30,
      url: active.url,
      file: active.file,
      artworkUrl: coverUrlRef.current || undefined,
    };

    try {
      if (audioRef.current) {
        setupAudioGraph(audioRef.current);
      }

      const result = await exportVisualizationVideo({
        track: trackItem,
        audioElement: audioRef.current,
        fallbackAudioTracks: mediaDestRef.current?.stream.getAudioTracks() || [],
        compositor: compositorRef.current,
        layers: vizPkg ? vizPkg.layers : [],
        audioProviders: vizPkg ? vizPkg.audioProviders : [],
        renderOpts: {
          backgroundColor: cfg.appearance.background || '#080a11',
          backgroundImage: resolvedExportBg,
          backgroundFit: cfg.bgFit,
          globalIntensity: cfg.energy * 1.25,
          globalGlow: 1,
          songTitle: cfg.trackName,
          artistName: cfg.artistName,
          artworkUrl: coverUrlRef.current || undefined,
          showProgress: cfg.showProgress,
          colorOverrides: cfg.appearance,
          applyGlobalColors: cfg.applyGlobalColorsToViz,
        },
        renderFrame: vizPkg
          ? undefined
          : (ctx, w, h, frameAnalysis) => {
              const { freqData, timeData } = analysisFrameToByteBuffers(frameAnalysis);
              const progress =
                frameAnalysis.durationSec > 0
                  ? Math.min(1, Math.max(0, frameAnalysis.timeSec / frameAnalysis.durationSec))
                  : 0;
              renderVisualizerFrame({
                ctx,
                width: w,
                height: h,
                templateIndex: cfg.styleIndex,
                freqData,
                timeData,
                theme: cfg.theme,
                energy: cfg.energy,
                bands: cfg.bands,
                bgImage: resolvedExportBg,
                bgFit: cfg.bgFit,
                disableDefaultBg: disableDefBg,
                coverImage: coverImageRef.current,
                artistFrame: cfg.artistFrame,
                trackTitle: cfg.trackName,
                artistName: cfg.artistName,
                progress,
                currentTimeLabel: fmt(frameAnalysis.timeSec),
                totalTimeLabel: fmt(frameAnalysis.durationSec),
                showTitle: cfg.showTitle,
                showWave: cfg.showWave,
                showProgress: cfg.showProgress,
                isPlaying: true,
                heroMode: false,
                exportMode: true,
                nowMs: Math.round(frameAnalysis.timeSec * 1000),
              });
            },
        settings,
        beatSensitivity: 1.0,
        liveCanvas: canvas,
        signal: abortController.signal,
        onProgress: setExportProgress,
      });

      const outUrl = URL.createObjectURL(result.blob);
      exportPreviewUrlRef.current = outUrl;
      const safeName = `${settings.fileName || 'musico-visualizer'}.${result.extension}`;
      setExportPreviewMedia({
        blob: result.blob,
        url: outUrl,
        fileName: safeName,
        extension: result.extension,
        method: result.method,
        sizeBytes: result.blob.size,
        width: result.width,
        height: result.height,
        fps: result.fps,
        durationSec: result.durationSec,
        audioDurationSec: result.audioDurationSec,
        videoCodec: result.videoCodec,
        audioCodec: result.audioCodec,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Export failed';
      setExportProgress({ phase: 'error', progress: 0, message: msg });
    } finally {
      exportAbortRef.current = null;
      exportInFlightRef.current = false;
    }
  };

  const handleImportDownloadedAudio = (file: File) => {
    const newTrack: LocalTrack = {
      file,
      name: file.name.replace(/\.[^.]+$/, ''),
      format: (file.name.split('.').pop() || 'AUDIO').toUpperCase(),
      url: URL.createObjectURL(file),
      duration: 0,
    };
    const nextTracks = [...tracksRef.current, newTrack];
    tracksRef.current = nextTracks;
    setTracks(nextTracks);
    playTrack(nextTracks.length - 1, nextTracks);
    setView('visualizer');
  };

  const createPlaylist = () => {
    const name = prompt('Playlist name');
    if (name?.trim()) {
      setPlaylists((prev) => [...prev, { name: name.trim(), tracks: [] }]);
    }
  };

  const filteredTracks = useMemo(() => {
    const q = search.toLowerCase();
    return tracks.map((t, i) => ({ t, i })).filter((x) => x.t.name.toLowerCase().includes(q));
  }, [tracks, search]);

  const recentHomeIndices = useMemo(() => recent.slice(-4).reverse(), [recent]);
  const recentFullIndices = useMemo(() => recent.slice().reverse(), [recent]);
  const favoriteIndices = useMemo(() => Array.from(favorites), [favorites]);

  const visibleTemplates = useMemo(() => {
    return VISUALIZER_TEMPLATES.map((tpl, idx) => ({ tpl, idx })).filter(
      ({ tpl }) => activeCategory === 'All' || tpl.category === activeCategory
    );
  }, [activeCategory]);

  const defaultGalleryTemplates = useMemo(() => {
    return VISUALIZER_TEMPLATES.map((tpl, idx) => ({ tpl, idx })).filter(
      ({ tpl }) => defaultGalleryCategory === 'All' || tpl.category === defaultGalleryCategory
    );
  }, [defaultGalleryCategory]);

  const seekValue = totalTime > 0 ? Math.min(1000, Math.max(0, (currentTime / totalTime) * 1000)) : 0;
  const activeTrack = current >= 0 ? tracks[current] : undefined;

  const renderTrackRow = (t: LocalTrack | undefined, i: number, keyPrefix: string) => {
    if (!t) return null;
    return (
      <div className="track-row" key={`${keyPrefix}-${i}`}>
        <div className="track-main">
          <div className="cover">♫</div>
          <div>
            <b>{t.name}</b>
            <small>Local audio file</small>
          </div>
        </div>
        <span>{t.format}</span>
        <span>{fmt(t.duration)}</span>
        <span>Local</span>
        <div className="row-actions">
          <button onClick={() => playTrack(i)}>▶ Play</button>
          <button onClick={() => toggleFavorite(i)}>{favorites.has(i) ? '♥' : '♡'}</button>
        </div>
      </div>
    );
  };

  return (
    <div className={`shell${view === 'visualizer' ? ' studio-active' : ''}`}>
      <aside className="sidebar">
        <div className="brand">
          <div className="logo">
            M<span>♪</span>
          </div>
          <div>
            <b>MUSICO</b>
            <small>STUDIO</small>
          </div>
        </div>

        <div className="nav-label">WORKSPACE</div>
        <button
          className={`nav${view === 'home' ? ' active' : ''}`}
          onClick={() => setView('home')}
        >
          <i>⌂</i> Overview
        </button>
        <button
          className={`nav${view === 'library' ? ' active' : ''}`}
          onClick={() => setView('library')}
        >
          <i>♫</i> Music Library
        </button>
        <button
          className={`nav${view === 'visualizer' ? ' active' : ''}`}
          onClick={() => setView('visualizer')}
        >
          <i>◉</i> Visualizer Studio
        </button>
        <button
          className={`nav${view === 'templates' ? ' active' : ''}`}
          onClick={() => setView('templates')}
        >
          <i>✦</i> Default Visualizers
        </button>
        <button
          className={`nav${view === 'downloader' ? ' active' : ''}`}
          onClick={() => setView('downloader')}
        >
          <i>⤓</i> Media Downloader
        </button>
        <button
          className={`nav${view === 'playlists' ? ' active' : ''}`}
          onClick={() => setView('playlists')}
        >
          <i>▤</i> Playlists
        </button>

        <div className="nav-label collection-label">YOUR COLLECTION</div>
        <button
          className={`nav${view === 'recent' ? ' active' : ''}`}
          onClick={() => setView('recent')}
        >
          <i>◷</i> Recently Played
        </button>
        <button
          className={`nav${view === 'favorites' ? ' active' : ''}`}
          onClick={() => setView('favorites')}
        >
          <i>♡</i> Favorites
        </button>

        <div className="sidebar-bottom">
          <div className="upgrade">
            <div className="spark">✦</div>
            <b>Make it visual.</b>
            <p>Turn your sound into something unforgettable.</p>
            <button id="openStudio" onClick={() => setView('visualizer')}>
              Open Studio <span>↗</span>
            </button>
          </div>
          <div className="profile">
            <div className="avatar">M</div>
            <div>
              <b>Local Studio</b>
              <small>Offline workspace</small>
            </div>
            <span className="online" />
          </div>
        </div>
      </aside>

      <main className="main">
        <header className="topbar">
          <div className="crumb">
            Workspace <span>/</span> <b id="crumbName">{getCrumbLabel(view)}</b>
          </div>
          <div className="topright">
            <div className="local-badge">
              <i /> LOCAL LIBRARY
            </div>
            <button className="iconbtn" title="Settings" onClick={() => setView('visualizer')}>
              ⚙
            </button>
            <button className="avatar small">M</button>
          </div>
        </header>

        {/* Overview */}
        <section className={`page${view === 'home' ? '' : ' hidden'}`} id="homeView">
          <div className="welcome">
            <div>
              <div className="overline">YOUR PERSONAL AUDIO SPACE</div>
              <h1>
                Sound, in its <em>best form.</em>
              </h1>
              <p>Play your music. Shape your visuals. Create something memorable.</p>
            </div>
            <button
              className="button primary"
              id="addMusicTop"
              onClick={() => audioInputRef.current?.click()}
            >
              ＋ Add music
            </button>
          </div>

          <div className="hero-grid">
            <div className="hero-card">
              <div className="hero-copy">
                <div className="pill">
                  <i /> VISUALIZER STUDIO
                </div>
                <h2>
                  Give your music
                  <br /> a visual identity.
                </h2>
                <p>
                  Explore reactive visual styles, tune every detail and export videos ready to
                  share.
                </p>
                <button
                  className="button light"
                  id="heroCreate"
                  onClick={() => setView('visualizer')}
                >
                  Create a visualizer <span>→</span>
                </button>
              </div>
              <div className="hero-art">
                <canvas ref={heroCanvasRef} id="heroCanvas" width={560} height={320} />
                <div className="art-ring r1" />
                <div className="art-ring r2" />
              </div>
            </div>

            <div className="stat-card">
              <div className="stat-icon">♫</div>
              <span>YOUR LIBRARY</span>
              <strong id="songCount">{tracks.length}</strong>
              <small>Tracks added locally</small>
              <div className="stat-wave">▂ ▅ ▃ ▇ ▄ ▆ ▂ ▅ ▃</div>
            </div>
          </div>

          <div className="section-title">
            <div>
              <span className="overline">QUICK ACCESS</span>
              <h3>Your music space</h3>
            </div>
            <button className="text-button" onClick={() => setView('library')}>
              View library →
            </button>
          </div>

          <div className="quick-grid">
            <button className="quick-card" onClick={() => setView('library')}>
              <span className="quick-icon purple">♫</span>
              <b>All tracks</b>
              <small>Browse your local music</small>
            </button>
            <button className="quick-card" onClick={() => setView('visualizer')}>
              <span className="quick-icon cyan">◉</span>
              <b>Visualizer editor</b>
              <small>Build your own look</small>
            </button>
            <button className="quick-card" onClick={() => setView('templates')}>
              <span className="quick-icon orange">✦</span>
              <b>Default visualizers</b>
              <small>Animated templates & .VIZ</small>
            </button>
            <button
              className="quick-card"
              id="quickUpload"
              onClick={() => audioInputRef.current?.click()}
            >
              <span className="quick-icon pink">＋</span>
              <b>Import music</b>
              <small>Add audio from your device</small>
            </button>
          </div>

          <div className="section-title">
            <div>
              <span className="overline">JUST ADDED</span>
              <h3>Recently imported</h3>
            </div>
          </div>
          <div id="recentList" className="track-list">
            {recentHomeIndices.length ? (
              recentHomeIndices.map((idx, pos) => renderTrackRow(tracks[idx], idx, `home-${pos}`))
            ) : (
              <div className="empty-list">
                <div className="empty-icon">♫</div>
                <b>Your library is waiting</b>
                <p>Import MP3, WAV, M4A or other audio files to get started.</p>
                <button
                  className="button secondary"
                  id="emptyImport"
                  onClick={() => audioInputRef.current?.click()}
                >
                  Import music
                </button>
              </div>
            )}
          </div>
        </section>

        {/* Music Library */}
        <section className={`page${view === 'library' ? '' : ' hidden'}`} id="libraryView">
          <div className="page-heading">
            <div>
              <div className="overline">YOUR COLLECTION</div>
              <h1>Music library</h1>
              <p>All your audio, together in one place.</p>
            </div>
            <button
              className="button primary"
              id="libraryImport"
              onClick={() => audioInputRef.current?.click()}
            >
              ＋ Import tracks
            </button>
          </div>

          <div className="toolbar">
            <div className="search">
              ⌕{' '}
              <input
                id="searchInput"
                placeholder="Search tracks or artists..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <span id="libraryCount">{tracks.length} tracks</span>
          </div>

          <div className="table-head">
            <span>TRACK</span>
            <span>FORMAT</span>
            <span>DURATION</span>
            <span>ADDED</span>
            <span />
          </div>

          <div id="libraryList" className="track-list">
            {filteredTracks.length ? (
              filteredTracks.map((x) => renderTrackRow(x.t, x.i, 'lib'))
            ) : (
              <div className="empty-list">
                <div className="empty-icon">♫</div>
                <b>{tracks.length ? 'No matching tracks' : 'No tracks yet'}</b>
                <p>Import audio files from your computer.</p>
                <button
                  className="button secondary"
                  id="libraryEmptyImport"
                  onClick={() => audioInputRef.current?.click()}
                >
                  Import music
                </button>
              </div>
            )}
          </div>
        </section>

        {/* Visualizer Studio */}
        <section className={`page${view === 'visualizer' ? '' : ' hidden'}`} id="visualizerView">
          <div className="page-heading">
            <div>
              <div className="overline">CREATE · CUSTOMIZE · EXPORT</div>
              <h1>Visualizer studio</h1>
              <p>Shape the energy of your track into a moving visual.</p>
            </div>
            <button
              className="button primary"
              id="exportBtn"
              onClick={openExportModal}
            >
              Export MP4 ↗
            </button>
          </div>

          <div className="studio-layout">
            <div className="editor-main">
              <div className="canvas-stage">
                <div
                  className="canvas-frame"
                  style={{
                    aspectRatio: `${canvasWidth} / ${canvasHeight}`,
                    width: '100%',
                    maxWidth: `calc(560px * ${canvasWidth} / ${canvasHeight})`,
                  }}
                >
                  <canvas
                    ref={vizCanvasRef}
                    id="vizCanvas"
                    width={previewWidth}
                    height={previewHeight}
                  />
                  <div className="canvas-top">
                    <span className="live">
                      <i /> LIVE PREVIEW
                    </span>
                    <span id="canvasResolution">{resolutionLabel}</span>
                  </div>
                  <div className="canvas-bottom">
                    <span id="vizTrackName">
                      {(customTitle.trim() || activeTrack?.name || 'ADD A TRACK TO BEGIN').toUpperCase()}
                    </span>
                    <span id="vizClock">{fmt(currentTime)}</span>
                  </div>
                </div>
              </div>

              <div className="playerbar">
                <button id="playerPlay" className="play-circle" onClick={togglePlay}>
                  {playing ? 'Ⅱ' : '▶'}
                </button>
                <div className="nowplaying">
                  <b id="nowTitle">{activeTrack ? activeTrack.name : 'Nothing playing'}</b>
                  <small id="nowArtist">
                    {activeTrack ? `${activeTrack.format} · Local file` : 'Import audio to start'}
                  </small>
                </div>
                <span className="time" id="currentTime">
                  {fmt(currentTime)}
                </span>
                <input
                  id="seek"
                  type="range"
                  min={0}
                  max={1000}
                  value={seekValue}
                  onChange={(e) => handleSeek(Number(e.target.value))}
                />
                <span className="time" id="totalTime">
                  {fmt(totalTime)}
                </span>
                <button
                  className="iconbtn"
                  id="volumeBtn"
                  style={{ opacity: muted ? 0.4 : 1 }}
                  onClick={toggleMute}
                >
                  ◖))
                </button>
              </div>

              <div className="preset-head">
                <div>
                  <span className="overline">VISUALIZATION TEMPLATES & .VIZ</span>
                  <h3>Choose your atmosphere</h3>
                </div>
                <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                  <button
                    className="text-button"
                    onClick={() => setView('templates')}
                  >
                    Animated Gallery & .VIZ →
                  </button>
                  <button className="text-button" id="randomPreset" onClick={shufflePreset}>
                    Shuffle ↝
                  </button>
                </div>
              </div>

              {/* Direct .VIZ Project Import Bar inside Studio */}
              <div
                className={`viz-import-box${vizDragging ? ' dragging' : ''}`}
                onDragOver={(e) => {
                  e.preventDefault();
                  setVizDragging(true);
                }}
                onDragLeave={() => setVizDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setVizDragging(false);
                  void handleVizFiles(e.dataTransfer.files);
                }}
              >
                <div className="viz-import-copy">
                  <div className="viz-import-icon">✦</div>
                  <div>
                    <b>Import .VIZ Project (Background + Layers + Effects)</b>
                    <small>
                      Drop an Avee <code>.viz</code> or <code>.zip</code> project to import its
                      embedded background, artwork, bars, particles & shaders directly.
                    </small>
                  </div>
                </div>
                <div className="viz-import-actions">
                  <button
                    className="button primary"
                    type="button"
                    onClick={() => vizInputRef.current?.click()}
                  >
                    ＋ Import .VIZ Project
                  </button>
                </div>
              </div>

              {vizImportStatus && (
                <div className="active-viz-banner" style={{ borderColor: '#3dd6a0' }}>
                  <div style={{ width: '100%' }}>
                    <b style={{ color: '#a7f3d0' }}>{vizImportStatus.step}</b>
                    <div className="export-progress-track" style={{ marginTop: 6 }}>
                      <div
                        className="export-progress-fill"
                        style={{ width: `${vizImportStatus.percent}%` }}
                      />
                    </div>
                  </div>
                </div>
              )}

              {vizImportStatus && (
            <div className="active-viz-banner" style={{ borderColor: '#3dd6a0' }}>
              <div style={{ width: '100%' }}>
                <b style={{ color: '#a7f3d0' }}>{vizImportStatus.step}</b>
                <div className="export-progress-track" style={{ marginTop: 6 }}>
                  <div
                    className="export-progress-fill"
                    style={{ width: `${vizImportStatus.percent}%` }}
                  />
                </div>
              </div>
            </div>
          )}

          {vizError && (
                <div className="active-viz-banner" style={{ borderColor: '#ef4444' }}>
                  <div>
                    <b style={{ color: '#fca5a5' }}>{vizError}</b>
                  </div>
                  <button className="clear-mini" style={{ marginTop: 0 }} onClick={() => setVizError(null)}>
                    Dismiss
                  </button>
                </div>
              )}

              {activeViz && (
                <div className="active-viz-banner">
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <b>Active .VIZ Project: {activeViz.name}</b>
                    <small>
                      {activeViz.compositionsCount} compositions ·{' '}
                      {Object.keys(activeViz.assets).length} embedded assets (backgrounds/textures) ·{' '}
                      {activeViz.audioProviders.length} audio providers
                    </small>
                    {activeViz.diagnostics && activeViz.diagnostics.warnings.length > 0 && (
                      <div className="viz-diag-warn">
                        {activeViz.diagnostics.warnings.map((w, idx) => (
                          <div key={idx}>⚠ {w}</div>
                        ))}
                      </div>
                    )}
                    <div className="viz-layer-chips">
                      {activeViz.layers.slice(0, 10).map((layer) => (
                        <button
                          key={layer.id}
                          type="button"
                          className={`viz-layer-chip${layer.visible ? ' on' : ''}`}
                          onClick={() => toggleVizLayer(layer.id)}
                          title="Toggle layer visibility"
                        >
                          {layer.visible ? '●' : '○'} {layer.name}
                        </button>
                      ))}
                    </div>
                  </div>
                  <button
                    className="button secondary"
                    type="button"
                    onClick={() => applyBuiltinTemplate(styleIndex, false)}
                  >
                    Use Built-in Template
                  </button>
                </div>
              )}

              <div className="category-tabs">
                {TEMPLATE_CATEGORIES.map((cat) => (
                  <button
                    key={cat}
                    className={`cat-pill${activeCategory === cat ? ' active' : ''}`}
                    onClick={() => setActiveCategory(cat)}
                  >
                    {cat}
                  </button>
                ))}
              </div>

              <div id="presetGrid" className="preset-grid">
                {visibleTemplates.map(({ tpl, idx }) => (
                  <button
                    key={tpl.id}
                    className={`preset${!activeViz && styleIndex === idx ? ' active' : ''}`}
                    onClick={() => applyBuiltinTemplate(idx, false)}
                  >
                    <div className="preset-art" style={{ background: tpl.accentGradient }}>
                      <span>{tpl.glyph}</span>
                      <span className="preset-badge">{tpl.badge}</span>
                    </div>
                    <b>{tpl.name}</b>
                    <small>{tpl.category}</small>
                  </button>
                ))}
              </div>
            </div>

            <aside className="inspector">
              <div className="inspector-head">
                <div>
                  <span className="overline">APPEARANCE</span>
                  <h3>Customize</h3>
                </div>
                <button className="iconbtn" id="resetSettings" onClick={resetSettings}>
                  ↺
                </button>
              </div>

              <div className="field">
                <label>COLOR & RGB CUSTOMIZATION</label>
                <ColorCustomizerPanel
                  appearance={appearance}
                  vizLayers={activeViz?.layers}
                  onChange={setAppearance}
                  onReset={resetColors}
                />
              </div>

              <div className="field">
                <div className="field-row">
                  <label>ENERGY</label>
                  <b id="energyVal">{energyVal}%</b>
                </div>
                <input
                  id="energy"
                  type="range"
                  min={10}
                  max={160}
                  value={energyVal}
                  onChange={(e) => setEnergyVal(Number(e.target.value))}
                />
              </div>

              <div className="field">
                <div className="field-row">
                  <label>FREQUENCY BANDS</label>
                  <b id="bandsVal">{bands}</b>
                </div>
                <input
                  id="bands"
                  type="range"
                  min={16}
                  max={128}
                  step={8}
                  value={bands}
                  onChange={(e) => setBands(Number(e.target.value))}
                />
              </div>

              <div className="field">
                <label>ARTIST PHOTO FRAME</label>
                <select
                  value={artistFrame}
                  onChange={(e) => setArtistFrame(e.target.value as ArtistFrameStyle)}
                >
                  {ARTIST_FRAME_STYLES.map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.label}
                    </option>
                  ))}
                </select>
                <div className="upload-row">
                  <label className="upload-bg" htmlFor="coverInput">
                    ◉ <span id="coverName">{coverName}</span>
                    <b>Browse</b>
                  </label>
                  {coverName !== 'Upload artist / cover' && (
                    <button className="clear-mini" type="button" onClick={clearCover} title="Remove artist photo">
                      ✕
                    </button>
                  )}
                </div>
                {coverDims && (
                  <small style={{ color: '#8b98ae', fontSize: 10 }}>
                    Original source: {coverDims.width} × {coverDims.height} px
                  </small>
                )}
                <input
                  ref={coverInputRef}
                  id="coverInput"
                  type="file"
                  accept="image/*"
                  hidden
                  onChange={(e) => handleCoverChange(e.target.files?.[0])}
                />
              </div>

              <div className="field">
                <label>TRACK TITLE & ARTIST</label>
                <input
                  type="text"
                  placeholder={activeTrack?.name || 'Track title...'}
                  value={customTitle}
                  onChange={(e) => setCustomTitle(e.target.value)}
                />
                <input
                  type="text"
                  placeholder="Artist / Subtitle..."
                  value={customArtist}
                  onChange={(e) => setCustomArtist(e.target.value)}
                />
              </div>

              <div className="field">
                <label>DEFAULT BACKGROUND PHOTO</label>
                <select
                  value={defaultBgId}
                  onChange={(e) => setDefaultBgId(e.target.value)}
                >
                  <option value="auto">Auto (Template Default Photo)</option>
                  {DEFAULT_BACKGROUNDS.map((bg) => (
                    <option key={bg.id} value={bg.id}>
                      {bg.name}
                    </option>
                  ))}
                  <option value="none">None (Theme Gradient)</option>
                </select>
                <div className="upload-row">
                  <label className="upload-bg" htmlFor="bgInput">
                    ▧ <span id="bgName">{bgName}</span>
                    <b>Browse</b>
                  </label>
                  {bgName !== 'Upload background image' && (
                    <button className="clear-mini" type="button" onClick={clearBackground} title="Remove background">
                      ✕
                    </button>
                  )}
                </div>
                {bgDims && (
                  <small style={{ color: '#8b98ae', fontSize: 10 }}>
                    Original source: {bgDims.width} × {bgDims.height} px
                  </small>
                )}
                <select
                  value={bgFit}
                  onChange={(e) => setBgFit(e.target.value as ImageFitMode)}
                  title="Background framing mode"
                >
                  <option value="cover">Background Fit: Cover (Fill Frame)</option>
                  <option value="contain">Background Fit: Contain (No Crop)</option>
                </select>
                <input
                  ref={bgInputRef}
                  id="bgInput"
                  type="file"
                  accept="image/*"
                  hidden
                  onChange={(e) => handleBackgroundChange(e.target.files?.[0])}
                />
              </div>

              <div className="field">
                <label>CANVAS FORMAT</label>
                <select
                  id="format"
                  value={format}
                  onChange={(e) => setFormat(e.target.value)}
                >
                  <option value="1280x720">Landscape · 16:9</option>
                  <option value="1920x1080">Full HD · 16:9</option>
                  <option value="1080x1080">Square · 1:1</option>
                  <option value="1080x1920">Portrait · 9:16</option>
                </select>
              </div>

              <div className="field">
                <label>OVERLAY</label>
                <label className="checkline">
                  <input
                    id="showTitle"
                    type="checkbox"
                    checked={showTitle}
                    onChange={(e) => setShowTitle(e.target.checked)}
                  />{' '}
                  Show track title
                </label>
                <label className="checkline">
                  <input
                    id="showWave"
                    type="checkbox"
                    checked={showWave}
                    onChange={(e) => setShowWave(e.target.checked)}
                  />{' '}
                  Show waveform accent
                </label>
                <label className="checkline">
                  <input
                    id="showProgress"
                    type="checkbox"
                    checked={showProgress}
                    onChange={(e) => setShowProgress(e.target.checked)}
                  />{' '}
                  Show progress bar
                </label>
              </div>

              <div className="inspector-note">
                <b>✦ Creative note</b>
                <p>
                  Your changes update the live canvas instantly. Export captures the audio and
                  animation together.
                </p>
              </div>
            </aside>
          </div>
        </section>

        {/* Default Visualizers & VIZ Import */}
        <section className={`page${view === 'templates' ? '' : ' hidden'}`} id="templatesView">
          <div className="page-heading">
            <div>
              <div className="overline">ANIMATED TEMPLATES & .VIZ PROJECTS</div>
              <h1>Default visualizers</h1>
              <p>
                Preview animated visualizer templates with backgrounds, or import a complete{' '}
                <code>.viz</code> project for your music.
              </p>
            </div>
            <button
              className="button primary"
              type="button"
              onClick={() => vizInputRef.current?.click()}
            >
              ＋ Import .VIZ Project
            </button>
          </div>

          {/* Dedicated VIZ Project Import Section */}
          <div
            className={`viz-import-box${vizDragging ? ' dragging' : ''}`}
            onDragOver={(e) => {
              e.preventDefault();
              setVizDragging(true);
            }}
            onDragLeave={() => setVizDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setVizDragging(false);
              void handleVizFiles(e.dataTransfer.files);
            }}
          >
            <div className="viz-import-copy">
              <div className="viz-import-icon">✦</div>
              <div>
                <b>Import .VIZ Project Package</b>
                <small>
                  Drag & drop <code>.viz</code> / <code>.zip</code> files to load embedded
                  backgrounds, logos, particle textures, and beat-reactive layers automatically.
                </small>
              </div>
            </div>
            <div className="viz-import-actions">
              <button
                className="button secondary"
                type="button"
                onClick={() => vizInputRef.current?.click()}
              >
                Browse .viz / .zip
              </button>
              <button
                className="button primary"
                type="button"
                onClick={() => setView('visualizer')}
              >
                Open Studio ↗
              </button>
            </div>
          </div>

          {vizImportStatus && (
            <div className="active-viz-banner" style={{ borderColor: '#3dd6a0' }}>
              <div style={{ width: '100%' }}>
                <b style={{ color: '#a7f3d0' }}>{vizImportStatus.step}</b>
                <div className="export-progress-track" style={{ marginTop: 6 }}>
                  <div
                    className="export-progress-fill"
                    style={{ width: `${vizImportStatus.percent}%` }}
                  />
                </div>
              </div>
            </div>
          )}

          {vizError && (
            <div className="active-viz-banner" style={{ borderColor: '#ef4444' }}>
              <div>
                <b style={{ color: '#fca5a5' }}>{vizError}</b>
              </div>
              <button className="clear-mini" style={{ marginTop: 0 }} onClick={() => setVizError(null)}>
                Dismiss
              </button>
            </div>
          )}

          {importedVizProjects.length > 0 && (
            <>
              <div className="section-title" style={{ marginTop: 14 }}>
                <div>
                  <span className="overline">YOUR IMPORTED PROJECTS</span>
                  <h3>Imported .VIZ Packages ({importedVizProjects.length})</h3>
                </div>
              </div>
              <div className="viz-pack-grid" style={{ marginBottom: 24 }}>
                {importedVizProjects.map((pkg) => {
                  const isActive = activeViz?.id === pkg.id;
                  return (
                    <button
                      key={pkg.id}
                      type="button"
                      className={`viz-pack-card${isActive ? ' active' : ''}`}
                      onClick={() => activateVizPackage(pkg, pkg.id, true)}
                    >
                      <div
                        className="viz-pack-swatch"
                        style={{ background: 'linear-gradient(135deg, #a78bfa, #38bdf8)' }}
                      >
                        ✦
                      </div>
                      <div style={{ minWidth: 0 }}>
                        <b>{pkg.name}</b>
                        <small>
                          {pkg.compositionsCount} comps · {Object.keys(pkg.assets).length} assets
                        </small>
                      </div>
                    </button>
                  );
                })}
              </div>
            </>
          )}

          {/* Animated Default Visualizer Templates */}
          <div className="section-title" style={{ marginTop: 12 }}>
            <div>
              <span className="overline">LIVE ANIMATED PREVIEWS</span>
              <h3>Default Visualizer Templates ({VISUALIZER_TEMPLATES.length})</h3>
            </div>
          </div>

          <div className="category-tabs">
            {TEMPLATE_CATEGORIES.map((cat) => (
              <button
                key={cat}
                className={`cat-pill${defaultGalleryCategory === cat ? ' active' : ''}`}
                onClick={() => setDefaultGalleryCategory(cat)}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="anim-template-grid">
            {defaultGalleryTemplates.map(({ tpl, idx }) => {
              const isActive = !activeViz && styleIndex === idx;
              return (
                <div className={`anim-card${isActive ? ' active' : ''}`} key={tpl.id}>
                  <div className="anim-card-canvas">
                    <canvas
                      ref={(el) => {
                        previewCanvasRefs.current[tpl.id] = el;
                      }}
                      width={280}
                      height={158}
                    />
                    <span className="anim-card-pill">{tpl.badge}</span>
                  </div>
                  <div className="anim-card-meta">
                    <div style={{ minWidth: 0 }}>
                      <b>{tpl.name}</b>
                      <small>{tpl.category} · Animated Backdrop</small>
                    </div>
                    <button
                      type="button"
                      className="anim-apply-btn"
                      onClick={() => applyBuiltinTemplate(idx, true)}
                    >
                      {isActive ? 'Active ✓' : 'Apply →'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* 30 Bundled AVEE .VIZ Pack Presets */}
          <div className="section-title" style={{ marginTop: 32 }}>
            <div>
              <span className="overline">BUNDLED .VIZ TEMPLATE PACK</span>
              <h3>AVEE .VIZ Templates ({VIZ_PACK_PRESETS.length})</h3>
            </div>
          </div>

          <div className="viz-pack-grid">
            {VIZ_PACK_PRESETS.map((preset) => {
              const isActive = activeVizPresetId === preset.id;
              const isLoading = loadingVizId === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  className={`viz-pack-card${isActive ? ' active' : ''}`}
                  onClick={() => void loadVizPackPreset(preset, true)}
                >
                  <div
                    className="viz-pack-swatch"
                    style={{
                      background: `linear-gradient(135deg, ${preset.primaryColor}, ${preset.secondaryColor})`,
                    }}
                  >
                    {isLoading ? '…' : '◈'}
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <b>{preset.name}</b>
                    <small>{isLoading ? 'Loading .viz…' : 'AVEE .viz · Full layers'}</small>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Media Downloader (Compliant YouTube / Instagram / Direct Media) */}
        <section className={`page${view === 'downloader' ? '' : ' hidden'}`} id="downloaderView">
          <div className="page-heading">
            <div>
              <div className="overline">AUTHORIZED MEDIA TOOLS</div>
              <h1>Media downloader</h1>
              <p>
                Inspect YouTube/Instagram links via official endpoints, check restrictions, and
                import authorized direct media into Studio.
              </p>
            </div>
          </div>
          <MediaDownloaderView onImportAudioFile={handleImportDownloadedAudio} />
        </section>

        {/* Playlists */}
        <section className={`page${view === 'playlists' ? '' : ' hidden'}`} id="playlistsView">
          <div className="page-heading">
            <div>
              <div className="overline">CURATE YOUR SOUND</div>
              <h1>Playlists</h1>
              <p>Make collections for every mood.</p>
            </div>
            <button className="button primary" id="newPlaylist" onClick={createPlaylist}>
              ＋ New playlist
            </button>
          </div>
          <div id="playlistGrid" className="playlist-grid">
            {playlists.length ? (
              playlists.map((p, idx) => (
                <div className="playlist-card" key={`${p.name}-${idx}`}>
                  <div className="cover">♫</div>
                  <b>{p.name}</b>
                  <p>{p.tracks.length} tracks · Your collection</p>
                  <button
                    className="button secondary"
                    onClick={() =>
                      alert(
                        p.name +
                          '\n' +
                          (p.tracks.map((i) => tracks[i]?.name).join('\n') || 'No tracks added yet')
                      )
                    }
                  >
                    View playlist
                  </button>
                </div>
              ))
            ) : (
              <div className="empty-list">
                <div className="empty-icon">▤</div>
                <b>No playlists created</b>
                <p>Create a playlist to organize your favorite tracks.</p>
              </div>
            )}
          </div>
        </section>

        {/* Recently Played */}
        <section className={`page${view === 'recent' ? '' : ' hidden'}`} id="recentView">
          <div className="page-heading">
            <div>
              <div className="overline">YOUR LISTENING HISTORY</div>
              <h1>Recently played</h1>
            </div>
          </div>
          <div id="recentFull" className="track-list">
            {recentFullIndices.length ? (
              recentFullIndices.map((idx, pos) => renderTrackRow(tracks[idx], idx, `rec-${pos}`))
            ) : (
              <div className="empty-list">
                <div className="empty-icon">◷</div>
                <b>No listening history</b>
                <p>Played tracks will appear here.</p>
              </div>
            )}
          </div>
        </section>

        {/* Favorites */}
        <section className={`page${view === 'favorites' ? '' : ' hidden'}`} id="favoritesView">
          <div className="page-heading">
            <div>
              <div className="overline">SAVED FOR LATER</div>
              <h1>Favorites</h1>
            </div>
          </div>
          <div id="favoriteList" className="track-list">
            {favoriteIndices.length ? (
              favoriteIndices.map((idx, pos) => renderTrackRow(tracks[idx], idx, `fav-${pos}`))
            ) : (
              <div className="empty-list">
                <div className="empty-icon">♡</div>
                <b>No favorites yet</b>
                <p>Tap the heart on a track to save it.</p>
              </div>
            )}
          </div>
        </section>
      </main>

      <footer className="mini-player">
        <div className="mini-track">
          <div className="mini-cover">♫</div>
          <div>
            <b id="miniTitle">{activeTrack ? activeTrack.name : 'No track selected'}</b>
            <small id="miniArtist">{activeTrack ? 'Local audio' : 'Musico Studio'}</small>
          </div>
          <button
            id="favoriteBtn"
            className="heart"
            onClick={() => toggleFavorite(current)}
          >
            {current >= 0 && favorites.has(current) ? '♥' : '♡'}
          </button>
        </div>

        <div className="mini-controls">
          <div className="mini-buttons">
            <button id="prevBtn" onClick={handlePrev}>
              |◀
            </button>
            <button id="miniPlay" className="mini-play" onClick={togglePlay}>
              {playing ? 'Ⅱ' : '▶'}
            </button>
            <button id="nextBtn" onClick={handleNext}>
              ▶|
            </button>
          </div>
          <div className="mini-progress">
            <span id="miniProgress" style={{ width: `${seekValue / 10}%` }} />
          </div>
        </div>

        <div className="mini-extra">
          <span id="miniTime">
            {fmt(currentTime)} / {fmt(totalTime)}
          </span>
          <button
            id="openVisualizer"
            className="button tiny"
            onClick={() => setView('visualizer')}
          >
            Visualizer ↗
          </button>
        </div>
      </footer>

      <input
        ref={audioInputRef}
        id="audioInput"
        type="file"
        accept="audio/*"
        multiple
        hidden
        onChange={(e) => {
          handleAudioFiles(e.target.files);
          e.target.value = '';
        }}
      />
      <input
        ref={vizInputRef}
        id="vizInput"
        type="file"
        accept=".viz,.zip"
        multiple
        hidden
        onChange={(e) => {
          void handleVizFiles(e.target.files);
          e.target.value = '';
        }}
      />

      <ExportModal
        isOpen={exportModalOpen}
        defaultTitle={customTitle.trim() || activeTrack?.name || 'musico-visualizer'}
        durationSec={totalTime || activeTrack?.duration || 30}
        defaultBackgroundId={defaultBgId}
        progress={exportProgress}
        previewMedia={exportPreviewMedia}
        onClose={() => setExportModalOpen(false)}
        onStartExport={(s) => void handleStartExport(s)}
        onCancelExport={() => exportAbortRef.current?.abort()}
      />
    </div>
  );
}
