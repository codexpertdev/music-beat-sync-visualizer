import type { AudioAnalysisFrame } from '../types/audio';
import type { AudioSourceFeature, BeatBinding, LayerNode } from '../types/viz';

export interface ModulatedTransform {
  offsetX: number;     // normalized -1..1
  offsetY: number;     // normalized -1..1
  scaleX: number;
  scaleY: number;
  rotationDeg: number;
  opacity: number;
  glowBonus: number;
  hueRotateDeg: number;
  animSpeedMult: number;
  beatSeekPhase: number | null;
}

export function readAudioFeature(frame: AudioAnalysisFrame, source: AudioSourceFeature): number {
  switch (source) {
    case 'subBass':
      return frame.bands.subBass;
    case 'bass':
      return frame.bands.bass;
    case 'lowMid':
      return frame.bands.lowMid;
    case 'mid':
      return frame.bands.mid;
    case 'highMid':
      return frame.bands.highMid;
    case 'treble':
      return frame.bands.treble;
    case 'rms':
      return frame.bands.rms;
    case 'beatIntensity':
      return frame.beat.beatIntensity;
    case 'beatPhase':
      return frame.beat.beatPhase;
    default:
      return 0;
  }
}

/**
 * Evaluates all BeatBinding modifiers on a LayerNode for the current audio frame,
 * returning deterministic, smooth transforms for both live preview and offline export.
 */
export function evaluateLayerModulation(
  layer: LayerNode,
  frame: AudioAnalysisFrame,
  globalIntensity = 1.0
): ModulatedTransform {
  let offsetX = 0;
  let offsetY = 0;
  let scaleMult = 1;
  let rotationDeg = layer.rotation;
  let opacity = layer.opacity;
  let glowBonus = 0;
  let hueRotateDeg = 0;
  let animSpeedMult = 1;
  let beatSeekPhase: number | null = null;

  const t = frame.timeSec;

  for (const b of layer.bindings) {
    const rawVal = readAudioFeature(frame, b.source);
    const val = rawVal * globalIntensity;
    const amt = b.amount;
    const spd = b.speed ?? 1.5;

    switch (b.target) {
      case 'scale':
        scaleMult += val * amt;
        break;
      case 'shakePos': {
        // Deterministic multi-harmonic shake driven by beat energy
        const amp = val * amt;
        offsetX += Math.sin(t * 17 * spd + layer.positionX * 13) * amp;
        offsetY += Math.cos(t * 21 * spd + layer.positionY * 11) * amp;
        break;
      }
      case 'rotation':
        rotationDeg += val * amt;
        break;
      case 'opacity':
        opacity = Math.max(0.05, Math.min(1, opacity * (1 - Math.abs(amt) * 0.5 + val * amt)));
        break;
      case 'glow':
        glowBonus += val * amt * 45;
        break;
      case 'hueRotate':
        hueRotateDeg += val * amt * 180;
        break;
      case 'animSpeed':
        animSpeedMult += val * amt * 2.2;
        break;
      case 'beatSeek':
        beatSeekPhase = (frame.beat.beatPhase + val * amt) % 1;
        break;
    }
  }

  return {
    offsetX,
    offsetY,
    scaleX: Math.max(0.02, layer.scaleX * scaleMult),
    scaleY: Math.max(0.02, layer.scaleY * scaleMult),
    rotationDeg,
    opacity,
    glowBonus,
    hueRotateDeg,
    animSpeedMult: Math.max(0.1, animSpeedMult),
    beatSeekPhase,
  };
}

export function createDefaultBeatBinding(
  source: AudioSourceFeature = 'bass',
  target: BeatBinding['target'] = 'scale',
  amount = 0.28
): BeatBinding {
  return {
    id: `bind-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    source,
    target,
    amount,
    speed: 1.5,
  };
}
