export type ImageFitMode = 'cover' | 'contain';

export interface ImageDimensions {
  width: number;
  height: number;
}

export interface ImageDrawRect {
  dx: number;
  dy: number;
  dw: number;
  dh: number;
}

/**
 * Reads the authoritative intrinsic pixel dimensions of a decoded HTMLImageElement,
 * ignoring any CSS/attribute display sizing.
 */
export function getIntrinsicDimensions(
  img: HTMLImageElement | null | undefined
): ImageDimensions | null {
  if (!img) return null;
  const width = img.naturalWidth || img.width || 0;
  const height = img.naturalHeight || img.height || 0;
  if (width <= 0 || height <= 0) return null;
  return { width, height };
}

export function isImageReady(img: HTMLImageElement | null | undefined): img is HTMLImageElement {
  return Boolean(img && img.complete && getIntrinsicDimensions(img) !== null);
}

/**
 * Computes aspect-ratio-preserving destination geometry without stretching or distortion.
 */
export function computeImagePlacement(
  srcW: number,
  srcH: number,
  dstW: number,
  dstH: number,
  fit: ImageFitMode = 'cover'
): ImageDrawRect {
  const safeSrcW = Math.max(1, srcW);
  const safeSrcH = Math.max(1, srcH);
  const safeDstW = Math.max(1, dstW);
  const safeDstH = Math.max(1, dstH);

  const imgRatio = safeSrcW / safeSrcH;
  const dstRatio = safeDstW / safeDstH;

  let dw = safeDstW;
  let dh = safeDstH;

  if (fit === 'cover') {
    if (imgRatio > dstRatio) {
      dh = safeDstH;
      dw = safeDstH * imgRatio;
    } else {
      dw = safeDstW;
      dh = safeDstW / imgRatio;
    }
  } else {
    if (imgRatio > dstRatio) {
      dw = safeDstW;
      dh = safeDstW / imgRatio;
    } else {
      dh = safeDstH;
      dw = safeDstH * imgRatio;
    }
  }

  return {
    dx: (safeDstW - dw) / 2,
    dy: (safeDstH - dh) / 2,
    dw,
    dh,
  };
}

/**
 * Renders a background image from its original intrinsic resolution using high-quality Canvas smoothing,
 * zero aspect distortion, and a light edge vignette that preserves center brightness and crispness.
 */
export function drawBackgroundImageHighQuality(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  dstW: number,
  dstH: number,
  fit: ImageFitMode = 'cover',
  fallbackColor = '#070912'
): void {
  const dims = getIntrinsicDimensions(img);
  if (!dims) return;

  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  ctx.fillStyle = fallbackColor;
  ctx.fillRect(0, 0, dstW, dstH);

  const primaryRect = computeImagePlacement(dims.width, dims.height, dstW, dstH, fit);

  // When 'contain' leaves side or top/bottom bars, draw a heavily dimmed cover backdrop in the margins
  if (
    fit === 'contain' &&
    (Math.abs(primaryRect.dw - dstW) > 1 || Math.abs(primaryRect.dh - dstH) > 1)
  ) {
    const coverRect = computeImagePlacement(dims.width, dims.height, dstW, dstH, 'cover');
    ctx.save();
    ctx.globalAlpha = 0.24;
    ctx.drawImage(
      img,
      0,
      0,
      dims.width,
      dims.height,
      coverRect.dx,
      coverRect.dy,
      coverRect.dw,
      coverRect.dh
    );
    ctx.restore();
  }

  ctx.drawImage(
    img,
    0,
    0,
    dims.width,
    dims.height,
    primaryRect.dx,
    primaryRect.dy,
    primaryRect.dw,
    primaryRect.dh
  );

  // Gentle edge vignette preserves 96%+ center clarity & highlights while keeping outer overlays readable
  const vig = ctx.createRadialGradient(
    dstW / 2,
    dstH / 2,
    Math.min(dstW, dstH) * 0.28,
    dstW / 2,
    dstH / 2,
    Math.max(dstW, dstH) * 0.72
  );
  vig.addColorStop(0, 'rgba(7, 9, 18, 0.04)');
  vig.addColorStop(1, 'rgba(7, 9, 18, 0.28)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, dstW, dstH);
  ctx.restore();
}
