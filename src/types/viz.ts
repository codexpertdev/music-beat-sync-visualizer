export type BlendMode =
  | 'Alpha'
  | 'PreMulAlpha'
  | 'Screen'
  | 'Add'
  | 'AddAlpha'
  | 'Multiply'
  | 'Overlay';

export type LayerType =
  | 'Composition'
  | 'AudioProvider'
  | 'Bars'
  | 'Waveform'
  | 'Particles'
  | 'Image'
  | 'Lottie'
  | 'Video'
  | 'Text'
  | 'AppLogo'
  | 'BlurEffect'
  | 'MotionBlurEffect'
  | 'RgbSplitEffect'
  | 'MirrorEffect';

export type AudioSourceFeature =
  | 'bass'
  | 'subBass'
  | 'lowMid'
  | 'mid'
  | 'highMid'
  | 'treble'
  | 'rms'
  | 'beatIntensity'
  | 'beatPhase';

export type BeatTargetProperty =
  | 'scale'
  | 'shakePos'
  | 'rotation'
  | 'opacity'
  | 'glow'
  | 'hueRotate'
  | 'animSpeed'
  | 'beatSeek';

export interface BeatBinding {
  id: string;
  source: AudioSourceFeature;
  target: BeatTargetProperty;
  amount: number;     // Multiplier (e.g. 0.35 for +35% scale on beat)
  speed?: number;     // Optional oscillation speed for shake/rotation
  smoothing?: number; // 0..0.95
}

export interface AudioProviderConfig {
  sampleProvider: 'Spectrum' | 'Spectrum2' | 'Waveform';
  sampleOutCount: number;
  lowerHz: number;
  higherHz: number;
  hzLinearFactor: number;
  mirrorSamples: boolean;
  repeatSamples: number;
  smooth: number;
  outputMultiplier: number;
  beatSmooth: number;
  beatRangeBarFirst: number;
  beatRangeBarLast: number;
}

export interface BarsConfig {
  shapePath: 'Circle' | 'HorizontalLine' | 'SidedPolygon';
  sides?: number;
  radius: number;
  gap: number;
  segmentStyle: 'Bars' | 'Line' | 'SharpBars' | 'RoundBars';
  colorFrom: string;
  colorTo: string;
  heightScale: number;
  minHeightScale: number;
  maxHeightScale: number;
  barHeightMultiplier: number;
  mirror: boolean;
  flipEveryOther: boolean;
  audioProviderIndex: number;
  softness: number;
}

export interface ParticlesConfig {
  count: number;
  particleScale: number;
  spawnTime: number;
  color: string;
  internalRes?: string;
  assetId?: string;
  mirrorX: boolean;
  speed: number;
}

export interface ImageConfig {
  assetId?: string;
  internalRes?: string;
  compositionIndex?: number;
  maskAssetId?: string;
  maskInternalRes?: string;
  maskCompositionIndex?: number;
  circleMask: boolean;
  keepAspectRatio: boolean;
  color: string;
  opacity: number;
}

export interface LottieConfig {
  assetId: string;
  animationData: Record<string, unknown>;
  loop: boolean;
  syncMode: 'speed' | 'beatStep' | 'rhythmCycle';
  baseSpeed: number;
  totalFrames: number;
  frameRate: number;
}

export interface VideoLayerConfig {
  assetId: string;
  syncMode: 'continuous' | 'beatPulse';
  baseSpeed: number;
}

export interface TextConfig {
  text: string;
  color: string;
  fontSize: number;
  fontFamily?: string;
}

export interface EffectConfig {
  strength: number;
  targetCompositionIndex?: number;
  splitAmount?: number;
  mirrorMode?: 'Horizontal' | 'Vertical' | 'Both';
}

export interface LayerNode {
  id: string;
  type: LayerType;
  name: string;
  visible: boolean;
  blendMode: BlendMode;
  positionX: number; // 0..1 normalized
  positionY: number; // 0..1 normalized
  scaleX: number;
  scaleY: number;
  rotation: number;  // degrees
  opacity: number;   // 0..1
  glow: number;      // 0..100
  bindings: BeatBinding[];
  children?: LayerNode[];
  sourceComposition?: number;
  audioProvider?: AudioProviderConfig;
  bars?: BarsConfig;
  particles?: ParticlesConfig;
  image?: ImageConfig;
  lottie?: LottieConfig;
  video?: VideoLayerConfig;
  text?: TextConfig;
  effect?: EffectConfig;
  raw?: Record<string, unknown>;
}

export interface VizImportDiagnostics {
  warnings: string[];
  missingAssets: string[];
  unsupportedComponents: string[];
  resolvedAssetsCount: number;
  supportedLayersCount: number;
}

export interface VizPackage {
  id: string;
  name: string;
  sourceVersion: string;
  compositionsCount: number;
  layers: LayerNode[];
  audioProviders: AudioProviderConfig[];
  assets: Record<string, { url: string; mime: string; width?: number; height?: number }>;
  /** Nested compositions indexed by Avee composition index for composition:N references */
  compositionLayers: Record<number, LayerNode[]>;
  diagnostics?: VizImportDiagnostics;
}

export interface AveeProp<T = unknown> {
  v?: T;
  t?: string;
  o?: number;
  tag?: string;
  [key: string]: unknown;
}

export interface AveeSceneJson {
  ver?: string | number;
  template?: string | number;
  objType?: string;
  compositions?: Array<{
    _name?: string;
    elements?: Array<Record<string, unknown>>;
  }>;
}
