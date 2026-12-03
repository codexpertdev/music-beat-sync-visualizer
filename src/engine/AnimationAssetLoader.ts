import type { UploadedAnimationAsset } from '../types/project';
import type { LayerNode } from '../types/viz';
import { parseVizArchive } from './VizParser';

export interface LoadedAssetResult {
  asset: UploadedAnimationAsset;
  layer?: LayerNode;
  imageUrl?: string;
  videoEl?: HTMLVideoElement;
}

/**
 * Loads user-uploaded animation, visualization, or design resources (.viz, .zip, Lottie .json,
 * .svg, .png, .jpg, .webp, .gif, .mp4, .webm) and wraps them with beat-reactive bindings.
 */
export async function loadAnimationFile(file: File): Promise<LoadedAssetResult> {
  const name = file.name;
  const ext = (name.split('.').pop() || '').toLowerCase();

  if (ext === 'viz' || ext === 'zip') {
    const buffer = await file.arrayBuffer();
    const vizPackage = await parseVizArchive(buffer, name);
    return {
      asset: {
        id: vizPackage.id,
        name: vizPackage.name,
        kind: 'viz',
        vizPackage,
        createdAt: Date.now(),
      },
    };
  }

  if (ext === 'json') {
    const text = await file.text();
    let json: Record<string, unknown>;
    try {
      json = JSON.parse(text) as Record<string, unknown>;
    } catch {
      throw new Error('Invalid JSON file. Upload a valid Lottie animation JSON.');
    }
    if (!Array.isArray(json.layers) || typeof json.op !== 'number') {
      throw new Error('JSON file does not appear to be a valid Lottie animation (missing layers/op).');
    }

    const id = `lottie-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const totalFrames = Math.max(1, Number(json.op) - Number(json.ip || 0));
    const frameRate = Number(json.fr) || 30;
    const layerId = `layer-${id}`;

    const layer: LayerNode = {
      id: layerId,
      type: 'Lottie',
      name: `${name.replace(/\.json$/i, '')} (Lottie)`,
      visible: true,
      blendMode: 'Alpha',
      positionX: 0.5,
      positionY: 0.5,
      scaleX: 0.55,
      scaleY: 0.55,
      rotation: 0,
      opacity: 1,
      glow: 18,
      bindings: [
        { id: `${id}-b1`, source: 'bass', target: 'scale', amount: 0.32 },
        { id: `${id}-b2`, source: 'beatIntensity', target: 'glow', amount: 0.65 },
        { id: `${id}-b3`, source: 'mid', target: 'animSpeed', amount: 0.9 },
      ],
      lottie: {
        assetId: id,
        animationData: json,
        loop: true,
        syncMode: 'speed',
        baseSpeed: 1,
        totalFrames,
        frameRate,
      },
    };

    return {
      asset: {
        id,
        name: name.replace(/\.json$/i, ''),
        kind: 'lottie',
        layerId,
        createdAt: Date.now(),
      },
      layer,
    };
  }

  if (
    file.type.startsWith('image/') ||
    ['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg'].includes(ext)
  ) {
    const url = URL.createObjectURL(file);
    await new Promise<void>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve();
      img.onerror = () => reject(new Error(`Could not decode image "${name}".`));
      img.src = url;
    });

    const id = `img-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const layerId = `layer-${id}`;
    const isSvg = ext === 'svg' || file.type === 'image/svg+xml';

    const layer: LayerNode = {
      id: layerId,
      type: 'Image',
      name: `${name.replace(/\.[^.]+$/, '')} (${isSvg ? 'SVG' : 'Graphic'})`,
      visible: true,
      blendMode: 'Alpha',
      positionX: 0.5,
      positionY: 0.5,
      scaleX: 0.42,
      scaleY: 0.42,
      rotation: 0,
      opacity: 1,
      glow: 20,
      bindings: [
        { id: `${id}-b1`, source: 'bass', target: 'scale', amount: 0.28 },
        { id: `${id}-b2`, source: 'beatIntensity', target: 'shakePos', amount: 0.014, speed: 1.8 },
        { id: `${id}-b3`, source: 'beatIntensity', target: 'glow', amount: 0.55 },
      ],
      image: {
        assetId: id,
        circleMask: false,
        keepAspectRatio: true,
        color: '#ffffff',
        opacity: 1,
      },
    };

    return {
      asset: {
        id,
        name: name.replace(/\.[^.]+$/, ''),
        kind: isSvg ? 'svg' : 'image',
        previewUrl: url,
        layerId,
        createdAt: Date.now(),
      },
      layer,
      imageUrl: url,
    };
  }

  if (file.type.startsWith('video/') || ['mp4', 'webm', 'mov'].includes(ext)) {
    const url = URL.createObjectURL(file);
    const videoEl = document.createElement('video');
    videoEl.src = url;
    videoEl.muted = true;
    videoEl.loop = true;
    videoEl.playsInline = true;
    videoEl.crossOrigin = 'anonymous';
    await new Promise<void>((resolve, reject) => {
      videoEl.onloadeddata = () => resolve();
      videoEl.onerror = () => reject(new Error(`Browser could not decode video "${name}".`));
    });
    videoEl.play().catch(() => {});

    const id = `vid-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const layerId = `layer-${id}`;
    const layer: LayerNode = {
      id: layerId,
      type: 'Video',
      name: `${name.replace(/\.[^.]+$/, '')} (Video)`,
      visible: true,
      blendMode: 'Screen',
      positionX: 0.5,
      positionY: 0.5,
      scaleX: 1.0,
      scaleY: 1.0,
      rotation: 0,
      opacity: 0.85,
      glow: 0,
      bindings: [
        { id: `${id}-b1`, source: 'bass', target: 'scale', amount: 0.12 },
        { id: `${id}-b2`, source: 'beatIntensity', target: 'opacity', amount: 0.3 },
      ],
      video: {
        assetId: id,
        syncMode: 'beatPulse',
        baseSpeed: 1,
      },
    };

    return {
      asset: {
        id,
        name: name.replace(/\.[^.]+$/, ''),
        kind: 'video',
        previewUrl: url,
        layerId,
        createdAt: Date.now(),
      },
      layer,
      videoEl,
    };
  }

  throw new Error(
    `Unsupported animation/design format ".${ext}". Supported: .viz, .zip, Lottie .json, .svg, .png, .jpg, .webp, .gif, .mp4, .webm`
  );
}
