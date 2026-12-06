export interface RgbColor {
  r: number; // 0..255
  g: number; // 0..255
  b: number; // 0..255
}

export interface HslColor {
  h: number; // 0..360
  s: number; // 0..100
  l: number; // 0..100
}

export type ColorChannelKey =
  | 'primary'
  | 'secondary'
  | 'background'
  | 'waveform'
  | 'spectrum'
  | 'particle'
  | 'glow'
  | 'gradientStart'
  | 'gradientEnd';

export interface AppearanceSettings {
  primary: string;
  secondary: string;
  background: string;
  waveform: string;
  spectrum: string;
  particle: string;
  glow: string;
  gradientStart: string;
  gradientEnd: string;
  useGradient: boolean;
  /** Per-layer color overrides for imported .viz layers keyed by layer.id */
  layerColors: Record<string, string>;
}

export const DEFAULT_APPEARANCE: AppearanceSettings = {
  primary: '#a78bfa',
  secondary: '#38bdf8',
  background: '#0b1020',
  waveform: '#38bdf8',
  spectrum: '#a78bfa',
  particle: '#c4b5fd',
  glow: '#a78bfa',
  gradientStart: '#a78bfa',
  gradientEnd: '#38bdf8',
  useGradient: true,
  layerColors: {},
};

export interface AppearancePreset {
  id: string;
  name: string;
  settings: Omit<AppearanceSettings, 'layerColors'>;
}

export const APPEARANCE_PRESETS: ReadonlyArray<AppearancePreset> = [
  {
    id: 'violet-cyber',
    name: 'Cyber Violet',
    settings: {
      primary: '#a78bfa',
      secondary: '#38bdf8',
      background: '#0b1020',
      waveform: '#38bdf8',
      spectrum: '#a78bfa',
      particle: '#c4b5fd',
      glow: '#a78bfa',
      gradientStart: '#a78bfa',
      gradientEnd: '#38bdf8',
      useGradient: true,
    },
  },
  {
    id: 'teal-aurora',
    name: 'Aurora Teal',
    settings: {
      primary: '#31d6c5',
      secondary: '#6da8ff',
      background: '#08101c',
      waveform: '#6da8ff',
      spectrum: '#31d6c5',
      particle: '#5eead4',
      glow: '#31d6c5',
      gradientStart: '#31d6c5',
      gradientEnd: '#6da8ff',
      useGradient: true,
    },
  },
  {
    id: 'neon-rose',
    name: 'Neon Rose',
    settings: {
      primary: '#ff6aa9',
      secondary: '#a78bfa',
      background: '#0c0e1b',
      waveform: '#f472b6',
      spectrum: '#ff6aa9',
      particle: '#fbcfe8',
      glow: '#ff6aa9',
      gradientStart: '#ff6aa9',
      gradientEnd: '#a78bfa',
      useGradient: true,
    },
  },
  {
    id: 'sunset-amber',
    name: 'Sunset Amber',
    settings: {
      primary: '#ffb65e',
      secondary: '#ff5e7e',
      background: '#0b0e18',
      waveform: '#ff5e7e',
      spectrum: '#ffb65e',
      particle: '#fde68a',
      glow: '#ffb65e',
      gradientStart: '#ffb65e',
      gradientEnd: '#ff5e7e',
      useGradient: true,
    },
  },
  {
    id: 'electric-blue',
    name: 'Electric Cobalt',
    settings: {
      primary: '#6da8ff',
      secondary: '#31d6c5',
      background: '#080c16',
      waveform: '#31d6c5',
      spectrum: '#6da8ff',
      particle: '#93c5fd',
      glow: '#6da8ff',
      gradientStart: '#6da8ff',
      gradientEnd: '#31d6c5',
      useGradient: true,
    },
  },
  {
    id: 'mono-studio',
    name: 'Monochrome',
    settings: {
      primary: '#f1f3fa',
      secondary: '#9aa4ba',
      background: '#080a10',
      waveform: '#cbd5e1',
      spectrum: '#f1f3fa',
      particle: '#e2e8f0',
      glow: '#ffffff',
      gradientStart: '#f1f3fa',
      gradientEnd: '#64748b',
      useGradient: true,
    },
  },
];

