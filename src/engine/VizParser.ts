import { unzipSync } from 'fflate';
import type {
  AudioProviderConfig,
  AveeProp,
  AveeSceneJson,
  BarsConfig,
  BeatBinding,
  BlendMode,
  LayerNode,
  LayerType,
  VizPackage,
} from '../types/viz';

/**
 * Unwraps an Avee property object `{ v, t, o }` or returns primitive directly.
 */
function propVal<T>(obj: Record<string, unknown> | undefined, key: string, fallback: T): T {
  if (!obj) return fallback;
  const raw = obj[key];
  if (raw && typeof raw === 'object' && 'v' in (raw as AveeProp)) {
    const v = (raw as AveeProp<T>).v;
    return v === undefined || v === null ? fallback : v;
  }
  return raw === undefined || raw === null ? fallback : (raw as T);
}

function parseVec2(v: unknown, fallback: [number, number]): [number, number] {
  if (typeof v !== 'string') return fallback;
  const parts = v.trim().split(/[\s,]+/).map(Number);
  if (parts.length >= 2 && Number.isFinite(parts[0]) && Number.isFinite(parts[1])) {
    return [parts[0], parts[1]];
  }
  return fallback;
}

/**
 * Converts Avee signed 32-bit ARGB int (`crgba`, e.g. -1 or -16711936) or HSLA float string
 * (`chsla4f`, e.g. "0.55 1.0 0.5 1.0") into CSS rgba() / hex color.
 */
export function aveeColorToCss(raw: unknown, fallback = '#38bdf8'): string {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    const u = raw >>> 0;
    const a = ((u >>> 24) & 0xff) / 255;
    const r = (u >>> 16) & 0xff;
    const g = (u >>> 8) & 0xff;
    const b = u & 0xff;
    if (a >= 0.995) {
      return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
    }
    return `rgba(${r}, ${g}, ${b}, ${a.toFixed(3)})`;
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (trimmed.startsWith('#') || trimmed.startsWith('rgb') || trimmed.startsWith('hsl')) {
      return trimmed;
    }
    const nums = trimmed.split(/[\s,]+/).map(Number);
    if (nums.length >= 4 && nums.every(Number.isFinite)) {
      // Avee chsla4f stores normalized H S L A (0..1) or RGBA floats depending on version
      const [c0, c1, c2, c3] = nums;
      const h = Math.round(((c0 % 1) + 1) % 1 * 360);
      const s = Math.round(Math.max(0, Math.min(1, c1)) * 100);
      const l = Math.round(Math.max(0, Math.min(1, c2)) * 100);
      return `hsla(${h}, ${s}%, ${l}%, ${Math.max(0, Math.min(1, c3)).toFixed(3)})`;
    }
  }
  return fallback;
}

/**
 * Sniffs binary magic headers so extensionless embedded assets inside `.viz` archives
 * (such as `7`, `15`, `1000032896`, `48928`) receive accurate MIME types.
 */
export function sniffImageMime(bytes: Uint8Array, fileName = ''): string {
  if (bytes.length >= 4) {
    if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
      return 'image/png';
    }
    if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
      return 'image/jpeg';
    }
    if (bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38) {
      return 'image/gif';
    }
    if (
      bytes.length >= 12 &&
      bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
      bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
    ) {
      return 'image/webp';
    }
  }
  const head = new TextDecoder().decode(bytes.subarray(0, 128)).trim().toLowerCase();
  if (head.startsWith('<svg') || head.includes('<svg')) return 'image/svg+xml';
  const ext = fileName.toLowerCase().split('.').pop();
  if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg';
  if (ext === 'webp') return 'image/webp';
  if (ext === 'gif') return 'image/gif';
  return 'image/png';
}

