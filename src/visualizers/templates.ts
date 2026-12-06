import type { AppearanceSettings } from '../types/appearance';
import {
  type ImageFitMode,
  computeImagePlacement,
  drawBackgroundImageHighQuality,
  getIntrinsicDimensions,
  isImageReady,
} from '../utils/imagePlacement';
import { getDefaultArtistImage, getDefaultBackgroundImage } from './backgrounds';

export type TemplateCategory = 'All' | 'Spectrum' | '3D & Tunnel' | 'Retro' | 'Minimal' | 'FX';

export type ArtistFrameStyle = 'circle' | 'vinyl' | 'card' | 'hexagon' | 'glass' | 'none';

export const ARTIST_FRAME_STYLES: ReadonlyArray<{ id: ArtistFrameStyle; label: string }> = [
  { id: 'circle', label: 'Circle Glow Frame' },
  { id: 'vinyl', label: 'Vinyl Disc Frame' },
  { id: 'card', label: 'Album Card Frame' },
  { id: 'hexagon', label: 'Hexagon Neon Frame' },
  { id: 'glass', label: 'Glass Badge Frame' },
  { id: 'none', label: 'Hidden' },
];

export interface ColorTheme {
  id: string;
  primary: string;
  secondary: string;
  bgTop: string;
  bgBottom: string;
  waveformColor?: string;
  spectrumColor?: string;
  particleColor?: string;
  glowColor?: string;
  gradientStart?: string;
  gradientEnd?: string;
  useGradient?: boolean;
}

export function buildThemeFromAppearance(a: AppearanceSettings): ColorTheme {
  const sec = a.useGradient ? a.gradientEnd || a.secondary : a.primary;
  return {
    id: 'custom',
    primary: a.spectrum || a.primary,
    secondary: sec,
    bgTop: a.primary,
    bgBottom: a.background,
    waveformColor: a.waveform,
    spectrumColor: a.spectrum,
    particleColor: a.particle,
    glowColor: a.glow,
    gradientStart: a.gradientStart,
    gradientEnd: a.gradientEnd,
    useGradient: a.useGradient,
  };
}

export interface VisualizerTemplate {
  id: string;
  name: string;
  category: Exclude<TemplateCategory, 'All'>;
  glyph: string;
  badge: string;
  defaultBgId: string;
  accentGradient: string;
}

export interface RenderFrameParams {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  templateIndex: number;
  freqData: Uint8Array;
  timeData: Uint8Array;
  theme: ColorTheme;
  energy: number;
  bands: number;
  bgImage: HTMLImageElement | null;
  bgFit?: ImageFitMode;
  disableDefaultBg?: boolean;
  coverImage: HTMLImageElement | null;
  artistFrame?: ArtistFrameStyle;
  trackTitle: string;
  artistName: string;
  progress: number; // 0..1
  currentTimeLabel: string;
  totalTimeLabel: string;
  showTitle: boolean;
  showWave: boolean;
  showProgress: boolean;
  isPlaying: boolean;
  heroMode?: boolean;
  exportMode?: boolean;
  nowMs: number;
}

export const TEMPLATE_CATEGORIES: ReadonlyArray<TemplateCategory> = [
  'All',
  'Spectrum',
  '3D & Tunnel',
  'Retro',
  'Minimal',
  'FX',
];

export const COLOR_THEMES: ReadonlyArray<ColorTheme> = [
  {
    id: 'violet',
    primary: '#a78bfa',
    secondary: '#38bdf8',
    bgTop: '#17132a',
    bgBottom: '#0b1020',
  },
  {
    id: 'teal',
    primary: '#31d6c5',
    secondary: '#6da8ff',
    bgTop: '#0b1f29',
    bgBottom: '#08101c',
  },
  {
    id: 'pink',
    primary: '#ff6aa9',
    secondary: '#a78bfa',
    bgTop: '#291125',
    bgBottom: '#0c0e1b',
  },
  {
    id: 'amber',
    primary: '#ffb65e',
    secondary: '#ff5e7e',
    bgTop: '#261710',
    bgBottom: '#0b0e18',
  },
  {
    id: 'blue',
    primary: '#6da8ff',
    secondary: '#31d6c5',
    bgTop: '#0f1b33',
    bgBottom: '#080c16',
  },
  {
    id: 'mono',
    primary: '#f1f3fa',
    secondary: '#9aa4ba',
    bgTop: '#161923',
    bgBottom: '#080a10',
  },
];

export const VISUALIZER_TEMPLATES: ReadonlyArray<VisualizerTemplate> = [
  {
    id: 'neon-spectrum',
    name: 'Neon Audio Spectrum',
    category: 'Spectrum',
    glyph: '◉',
    badge: 'POPULAR',
    defaultBgId: 'studio-stage',
    accentGradient: 'radial-gradient(circle at 50% 60%, #7c3aed88, #0f172a 72%)',
  },
  {
    id: 'electro-beat',
    name: 'Electro Beat Spectrum',
    category: 'Spectrum',
    glyph: '✦',
    badge: 'TRAP / EDM',
    defaultBgId: 'neon-city',
    accentGradient: 'radial-gradient(circle at 50% 50%, #06b6d477, #111827 72%)',
  },
  {
    id: 'turntable-vinyl',
    name: 'Turntable Vinyl',
    category: 'Retro',
    glyph: '◎',
    badge: 'VINYL',
    defaultBgId: 'dark-concrete',
    accentGradient: 'radial-gradient(circle at 50% 50%, #f59e0b66, #141622 72%)',
  },
  {
    id: 'retro-cassette',
    name: 'Retro Cassette',
    category: 'Retro',
    glyph: '📼',
    badge: '80s TAPE',
    defaultBgId: 'neon-city',
    accentGradient: 'linear-gradient(135deg, #ec489955, #1e1b4b 75%)',
  },
  {
    id: 'retro-boombox',
    name: 'Retro Boombox',
    category: 'Retro',
    glyph: '◫',
    badge: 'BASS CONES',
    defaultBgId: 'studio-stage',
    accentGradient: 'radial-gradient(circle at 50% 55%, #8b5cf666, #101420 75%)',
  },
  {
    id: 'galactic-tunnel',
    name: 'Galactic Ride Tunnel',
    category: '3D & Tunnel',
    glyph: '✺',
    badge: '3D WARP',
    defaultBgId: 'cosmic-nebula',
    accentGradient: 'radial-gradient(circle at 50% 50%, #3b82f677, #090d1a 72%)',
  },
  {
    id: 'cubic-beats',
    name: '3D Cubic Beats',
    category: '3D & Tunnel',
    glyph: '▦',
    badge: '3D BARS',
    defaultBgId: 'dark-concrete',
    accentGradient: 'linear-gradient(155deg, #6366f177, #0d111c 75%)',
  },
  {
    id: 'spinning-sphere',
    name: 'Spinning Sphere',
    category: '3D & Tunnel',
    glyph: '◌',
    badge: '3D ORB',
    defaultBgId: 'cosmic-nebula',
    accentGradient: 'radial-gradient(circle at 50% 50%, #2dd4bf66, #0d1322 72%)',
  },
  {
    id: 'album-promo',
    name: 'Minimal Album Promo',
    category: 'Minimal',
    glyph: '▤',
    badge: 'CLEAN',
    defaultBgId: 'liquid-velvet',
    accentGradient: 'linear-gradient(145deg, #64748b55, #0f172a 75%)',
  },
  {
    id: 'smooth-gradient-eq',
    name: 'Smooth Gradient EQ',
    category: 'Minimal',
    glyph: '▥',
    badge: 'REFLECTIVE',
    defaultBgId: 'liquid-velvet',
    accentGradient: 'linear-gradient(180deg, #a855f766, #0b1120 75%)',
  },
  {
    id: 'podcast-mic',
    name: 'Podcast & Voice Wave',
    category: 'Minimal',
    glyph: '🎙',
    badge: 'PODCAST',
    defaultBgId: 'dark-concrete',
    accentGradient: 'linear-gradient(135deg, #14b8a655, #101726 75%)',
  },
  {
    id: 'abstract-neon-lines',
    name: 'Abstract Neon Lines',
    category: 'Spectrum',
    glyph: '≋',
    badge: 'RIBBON',
    defaultBgId: 'cosmic-nebula',
    accentGradient: 'linear-gradient(135deg, #38bdf866, #1e1b4b 75%)',
  },
  {
    id: 'ripple-beats',
    name: 'Ripple Beats',
    category: 'FX',
    glyph: '⊙',
    badge: 'PULSE',
    defaultBgId: 'liquid-velvet',
    accentGradient: 'radial-gradient(circle at 50% 50%, #f43f5e66, #0f1320 72%)',
  },
  {
    id: 'dark-lightning',
    name: 'Dark Lightning',
    category: 'FX',
    glyph: '⚡',
    badge: 'ELECTRIC',
    defaultBgId: 'studio-stage',
    accentGradient: 'radial-gradient(circle at 50% 50%, #60a5fa77, #0a0d17 72%)',
  },
  {
    id: 'dynamic-glitch',
    name: 'Dynamic Glitch RGB',
    category: 'FX',
    glyph: '╱',
    badge: 'GLITCH',
    defaultBgId: 'neon-city',
    accentGradient: 'linear-gradient(120deg, #f43f5e55, #06b6d455 55%, #0a0d16)',
  },
  {
    id: 'lcd-matrix',
    name: 'LCD Screen Matrix',
    category: 'FX',
    glyph: '⠿',
    badge: 'LED VU',
    defaultBgId: 'dark-concrete',
    accentGradient: 'linear-gradient(180deg, #22c55e55, #0b131d 75%)',
  },
  {
    id: 'synthwave-horizon',
    name: 'Synthwave Horizon',
    category: '3D & Tunnel',
    glyph: '🌅',
    badge: 'SYNTHWAVE',
    defaultBgId: 'sunset-mountains',
    accentGradient: 'linear-gradient(180deg, #f9731655, #7e22ce55 52%, #090d1a)',
  },
  {
    id: 'solar-eclipse',
    name: 'Solar Flare Eclipse',
    category: 'Spectrum',
    glyph: '☀',
    badge: 'ECLIPSE',
    defaultBgId: 'sunset-mountains',
    accentGradient: 'radial-gradient(circle at 50% 50%, #fbbf2477, #1a0b12 72%)',
  },
  {
    id: 'hexagon-reactor',
    name: 'Hexagon Reactor',
    category: '3D & Tunnel',
    glyph: '⬡',
    badge: 'GEOMETRIC',
    defaultBgId: 'cosmic-nebula',
    accentGradient: 'radial-gradient(circle at 50% 50%, #10b98166, #0a121d 72%)',
  },
  {
    id: 'cyber-mirror-halo',
    name: 'Cyber Mirror Halo',
    category: 'Spectrum',
    glyph: '◈',
    badge: 'MIRROR',
    defaultBgId: 'neon-city',
    accentGradient: 'radial-gradient(circle at 50% 50%, #a855f766, #0c1020 75%)',
  },
  {
    id: 'orbital-dna',
    name: 'Orbital DNA Wave',
    category: 'Minimal',
    glyph: '🧬',
    badge: 'HELIX',
    defaultBgId: 'cosmic-nebula',
    accentGradient: 'linear-gradient(135deg, #06b6d455, #14172a 75%)',
  },
  {
    id: 'prism-kaleidoscope',
    name: 'Prism Kaleidoscope',
    category: 'FX',
    glyph: '❄',
    badge: 'PRISM',
    defaultBgId: 'liquid-velvet',
    accentGradient: 'radial-gradient(circle at 50% 50%, #ec489966, #0b1020 72%)',
  },
  {
    id: 'aurora-curtain',
    name: 'Aurora Curtain',
    category: 'Minimal',
    glyph: '〰',
    badge: 'AURORA',
    defaultBgId: 'sunset-mountains',
    accentGradient: 'linear-gradient(180deg, #34d39955, #0e172a 75%)',
  },
  {
    id: 'bass-arena',
    name: 'Bass Shockwave Arena',
    category: 'FX',
    glyph: '⚡',
    badge: 'ARENA',
    defaultBgId: 'studio-stage',
    accentGradient: 'linear-gradient(160deg, #38bdf866, #111322 75%)',
  },
];

