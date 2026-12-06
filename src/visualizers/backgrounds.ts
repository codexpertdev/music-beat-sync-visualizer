export interface DefaultBackgroundPreset {
  id: string;
  name: string;
  tag: string;
  previewGradient: string;
  svg: string;
}

const DEFAULT_ARTIST_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <defs>
    <radialGradient id="bg" cx="50%" cy="35%" r="70%">
      <stop offset="0%" stop-color="#4c3575"/>
      <stop offset="55%" stop-color="#1c1f38"/>
      <stop offset="100%" stop-color="#0b0e19"/>
    </radialGradient>
    <linearGradient id="rim" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#a78bfa"/>
      <stop offset="100%" stop-color="#38bdf8"/>
    </linearGradient>
    <radialGradient id="glow" cx="50%" cy="42%" r="42%">
      <stop offset="0%" stop-color="#a78bfa" stop-opacity="0.55"/>
      <stop offset="100%" stop-color="#a78bfa" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="512" height="512" fill="url(#bg)"/>
  <circle cx="256" cy="215" r="190" fill="url(#glow)"/>
  <circle cx="256" cy="256" r="228" fill="none" stroke="url(#rim)" stroke-width="4" opacity="0.45"/>
  <!-- Stylized studio artist silhouette with headphones -->
  <path d="M136 456c10-72 62-116 120-116s110 44 120 116" fill="#0d1120" stroke="url(#rim)" stroke-width="5"/>
  <circle cx="256" cy="216" r="66" fill="#0e1324" stroke="url(#rim)" stroke-width="5"/>
  <!-- Headphones arc -->
  <path d="M174 218c0-54 36-96 82-96s82 42 82 96" fill="none" stroke="#e2e8f0" stroke-width="10" stroke-linecap="round"/>
  <rect x="156" y="196" width="24" height="56" rx="12" fill="#a78bfa"/>
  <rect x="332" y="196" width="24" height="56" rx="12" fill="#38bdf8"/>
  <!-- Studio mic -->
  <rect x="244" y="294" width="24" height="42" rx="12" fill="#cbd5e1"/>
  <line x1="256" y1="336" x2="256" y2="395" stroke="#94a3b8" stroke-width="6" stroke-linecap="round"/>
