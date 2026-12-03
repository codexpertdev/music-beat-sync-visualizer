/**
 * Generates procedural offscreen textures matching Avee Player `internalres:*` identifiers
 * so imported .viz templates render particles, flares, vignettes, and masks cleanly.
 */
const textureCache = new Map<string, HTMLCanvasElement>();

export function getInternalTexture(id?: string): HTMLCanvasElement | null {
  if (!id) return null;
  const key = id.replace(/^internalres:/, '');
  const existing = textureCache.get(key);
  if (existing) return existing;

  const size = key.includes('vignette') ? 512 : key.includes('rainbow') ? 256 : 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (!ctx) return null;

  if (key === 'white') {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, size, size);
  } else if (key === 'black') {
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, size, size);
  } else if (key === 'transparent') {
    ctx.clearRect(0, 0, size, size);
  } else if (key.startsWith('vignette')) {
    const cx = size / 2;
    const g = ctx.createRadialGradient(cx, cx, size * 0.22, cx, cx, size * 0.56);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(0.65, 'rgba(0,0,0,0.35)');
    g.addColorStop(1, 'rgba(0,0,0,0.92)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  } else if (key.startsWith('rainbow')) {
    const g = ctx.createLinearGradient(0, 0, size, size);
    g.addColorStop(0, '#ff2e63');
    g.addColorStop(0.2, '#ff9a3c');
    g.addColorStop(0.4, '#f9f871');
    g.addColorStop(0.6, '#00f5d4');
    g.addColorStop(0.8, '#4361ee');
    g.addColorStop(1, '#b5179e');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  } else if (key.startsWith('lens_flare')) {
    const cx = size / 2;
    const g = ctx.createRadialGradient(cx, cx, 0, cx, cx, cx);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.25, 'rgba(180,230,255,0.65)');
    g.addColorStop(0.6, 'rgba(90,150,255,0.18)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    // Subtle cross rays
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, cx);
    ctx.lineTo(size, cx);
    ctx.moveTo(cx, 0);
    ctx.lineTo(cx, size);
    ctx.stroke();
  } else if (key === 'particle_sharp') {
    const cx = size / 2;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(cx, cx, size * 0.42, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Default soft radial glow sprite (particle_circle_blur4, particle_blur01, etc.)
    const cx = size / 2;
    const g = ctx.createRadialGradient(cx, cx, 0, cx, cx, cx);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.35, 'rgba(255,255,255,0.65)');
    g.addColorStop(0.7, 'rgba(255,255,255,0.18)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }

  textureCache.set(key, c);
  return c;
}