function computeBandMetrics(
  freqData: Uint8Array,
  isPlaying: boolean,
  nowMs: number,
  energy: number
) {
  let bassSum = 0;
  let midSum = 0;
  let highSum = 0;

  const bassEnd = Math.min(12, freqData.length);
  const midEnd = Math.min(48, freqData.length);
  const highEnd = Math.min(110, freqData.length);

  for (let i = 0; i < bassEnd; i++) bassSum += freqData[i] || 0;
  for (let i = bassEnd; i < midEnd; i++) midSum += freqData[i] || 0;
  for (let i = midEnd; i < highEnd; i++) highSum += freqData[i] || 0;

  let bass = bassEnd ? bassSum / (bassEnd * 255) : 0;
  let mid = midEnd > bassEnd ? midSum / ((midEnd - bassEnd) * 255) : 0;
  let high = highEnd > midEnd ? highSum / ((highEnd - midEnd) * 255) : 0;

  const t = nowMs * 0.001;
  // Gentle ambient fallback when paused/idle so every template preview looks alive
  if (!isPlaying || (bass < 0.01 && mid < 0.01)) {
    bass = 0.24 + 0.14 * Math.sin(t * 2.6) + 0.06 * Math.sin(t * 5.2);
    mid = 0.2 + 0.1 * Math.cos(t * 3.1);
    high = 0.15 + 0.08 * Math.sin(t * 4.4);
  }

  return {
    bass: Math.min(1.5, bass * energy),
    mid: Math.min(1.5, mid * energy),
    high: Math.min(1.5, high * energy),
    t,
  };
}

function getSpectrumValue(
  freqData: Uint8Array,
  idx: number,
  total: number,
  isPlaying: boolean,
  t: number
): number {
  const mappedIdx = Math.min(freqData.length - 1, Math.floor((idx / Math.max(1, total)) * 96));
  const raw = (freqData[mappedIdx] || 0) / 255;
  if (isPlaying && raw > 0.01) return raw;
  const wave1 = 0.28 + 0.22 * Math.sin(idx * 0.35 + t * 3.2);
  const wave2 = 0.14 * Math.cos(idx * 0.7 - t * 2.1);
  return Math.max(0.05, Math.min(0.85, wave1 + wave2));
}

function drawRoundedRect(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  c.beginPath();
  c.moveTo(x + radius, y);
  c.arcTo(x + w, y, x + w, y + h, radius);
  c.arcTo(x + w, y + h, x, y + h, radius);
  c.arcTo(x, y + h, x, y, radius);
  c.arcTo(x, y, x + w, y, radius);
  c.closePath();
}

function drawFramedArtistPhoto(
  c: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  photo: HTMLImageElement | null,
  theme: ColorTheme,
  frameStyle: ArtistFrameStyle,
  rotationRad = 0,
  labelText = 'MUSICO',
  artistText = 'ARTIST'
) {
  if (frameStyle === 'none') return;
  const img = photo || getDefaultArtistImage();

  const drawImgInsidePath = (clipFn: () => void, size: number, rot = 0) => {
    c.save();
    c.translate(cx, cy);
    if (rot) c.rotate(rot);
    clipFn();
    c.clip();
    if (isImageReady(img)) {
      const dims = getIntrinsicDimensions(img)!;
      const rect = computeImagePlacement(dims.width, dims.height, size, size, 'cover');
      c.imageSmoothingEnabled = true;
      c.imageSmoothingQuality = 'high';
      c.drawImage(
        img,
        0,
        0,
        dims.width,
        dims.height,
        rect.dx - size / 2,
        rect.dy - size / 2,
        rect.dw,
        rect.dh
      );
    } else {
      const grad = c.createLinearGradient(-size / 2, -size / 2, size / 2, size / 2);
      grad.addColorStop(0, theme.primary);
      grad.addColorStop(1, '#181c2e');
      c.fillStyle = grad;
      c.fillRect(-size / 2, -size / 2, size, size);
      c.fillStyle = 'rgba(255,255,255,0.92)';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.font = `700 ${Math.max(14, size * 0.25)}px "Space Grotesk", sans-serif`;
      c.fillText('♫', 0, -size * 0.04);
      c.font = `600 ${Math.max(8, size * 0.08)}px "DM Sans", sans-serif`;
      c.fillStyle = 'rgba(255,255,255,0.75)';
      c.fillText(labelText.slice(0, 12).toUpperCase(), 0, size * 0.2);
    }
    c.restore();
  };

  if (frameStyle === 'hexagon') {
    const hexPath = (r: number) => {
      c.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 - Math.PI / 2;
        const px = Math.cos(a) * r;
        const py = Math.sin(a) * r;
        if (i === 0) c.moveTo(px, py);
        else c.lineTo(px, py);
      }
      c.closePath();
    };
    drawImgInsidePath(() => hexPath(radius), radius * 2.1, rotationRad);
    c.save();
    c.translate(cx, cy);
    c.strokeStyle = theme.primary;
    c.shadowColor = theme.primary;
    c.shadowBlur = 14;
    c.lineWidth = Math.max(2.5, radius * 0.045);
    hexPath(radius);
    c.stroke();
    c.restore();
    return;
  }

  if (frameStyle === 'card' || frameStyle === 'glass') {
    const size = radius * 1.85;
    const x = cx - size / 2;
    const y = cy - size / 2;
    const pad = size * 0.08;
    const cardH = frameStyle === 'card' ? size + size * 0.2 : size;
    c.save();
    c.fillStyle = frameStyle === 'glass' ? 'rgba(15, 22, 38, 0.72)' : 'rgba(241, 245, 249, 0.94)';
    c.strokeStyle = frameStyle === 'glass' ? theme.primary : 'rgba(255,255,255,0.9)';
    c.lineWidth = 2;
    c.shadowColor = 'rgba(0,0,0,0.5)';
    c.shadowBlur = 22;
    drawRoundedRect(c, x - pad, y - pad, size + pad * 2, cardH + pad * 2, 12);
    c.fill();
    c.shadowBlur = 0;
    c.stroke();
    c.restore();

    drawImgInsidePath(() => drawRoundedRect(c, -size / 2, -size / 2, size, size, 8), size, 0);

    if (frameStyle === 'card') {
      c.save();
      c.fillStyle = '#0f172a';
      c.textAlign = 'center';
      c.font = `700 ${Math.max(9, size * 0.09)}px "Space Grotesk", sans-serif`;
      c.fillText(artistText.slice(0, 18), cx, y + size + size * 0.14);
      c.restore();
    }
    return;
  }

  if (frameStyle === 'vinyl') {
    c.save();
    c.fillStyle = '#0d0f15';
    c.strokeStyle = theme.primary;
    c.lineWidth = 2;
    c.beginPath();
    c.arc(cx, cy, radius * 1.08, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    c.restore();
    drawImgInsidePath(() => {
      c.beginPath();
      c.arc(0, 0, radius * 0.84, 0, Math.PI * 2);
    }, radius * 1.72, rotationRad);
    c.save();
    c.fillStyle = '#f8fafc';
    c.beginPath();
    c.arc(cx, cy, Math.max(3, radius * 0.08), 0, Math.PI * 2);
    c.fill();
    c.restore();
    return;
  }

  // Default 'circle' glow frame
  drawImgInsidePath(() => {
    c.beginPath();
    c.arc(0, 0, radius, 0, Math.PI * 2);
  }, radius * 2, rotationRad);

  c.save();
  c.strokeStyle = theme.primary;
  c.shadowColor = theme.primary;
  c.shadowBlur = 14;
  c.lineWidth = Math.max(2.5, radius * 0.045);
  c.beginPath();
  c.arc(cx, cy, radius, 0, Math.PI * 2);
  c.stroke();
  c.restore();
}