</svg>`;

export const DEFAULT_BACKGROUNDS: ReadonlyArray<DefaultBackgroundPreset> = [
  {
    id: 'studio-stage',
    name: 'Midnight Studio Stage',
    tag: 'STAGE LIGHTS',
    previewGradient: 'radial-gradient(circle at 50% 25%, #6d28d988, #090d1a 75%)',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720">
      <defs>
        <radialGradient id="st1" cx="50%" cy="18%" r="72%">
          <stop offset="0%" stop-color="#6d28d9" stop-opacity="0.65"/>
          <stop offset="45%" stop-color="#1b1838" stop-opacity="0.9"/>
          <stop offset="100%" stop-color="#070912"/>
        </radialGradient>
        <linearGradient id="beam1" x1="20%" y1="0%" x2="55%" y2="100%">
          <stop offset="0%" stop-color="#a78bfa" stop-opacity="0.4"/>
          <stop offset="100%" stop-color="#a78bfa" stop-opacity="0"/>
        </linearGradient>
        <linearGradient id="beam2" x1="80%" y1="0%" x2="45%" y2="100%">
          <stop offset="0%" stop-color="#38bdf8" stop-opacity="0.35"/>
          <stop offset="100%" stop-color="#38bdf8" stop-opacity="0"/>
        </linearGradient>
      </defs>
      <rect width="1280" height="720" fill="url(#st1)"/>
      <polygon points="220,0 300,0 740,720 420,720" fill="url(#beam1)"/>
      <polygon points="980,0 1060,0 860,720 540,720" fill="url(#beam2)"/>
      <ellipse cx="640" cy="645" rx="520" ry="70" fill="#a78bfa" opacity="0.14"/>
      <circle cx="190" cy="210" r="24" fill="#c4b5fd" opacity="0.18"/>
      <circle cx="1090" cy="180" r="32" fill="#38bdf8" opacity="0.16"/>
      <circle cx="880" cy="410" r="18" fill="#f472b6" opacity="0.14"/>
      <rect y="560" width="1280" height="160" fill="#05070e" opacity="0.55"/>
    </svg>`,
  },
  {
    id: 'cosmic-nebula',
    name: 'Cosmic Nebula Night',
    tag: 'SPACE',
    previewGradient: 'radial-gradient(circle at 60% 40%, #2563eb77, #7c3aed55 45%, #070a14)',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720">
      <defs>
        <radialGradient id="cn1" cx="35%" cy="38%" r="55%">
          <stop offset="0%" stop-color="#7c3aed" stop-opacity="0.6"/>
          <stop offset="55%" stop-color="#1e1b4b" stop-opacity="0.4"/>
          <stop offset="100%" stop-color="#050711" stop-opacity="0"/>
        </radialGradient>
        <radialGradient id="cn2" cx="72%" cy="62%" r="50%">
          <stop offset="0%" stop-color="#06b6d4" stop-opacity="0.45"/>
          <stop offset="60%" stop-color="#0f172a" stop-opacity="0.25"/>
          <stop offset="100%" stop-color="#050711" stop-opacity="0"/>
        </radialGradient>
      </defs>
      <rect width="1280" height="720" fill="#060812"/>
      <rect width="1280" height="720" fill="url(#cn1)"/>
      <rect width="1280" height="720" fill="url(#cn2)"/>
      <g fill="#e2e8f0" opacity="0.65">
        <circle cx="140" cy="120" r="1.8"/><circle cx="320" cy="80" r="1.4"/>
        <circle cx="540" cy="150" r="2.2"/><circle cx="760" cy="95" r="1.6"/>
        <circle cx="990" cy="140" r="2"/><circle cx="1150" cy="210" r="1.5"/>
        <circle cx="210" cy="360" r="1.5"/><circle cx="430" cy="490" r="2.1"/>
        <circle cx="840" cy="520" r="1.7"/><circle cx="1040" cy="430" r="2.3"/>
        <circle cx="620" cy="610" r="1.4"/><circle cx="120" cy="590" r="1.8"/>
      </g>
    </svg>`,
  },
  {
    id: 'neon-city',
    name: 'Neon Cyberpunk Skyline',
    tag: 'CITY NIGHT',
    previewGradient: 'linear-gradient(180deg, #1e1b4b, #ec489944 65%, #090d16)',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720">
      <defs>
        <linearGradient id="sky" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stop-color="#0a0e1d"/>
          <stop offset="55%" stop-color="#1e163b"/>
          <stop offset="100%" stop-color="#090c16"/>
        </linearGradient>
      </defs>
      <rect width="1280" height="720" fill="url(#sky)"/>
      <circle cx="640" cy="360" r="210" fill="#ec4899" opacity="0.14"/>
      <g fill="#0c1120">
        <rect x="40" y="340" width="95" height="380"/><rect x="150" y="250" width="110" height="470"/>
        <rect x="280" y="380" width="85" height="340"/><rect x="380" y="210" width="130" height="510"/>
        <rect x="530" y="310" width="100" height="410"/><rect x="650" y="190" width="125" height="530"/>
        <rect x="790" y="290" width="110" height="430"/><rect x="920" y="230" width="120" height="490"/>
        <rect x="1060" y="330" width="95" height="390"/><rect x="1170" y="270" width="90" height="450"/>
      </g>
      <g fill="#38bdf8" opacity="0.45">
        <rect x="172" y="280" width="12" height="18"/><rect x="198" y="280" width="12" height="18"/>
        <rect x="410" y="250" width="14" height="22"/><rect x="445" y="290" width="14" height="22"/>
        <rect x="680" y="230" width="14" height="24"/><rect x="715" y="275" width="14" height="24"/>
        <rect x="950" y="265" width="12" height="20"/><rect x="985" y="305" width="12" height="20"/>
      </g>
      <circle cx="240" cy="480" r="36" fill="#ff6aa9" opacity="0.16"/>
      <circle cx="1010" cy="460" r="44" fill="#38bdf8" opacity="0.16"/>
    </svg>`,
  },
  {
    id: 'sunset-mountains',
    name: 'Sunset Horizon Peaks',
    tag: 'LANDSCAPE',
    previewGradient: 'linear-gradient(180deg, #4c1d95, #f9731666 55%, #090c17)',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720">
      <defs>
        <linearGradient id="sunsky" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stop-color="#14102b"/>
          <stop offset="50%" stop-color="#581c87"/>
          <stop offset="82%" stop-color="#ea580c" stop-opacity="0.65"/>
          <stop offset="100%" stop-color="#090c16"/>
        </linearGradient>
      </defs>
      <rect width="1280" height="720" fill="url(#sunsky)"/>
      <circle cx="640" cy="410" r="130" fill="#fb923c" opacity="0.55"/>
      <polygon points="0,560 220,390 450,510 680,350 930,490 1140,380 1280,480 1280,720 0,720" fill="#13162a"/>
      <polygon points="0,610 180,490 410,580 650,460 880,570 1110,470 1280,560 1280,720 0,720" fill="#090c15"/>
    </svg>`,
  },
  {
    id: 'liquid-velvet',
    name: 'Abstract Liquid Velvet',
    tag: 'ABSTRACT',
    previewGradient: 'linear-gradient(135deg, #312e81, #be185d55 55%, #080b14)',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720">
      <defs>
        <linearGradient id="lv1" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#0c1122"/>
          <stop offset="50%" stop-color="#22173d"/>
          <stop offset="100%" stop-color="#090c16"/>
        </linearGradient>
      </defs>
      <rect width="1280" height="720" fill="url(#lv1)"/>
      <path d="M0 440 C 320 280, 620 560, 1280 320 L 1280 720 L 0 720 Z" fill="#6d28d9" opacity="0.22"/>
      <path d="M0 520 C 420 360, 820 620, 1280 420 L 1280 720 L 0 720 Z" fill="#06b6d4" opacity="0.16"/>
      <path d="M0 240 C 360 120, 740 340, 1280 180" fill="none" stroke="#a78bfa" stroke-width="3" opacity="0.28"/>
    </svg>`,
  },
  {
    id: 'dark-concrete',
    name: 'Minimal Dark Studio',
    tag: 'MINIMAL',
    previewGradient: 'radial-gradient(circle at 50% 45%, #33415555, #080a11 75%)',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720">
      <defs>
        <radialGradient id="dc" cx="50%" cy="42%" r="65%">
          <stop offset="0%" stop-color="#263044"/>
          <stop offset="55%" stop-color="#111623"/>
          <stop offset="100%" stop-color="#070910"/>
        </radialGradient>
      </defs>
      <rect width="1280" height="720" fill="url(#dc)"/>
      <circle cx="640" cy="360" r="290" fill="none" stroke="#94a3b8" stroke-width="1.5" opacity="0.12"/>
      <circle cx="640" cy="360" r="390" fill="none" stroke="#94a3b8" stroke-width="1" opacity="0.08"/>
    </svg>`,
  },
];

const cachedImages = new Map<string, HTMLImageElement>();

function svgToImage(cacheKey: string, svg: string): HTMLImageElement | null {
  if (typeof Image === 'undefined') return null;
  const existing = cachedImages.get(cacheKey);
  if (existing) return existing;

  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  cachedImages.set(cacheKey, img);
  return img;
}

export function getDefaultBackgroundImage(bgId: string): HTMLImageElement | null {
  if (!bgId || bgId === 'none') return null;
  const preset = DEFAULT_BACKGROUNDS.find((b) => b.id === bgId);
  if (!preset) return null;
  return svgToImage(`bg:${preset.id}`, preset.svg);
}

export function getDefaultArtistImage(): HTMLImageElement | null {
  return svgToImage('artist:default', DEFAULT_ARTIST_SVG);
}

export function getDefaultBackgroundDataUrl(bgId: string): string | undefined {
  const preset = DEFAULT_BACKGROUNDS.find((b) => b.id === bgId);
  if (!preset) return undefined;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(preset.svg)}`;
}
