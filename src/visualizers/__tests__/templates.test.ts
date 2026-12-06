import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_BACKGROUNDS } from '../backgrounds';
import {
  ARTIST_FRAME_STYLES,
  COLOR_THEMES,
  TEMPLATE_CATEGORIES,
  VISUALIZER_TEMPLATES,
  renderVisualizerFrame,
} from '../templates';

function createMockCanvasContext(): CanvasRenderingContext2D {
  const gradientStub = { addColorStop: vi.fn() };
  return {
    clearRect: vi.fn(),
    fillRect: vi.fn(),
    strokeRect: vi.fn(),
    drawImage: vi.fn(),
    beginPath: vi.fn(),
    closePath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    arc: vi.fn(),
    arcTo: vi.fn(),
    clip: vi.fn(),
    fill: vi.fn(),
    stroke: vi.fn(),
    save: vi.fn(),
    restore: vi.fn(),
    translate: vi.fn(),
    rotate: vi.fn(),
    fillText: vi.fn(),
    createLinearGradient: vi.fn(() => gradientStub),
    createRadialGradient: vi.fn(() => gradientStub),
    fillStyle: '',
    strokeStyle: '',
    shadowColor: '',
    shadowBlur: 0,
    lineWidth: 1,
    lineCap: 'butt',
    globalAlpha: 1,
    font: '',
    textAlign: 'left',
    textBaseline: 'alphabetic',
  } as unknown as CanvasRenderingContext2D;
}

describe('Renderforest-style Visualizer Templates', () => {
  it('defines 24 unique templates across categories', () => {
    expect(VISUALIZER_TEMPLATES).toHaveLength(24);
    const ids = new Set(VISUALIZER_TEMPLATES.map((t) => t.id));
    expect(ids.size).toBe(24);
    for (const tpl of VISUALIZER_TEMPLATES) {
      expect(TEMPLATE_CATEGORIES).toContain(tpl.category);
    }
  });

  it('renders all 24 templates cleanly at 16:9, 1:1, and 9:16 without errors', () => {
    const freqData = new Uint8Array(1024);
    const timeData = new Uint8Array(2048);
    for (let i = 0; i < freqData.length; i++) freqData[i] = (i * 19) % 255;
    for (let i = 0; i < timeData.length; i++) timeData[i] = 128 + Math.round(Math.sin(i * 0.1) * 90);

    const sizes: Array<[number, number]> = [
      [1280, 720],
      [1080, 1080],
      [1080, 1920],
    ];

    VISUALIZER_TEMPLATES.forEach((tpl, templateIndex) => {
      expect(DEFAULT_BACKGROUNDS.some((b) => b.id === tpl.defaultBgId)).toBe(true);
      sizes.forEach(([width, height], sIdx) => {
        const ctx = createMockCanvasContext();
        const artistFrame = ARTIST_FRAME_STYLES[templateIndex % ARTIST_FRAME_STYLES.length].id;
        expect(() =>
          renderVisualizerFrame({
            ctx,
            width,
            height,
            templateIndex,
            freqData,
            timeData,
            theme: COLOR_THEMES[templateIndex % COLOR_THEMES.length],
            energy: 0.9,
            bands: 64,
            bgImage: null,
            coverImage: null,
            artistFrame,
            trackTitle: 'Midnight Horizon',
            artistName: 'Studio Test',
            progress: 0.42,
            currentTimeLabel: '01:15',
            totalTimeLabel: '03:00',
            showTitle: true,
            showWave: true,
            showProgress: true,
            isPlaying: sIdx !== 2,
            heroMode: false,
            nowMs: 1700000000000 + templateIndex * 100,
          })
        ).not.toThrow();
      });
    });
  });

  it('includes 6 built-in default backgrounds and 6 artist frame styles', () => {
    expect(DEFAULT_BACKGROUNDS).toHaveLength(6);
    expect(ARTIST_FRAME_STYLES).toHaveLength(6);
  });
});