function drawCoverSquare(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  coverImage: HTMLImageElement | null,
  theme: ColorTheme,
  radius = 16
) {
  c.save();
  drawRoundedRect(c, x, y, size, size, radius);
  c.clip();

  if (isImageReady(coverImage)) {
    const dims = getIntrinsicDimensions(coverImage)!;
    const rect = computeImagePlacement(dims.width, dims.height, size, size, 'cover');
    c.imageSmoothingEnabled = true;
    c.imageSmoothingQuality = 'high';
    c.drawImage(
      coverImage,
      0,
      0,
      dims.width,
      dims.height,
      x + rect.dx,
      y + rect.dy,
      rect.dw,
      rect.dh
    );
  } else {
    const grad = c.createLinearGradient(x, y, x + size, y + size);
    grad.addColorStop(0, theme.primary);
    grad.addColorStop(0.55, '#2b2248');
    grad.addColorStop(1, theme.secondary);
    c.fillStyle = grad;
    c.fillRect(x, y, size, size);

    c.fillStyle = 'rgba(255,255,255,0.9)';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = `700 ${Math.max(20, size * 0.3)}px "Space Grotesk", sans-serif`;
    c.fillText('♫', x + size / 2, y + size / 2);
  }
  c.restore();

  c.save();
  c.strokeStyle = 'rgba(255,255,255,0.18)';
  c.lineWidth = 2;
  drawRoundedRect(c, x, y, size, size, radius);
  c.stroke();
  c.restore();
}

function drawBackdrop(
  c: CanvasRenderingContext2D,
  w: number,
  h: number,
  bgImage: HTMLImageElement | null,
  bgFit: ImageFitMode,
  theme: ColorTheme,
  bass: number,
  t: number
) {
  c.clearRect(0, 0, w, h);
  if (isImageReady(bgImage)) {
    drawBackgroundImageHighQuality(c, bgImage, w, h, bgFit, theme.bgBottom || '#070912');
  } else {
    const gr = c.createRadialGradient(
      w * (0.5 + Math.sin(t * 0.35) * 0.08),
      h * (0.45 + Math.cos(t * 0.28) * 0.06),
      w * 0.05,
      w * 0.5,
      h * 0.5,
      Math.max(w, h) * 0.82
    );
    gr.addColorStop(0, theme.bgTop);
    gr.addColorStop(1, theme.bgBottom);
    c.fillStyle = gr;
    c.fillRect(0, 0, w, h);

    // Animated starfield & soft drifting bokeh background
    for (let i = 0; i < 26; i++) {
      const sx = ((i * 4219 + t * (8 + (i % 4) * 4)) % w + w) % w;
      const sy = ((i * 2381 + Math.sin(t * 0.5 + i) * 14) % h + h) % h;
      c.fillStyle = i % 3 === 0 ? (theme.particleColor || theme.secondary) : theme.primary;
      c.globalAlpha = 0.14 + 0.14 * Math.sin(t * 1.5 + i);
      c.beginPath();
      c.arc(sx, sy, 1 + (i % 3) * 0.8, 0, Math.PI * 2);
      c.fill();
    }
    c.globalAlpha = 1;
  }

  // Subtle reactive ambient glow
  const glowColor = theme.glowColor || theme.primary;
  const glowAlpha = Math.min(0.28, 0.06 + bass * 0.15);
  const amb = c.createRadialGradient(w / 2, h / 2, 10, w / 2, h / 2, Math.max(w, h) * 0.48);
  amb.addColorStop(0, `${glowColor}${Math.round(glowAlpha * 255).toString(16).padStart(2, '0')}`);
  amb.addColorStop(1, 'rgba(0,0,0,0)');
  c.fillStyle = amb;
  c.fillRect(0, 0, w, h);
}

