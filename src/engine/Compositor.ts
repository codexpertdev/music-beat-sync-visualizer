import lottie, { type AnimationItem } from 'lottie-web';
import type { AppearanceSettings } from '../types/appearance';
import type { AudioAnalysisFrame } from '../types/audio';
import type { AudioProviderConfig, BlendMode, LayerNode } from '../types/viz';
import {
  type ImageFitMode,
  drawBackgroundImageHighQuality,
  isImageReady,
} from '../utils/imagePlacement';
import { sampleAudioProvider } from './BeatAnalyzer';
import { evaluateLayerModulation } from './BeatModulator';
import { getInternalTexture } from './InternalTextures';

export interface RenderContextOptions {
  width: number;
  height: number;
  backgroundColor: string;
  backgroundImage?: HTMLImageElement | null;
  backgroundFit?: ImageFitMode;
  globalIntensity: number;
  globalGlow: number;
  songTitle: string;
  artistName: string;
  artworkUrl?: string;
  showProgress?: boolean;
  colorOverrides?: Partial<AppearanceSettings>;
  applyGlobalColors?: boolean;
}

interface LottieRuntime {
  anim: AnimationItem;
  canvas: HTMLCanvasElement;
  totalFrames: number;
  frameRate: number;
  currentFrame: number;
}

function blendToCompositeOp(mode: BlendMode): GlobalCompositeOperation {
  switch (mode) {
    case 'Add':
    case 'AddAlpha':
      return 'lighter';
    case 'Screen':
      return 'screen';
    case 'Multiply':
      return 'multiply';
    case 'Overlay':
      return 'overlay';
    default:
      return 'source-over';
  }
}