function parseBindingsFromElement(el: Record<string, unknown>): BeatBinding[] {
  const bindings: BeatBinding[] = [];

  const measPos = el.MeasurePos as Record<string, unknown> | undefined;
  const posWhat = propVal<string>(measPos, 'measureWhat', 'Nothing');
  if (posWhat && posWhat !== 'Nothing') {
    const amt = Number(propVal(measPos, 'A', 0.35)) || 0.35;
    const spd = Number(propVal(measPos, 'B', 1.2)) || 1.2;
    bindings.push({
      id: `pos-${Math.random().toString(36).slice(2, 7)}`,
      source: posWhat.includes('Beat') ? 'beatIntensity' : 'bass',
      target: 'shakePos',
      amount: Math.min(1.5, amt * 0.045),
      speed: spd,
    });
  }

  const measScale = el.measureScale as Record<string, unknown> | undefined;
  const scaleWhat = propVal<string>(measScale, 'measureWhat', 'Nothing');
  if (scaleWhat && scaleWhat !== 'Nothing') {
    const amt = Number(propVal(measScale, 'A', 0.25)) || 0.25;
    bindings.push({
      id: `scale-${Math.random().toString(36).slice(2, 7)}`,
      source: scaleWhat.includes('Beat') ? 'beatIntensity' : 'bass',
      target: 'scale',
      amount: Math.min(1.2, Math.abs(amt) > 2 ? amt * 0.05 : amt * 0.45),
    });
  }

  const measRot = el.measureRot as Record<string, unknown> | undefined;
  const rotWhat = propVal<string>(measRot, 'measureWhat', 'Nothing');
  if (rotWhat && rotWhat !== 'Nothing') {
    const amt = Number(propVal(measRot, 'A', 0.4)) || 0.4;
    bindings.push({
      id: `rot-${Math.random().toString(36).slice(2, 7)}`,
      source: rotWhat.includes('Beat') ? 'beatIntensity' : 'mid',
      target: 'rotation',
      amount: amt * 18,
      speed: Number(propVal(measRot, 'B', 1)) || 1,
    });
  }

  const measAnim = el.measureAnimationSpeed as Record<string, unknown> | undefined;
  const animWhat = propVal<string>(measAnim, 'measureWhat', 'Nothing');
  if (animWhat && animWhat !== 'Nothing') {
    const amt = Number(propVal(measAnim, 'B', 0.5)) || 0.5;
    bindings.push({
      id: `anim-${Math.random().toString(36).slice(2, 7)}`,
      source: 'beatIntensity',
      target: 'animSpeed',
      amount: amt,
    });
  }

  return bindings;
}

function normalizeBlendMode(raw: string): BlendMode {
  if (
    raw === 'Alpha' ||
    raw === 'PreMulAlpha' ||
    raw === 'Screen' ||
    raw === 'Add' ||
    raw === 'AddAlpha' ||
    raw === 'Multiply' ||
    raw === 'Overlay'
  ) {
    return raw;
  }
  return 'Alpha';
}

function resolveLocalAssetId(rawRef: string, assets: VizPackage['assets']): string | undefined {
  const m = rawRef.match(/^local:(.+)$/);
  if (!m) return undefined;
  const target = m[1].trim();
  if (assets[target]) return target;
  const targetLower = target.toLowerCase();
  const targetBase = targetLower.split('/').pop() || targetLower;
  const keys = Object.keys(assets);
  const exactCi = keys.find((k) => k.toLowerCase() === targetLower);
  if (exactCi) return exactCi;
  return keys.find((k) => {
    const kb = k.toLowerCase().split('/').pop() || k.toLowerCase();
    return kb === targetBase;
  });
}

/**
 * Parses an Avee `.viz` or nested `.viz.zip` archive into a structured `VizPackage`.
 */