export function renderVisualizerFrame(params: RenderFrameParams): void {
  const {
    ctx: c,
    width: w,
    height: h,
    templateIndex,
    freqData,
    timeData,
    theme: rawTheme,
    energy,
    bands,
    bgImage,
    coverImage,
    trackTitle,
    artistName,
    progress,
    currentTimeLabel,
    totalTimeLabel,
    showTitle,
    showWave,
    showProgress,
    isPlaying,
    heroMode = false,
    exportMode = false,
    nowMs,
  } = params;

  const shadowAmt = (px: number) => (exportMode ? 0 : heroMode ? Math.min(12, px) : px);

  const template = VISUALIZER_TEMPLATES[templateIndex] || VISUALIZER_TEMPLATES[0];
  const theme: ColorTheme = {
    ...rawTheme,
    primary: rawTheme.spectrumColor || rawTheme.gradientStart || rawTheme.primary,
    secondary:
      rawTheme.useGradient === false
        ? rawTheme.spectrumColor || rawTheme.primary
        : rawTheme.gradientEnd || rawTheme.secondary,
    bgTop: rawTheme.id === 'custom' ? `${rawTheme.bgTop}38` : rawTheme.bgTop,
  };
  const artistFrame: ArtistFrameStyle = params.artistFrame || 'circle';
  const effectiveBg = bgImage || (params.disableDefaultBg ? null : getDefaultBackgroundImage(template.defaultBgId));
  const effectivePhoto = coverImage || getDefaultArtistImage();

  const { bass, mid, high, t } = computeBandMetrics(freqData, isPlaying, nowMs, energy);
  drawBackdrop(c, w, h, effectiveBg, params.bgFit || 'cover', theme, bass, t);

  const n = heroMode ? 48 : Math.max(16, Math.min(bands, 128));
  const cx = w / 2;
  const cy = h / 2;
  const minDim = Math.min(w, h);
  const titleText = trackTitle.trim() || 'YOUR MUSIC TITLE';
  const artistText = artistName.trim() || 'MUSICO STUDIO';

  const drawCoverCircle = (
    ctxArg: CanvasRenderingContext2D,
    x: number,
    y: number,
    r: number,
    img: HTMLImageElement | null,
    th: ColorTheme,
    rot = 0,
    lbl = 'MUSICO'
  ) => drawFramedArtistPhoto(ctxArg, x, y, r, img || effectivePhoto, th, artistFrame, rot, lbl, artistText);

  const centeredPhotoTemplates = new Set([
    'neon-spectrum',
    'electro-beat',
    'turntable-vinyl',
    'galactic-tunnel',
    'album-promo',
    'ripple-beats',
    'dark-lightning',
    'solar-eclipse',
    'hexagon-reactor',
    'cyber-mirror-halo',
  ]);

  c.save();

  switch (template.id) {
    case 'neon-spectrum': {
      // Glowing circular spectrum + floating particles + center cover art
      const baseR = minDim * (0.21 + bass * 0.03);
      for (let i = 0; i < 42; i++) {
        const px = ((i * 7919 + t * (18 + (i % 5) * 8)) % w + w) % w;
        const py = ((i * 3571 + Math.sin(t + i) * 35) % h + h) % h;
        c.fillStyle = i % 2 === 0 ? theme.primary : theme.secondary;
        c.globalAlpha = 0.25 + high * 0.45;
        c.beginPath();
        c.arc(px, py, 1.2 + (i % 3) * 0.9, 0, Math.PI * 2);
        c.fill();
      }
      c.globalAlpha = 1;

      const grad = c.createLinearGradient(cx - baseR, cy - baseR, cx + baseR, cy + baseR);
      grad.addColorStop(0, theme.primary);
      grad.addColorStop(1, theme.secondary);
      c.strokeStyle = grad;
      c.shadowColor = theme.primary;
      c.shadowBlur = shadowAmt(20);
      c.lineWidth = Math.max(2.5, w / 340);

      for (let i = 0; i < n; i++) {
        const angle = (i / n) * Math.PI * 2 - Math.PI / 2;
        const v = getSpectrumValue(freqData, i, n, isPlaying, t) * minDim * 0.2 * energy;
        const x1 = cx + Math.cos(angle) * baseR;
        const y1 = cy + Math.sin(angle) * baseR;
        const x2 = cx + Math.cos(angle) * (baseR + Math.max(4, v));
        const y2 = cy + Math.sin(angle) * (baseR + Math.max(4, v));
        c.beginPath();
        c.moveTo(x1, y1);
        c.lineTo(x2, y2);
        c.stroke();
      }

      // Outer pulse halo
      c.globalAlpha = 0.35;
      c.lineWidth = 1.5;
      c.beginPath();
      c.arc(cx, cy, baseR * (1.28 + bass * 0.14), 0, Math.PI * 2);
      c.stroke();
      c.globalAlpha = 1;

      drawCoverCircle(c, cx, cy, baseR * 0.84, coverImage, theme, 0, titleText);
      break;
    }

    case 'electro-beat': {
      // Trap/EDM dual symmetrical halo + shockwave + bass-thumping vignette
      const ringR = minDim * (0.2 + bass * 0.055);
      c.strokeStyle = theme.secondary;
      c.shadowColor = theme.secondary;
      c.shadowBlur = shadowAmt(22);

      // Mirror inner & outer spikes
      for (let i = 0; i < n; i++) {
        const angle = (i / n) * Math.PI * 2 + t * 0.25;
        const mirrorIdx = i < n / 2 ? i : n - 1 - i;
        const v = getSpectrumValue(freqData, mirrorIdx, n / 2, isPlaying, t) * minDim * 0.22 * energy;
        c.strokeStyle = i % 2 === 0 ? theme.primary : theme.secondary;
        c.lineWidth = Math.max(2, (Math.PI * 2 * ringR) / (n * 1.9));
        c.beginPath();
        c.moveTo(cx + Math.cos(angle) * (ringR - v * 0.22), cy + Math.sin(angle) * (ringR - v * 0.22));
        c.lineTo(cx + Math.cos(angle) * (ringR + v), cy + Math.sin(angle) * (ringR + v));
        c.stroke();
      }

      // Corner HUD brackets
      const pad = minDim * 0.06;
      const len = minDim * 0.06;
      c.strokeStyle = 'rgba(255,255,255,0.28)';
      c.shadowBlur = 0;
      c.lineWidth = 2;
      [
        [pad, pad, 1, 1],
        [w - pad, pad, -1, 1],
        [pad, h - pad, 1, -1],
        [w - pad, h - pad, -1, -1],
      ].forEach(([bx, by, sx, sy]) => {
        c.beginPath();
        c.moveTo(bx + sx * len, by);
        c.lineTo(bx, by);
        c.lineTo(bx, by + sy * len);
        c.stroke();
      });

      drawCoverCircle(c, cx, cy, ringR * 0.78, coverImage, theme, 0, artistText);
      break;
    }

    case 'turntable-vinyl': {
      // Realistic spinning vinyl record + grooves + tonearm + outer subtle ring
      const discR = minDim * 0.31;
      const spinAngle = isPlaying ? t * 1.4 : t * 0.35;

      // Subtle outer spectrum halo
      c.strokeStyle = theme.primary;
      c.globalAlpha = 0.55;
      c.lineWidth = 2.5;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        const v = getSpectrumValue(freqData, i, n, isPlaying, t) * minDim * 0.08 * energy;
        c.beginPath();
        c.moveTo(cx + Math.cos(a) * (discR + 8), cy + Math.sin(a) * (discR + 8));
        c.lineTo(cx + Math.cos(a) * (discR + 8 + v), cy + Math.sin(a) * (discR + 8 + v));
        c.stroke();
      }
      c.globalAlpha = 1;

      // Vinyl body
      c.save();
      c.translate(cx, cy);
      c.rotate(spinAngle);
      c.fillStyle = '#0d0f15';
      c.shadowColor = 'rgba(0,0,0,0.75)';
      c.shadowBlur = 32;
      c.beginPath();
      c.arc(0, 0, discR, 0, Math.PI * 2);
      c.fill();
      c.shadowBlur = 0;

      // Vinyl grooves
      for (let r = discR * 0.42; r < discR * 0.96; r += discR * 0.04) {
        c.strokeStyle = 'rgba(255,255,255,0.06)';
        c.lineWidth = 1;
        c.beginPath();
        c.arc(0, 0, r, 0, Math.PI * 2);
        c.stroke();
      }
      // Glossy specular sheen
      const sheen = c.createLinearGradient(-discR, -discR, discR, discR);
      sheen.addColorStop(0, 'rgba(255,255,255,0.09)');
      sheen.addColorStop(0.5, 'rgba(255,255,255,0)');
      sheen.addColorStop(1, 'rgba(255,255,255,0.08)');
      c.fillStyle = sheen;
      c.beginPath();
      c.arc(0, 0, discR, 0, Math.PI * 2);
      c.fill();
      c.restore();

      drawCoverCircle(c, cx, cy, discR * 0.36, coverImage, theme, spinAngle, titleText);

      // Center spindle
      c.fillStyle = '#e2e8f0';
      c.beginPath();
      c.arc(cx, cy, discR * 0.035, 0, Math.PI * 2);
      c.fill();

      // Tonearm
      const pivotX = cx + discR * 1.08;
      const pivotY = cy - discR * 0.72;
      const armAngle = isPlaying ? 0.36 + bass * 0.03 : 0.14;
      c.save();
      c.translate(pivotX, pivotY);
      c.rotate(armAngle);
      c.strokeStyle = '#cbd5e1';
      c.lineWidth = Math.max(4, minDim * 0.012);
      c.lineCap = 'round';
      c.beginPath();
      c.moveTo(0, 0);
      c.lineTo(-discR * 0.15, discR * 0.95);
      c.lineTo(-discR * 0.28, discR * 1.12);
      c.stroke();
      c.fillStyle = theme.primary;
      c.beginPath();
      c.arc(0, 0, discR * 0.08, 0, Math.PI * 2);
      c.fill();
      c.restore();
      break;
    }

    case 'retro-cassette': {
      // Vintage cassette shell with spinning tape reels + VU bars
      const cw = minDim * 0.84;
      const ch = cw * 0.62;
      const x = cx - cw / 2;
      const y = cy - ch / 2 - minDim * 0.03;

      c.fillStyle = '#181c2c';
      c.strokeStyle = theme.primary;
      c.lineWidth = 3;
      c.shadowColor = theme.primary;
      c.shadowBlur = 18;
      drawRoundedRect(c, x, y, cw, ch, 18);
      c.fill();
      c.stroke();
      c.shadowBlur = 0;

      // Cassette label sticker
      const lx = x + cw * 0.08;
      const ly = y + ch * 0.1;
      const lw = cw * 0.84;
      const lh = ch * 0.6;
      const labelGrad = c.createLinearGradient(lx, ly, lx + lw, ly + lh);
      labelGrad.addColorStop(0, theme.primary);
      labelGrad.addColorStop(1, theme.secondary);
      c.fillStyle = labelGrad;
      drawRoundedRect(c, lx, ly, lw, lh, 10);
      c.fill();

      // Label stripe & title
      c.fillStyle = '#0f1320';
      c.fillRect(lx, ly + lh * 0.34, lw, lh * 0.36);

      c.fillStyle = '#0d101b';
      c.font = `700 ${Math.max(11, ch * 0.075)}px "Space Grotesk", sans-serif`;
      c.textAlign = 'left';
      c.fillText(titleText.slice(0, 26), lx + lw * 0.05, ly + lh * 0.22);
      c.textAlign = 'right';
      c.fillText('90 MIN · HIGH BIAS', lx + lw * 0.95, ly + lh * 0.22);

      // Spinning tape reels
      const reelY = ly + lh * 0.52;
      const reelR = ch * 0.125;
      const spin = t * (isPlaying ? 2.6 : 0.6);
      [cx - cw * 0.19, cx + cw * 0.19].forEach((rx) => {
        c.save();
        c.translate(rx, reelY);
        c.rotate(spin);
        c.fillStyle = '#f8fafc';
        c.beginPath();
        c.arc(0, 0, reelR, 0, Math.PI * 2);
        c.fill();
        c.fillStyle = '#181c2c';
        c.beginPath();
        c.arc(0, 0, reelR * 0.45, 0, Math.PI * 2);
        c.fill();
        for (let k = 0; k < 6; k++) {
          const a = (k / 6) * Math.PI * 2;
          c.fillRect(Math.cos(a) * reelR * 0.55 - 2, Math.sin(a) * reelR * 0.55 - 2, 4, 4);
        }
        c.restore();
      });

      // Bottom LED VU equalizer strip inside cassette trapezoid
      const vuW = cw * 0.6;
      const vuX = cx - vuW / 2;
      const vuY = y + ch * 0.77;
      const vuBars = 24;
      for (let i = 0; i < vuBars; i++) {
        const v = getSpectrumValue(freqData, i, vuBars, isPlaying, t) * energy;
        const bh = Math.max(4, v * ch * 0.15);
        c.fillStyle = i % 2 === 0 ? theme.primary : theme.secondary;
        c.fillRect(vuX + (i / vuBars) * vuW, vuY + ch * 0.14 - bh, (vuW / vuBars) * 0.72, bh);
      }
      break;
    }

    case 'retro-boombox': {
      // Twin thumping woofer speaker cones + center LED equalizer
      const bw = minDim * 0.96;
      const bh = bw * 0.48;
      const bx = cx - bw / 2;
      const by = cy - bh / 2 - minDim * 0.03;

      c.fillStyle = '#141928';
      c.strokeStyle = 'rgba(255,255,255,0.16)';
      c.lineWidth = 3;
      drawRoundedRect(c, bx, by, bw, bh, 18);
      c.fill();
      c.stroke();

      // Handle
      c.strokeStyle = '#94a3b8';
      c.lineWidth = Math.max(4, minDim * 0.015);
      c.beginPath();
      c.moveTo(cx - bw * 0.28, by);
      c.lineTo(cx - bw * 0.25, by - bh * 0.14);
      c.lineTo(cx + bw * 0.25, by - bh * 0.14);
      c.lineTo(cx + bw * 0.28, by);
      c.stroke();

      // Twin thumping speaker cones
      const speakerR = bh * 0.34 * (1 + bass * 0.11);
      [bx + bw * 0.22, bx + bw * 0.78].forEach((sx) => {
        const sy = by + bh * 0.54;
        c.strokeStyle = theme.primary;
        c.shadowColor = theme.primary;
        c.shadowBlur = 16;
        c.lineWidth = 3;
        c.beginPath();
        c.arc(sx, sy, speakerR, 0, Math.PI * 2);
        c.stroke();
        c.shadowBlur = 0;

        c.fillStyle = '#0b0e17';
        c.beginPath();
        c.arc(sx, sy, speakerR * 0.92, 0, Math.PI * 2);
        c.fill();

        c.strokeStyle = theme.secondary;
        c.lineWidth = 2;
        c.beginPath();
        c.arc(sx, sy, speakerR * 0.56, 0, Math.PI * 2);
        c.stroke();

        c.fillStyle = theme.primary;
        c.beginPath();
        c.arc(sx, sy, speakerR * 0.25, 0, Math.PI * 2);
        c.fill();
      });

      // Center frequency equalizer display
      const eqW = bw * 0.3;
      const eqH = bh * 0.55;
      const eqX = cx - eqW / 2;
      const eqY = by + bh * 0.25;
      c.fillStyle = '#0a0d15';
      drawRoundedRect(c, eqX, eqY, eqW, eqH, 8);
      c.fill();
      const eqBars = 14;
      for (let i = 0; i < eqBars; i++) {
        const v = getSpectrumValue(freqData, i, eqBars, isPlaying, t) * energy;
        const barH = Math.max(4, Math.min(eqH * 0.85, v * eqH * 0.95));
        c.fillStyle = i % 2 === 0 ? theme.primary : theme.secondary;
        c.fillRect(
          eqX + 8 + (i / eqBars) * (eqW - 16),
          eqY + eqH - 8 - barH,
          ((eqW - 16) / eqBars) * 0.7,
          barH
        );
      }
      break;
    }

    case 'galactic-tunnel': {
      // 3D receding neon tunnel + starwarp streaks + center horizon glow
      const depthRings = 16;
      const speed = t * (isPlaying ? 1.8 + bass * 2.2 : 0.8);
      c.lineWidth = 2;

      for (let i = 0; i < depthRings; i++) {
        const z = ((i / depthRings + speed * 0.15) % 1);
        const scale = Math.pow(z, 2.1);
        const rw = w * 1.15 * scale;
        const rh = h * 1.15 * scale;
        const twist = (1 - z) * 0.35 * Math.sin(t * 0.7);
        c.save();
        c.translate(cx, cy);
        c.rotate(twist);
        c.globalAlpha = Math.min(1, z * 1.1) * (0.35 + mid * 0.55);
        c.strokeStyle = i % 2 === 0 ? theme.primary : theme.secondary;
        c.shadowColor = c.strokeStyle;
        c.shadowBlur = 14;
        drawRoundedRect(c, -rw / 2, -rh / 2, rw, rh, 24 * scale);
        c.stroke();
        c.restore();
      }
      c.globalAlpha = 1;
      c.shadowBlur = 0;

      // Radial frequency horizon bars in the tunnel center
      const orbR = minDim * (0.11 + bass * 0.04);
      c.strokeStyle = theme.secondary;
      for (let i = 0; i < 36; i++) {
        const a = (i / 36) * Math.PI * 2;
        const v = getSpectrumValue(freqData, i, 36, isPlaying, t) * minDim * 0.12 * energy;
        c.beginPath();
        c.moveTo(cx + Math.cos(a) * orbR, cy + Math.sin(a) * orbR);
        c.lineTo(cx + Math.cos(a) * (orbR + v), cy + Math.sin(a) * (orbR + v));
        c.stroke();
      }

      drawCoverCircle(c, cx, cy, orbR * 0.78, coverImage, theme, 0, titleText);
      break;
    }

    case 'cubic-beats': {
      // 3D Isometric perspective audio bars
      const count = Math.min(28, Math.max(12, Math.floor(n / 2)));
      const totalW = w * 0.78;
      const startX = (w - totalW) / 2;
      const step = totalW / count;
      const bw = step * 0.62;
      const depthX = bw * 0.36;
      const depthY = bw * 0.28;
      const baseLine = h * 0.74;

      for (let i = 0; i < count; i++) {
        const v = getSpectrumValue(freqData, i, count, isPlaying, t) * energy;
        const barH = Math.max(12, Math.min(h * 0.52, v * h * 0.54));
        const x = startX + i * step;
        const y = baseLine - barH;

        // Front face
        const gFront = c.createLinearGradient(x, y, x, baseLine);
        gFront.addColorStop(0, theme.primary);
        gFront.addColorStop(1, '#1e2438');
        c.fillStyle = gFront;
        c.fillRect(x, y, bw, barH);

        // Top face
        c.fillStyle = theme.secondary;
        c.beginPath();
        c.moveTo(x, y);
        c.lineTo(x + depthX, y - depthY);
        c.lineTo(x + bw + depthX, y - depthY);
        c.lineTo(x + bw, y);
        c.closePath();
        c.fill();

        // Right face
        c.fillStyle = 'rgba(15, 20, 35, 0.72)';
        c.beginPath();
        c.moveTo(x + bw, y);
        c.lineTo(x + bw + depthX, y - depthY);
        c.lineTo(x + bw + depthX, baseLine - depthY);
        c.lineTo(x + bw, baseLine);
        c.closePath();
        c.fill();
      }
      break;
    }

    case 'spinning-sphere': {
      // 3D rotated Fibonacci dot sphere pulsing with audio bands
      const pts = heroMode ? 90 : 140;
      const rBase = minDim * (0.25 + bass * 0.06);
      const rotY = t * 0.65;
      const rotX = Math.sin(t * 0.4) * 0.4;
      const goldenAngle = Math.PI * (3 - Math.sqrt(5));

      const projected: Array<{ x: number; y: number; z: number; size: number; color: string }> = [];
      for (let i = 0; i < pts; i++) {
        const py = 1 - (i / (pts - 1)) * 2;
        const radiusAtY = Math.sqrt(Math.max(0, 1 - py * py));
        const theta = goldenAngle * i + rotY;
        const x0 = Math.cos(theta) * radiusAtY;
        const z0 = Math.sin(theta) * radiusAtY;

        // Tilt X
        const y1 = py * Math.cos(rotX) - z0 * Math.sin(rotX);
        const z1 = py * Math.sin(rotX) + z0 * Math.cos(rotX);

        const fv = getSpectrumValue(freqData, i % n, n, isPlaying, t) * energy;
        const r = rBase * (1 + fv * 0.34);
        const perspective = 1 / (1.8 - z1 * 0.6);
        projected.push({
          x: cx + x0 * r * perspective,
          y: cy + y1 * r * perspective,
          z: z1,
          size: (2 + fv * 5.5) * perspective,
          color: i % 3 === 0 ? theme.secondary : theme.primary,
        });
      }

      projected.sort((a, b) => a.z - b.z);
      for (const p of projected) {
        c.globalAlpha = Math.max(0.18, Math.min(1, (p.z + 1.2) / 2));
        c.fillStyle = p.color;
        c.beginPath();
        c.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        c.fill();
      }
      c.globalAlpha = 1;
      break;
    }

    case 'album-promo': {
      // Editorial Renderforest-style Album Promo card + sleek equalizer strip
      const cardSize = minDim * 0.36;
      const layoutSideBySide = w > h * 1.15;
      const artX = layoutSideBySide ? cx - cardSize * 1.05 : cx - cardSize / 2;
      const artY = layoutSideBySide ? cy - cardSize * 0.56 : cy - cardSize * 0.78;

      drawCoverSquare(c, artX, artY, cardSize, effectivePhoto, theme, 16);

      const infoX = layoutSideBySide ? artX + cardSize + minDim * 0.07 : cx;
      const infoY = layoutSideBySide ? artY + cardSize * 0.24 : artY + cardSize + minDim * 0.08;
      c.textAlign = layoutSideBySide ? 'left' : 'center';

      c.fillStyle = theme.primary;
      c.font = `700 ${Math.max(11, minDim * 0.02)}px "DM Sans", sans-serif`;
      c.fillText('NOW STREAMING', infoX, infoY);

      c.fillStyle = '#ffffff';
      c.font = `700 ${Math.max(18, minDim * 0.048)}px "Space Grotesk", sans-serif`;
      c.fillText(titleText.slice(0, 28), infoX, infoY + minDim * 0.065);

      c.fillStyle = '#9aa6be';
      c.font = `500 ${Math.max(13, minDim * 0.028)}px "DM Sans", sans-serif`;
      c.fillText(artistText.slice(0, 32), infoX, infoY + minDim * 0.115);

      // Clean equalizer bars next to/under info
      const eqW = layoutSideBySide ? Math.min(w * 0.36, cardSize * 1.25) : minDim * 0.72;
      const eqX = layoutSideBySide ? infoX : cx - eqW / 2;
      const eqY = infoY + minDim * 0.27;
      const eqCount = 32;
      for (let i = 0; i < eqCount; i++) {
        const v = getSpectrumValue(freqData, i, eqCount, isPlaying, t) * energy;
        const bh = Math.max(4, v * minDim * 0.11);
        c.fillStyle = i % 2 === 0 ? theme.primary : theme.secondary;
        drawRoundedRect(c, eqX + (i / eqCount) * eqW, eqY - bh, (eqW / eqCount) * 0.65, bh, 3);
        c.fill();
      }
      break;
    }

    case 'smooth-gradient-eq': {
      // Pill bars with soft mirror reflection on a glossy floor
      const eqW = w * 0.82;
      const startX = (w - eqW) / 2;
      const floorY = h * 0.62;
      const barCount = Math.min(64, n);
      const step = eqW / barCount;
      const bw = Math.max(3, step * 0.6);

      const grad = c.createLinearGradient(0, floorY - h * 0.4, 0, floorY);
      grad.addColorStop(0, theme.secondary);
      grad.addColorStop(1, theme.primary);

      for (let i = 0; i < barCount; i++) {
        const v = getSpectrumValue(freqData, i, barCount, isPlaying, t) * energy;
        const bh = Math.max(6, Math.min(h * 0.42, v * h * 0.44));
        const x = startX + i * step;

        c.globalAlpha = 0.92;
        c.fillStyle = grad;
        drawRoundedRect(c, x, floorY - bh, bw, bh, bw / 2);
        c.fill();

        // Floor mirror reflection
        c.globalAlpha = 0.2;
        drawRoundedRect(c, x, floorY + 4, bw, bh * 0.42, bw / 2);
        c.fill();
      }
      c.globalAlpha = 1;
      break;
    }

    case 'podcast-mic': {
      // Studio podcast waveform card + warm microphone glyph
      const boxW = Math.min(w * 0.84, minDim * 1.35);
      const boxH = minDim * 0.34;
      const bx = cx - boxW / 2;
      const by = cy - boxH / 2 - minDim * 0.04;

      c.fillStyle = 'rgba(17, 23, 36, 0.82)';
      c.strokeStyle = 'rgba(255,255,255,0.12)';
      c.lineWidth = 2;
      drawRoundedRect(c, bx, by, boxW, boxH, 20);
      c.fill();
      c.stroke();

      // Mic badge circle
      const badgeR = boxH * 0.3;
      const badgeX = bx + boxH * 0.5;
      const badgeY = by + boxH / 2;
      c.fillStyle = `${theme.primary}28`;
      c.strokeStyle = theme.primary;
      c.lineWidth = 2.5;
      c.beginPath();
      c.arc(badgeX, badgeY, badgeR * (1 + mid * 0.08), 0, Math.PI * 2);
      c.fill();
      c.stroke();

      c.fillStyle = '#fff';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.font = `600 ${Math.max(18, badgeR * 0.85)}px "Space Grotesk", sans-serif`;
      c.fillText('🎙', badgeX, badgeY);

      // Voice waveform bars
      const waveX = badgeX + badgeR + boxH * 0.28;
      const waveW = bx + boxW - waveX - boxH * 0.25;
      const bars = 38;
      const step = waveW / bars;
      for (let i = 0; i < bars; i++) {
        const v = getSpectrumValue(freqData, i, bars, isPlaying, t) * energy;
        const bh = Math.max(6, Math.min(boxH * 0.68, v * boxH * 0.85));
        c.fillStyle = i % 3 === 0 ? theme.secondary : theme.primary;
        drawRoundedRect(c, waveX + i * step, badgeY - bh / 2, Math.max(3, step * 0.56), bh, 3);
        c.fill();
      }
      break;
    }

    case 'abstract-neon-lines': {
      // Multi-layered flowing chromatic ribbon waves
      const layers = 4;
      for (let l = 0; l < layers; l++) {
        c.beginPath();
        c.strokeStyle = l % 2 === 0 ? theme.primary : theme.secondary;
        c.shadowColor = c.strokeStyle;
        c.shadowBlur = 18;
        c.globalAlpha = 0.85 - l * 0.16;
        c.lineWidth = Math.max(2, 4.5 - l * 0.8);

        for (let x = 0; x <= w; x += 6) {
          const normX = x / w;
          const idx = Math.floor(normX * (timeData.length - 1));
          const td = isPlaying ? ((timeData[idx] || 128) - 128) / 128 : 0;
          const freqAmp = getSpectrumValue(freqData, Math.floor(normX * 48), 48, isPlaying, t);
          const env = Math.sin(normX * Math.PI);
          const sine = Math.sin(normX * (4 + l * 1.4) + t * (2.2 + l * 0.5) + l);
          const y = cy + (sine * freqAmp * 0.7 + td * 0.9) * minDim * 0.28 * energy * env;
          if (x === 0) c.moveTo(x, y);
          else c.lineTo(x, y);
        }
        c.stroke();
      }
      c.globalAlpha = 1;
      break;
    }

    case 'ripple-beats': {
      // Concentric beat shockwave rings radiating outward
      const ringCount = 8;
      for (let i = 0; i < ringCount; i++) {
        const phase = ((t * (0.45 + bass * 0.5) + i / ringCount) % 1);
        const radius = minDim * 0.08 + phase * minDim * 0.44;
        c.strokeStyle = i % 2 === 0 ? theme.primary : theme.secondary;
        c.shadowColor = c.strokeStyle;
        c.shadowBlur = 14;
        c.globalAlpha = (1 - phase) * (0.55 + bass * 0.4);
        c.lineWidth = Math.max(1.5, (1 - phase) * 5);

        c.beginPath();
        const segs = 64;
        for (let s = 0; s <= segs; s++) {
          const a = (s / segs) * Math.PI * 2;
          const v = getSpectrumValue(freqData, s % 32, 32, isPlaying, t) * minDim * 0.035 * energy;
          const rr = radius + v * (1 - phase);
          const px = cx + Math.cos(a) * rr;
          const py = cy + Math.sin(a) * rr;
          if (s === 0) c.moveTo(px, py);
          else c.lineTo(px, py);
        }
        c.closePath();
        c.stroke();
      }
      c.globalAlpha = 1;
      drawCoverCircle(c, cx, cy, minDim * (0.14 + bass * 0.025), coverImage, theme, 0, titleText);
      break;
    }

    case 'dark-lightning': {
      // Electric plasma core + jagged lightning discharge arcs reacting to transients
      const coreR = minDim * (0.13 + bass * 0.04);
      const bolts = 10 + Math.floor(high * 6);
      c.shadowColor = theme.secondary;
      c.shadowBlur = 22;

      for (let b = 0; b < bolts; b++) {
        const baseAngle = (b / bolts) * Math.PI * 2 + Math.sin(t * 1.4 + b) * 0.15;
        const v = getSpectrumValue(freqData, b * 3, bolts * 3, isPlaying, t) * energy;
        const maxLen = coreR + minDim * (0.14 + v * 0.32);
        const steps = 7;

        c.strokeStyle = b % 2 === 0 ? theme.secondary : theme.primary;
        c.lineWidth = 1.6 + v * 2.2;
        c.globalAlpha = 0.55 + v * 0.45;
        c.beginPath();
        c.moveTo(cx + Math.cos(baseAngle) * coreR, cy + Math.sin(baseAngle) * coreR);

        for (let s = 1; s <= steps; s++) {
          const frac = s / steps;
          const dist = coreR + (maxLen - coreR) * frac;
          const jitter = Math.sin(t * 24 + b * 17 + s * 9) * minDim * 0.03 * frac;
          const perp = baseAngle + Math.PI / 2;
          const px = cx + Math.cos(baseAngle) * dist + Math.cos(perp) * jitter;
          const py = cy + Math.sin(baseAngle) * dist + Math.sin(perp) * jitter;
          c.lineTo(px, py);
        }
        c.stroke();
      }
      c.globalAlpha = 1;
      drawCoverCircle(c, cx, cy, coreR, coverImage, theme, 0, titleText);
      break;
    }

    case 'dynamic-glitch': {
      // Cyberpunk RGB-split glitch bars + horizontal scanline slices
      const eqW = w * 0.78;
      const startX = (w - eqW) / 2;
      const barCount = Math.min(48, n);
      const step = eqW / barCount;
      const bw = step * 0.68;
      const glitchOffset = (bass > 0.45 ? (Math.sin(t * 45) * 10 * bass) : 3) * energy;

      // RGB Split Pass
      const channels: Array<{ dx: number; dy: number; col: string; alpha: number }> = [
        { dx: -glitchOffset, dy: -2, col: '#ff2e63', alpha: 0.6 },
        { dx: glitchOffset, dy: 2, col: '#08d9d6', alpha: 0.6 },
        { dx: 0, dy: 0, col: theme.primary, alpha: 0.95 },
      ];

      for (const ch of channels) {
        c.fillStyle = ch.col;
        c.globalAlpha = ch.alpha;
        for (let i = 0; i < barCount; i++) {
          const v = getSpectrumValue(freqData, i, barCount, isPlaying, t) * energy;
          const bh = Math.max(8, Math.min(h * 0.56, v * h * 0.56));
          c.fillRect(startX + i * step + ch.dx, cy - bh / 2 + ch.dy, bw, bh);
        }
      }

      // Scanlines
      c.globalAlpha = 0.1;
      c.fillStyle = '#000000';
      for (let y = 0; y < h; y += 6) {
        c.fillRect(0, y, w, 2);
      }
      c.globalAlpha = 1;
      break;
    }

    case 'lcd-matrix': {
      // Retro segmented LED / LCD matrix grid with peak caps
      const cols = heroMode ? 24 : 32;
      const rows = 14;
      const gridW = w * 0.8;
      const gridH = h * 0.52;
      const gx = (w - gridW) / 2;
      const gy = (h - gridH) / 2 - h * 0.04;
      const cellW = (gridW / cols) * 0.74;
      const cellH = (gridH / rows) * 0.72;

      for (let col = 0; col < cols; col++) {
        const v = getSpectrumValue(freqData, col, cols, isPlaying, t) * energy;
        const activeRows = Math.min(rows, Math.max(1, Math.round(v * rows * 1.15)));
        const x = gx + col * (gridW / cols);

        for (let row = 0; row < rows; row++) {
          const y = gy + gridH - (row + 1) * (gridH / rows);
          const lit = row < activeRows;
          if (lit) {
            c.fillStyle =
              row >= rows - 2 ? '#ff5e7e' : row >= rows - 5 ? theme.secondary : theme.primary;
            c.globalAlpha = 0.95;
          } else {
            c.fillStyle = 'rgba(255,255,255,0.06)';
            c.globalAlpha = 1;
          }
          drawRoundedRect(c, x, y, cellW, cellH, 3);
          c.fill();
        }
      }
      c.globalAlpha = 1;
      break;
    }

    case 'synthwave-horizon': {
      // Outrun sun orb + reactive mountain skyline + scrolling 3D perspective neon floor
      const horizonY = h * 0.58;
      const sunR = minDim * (0.21 + bass * 0.025);
      const sunGrad = c.createLinearGradient(0, horizonY - sunR * 1.4, 0, horizonY);
      sunGrad.addColorStop(0, theme.secondary);
      sunGrad.addColorStop(0.55, theme.primary);
      sunGrad.addColorStop(1, '#ff5e7e');

      c.save();
      c.beginPath();
      c.arc(cx, horizonY - sunR * 0.28, sunR, 0, Math.PI * 2);
      c.clip();
      c.fillStyle = sunGrad;
      c.fillRect(cx - sunR, horizonY - sunR * 1.4, sunR * 2, sunR * 2);
      // Synthwave horizontal sun scan cutouts
      c.fillStyle = theme.bgBottom;
      for (let s = 0; s < 5; s++) {
        const sy = horizonY - sunR * (0.04 + s * 0.14);
        c.fillRect(cx - sunR, sy, sunR * 2, Math.max(2, sunR * (0.045 - s * 0.005)));
      }
      c.restore();

      // Frequency mountain skyline on horizon
      c.beginPath();
      c.moveTo(0, horizonY);
      const peaks = 28;
      for (let i = 0; i <= peaks; i++) {
        const v = getSpectrumValue(freqData, Math.abs(i - peaks / 2), peaks / 2, isPlaying, t) * energy;
        const px = (i / peaks) * w;
        const py = horizonY - v * h * 0.16;
        c.lineTo(px, py);
      }
      c.lineTo(w, horizonY);
      c.closePath();
      c.fillStyle = 'rgba(10, 14, 26, 0.88)';
      c.fill();
      c.strokeStyle = theme.secondary;
      c.lineWidth = 2;
      c.stroke();

      // Scrolling 3D perspective floor grid
      c.strokeStyle = theme.primary;
      c.globalAlpha = 0.55;
      c.lineWidth = 1.4;
      for (let i = -10; i <= 10; i++) {
        c.beginPath();
        c.moveTo(cx + i * (w * 0.03), horizonY);
        c.lineTo(cx + i * (w * 0.16), h);
        c.stroke();
      }
      const gridScroll = (t * (isPlaying ? 1.8 + bass : 0.7)) % 1;
      for (let r = 0; r < 10; r++) {
        const z = (r + gridScroll) / 10;
        const gy = horizonY + Math.pow(z, 2) * (h - horizonY);
        c.beginPath();
        c.moveTo(0, gy);
        c.lineTo(w, gy);
        c.stroke();
      }
      c.globalAlpha = 1;
      break;
    }

    case 'solar-eclipse': {
      // Dark moon eclipse disc + blazing radial flame corona
      const discR = minDim * (0.18 + bass * 0.025);
      const flareCount = Math.min(96, n);
      c.shadowColor = theme.primary;
      c.shadowBlur = shadowAmt(24);

      for (let i = 0; i < flareCount; i++) {
        const a = (i / flareCount) * Math.PI * 2 + t * 0.18;
        const v = getSpectrumValue(freqData, i, flareCount, isPlaying, t) * energy;
        const len = discR + minDim * (0.04 + v * 0.26);
        const grad = c.createLinearGradient(
          cx + Math.cos(a) * discR,
          cy + Math.sin(a) * discR,
          cx + Math.cos(a) * len,
          cy + Math.sin(a) * len
        );
        grad.addColorStop(0, '#ffffff');
        grad.addColorStop(0.4, theme.primary);
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        c.strokeStyle = grad;
        c.lineWidth = Math.max(2, (Math.PI * 2 * discR) / flareCount * 0.7);
        c.beginPath();
        c.moveTo(cx + Math.cos(a) * (discR * 0.96), cy + Math.sin(a) * (discR * 0.96));
        c.lineTo(cx + Math.cos(a) * len, cy + Math.sin(a) * len);
        c.stroke();
      }

      c.shadowBlur = 0;
      drawCoverCircle(c, cx, cy, discR * 0.94, coverImage, theme, 0, titleText);
      break;
    }

    case 'hexagon-reactor': {
      // Rotating nested geometric hexagons + polygonal audio bars
      const layers = 4;
      for (let l = 0; l < layers; l++) {
        const r = minDim * (0.14 + l * 0.075) * (1 + bass * (0.14 - l * 0.02));
        const rot = t * (l % 2 === 0 ? 0.45 : -0.35) + l * 0.22;
        c.strokeStyle = l % 2 === 0 ? theme.primary : theme.secondary;
        c.shadowColor = c.strokeStyle;
        c.shadowBlur = 16;
        c.lineWidth = Math.max(1.5, 3.2 - l * 0.5);
        c.globalAlpha = 0.85 - l * 0.14;
        c.beginPath();
        for (let s = 0; s <= 6; s++) {
          const a = (s / 6) * Math.PI * 2 + rot;
          const v = getSpectrumValue(freqData, (s + l * 4) % 24, 24, isPlaying, t) * minDim * 0.04 * energy;
          const px = cx + Math.cos(a) * (r + v);
          const py = cy + Math.sin(a) * (r + v);
          if (s === 0) c.moveTo(px, py);
          else c.lineTo(px, py);
        }
        c.closePath();
        c.stroke();
      }
      c.globalAlpha = 1;
      c.shadowBlur = 0;
      drawCoverCircle(c, cx, cy, minDim * 0.11, coverImage, theme, 0, titleText);
      break;
    }

    case 'cyber-mirror-halo': {
      // Dual top/bottom mirrored horizontal spectrum framing a centered halo
      const spanW = w * 0.78;
      const startX = (w - spanW) / 2;
      const barCount = Math.min(56, n);
      const step = spanW / barCount;
      const bw = Math.max(2, step * 0.58);

      c.shadowColor = theme.primary;
      c.shadowBlur = shadowAmt(14);
      for (let i = 0; i < barCount; i++) {
        const symIdx = Math.abs(i - barCount / 2);
        const v = getSpectrumValue(freqData, symIdx, barCount / 2, isPlaying, t) * energy;
        const bh = Math.max(4, v * h * 0.24);
        const x = startX + i * step;
        c.fillStyle = i % 2 === 0 ? theme.primary : theme.secondary;
        drawRoundedRect(c, x, cy - bh, bw, bh * 2, bw / 2);
        c.fill();
      }
      c.shadowBlur = 0;
      drawCoverCircle(c, cx, cy, minDim * (0.14 + bass * 0.025), coverImage, theme, 0, titleText);
      break;
    }

    case 'orbital-dna': {
      // Intertwined double-helix sine strands with glowing rung connectors
      const spanW = w * 0.78;
      const startX = (w - spanW) / 2;
      const nodes = heroMode ? 24 : 36;
      const amp = minDim * (0.14 + mid * 0.14) * energy;

      for (let i = 0; i < nodes; i++) {
        const frac = i / (nodes - 1);
        const x = startX + frac * spanW;
        const phase = frac * Math.PI * 3.5 + t * 2.4;
        const v = getSpectrumValue(freqData, i, nodes, isPlaying, t) * energy;
        const localAmp = amp * (0.65 + v * 0.7);
        const y1 = cy + Math.sin(phase) * localAmp;
        const y2 = cy + Math.sin(phase + Math.PI) * localAmp;

        // Rung connector
        c.strokeStyle = 'rgba(255,255,255,0.18)';
        c.lineWidth = 1.5;
        c.beginPath();
        c.moveTo(x, y1);
        c.lineTo(x, y2);
        c.stroke();

        // Strand dots
        c.fillStyle = theme.primary;
        c.shadowColor = theme.primary;
        c.shadowBlur = shadowAmt(12);
        c.beginPath();
        c.arc(x, y1, 3.5 + v * 4, 0, Math.PI * 2);
        c.fill();

        c.fillStyle = theme.secondary;
        c.shadowColor = theme.secondary;
        c.beginPath();
        c.arc(x, y2, 3.5 + v * 4, 0, Math.PI * 2);
        c.fill();
      }
      c.shadowBlur = 0;
      break;
    }

    case 'prism-kaleidoscope': {
      // 8-fold radial kaleidoscope shards pulsing with frequency bands
      const petals = 8;
      const rings = 4;
      c.save();
      c.translate(cx, cy);
      c.rotate(t * 0.28);

      for (let p = 0; p < petals; p++) {
        c.save();
        c.rotate((p / petals) * Math.PI * 2);
        for (let r = 0; r < rings; r++) {
          const v = getSpectrumValue(freqData, r * 6 + p, 32, isPlaying, t) * energy;
          const dist = minDim * (0.09 + r * 0.085) * (1 + bass * 0.16);
          const shardLen = minDim * (0.055 + v * 0.1);
          c.fillStyle = (p + r) % 2 === 0 ? theme.primary : theme.secondary;
          c.globalAlpha = 0.26 + v * 0.65;
          c.beginPath();
          c.moveTo(dist, 0);
          c.lineTo(dist + shardLen, -shardLen * 0.35);
          c.lineTo(dist + shardLen * 1.35, 0);
          c.lineTo(dist + shardLen, shardLen * 0.35);
          c.closePath();
          c.fill();
        }
        c.restore();
      }
      c.restore();
      c.globalAlpha = 1;
      break;
    }

    case 'aurora-curtain': {
      // Lush vertical northern-lights gradient ribbons over the night sky
      const curtains = 3;
      for (let k = 0; k < curtains; k++) {
        const baseY = h * (0.42 + k * 0.09);
        const segs = 36;
        for (let i = 0; i < segs; i++) {
          const x = (i / segs) * w;
          const v = getSpectrumValue(freqData, (i + k * 5) % segs, segs, isPlaying, t) * energy;
          const ribbonH = h * (0.18 + v * 0.28);
          const waveY = baseY + Math.sin(i * 0.35 + t * (1.1 + k * 0.35) + k) * h * 0.05;
          const grad = c.createLinearGradient(x, waveY - ribbonH, x, waveY + ribbonH * 0.3);
          grad.addColorStop(0, 'rgba(0,0,0,0)');
          grad.addColorStop(0.5, k % 2 === 0 ? theme.primary : theme.secondary);
          grad.addColorStop(1, 'rgba(0,0,0,0)');
          c.globalAlpha = 0.26 + v * 0.35;
          c.fillStyle = grad;
          c.fillRect(x, waveY - ribbonH, (w / segs) * 1.4, ribbonH * 1.3);
        }
      }
      c.globalAlpha = 1;
      break;
    }

    case 'bass-arena': {
      // Overhead club/arena spotlight beams + dual floor spectrum bars
      const beams = 5;
      for (let b = 0; b < beams; b++) {
        const originX = (w / (beams + 1)) * (b + 1);
        const sway = Math.sin(t * 1.3 + b * 1.4) * w * 0.14;
        const grad = c.createLinearGradient(originX, 0, originX + sway, h * 0.82);
        grad.addColorStop(0, b % 2 === 0 ? theme.primary : theme.secondary);
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        c.globalAlpha = 0.12 + bass * 0.16;
        c.fillStyle = grad;
        c.beginPath();
        c.moveTo(originX - 8, 0);
        c.lineTo(originX + 8, 0);
        c.lineTo(originX + sway + w * 0.09, h * 0.82);
        c.lineTo(originX + sway - w * 0.09, h * 0.82);
        c.closePath();
        c.fill();
      }
      c.globalAlpha = 1;

      const barCount = Math.min(48, n);
      const spanW = w * 0.84;
      const startX = (w - spanW) / 2;
      const step = spanW / barCount;
      for (let i = 0; i < barCount; i++) {
        const v = getSpectrumValue(freqData, i, barCount, isPlaying, t) * energy;
        const bh = Math.max(4, v * h * 0.38);
        c.fillStyle = i % 2 === 0 ? theme.primary : theme.secondary;
        c.fillRect(startX + i * step, h * 0.78 - bh, step * 0.64, bh);
      }
      break;
    }
  }

  // Optional Artist Photo Frame for non-centered templates (corner/floating studio badge)
  if (!heroMode && artistFrame !== 'none' && !centeredPhotoTemplates.has(template.id)) {
    const frameR = minDim * (0.088 + bass * 0.01);
    const fx = w * 0.1 + frameR * 0.3;
    const fy = h * 0.16 + frameR * 0.3;
    drawFramedArtistPhoto(
      c,
      fx,
      fy,
      frameR,
      effectivePhoto,
      theme,
      artistFrame,
      0,
      titleText,
      artistText
    );
  }

  // Optional bottom subtle sine accent
  if (!heroMode && showWave) {
    c.globalAlpha = 0.28;
    c.strokeStyle = theme.waveformColor || theme.secondary;
    c.shadowBlur = 0;
    c.lineWidth = 2;
    c.beginPath();
    for (let x = 0; x < w; x += 4) {
      const y = h * 0.855 + Math.sin(x * 0.025 + nowMs * 0.002) * h * 0.012;
      if (x === 0) c.moveTo(x, y);
      else c.lineTo(x, y);
    }
    c.stroke();
    c.globalAlpha = 1;
  }

  // Optional Title + Artist + Progress overlay
  if (!heroMode && showTitle && template.id !== 'album-promo') {
    c.textAlign = 'center';
    c.shadowBlur = 10;
    c.shadowColor = 'rgba(0,0,0,0.85)';
    c.fillStyle = '#ffffff';
    c.font = `700 ${Math.max(20, w * 0.024)}px "Space Grotesk", Arial, sans-serif`;
    c.fillText(titleText, cx, h * 0.905);

    if (artistText) {
      c.fillStyle = 'rgba(226, 232, 240, 0.72)';
      c.font = `500 ${Math.max(12, w * 0.013)}px "DM Sans", Arial, sans-serif`;
      c.fillText(artistText, cx, h * 0.938);
    }
  }

  if (!heroMode && showProgress) {
    const barW = w * 0.42;
    const barX = cx - barW / 2;
    const barY = h * 0.962;
    c.shadowBlur = 0;
    c.fillStyle = 'rgba(255,255,255,0.16)';
    drawRoundedRect(c, barX, barY, barW, 4, 2);
    c.fill();

    c.fillStyle = theme.primary;
    drawRoundedRect(c, barX, barY, Math.max(4, barW * Math.min(1, Math.max(0, progress))), 4, 2);
    c.fill();

    c.fillStyle = 'rgba(226,232,240,0.65)';
    c.font = `600 ${Math.max(10, w * 0.01)}px "DM Sans", sans-serif`;
    c.textAlign = 'right';
    c.fillText(currentTimeLabel, barX - 10, barY + 5);
    c.textAlign = 'left';
    c.fillText(totalTimeLabel, barX + barW + 10, barY + 5);
  }

  c.restore();
}