export function clampByte(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(255, Math.round(n)));
}

export function normalizeHex(input: string): string | null {
  const cleaned = input.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    return `#${cleaned.toLowerCase()}`;
  }
  if (/^[0-9a-fA-F]{3}$/.test(cleaned)) {
    const expanded = cleaned
      .split('')
      .map((c) => c + c)
      .join('');
    return `#${expanded.toLowerCase()}`;
  }
  return null;
}

export function hexToRgb(hex: string): RgbColor {
  const norm = normalizeHex(hex) || '#a78bfa';
  const num = parseInt(norm.slice(1), 16);
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

export function rgbToHex(rgb: RgbColor): string {
  const r = clampByte(rgb.r).toString(16).padStart(2, '0');
  const g = clampByte(rgb.g).toString(16).padStart(2, '0');
  const b = clampByte(rgb.b).toString(16).padStart(2, '0');
  return `#${r}${g}${b}`;
}

export function rgbToHsl(rgb: RgbColor): HslColor {
  const r = clampByte(rgb.r) / 255;
  const g = clampByte(rgb.g) / 255;
  const b = clampByte(rgb.b) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  let h = 0;
  const l = (max + min) / 2;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));

  if (d !== 0) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }

  return {
    h: Math.round(h),
    s: Math.round(s * 100),
    l: Math.round(l * 100),
  };
}

export function hslToRgb(hsl: HslColor): RgbColor {
  const h = ((hsl.h % 360) + 360) % 360;
  const s = Math.max(0, Math.min(100, hsl.s)) / 100;
  const l = Math.max(0, Math.min(100, hsl.l)) / 100;

  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;

  let r1 = 0;
  let g1 = 0;
  let b1 = 0;

  if (h < 60) [r1, g1, b1] = [c, x, 0];
  else if (h < 120) [r1, g1, b1] = [x, c, 0];
  else if (h < 180) [r1, g1, b1] = [0, c, x];
  else if (h < 240) [r1, g1, b1] = [0, x, c];
  else if (h < 300) [r1, g1, b1] = [x, 0, c];
  else [r1, g1, b1] = [c, 0, x];

  return {
    r: clampByte((r1 + m) * 255),
    g: clampByte((g1 + m) * 255),
    b: clampByte((b1 + m) * 255),
  };
}

export function cssColorToHex(raw: string | undefined, fallback = '#a78bfa'): string {
  if (!raw) return fallback;
  const asHex = normalizeHex(raw);
  if (asHex) return asHex;
  const rgbMatch = raw.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
  if (rgbMatch) {
    return rgbToHex({
      r: Number(rgbMatch[1]),
      g: Number(rgbMatch[2]),
      b: Number(rgbMatch[3]),
    });
  }
  const hslMatch = raw.match(/hsla?\(\s*(-?\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)%\s*,\s*(\d+(?:\.\d+)?)%/i);
  if (hslMatch) {
    return rgbToHex(
      hslToRgb({
        h: Number(hslMatch[1]),
        s: Number(hslMatch[2]),
        l: Number(hslMatch[3]),
      })
    );
  }
  return fallback;
}

const APPEARANCE_STORAGE_KEY = 'musico_studio_appearance_v1';

export function saveAppearanceSettings(settings: AppearanceSettings): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify(settings));
    }
  } catch {
    // Ignore storage quota errors
  }
}

export function loadAppearanceSettings(): AppearanceSettings {
  try {
    if (typeof localStorage === 'undefined') return { ...DEFAULT_APPEARANCE };
    const raw = localStorage.getItem(APPEARANCE_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_APPEARANCE };
    const parsed = JSON.parse(raw) as Partial<AppearanceSettings>;
    return {
      ...DEFAULT_APPEARANCE,
      ...parsed,
      layerColors: parsed.layerColors && typeof parsed.layerColors === 'object' ? parsed.layerColors : {},
    };
  } catch {
    return { ...DEFAULT_APPEARANCE };
  }
}