export async function parseVizArchive(buffer: ArrayBuffer, fileName: string): Promise<VizPackage> {
  if (!buffer || buffer.byteLength === 0) {
    throw new Error(`"${fileName}" is empty (0 bytes).`);
  }

  const rawBytes = new Uint8Array(buffer);
  const headText = new TextDecoder().decode(rawBytes.subarray(0, 64)).trimStart();

  let entries: Record<string, Uint8Array> = {};
  let scene: AveeSceneJson | null = null;

  // Support raw JSON `.viz` files as well as ZIP-compressed Avee archives
  if (headText.startsWith('{')) {
    try {
      scene = JSON.parse(new TextDecoder().decode(rawBytes)) as AveeSceneJson;
    } catch (err) {
      throw new Error(
        `Invalid JSON inside "${fileName}": ${err instanceof Error ? err.message : 'Malformed JSON'}`
      );
    }
  } else if (headText.startsWith('<')) {
    throw new Error(
      `Unsupported XML-based configuration in "${fileName}". Only Avee JSON scene.json .viz archives are supported.`
    );
  } else {
    try {
      entries = unzipSync(rawBytes);
    } catch (err) {
      throw new Error(
        `Corrupted or invalid .viz ZIP archive "${fileName}": ${err instanceof Error ? err.message : 'Unzip failed'}`
      );
    }

    // Handle wrapper zips such as `viz file 262.viz.zip`, nested `.viz` files, or subfolder scene.json
    const findSceneKey = (map: Record<string, Uint8Array>) =>
      Object.keys(map).find((k) => k.toLowerCase() === 'scene.json') ||
      Object.keys(map).find((k) => /(^|\/)scene\.json$/i.test(k));

    let sceneKey = findSceneKey(entries);
    if (!sceneKey) {
      const nestedKey = Object.keys(entries).find((k) => k.toLowerCase().endsWith('.viz'));
      if (nestedKey) {
        try {
          entries = unzipSync(entries[nestedKey]);
          sceneKey = findSceneKey(entries);
        } catch {
          throw new Error(`Nested .viz archive "${nestedKey}" inside "${fileName}" is corrupted.`);
        }
      }
    }

    const sceneBytes = sceneKey ? entries[sceneKey] : undefined;
    if (!sceneBytes) {
      const xmlFallback = Object.keys(entries).find((k) => k.toLowerCase().endsWith('.xml'));
      if (xmlFallback) {
        throw new Error(
          `Found XML configuration "${xmlFallback}" instead of Avee scene.json inside "${fileName}".`
        );
      }
      throw new Error('Invalid .viz package: scene.json was not found inside the archive.');
    }

    try {
      scene = JSON.parse(new TextDecoder().decode(sceneBytes)) as AveeSceneJson;
    } catch (err) {
      throw new Error(
        `Invalid scene.json in "${fileName}": ${err instanceof Error ? err.message : 'JSON parse error'}`
      );
    }
  }

  const comps = Array.isArray(scene?.compositions) ? scene.compositions : [];
  if (!comps.length) {
    throw new Error('Invalid scene.json: no compositions array found.');
  }

  // Extract embedded image assets with magic-byte MIME sniffing
  const assets: VizPackage['assets'] = {};
  for (const [name, bytes] of Object.entries(entries)) {
    if (!bytes.length || name.endsWith('.json') || name.startsWith('__MACOSX')) continue;
    const mime = sniffImageMime(bytes, name);
    const blob = new Blob([bytes.slice()], { type: mime });
    assets[name] = {
      url: URL.createObjectURL(blob),
      mime,
    };
  }

  const audioProviders: AudioProviderConfig[] = [];
  const compositionLayers: Record<number, LayerNode[]> = {};
  const unsupportedSet = new Set<string>();
  const missingAssetsSet = new Set<string>();
  const warnings: string[] = [];
  let supportedLayersCount = 0;

  const SUPPORTED_TYPES = new Set([
    'Composition',
    'AudioProvider',
    'Bars',
    'Waveform',
    'Particles',
    'Image',
    'Text',
    'AppLogo',
    'BlurEffect',
    'MotionBlurEffect',
    'RgbSplitEffect',
    'MirrorEffect',
  ]);

  const parseElement = (el: Record<string, unknown>, compIdx: number, elIdx: number, stack: number[]): LayerNode => {
    const rawType = String(el.objType || el.v || 'Image');
    if (!SUPPORTED_TYPES.has(rawType)) {
      unsupportedSet.add(rawType);
    }
    const type: LayerType = (SUPPORTED_TYPES.has(rawType) ? rawType : 'Image') as LayerType;
    if (type !== 'AudioProvider') supportedLayersCount++;

    const [px, py] = parseVec2(propVal(el, 'position', '0.5 0.5'), [0.5, 0.5]);
    const [sx, sy] = parseVec2(propVal(el, 'scale', '1.0 1.0'), [1.0, 1.0]);
    const tag = String(propVal(el, 'tag', '') || '');
    const rawName = String(el._name || type);
    const name = tag && tag !== 'www.vizfile.com' ? `${rawName} · ${tag}` : rawName;
    const blendMode = normalizeBlendMode(String(propVal(el, 'blendMode', 'Alpha')));
    const visible = Number(propVal(el, 'visible', 1)) !== 0;
    const rotation = Number(propVal(el, 'rotation', 0)) || 0;
    const bindings = parseBindingsFromElement(el);

    const baseNode: LayerNode = {
      id: `viz-c${compIdx}-e${elIdx}-${Math.random().toString(36).slice(2, 6)}`,
      type,
      name,
      visible,
      blendMode,
      positionX: px,
      positionY: py,
      scaleX: sx,
      scaleY: sy,
      rotation,
      opacity: 1,
      glow: type === 'Bars' || type === 'Particles' ? 35 : 0,
      bindings,
      raw: el,
    };

    if (type === 'AudioProvider') {
      const cfg: AudioProviderConfig = {
        sampleProvider: propVal(el, 'sampleProvider', 'Spectrum2'),
        sampleOutCount: Number(propVal(el, 'sampleOutCount', 72)) || 72,
        lowerHz: Number(propVal(el, 'lowerHz', 40)) || 40,
        higherHz: Number(propVal(el, 'higherHz', 14000)) || 14000,
        hzLinearFactor: Number(propVal(el, 'hzLinearFactor', 0.35)) ?? 0.35,
        mirrorSamples: Number(propVal(el, 'mirrorSamples', 0)) !== 0,
        repeatSamples: Number(propVal(el, 'repeatSamples', 1)) || 1,
        smooth: Number(propVal(el, 'smooth', 0.8)) || 0.8,
        outputMultiplier: Number(propVal(el, 'outputMultiplier', 0.35)) || 0.35,
        beatSmooth: Number(propVal(el, 'beatSmooth', 0.25)) || 0.25,
        beatRangeBarFirst: Number(propVal(el, 'beatRangeBarFirst', 0)) || 0,
        beatRangeBarLast: Number(propVal(el, 'beatRangeBarLast', 0.25)) || 0.25,
      };
      audioProviders.push(cfg);
      baseNode.audioProvider = cfg;
    } else if (type === 'Bars') {
      const shapeObj = el.ShapePath as Record<string, unknown> | undefined;
      const shapeV = String(propVal(el, 'ShapePath', 'Circle'));
      const shapePath: BarsConfig['shapePath'] =
        shapeV === 'HorizontalLine'
          ? 'HorizontalLine'
          : shapeV === 'SidedPolygon'
            ? 'SidedPolygon'
            : 'Circle';

      const seg1Obj = el.Segment1 as Record<string, unknown> | undefined;
      const segV = String(propVal(el, 'Segment1', 'Bars'));
      const segmentStyle: BarsConfig['segmentStyle'] =
        segV === 'Line' || segV === 'SharpBars' || segV === 'RoundBars' ? segV : 'Bars';

      const colorFrom = aveeColorToCss(propVal(seg1Obj, 'colorFrom', -1), '#38bdf8');
      const colorTo = aveeColorToCss(propVal(seg1Obj, 'colorTo', -1), '#a855f7');

      baseNode.bars = {
        shapePath,
        sides: Number(propVal(shapeObj, 'sides', 6)) || 6,
        radius: Number(propVal(shapeObj, 'radius', 1)) || 1,
        gap: Number(propVal(shapeObj, 'gap', 0)) || 0,
        segmentStyle,
        colorFrom,
        colorTo,
        heightScale: Number(propVal(el, 'heightScale', 1.2)) || 1.2,
        minHeightScale: Number(propVal(el, 'minHeightScale', 0.01)) || 0.01,
        maxHeightScale: Number(propVal(el, 'maxHeightScale', 1)) || 1,
        barHeightMultiplier: Number(propVal(seg1Obj, 'barHeightMultiplier', 1)) || 1,
        mirror: Number(propVal(seg1Obj, 'mirror', 0)) !== 0,
        flipEveryOther: Number(propVal(seg1Obj, 'flipEveryOther', 0)) !== 0,
        audioProviderIndex: Math.max(0, (Number(propVal(el, 'audioProviderIndex', 1)) || 1) - 1),
        softness: Number(propVal(el, 'softness', 0)) || 0,
      };
    } else if (type === 'Particles') {
      const custom = String(propVal(el, 'customImage', 'internalres:particle_circle_blur4'));
      const resolvedId = resolveLocalAssetId(custom, assets);
      if (custom.startsWith('local:') && !resolvedId) {
        missingAssetsSet.add(custom.slice(6));
      }
      baseNode.particles = {
        count: Math.min(350, Number(propVal(el, 'CountLimit', 140)) || 140),
        particleScale: Number(propVal(el, 'particleScale', 2.2)) || 2.2,
        spawnTime: Number(propVal(el, 'spawnTime', 0.02)) || 0.02,
        color: aveeColorToCss(propVal(el, 'color', -1), '#7dd3fc'),
        internalRes: custom.startsWith('internalres:') ? custom : undefined,
        assetId: resolvedId,
        mirrorX: Number(propVal(el, 'mirrorX', 0)) !== 0,
        speed: 1,
      };
    } else if (type === 'Image') {
      const custom = String(propVal(el, 'customImage', ''));
      const mask = String(propVal(el, 'MaskImage', ''));
      const compMatch = custom.match(/^composition:(\d+)$/);
      const maskCompMatch = mask.match(/^composition:(\d+)$/);

      if (compMatch) {
        const refIdx = Number(compMatch[1]);
        baseNode.type = 'Composition';
        baseNode.sourceComposition = refIdx;
        baseNode.children = stack.includes(refIdx) ? [] : buildComposition(refIdx, stack.concat(compIdx));
      } else {
        const resolvedId = resolveLocalAssetId(custom, assets);
        const resolvedMaskId = resolveLocalAssetId(mask, assets);
        if (custom.startsWith('local:') && !resolvedId) {
          missingAssetsSet.add(custom.slice(6));
        }
        if (mask.startsWith('local:') && !resolvedMaskId) {
          missingAssetsSet.add(mask.slice(6));
        }
        baseNode.image = {
          assetId: resolvedId,
          internalRes: custom.startsWith('internalres:') ? custom : undefined,
          maskAssetId: resolvedMaskId,
          maskInternalRes: mask.startsWith('internalres:') ? mask : undefined,
          maskCompositionIndex: maskCompMatch ? Number(maskCompMatch[1]) : undefined,
          circleMask: String(propVal(el, 'Shape', 'None')) === 'Circle',
          keepAspectRatio: Number(propVal(el, 'keepAspectRatio', 1)) !== 0,
          color: aveeColorToCss(propVal(el, 'Color', '1 1 1 1'), '#ffffff'),
          opacity: 1,
        };
      }
    } else if (type === 'Text') {
      baseNode.text = {
        text: String(propVal(el, 'text', '{title}')),
        color: aveeColorToCss(propVal(el, 'color', -1), '#ffffff'),
        fontSize: Number(propVal(el, 'fontSize', 36)) || 36,
      };
    } else if (
      type === 'BlurEffect' ||
      type === 'MotionBlurEffect' ||
      type === 'RgbSplitEffect' ||
      type === 'MirrorEffect'
    ) {
      const target = String(propVal(el, 'TargetImage', ''));
      const compMatch = target.match(/^composition:(\d+)$/);
      const targetIdx = compMatch ? Number(compMatch[1]) : undefined;
      baseNode.effect = {
        strength: 0.45,
        targetCompositionIndex: targetIdx,
        splitAmount: type === 'RgbSplitEffect' ? 8 : undefined,
        mirrorMode: 'Horizontal',
      };
      if (targetIdx !== undefined && !stack.includes(targetIdx)) {
        baseNode.sourceComposition = targetIdx;
        baseNode.children = buildComposition(targetIdx, stack.concat(compIdx));
      }
    }

    return baseNode;
  };

  const buildComposition = (compIdx: number, stack: number[] = []): LayerNode[] => {
    if (stack.includes(compIdx) || !comps[compIdx]) return [];
    const elements = comps[compIdx].elements || [];
    const built = elements.map((el, i) => parseElement(el, compIdx, i, stack));
    compositionLayers[compIdx] = built;
    return built;
  };

  const rootLayers = buildComposition(0, []);

  // Collect unreferenced compositions and order background/image-only compositions BEFORE
  // foreground visualizers so embedded background photos do not paint over Bars/Particles.
  const referenced = new Set<number>([0]);
  for (const comp of comps) {
    for (const el of comp.elements || []) {
      const ci = String(propVal(el, 'customImage', ''));
      const ti = String(propVal(el, 'TargetImage', ''));
      for (const str of [ci, ti]) {
        const m = str.match(/^composition:(\d+)$/);
        if (m) referenced.add(Number(m[1]));
      }
    }
  }

  const backgroundComps: LayerNode[] = [];
  const foregroundComps: LayerNode[] = [];

  for (let i = 1; i < comps.length; i++) {
    const built = buildComposition(i, []);
    if (!referenced.has(i) && built.length) {
      const compNode: LayerNode = {
        id: `viz-comp-${i}`,
        type: 'Composition',
        name: comps[i]._name ? `${comps[i]._name} ${i}` : `Composition ${i}`,
        visible: true,
        blendMode: 'Alpha',
        positionX: 0.5,
        positionY: 0.5,
        scaleX: 1,
        scaleY: 1,
        rotation: 0,
        opacity: 1,
        glow: 0,
        bindings: [],
        sourceComposition: i,
        children: built,
      };
      const isBackgroundOnly = built.every(
        (child) => child.type === 'Image' || child.type === 'AudioProvider'
      );
      if (isBackgroundOnly) backgroundComps.push(compNode);
      else foregroundComps.push(compNode);
    }
  }

  const orderedLayers = [...backgroundComps, ...rootLayers, ...foregroundComps];

  const unsupportedComponents = Array.from(unsupportedSet);
  const missingAssets = Array.from(missingAssetsSet);
  if (unsupportedComponents.length) {
    warnings.push(
      `Unsupported Avee element(s) adapted as fallback layers: ${unsupportedComponents.join(', ')}`
    );
  }
  if (missingAssets.length) {
    warnings.push(
      `Missing embedded resource(s) referenced in scene.json: ${missingAssets.join(', ')}`
    );
  }

  return {
    id: `viz-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: fileName.replace(/\.(viz|zip)$/i, ''),
    sourceVersion: String(scene.ver ?? '10'),
    compositionsCount: comps.length,
    layers: orderedLayers,
    audioProviders,
    assets,
    compositionLayers,
    diagnostics: {
      warnings,
      missingAssets,
      unsupportedComponents,
      resolvedAssetsCount: Object.keys(assets).length,
      supportedLayersCount,
    },
  };
}