function fmtClock(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '00:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/**
 * Multi-pass Canvas 2D compositor supporting nested Avee compositions, Bars,
 * Waveform, Particles, Images, Lottie JSONs, Videos, Text, MotionBlur, Blur,
 * RgbSplit, and Mirror effects — identically for live preview and offline export.
 */
export class Compositor {
  private imageCache = new Map<string, HTMLImageElement>();
  private videoElements = new Map<string, HTMLVideoElement>();
  private lottieCache = new Map<string, LottieRuntime>();
  private trailCanvas: HTMLCanvasElement | null = null;
  private workCanvas: HTMLCanvasElement | null = null;
  private rgbCanvasR: HTMLCanvasElement | null = null;
  private rgbCanvasB: HTMLCanvasElement | null = null;
  private lastTimeSec = 0;

  public registerAssetUrl(assetId: string, url: string): void {
    const existing = this.imageCache.get(assetId);
    if (!existing || existing.dataset.rawUrl !== url) {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.dataset.rawUrl = url;
      img.src = url;
      this.imageCache.set(assetId, img);
    }
  }

  public registerVideoElement(assetId: string, video: HTMLVideoElement): void {
    this.videoElements.set(assetId, video);
  }

  public registerVizAssets(assets: Record<string, { url: string }>): void {
    for (const key of Array.from(this.imageCache.keys())) {
      if (!key.startsWith('__')) {
        this.imageCache.delete(key);
      }
    }
    for (const [id, entry] of Object.entries(assets)) {
      this.registerAssetUrl(id, entry.url);
    }
  }

  public disposeLottie(assetId: string): void {
    const rt = this.lottieCache.get(assetId);
    if (rt) {
      rt.anim.destroy();
      this.lottieCache.delete(assetId);
    }
  }

  private getOrCreateLottie(layer: LayerNode): LottieRuntime | null {
    const cfg = layer.lottie;
    if (!cfg) return null;
    const existing = this.lottieCache.get(cfg.assetId);
    if (existing) return existing;

    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 512;
    const dummyContainer = document.createElement('div');
    const anim = lottie.loadAnimation<'canvas'>({
      container: dummyContainer,
      renderer: 'canvas',
      loop: cfg.loop,
      autoplay: false,
      animationData: structuredClone(cfg.animationData),
      rendererSettings: {
        context: c.getContext('2d')!,
        clearCanvas: true,
      },
    });
    const rt: LottieRuntime = {
      anim,
      canvas: c,
      totalFrames: Math.max(1, anim.totalFrames || cfg.totalFrames || 60),
      frameRate: cfg.frameRate || 30,
      currentFrame: 0,
    };
    this.lottieCache.set(cfg.assetId, rt);
    return rt;
  }

  private ensureScratch(w: number, h: number): void {
    if (!this.workCanvas) this.workCanvas = document.createElement('canvas');
    if (this.workCanvas.width !== w || this.workCanvas.height !== h) {
      this.workCanvas.width = w;
      this.workCanvas.height = h;
    }
    if (!this.trailCanvas) this.trailCanvas = document.createElement('canvas');
    if (this.trailCanvas.width !== w || this.trailCanvas.height !== h) {
      this.trailCanvas.width = w;
      this.trailCanvas.height = h;
    }
  }

  public render(
    ctx: CanvasRenderingContext2D,
    layers: LayerNode[],
    audioProviders: AudioProviderConfig[],
    frame: AudioAnalysisFrame,
    opts: RenderContextOptions
  ): void {
    const { width: w, height: h, backgroundColor, globalIntensity, globalGlow } = opts;
    this.ensureScratch(w, h);
    const dt = Math.max(1 / 240, Math.min(0.1, Math.abs(frame.timeSec - this.lastTimeSec) || 1 / 60));
    this.lastTimeSec = frame.timeSec;

    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.clearRect(0, 0, w, h);
    const bgColor =
      opts.applyGlobalColors && opts.colorOverrides?.background
        ? opts.colorOverrides.background
        : backgroundColor;
    ctx.fillStyle = bgColor;
    ctx.fillRect(0, 0, w, h);

    if (isImageReady(opts.backgroundImage)) {
      drawBackgroundImageHighQuality(
        ctx,
        opts.backgroundImage,
        w,
        h,
        opts.backgroundFit || 'cover',
        bgColor
      );
    }

    // Subtle beat-reactive ambient backdrop pulse
    const beatPulse = frame.beat.beatIntensity * 0.16 * globalIntensity;
    if (beatPulse > 0.01) {
      const glowHex = opts.applyGlobalColors ? (opts.colorOverrides?.glow || opts.colorOverrides?.primary) : undefined;
      const bgGrad = ctx.createRadialGradient(w / 2, h / 2, 10, w / 2, h / 2, Math.max(w, h) * 0.65);
      if (glowHex && /^#[0-9a-f]{6}$/i.test(glowHex)) {
        const alphaByte = Math.round(beatPulse * 255).toString(16).padStart(2, '0');
        bgGrad.addColorStop(0, `${glowHex}${alphaByte}`);
      } else {
        bgGrad.addColorStop(0, `rgba(56, 189, 248, ${beatPulse.toFixed(3)})`);
      }
      bgGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, w, h);
    }

    // Motion blur trail blend if any visible MotionBlurEffect exists
    const hasMotionBlur = this.hasVisibleType(layers, 'MotionBlurEffect');
    if (hasMotionBlur && this.trailCanvas) {
      ctx.save();
      ctx.globalAlpha = 0.24 + frame.beat.beatIntensity * 0.12;
      ctx.drawImage(this.trailCanvas, 0, 0, w, h);
      ctx.restore();
    }

    // Optional album artwork badge if user uploaded cover art and no custom image covers it
    if (opts.artworkUrl) {
      this.registerAssetUrl('__track_artwork__', opts.artworkUrl);
    }

    this.renderLayerList(ctx, layers, audioProviders, frame, opts, dt, 0);

    // Save frame into motion blur trail buffer
    if (hasMotionBlur && this.trailCanvas) {
      const tctx = this.trailCanvas.getContext('2d');
      if (tctx) {
        tctx.clearRect(0, 0, w, h);
        tctx.drawImage(ctx.canvas, 0, 0, w, h);
      }
    }

    // Subtle bottom playback progress bar
    if (opts.showProgress !== false && frame.durationSec > 0) {
      const pct = Math.max(0, Math.min(1, frame.timeSec / frame.durationSec));
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      ctx.fillRect(0, h - 4, w, 4);
      ctx.fillStyle = (opts.applyGlobalColors && opts.colorOverrides?.primary) || '#38bdf8';
      ctx.fillRect(0, h - 4, w * pct, 4);
    }

    ctx.restore();
    void globalGlow;
  }

  private hasVisibleType(layers: LayerNode[], target: LayerNode['type']): boolean {
    for (const l of layers) {
      if (!l.visible) continue;
      if (l.type === target) return true;
      if (l.children && this.hasVisibleType(l.children, target)) return true;
    }
    return false;
  }

  private renderLayerList(
    ctx: CanvasRenderingContext2D,
    layers: LayerNode[],
    audioProviders: AudioProviderConfig[],
    frame: AudioAnalysisFrame,
    opts: RenderContextOptions,
    dt: number,
    depth: number
  ): void {
    if (depth > 8) return;
    const { width: w, height: h, globalIntensity, globalGlow } = opts;

    for (const layer of layers) {
      if (!layer.visible || layer.type === 'AudioProvider') continue;

      const mod = evaluateLayerModulation(layer, frame, globalIntensity);

      if (layer.type === 'Composition') {
        ctx.save();
        ctx.globalCompositeOperation = blendToCompositeOp(layer.blendMode);
        ctx.globalAlpha = mod.opacity;
        this.renderLayerList(ctx, layer.children || [], audioProviders, frame, opts, dt, depth + 1);
        ctx.restore();
        continue;
      }

      if (layer.type === 'MotionBlurEffect') {
        if (layer.children?.length) {
          ctx.save();
          ctx.globalCompositeOperation = blendToCompositeOp(layer.blendMode);
          ctx.globalAlpha = mod.opacity;
          this.renderLayerList(ctx, layer.children, audioProviders, frame, opts, dt, depth + 1);
          ctx.restore();
        }
        continue;
      }

      if (layer.type === 'BlurEffect') {
        if (layer.children?.length) {
          ctx.save();
          ctx.globalCompositeOperation = blendToCompositeOp(layer.blendMode);
          ctx.globalAlpha = mod.opacity;
          this.renderLayerList(ctx, layer.children, audioProviders, frame, opts, dt, depth + 1);
          ctx.restore();
        }
        const strength = (layer.effect?.strength ?? 0.35) * (1 + frame.beat.beatIntensity * 0.4);
        if (strength > 0.05 && this.workCanvas) {
          const wctx = this.workCanvas.getContext('2d');
          if (wctx) {
            wctx.clearRect(0, 0, w, h);
            wctx.drawImage(ctx.canvas, 0, 0, w, h);
            ctx.save();
            ctx.globalCompositeOperation = 'lighter';
            ctx.globalAlpha = Math.min(0.32, strength * 0.45);
            ctx.filter = `blur(${Math.round(strength * 14)}px)`;
            ctx.drawImage(this.workCanvas, 0, 0, w, h);
            ctx.restore();
          }
        }
        continue;
      }

      if (layer.type === 'MirrorEffect') {
        if (layer.children?.length) {
          ctx.save();
          ctx.globalCompositeOperation = blendToCompositeOp(layer.blendMode);
          ctx.globalAlpha = mod.opacity;
          this.renderLayerList(ctx, layer.children, audioProviders, frame, opts, dt, depth + 1);
          ctx.restore();
        }
        if (this.workCanvas) {
          const wctx = this.workCanvas.getContext('2d');
          if (wctx) {
            wctx.clearRect(0, 0, w, h);
            wctx.drawImage(ctx.canvas, 0, 0, w, h);
            ctx.save();
            ctx.globalCompositeOperation = blendToCompositeOp(layer.blendMode);
            ctx.globalAlpha = Math.min(0.65, (layer.effect?.strength ?? 0.4) + 0.15);
            ctx.translate(w, 0);
            ctx.scale(-1, 1);
            ctx.drawImage(this.workCanvas, 0, 0, w, h);
            ctx.restore();
          }
        }
        continue;
      }

      if (layer.type === 'RgbSplitEffect') {
        if (layer.children?.length) {
          ctx.save();
          ctx.globalCompositeOperation = blendToCompositeOp(layer.blendMode);
          ctx.globalAlpha = mod.opacity;
          this.renderLayerList(ctx, layer.children, audioProviders, frame, opts, dt, depth + 1);
          ctx.restore();
        }
        const splitPx = ((layer.effect?.splitAmount ?? 6) + frame.beat.beatIntensity * 14) * globalIntensity;
        if (splitPx > 0.5 && this.workCanvas) {
          this.renderRgbSplit(ctx, w, h, splitPx);
        }
        continue;
      }

      const cx = (layer.positionX + mod.offsetX) * w;
      const cy = (layer.positionY + mod.offsetY) * h;

      ctx.save();
      ctx.globalCompositeOperation = blendToCompositeOp(layer.blendMode);
      ctx.globalAlpha = mod.opacity;
      if (mod.hueRotateDeg !== 0) {
        ctx.filter = `hue-rotate(${Math.round(mod.hueRotateDeg)}deg)`;
      }
      ctx.translate(cx, cy);
      ctx.rotate((mod.rotationDeg * Math.PI) / 180);

      const shadowAmount = Math.max(0, (layer.glow + mod.glowBonus) * (globalGlow / 70));
      if (shadowAmount > 0) {
        ctx.shadowBlur = Math.min(48, shadowAmount);
      }

      switch (layer.type) {
        case 'Bars':
          this.renderBars(ctx, layer, mod.scaleX, mod.scaleY, audioProviders, frame, w, h, globalIntensity, opts);
          break;
        case 'Waveform':
          this.renderWaveform(ctx, layer, mod.scaleX, mod.scaleY, frame, w, h, globalIntensity, opts);
          break;
        case 'Particles':
          this.renderParticles(ctx, layer, mod.scaleX, mod.scaleY, mod.animSpeedMult, frame, w, h, globalIntensity, opts);
          break;
        case 'Image':
          this.renderImageLayer(ctx, layer, mod.scaleX, mod.scaleY, w, h, opts);
          break;
        case 'Lottie':
          this.renderLottieLayer(ctx, layer, mod.scaleX, mod.scaleY, mod.animSpeedMult, mod.beatSeekPhase, dt, w, h);
          break;
        case 'Video':
          this.renderVideoLayer(ctx, layer, mod.scaleX, mod.scaleY, mod.animSpeedMult, w, h);
          break;
        case 'Text':
          this.renderTextLayer(ctx, layer, mod.scaleX, mod.scaleY, frame, opts);
          break;
        case 'AppLogo':
          ctx.fillStyle = 'rgba(226, 232, 240, 0.5)';
          ctx.font = `600 ${Math.max(12, Math.round(h * 0.018))}px Inter, system-ui, sans-serif`;
          ctx.textAlign = 'center';
          ctx.fillText('BEATSYNC STUDIO', 0, 0);
          break;
      }

      ctx.restore();
    }
  }

  private renderRgbSplit(ctx: CanvasRenderingContext2D, w: number, h: number, shift: number): void {
    if (!this.workCanvas) return;
    if (!this.rgbCanvasR) this.rgbCanvasR = document.createElement('canvas');
    if (!this.rgbCanvasB) this.rgbCanvasB = document.createElement('canvas');
    if (this.rgbCanvasR.width !== w || this.rgbCanvasR.height !== h) {
      this.rgbCanvasR.width = w;
      this.rgbCanvasR.height = h;
      this.rgbCanvasB.width = w;
      this.rgbCanvasB.height = h;
    }

    const wctx = this.workCanvas.getContext('2d');
    const rctx = this.rgbCanvasR.getContext('2d');
    const bctx = this.rgbCanvasB.getContext('2d');
    if (!wctx || !rctx || !bctx) return;

    wctx.clearRect(0, 0, w, h);
    wctx.drawImage(ctx.canvas, 0, 0, w, h);

    rctx.clearRect(0, 0, w, h);
    rctx.drawImage(this.workCanvas, 0, 0);
    rctx.globalCompositeOperation = 'source-atop';
    rctx.fillStyle = 'rgba(255, 40, 80, 0.55)';
    rctx.fillRect(0, 0, w, h);
    rctx.globalCompositeOperation = 'source-over';

    bctx.clearRect(0, 0, w, h);
    bctx.drawImage(this.workCanvas, 0, 0);
    bctx.globalCompositeOperation = 'source-atop';
    bctx.fillStyle = 'rgba(40, 210, 255, 0.55)';
    bctx.fillRect(0, 0, w, h);
    bctx.globalCompositeOperation = 'source-over';

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.28;
    ctx.drawImage(this.rgbCanvasR, -shift, 0);
    ctx.drawImage(this.rgbCanvasB, shift, 0);
    ctx.restore();
  }

  private renderBars(
    ctx: CanvasRenderingContext2D,
    layer: LayerNode,
    scaleX: number,
    scaleY: number,
    audioProviders: AudioProviderConfig[],
    frame: AudioAnalysisFrame,
    w: number,
    h: number,
    globalIntensity: number,
    opts: RenderContextOptions
  ): void {
    const cfg = layer.bars;
    if (!cfg) return;
    const provider = audioProviders[cfg.audioProviderIndex] || audioProviders[0];
    const samples = sampleAudioProvider(frame, provider);
    const n = samples.length;
    const minDim = Math.min(w, h);
    const baseRadius = minDim * 0.52 * Math.max(0.08, scaleX) * cfg.radius;
    const maxLen = minDim * 0.28 * cfg.heightScale * cfg.barHeightMultiplier * globalIntensity * Math.max(0.25, scaleY * 2.2);

    const layerOverride = opts.colorOverrides?.layerColors?.[layer.id];
    const cFrom =
      layerOverride ||
      (opts.applyGlobalColors ? opts.colorOverrides?.spectrum || opts.colorOverrides?.gradientStart : undefined) ||
      cfg.colorFrom;
    const cTo =
      layerOverride ||
      (opts.applyGlobalColors
        ? opts.colorOverrides?.useGradient === false
          ? cFrom
          : opts.colorOverrides?.gradientEnd || opts.colorOverrides?.secondary
        : undefined) ||
      cfg.colorTo;

    const grad = ctx.createLinearGradient(-baseRadius, -baseRadius, baseRadius, baseRadius);
    grad.addColorStop(0, cFrom);
    grad.addColorStop(1, cTo);
    ctx.strokeStyle = grad;
    ctx.fillStyle = grad;
    ctx.shadowColor = (opts.applyGlobalColors && opts.colorOverrides?.glow) || cFrom;

    if (cfg.shapePath === 'HorizontalLine') {
      const spanW = w * Math.min(0.92, Math.max(0.35, scaleX * 1.8));
      const bw = Math.max(2, (spanW / n) * 0.68);
      for (let i = 0; i < n; i++) {
        const val = Math.max(cfg.minHeightScale, Math.min(cfg.maxHeightScale, samples[i]));
        const bh = Math.max(3, val * maxLen * 1.35);
        const x = -spanW / 2 + (i / n) * spanW;
        if (cfg.segmentStyle === 'SharpBars') {
          ctx.beginPath();
          ctx.moveTo(x, 0);
          ctx.lineTo(x + bw / 2, -bh);
          ctx.lineTo(x + bw, 0);
          ctx.closePath();
          ctx.fill();
          if (cfg.mirror) {
            ctx.beginPath();
            ctx.moveTo(x, 0);
            ctx.lineTo(x + bw / 2, bh);
            ctx.lineTo(x + bw, 0);
            ctx.closePath();
            ctx.fill();
          }
        } else {
          const r = cfg.segmentStyle === 'RoundBars' ? bw / 2 : 0;
          if (cfg.mirror) {
            drawRoundRect(ctx, x, -bh / 2, bw, bh, r);
          } else {
            drawRoundRect(ctx, x, -bh, bw, bh, r);
          }
          ctx.fill();
        }
      }
      return;
    }

    // Circle or SidedPolygon path
    const sides = cfg.shapePath === 'SidedPolygon' ? Math.max(3, cfg.sides || 6) : 0;
    const pointAt = (tNorm: number, extraLen: number): [number, number] => {
      const angle = tNorm * Math.PI * 2 - Math.PI / 2;
      let r = baseRadius;
      if (sides >= 3) {
        const sector = (Math.PI * 2) / sides;
        const local = ((angle % sector) + sector) % sector - sector / 2;
        r = baseRadius / Math.max(0.45, Math.cos(local));
      }
      return [Math.cos(angle) * (r + extraLen), Math.sin(angle) * (r + extraLen)];
    };

    if (cfg.segmentStyle === 'Line') {
      ctx.lineWidth = Math.max(2, minDim * 0.0032);
      ctx.beginPath();
      for (let i = 0; i <= n; i++) {
        const idx = i % n;
        const val = Math.max(cfg.minHeightScale, Math.min(cfg.maxHeightScale, samples[idx]));
        const [x, y] = pointAt(i / n, val * maxLen);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.stroke();

      // Inner crisp base ring
      ctx.globalAlpha *= 0.45;
      ctx.beginPath();
      for (let i = 0; i <= 72; i++) {
        const [x, y] = pointAt(i / 72, 0);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.stroke();
      return;
    }

    const lineW = Math.max(2, Math.min(10, (Math.PI * 2 * baseRadius) / n * 0.56));
    ctx.lineWidth = lineW;
    ctx.lineCap = cfg.segmentStyle === 'RoundBars' ? 'round' : 'butt';

    for (let i = 0; i < n; i++) {
      const val = Math.max(cfg.minHeightScale, Math.min(cfg.maxHeightScale, samples[i]));
      const len = val * maxLen;
      const sign = cfg.flipEveryOther && i % 2 === 1 ? -1 : 1;
      const [x0, y0] = pointAt(i / n, cfg.mirror ? -len * 0.35 : 0);
      const [x1, y1] = pointAt(i / n, Math.max(3, len * sign));
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();
    }
  }

  private renderWaveform(
    ctx: CanvasRenderingContext2D,
    layer: LayerNode,
    scaleX: number,
    scaleY: number,
    frame: AudioAnalysisFrame,
    w: number,
    h: number,
    globalIntensity: number,
    opts: RenderContextOptions
  ): void {
    const cfg = layer.bars;
    const layerOverride = opts.colorOverrides?.layerColors?.[layer.id];
    const c1 =
      layerOverride ||
      (opts.applyGlobalColors ? opts.colorOverrides?.waveform : undefined) ||
      cfg?.colorFrom ||
      '#38bdf8';
    const c2 =
      layerOverride ||
      (opts.applyGlobalColors ? opts.colorOverrides?.secondary : undefined) ||
      cfg?.colorTo ||
      '#34d399';
    const spanW = w * Math.min(0.95, Math.max(0.4, scaleX));
    const amp = h * 0.28 * scaleY * globalIntensity;
    const wave = frame.waveform;
    const grad = ctx.createLinearGradient(-spanW / 2, 0, spanW / 2, 0);
    grad.addColorStop(0, c1);
    grad.addColorStop(1, c2);

    ctx.strokeStyle = grad;
    ctx.shadowColor = (opts.applyGlobalColors && opts.colorOverrides?.glow) || c1;
    ctx.lineWidth = Math.max(2.5, h * 0.0045);
    ctx.beginPath();
    const step = Math.max(1, Math.floor(wave.length / 240));
    for (let i = 0; i < wave.length; i += step) {
      const x = -spanW / 2 + (i / wave.length) * spanW;
      const y = wave[i] * amp;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  private renderParticles(
    ctx: CanvasRenderingContext2D,
    layer: LayerNode,
    scaleX: number,
    scaleY: number,
    animSpeedMult: number,
    frame: AudioAnalysisFrame,
    w: number,
    h: number,
    globalIntensity: number,
    opts: RenderContextOptions
  ): void {
    const cfg = layer.particles;
    if (!cfg) return;
    const count = Math.min(260, Math.max(12, cfg.count));
    const t = frame.timeSec * (0.45 + animSpeedMult * 0.45);
    const sprite = cfg.assetId
      ? this.imageCache.get(cfg.assetId)
      : getInternalTexture(cfg.internalRes || 'internalres:particle_circle_blur4');
    const spreadX = w * 0.48 * Math.min(1.4, Math.max(0.4, scaleX));
    const spreadY = h * 0.48 * Math.min(1.4, Math.max(0.4, scaleY));

    const pColor =
      opts.colorOverrides?.layerColors?.[layer.id] ||
      (opts.applyGlobalColors ? opts.colorOverrides?.particle : undefined) ||
      cfg.color;
    ctx.fillStyle = pColor;
    ctx.shadowColor = (opts.applyGlobalColors && opts.colorOverrides?.glow) || pColor;

    for (let i = 0; i < count; i++) {
      const bin = frame.bins[i % Math.min(256, frame.bins.length)] || 0;
      const seedA = (i * 2.39996) % (Math.PI * 2);
      const radialBase = ((i * 37) % 100) / 100;
      const progress = (radialBase + t * (0.08 + (i % 7) * 0.012)) % 1;
      const angle = seedA + Math.sin(t * 0.4 + i) * 0.18;
      const x = Math.cos(angle) * progress * spreadX;
      const y = Math.sin(angle) * progress * spreadY;
      const size = (2.5 + bin * 12 * globalIntensity + frame.beat.beatIntensity * 4) * (cfg.particleScale * 0.45);

      ctx.globalAlpha = Math.max(0.12, Math.min(0.95, (1 - progress * 0.65) * (0.35 + bin * 0.65)));
      if (sprite && (!(sprite instanceof HTMLImageElement) || (sprite.complete && sprite.naturalWidth > 0))) {
        ctx.drawImage(sprite, x - size, y - size, size * 2, size * 2);
      } else {
        ctx.beginPath();
        ctx.arc(x, y, size * 0.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  private renderImageLayer(
    ctx: CanvasRenderingContext2D,
    layer: LayerNode,
    scaleX: number,
    scaleY: number,
    w: number,
    h: number,
    opts: RenderContextOptions
  ): void {
    const cfg = layer.image;
    if (!cfg) return;

    let drawable: CanvasImageSource | null = null;
    let natW = 256;
    let natH = 256;

    if (cfg.assetId) {
      const im = this.imageCache.get(cfg.assetId);
      if (!im || !im.complete || !im.naturalWidth) return;
      drawable = im;
      natW = im.naturalWidth;
      natH = im.naturalHeight;
    } else if (cfg.internalRes) {
      // Avoid solid white/black full-frame fills hiding layers when Avee mask compositions are referenced
      const isSolidFill = cfg.internalRes === 'internalres:white' || cfg.internalRes === 'internalres:black';
      if (
        isSolidFill &&
        (cfg.maskCompositionIndex !== undefined ||
          (layer.blendMode === 'Alpha' && scaleX >= 0.85 && scaleY >= 0.85))
      ) {
        return;
      }
      const tex = getInternalTexture(cfg.internalRes);
      if (!tex) return;
      drawable = tex;
      natW = tex.width;
      natH = tex.height;
    } else {
      return;
    }

    let drawW = w * scaleX;
    let drawH = h * scaleY;
    if (cfg.keepAspectRatio && natW > 0 && natH > 0) {
      const aspect = natW / natH;
      if (drawW / drawH > aspect) drawW = drawH * aspect;
      else drawH = drawW / aspect;
    }

    // Optional static mask support
    let maskDrawable: CanvasImageSource | null = null;
    if (cfg.maskAssetId) {
      const mim = this.imageCache.get(cfg.maskAssetId);
      if (mim && mim.complete && mim.naturalWidth) maskDrawable = mim;
    } else if (cfg.maskInternalRes && cfg.maskInternalRes !== 'internalres:white') {
      maskDrawable = getInternalTexture(cfg.maskInternalRes);
    }

    if (cfg.circleMask) {
      ctx.beginPath();
      ctx.arc(0, 0, Math.min(drawW, drawH) / 2, 0, Math.PI * 2);
      ctx.clip();
    }

    const tintColor = opts.colorOverrides?.layerColors?.[layer.id] || cfg.color;
    const needsTint =
      Boolean(tintColor) &&
      tintColor !== '#ffffff' &&
      tintColor !== '#fff' &&
      tintColor !== 'hsla(0, 0%, 100%, 1.000)' &&
      !tintColor.endsWith('100%, 1.000)');

    if ((maskDrawable || needsTint) && this.workCanvas) {
      const wctx = this.workCanvas.getContext('2d');
      if (wctx) {
        const mw = Math.max(1, Math.round(drawW));
        const mh = Math.max(1, Math.round(drawH));
        if (this.workCanvas.width < mw || this.workCanvas.height < mh) {
          this.workCanvas.width = Math.max(w, mw);
          this.workCanvas.height = Math.max(h, mh);
        }
        wctx.imageSmoothingEnabled = true;
        wctx.imageSmoothingQuality = 'high';
        wctx.clearRect(0, 0, mw, mh);
        wctx.globalCompositeOperation = 'source-over';
        wctx.drawImage(drawable, 0, 0, mw, mh);
        if (needsTint) {
          wctx.globalCompositeOperation = 'source-atop';
          wctx.globalAlpha = 0.72;
          wctx.fillStyle = tintColor;
          wctx.fillRect(0, 0, mw, mh);
          wctx.globalAlpha = 1;
        }
        if (maskDrawable) {
          wctx.globalCompositeOperation = 'destination-in';
          wctx.drawImage(maskDrawable, 0, 0, mw, mh);
        }
        wctx.globalCompositeOperation = 'source-over';
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(this.workCanvas, 0, 0, mw, mh, -drawW / 2, -drawH / 2, drawW, drawH);
        return;
      }
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(drawable, -drawW / 2, -drawH / 2, drawW, drawH);
  }

  private renderLottieLayer(
    ctx: CanvasRenderingContext2D,
    layer: LayerNode,
    scaleX: number,
    scaleY: number,
    animSpeedMult: number,
    beatSeekPhase: number | null,
    dt: number,
    w: number,
    h: number
  ): void {
    const rt = this.getOrCreateLottie(layer);
    const cfg = layer.lottie;
    if (!rt || !cfg) return;

    let targetFrame = rt.currentFrame;
    if (cfg.syncMode === 'rhythmCycle' && beatSeekPhase !== null) {
      targetFrame = beatSeekPhase * rt.totalFrames;
    } else if (cfg.syncMode === 'beatStep') {
      targetFrame = (rt.currentFrame + dt * rt.frameRate * cfg.baseSpeed * animSpeedMult * 1.4) % rt.totalFrames;
    } else {
      targetFrame = (rt.currentFrame + dt * rt.frameRate * cfg.baseSpeed * animSpeedMult) % rt.totalFrames;
    }

    rt.currentFrame = targetFrame;
    rt.anim.goToAndStop(targetFrame, true);

    const size = Math.min(w, h) * Math.max(scaleX, scaleY);
    ctx.drawImage(rt.canvas, -size / 2, -size / 2, size, size);
  }

  private renderVideoLayer(
    ctx: CanvasRenderingContext2D,
    layer: LayerNode,
    scaleX: number,
    scaleY: number,
    animSpeedMult: number,
    w: number,
    h: number
  ): void {
    const cfg = layer.video;
    if (!cfg) return;
    const vid = this.videoElements.get(cfg.assetId);
    if (!vid || vid.readyState < 2) return;
    if (cfg.syncMode === 'beatPulse') {
      vid.playbackRate = Math.max(0.5, Math.min(2.5, cfg.baseSpeed * animSpeedMult));
    } else {
      vid.playbackRate = cfg.baseSpeed;
    }
    const drawW = w * scaleX;
    const drawH = h * scaleY;
    ctx.drawImage(vid, -drawW / 2, -drawH / 2, drawW, drawH);
  }

  private renderTextLayer(
    ctx: CanvasRenderingContext2D,
    layer: LayerNode,
    scaleX: number,
    scaleY: number,
    frame: AudioAnalysisFrame,
    opts: RenderContextOptions
  ): void {
    const cfg = layer.text;
    if (!cfg) return;
    const text = (cfg.text || '{title}')
      .replaceAll('{title}', opts.songTitle || 'Untitled Track')
      .replaceAll('{artist}', opts.artistName || 'Local Audio')
      .replaceAll('{time}', fmtClock(frame.timeSec))
      .replaceAll('{bpm}', String(frame.beat.bpm));

    const scaledSize = Math.round((cfg.fontSize || 28) * (opts.height / 720) * ((scaleX + scaleY) * 0.5));
    const textColor =
      opts.colorOverrides?.layerColors?.[layer.id] ||
      (opts.applyGlobalColors ? opts.colorOverrides?.primary : undefined) ||
      cfg.color ||
      '#ffffff';
    ctx.fillStyle = textColor;
    ctx.shadowColor = (opts.applyGlobalColors && opts.colorOverrides?.glow) || '#00d5ff';
    ctx.font = `600 ${Math.max(12, scaledSize)}px Inter, system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 0, 0);
  }
}

function drawRoundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}
