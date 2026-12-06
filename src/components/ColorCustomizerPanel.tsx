import React, { useEffect, useState } from 'react';
import {
  APPEARANCE_PRESETS,
  DEFAULT_APPEARANCE,
  clampByte,
  cssColorToHex,
  hexToRgb,
  hslToRgb,
  normalizeHex,
  rgbToHex,
  rgbToHsl,
  type AppearanceSettings,
  type ColorChannelKey,
} from '../types/appearance';
import type { LayerNode } from '../types/viz';

interface ColorCustomizerPanelProps {
  appearance: AppearanceSettings;
  vizLayers?: LayerNode[];
  onChange: (next: AppearanceSettings) => void;
  onReset: () => void;
}

const CHANNELS: ReadonlyArray<{ key: ColorChannelKey; label: string }> = [
  { key: 'primary', label: 'Primary' },
  { key: 'secondary', label: 'Secondary' },
  { key: 'background', label: 'Background' },
  { key: 'spectrum', label: 'Spectrum' },
  { key: 'waveform', label: 'Waveform' },
  { key: 'particle', label: 'Particle' },
  { key: 'glow', label: 'Glow' },
  { key: 'gradientStart', label: 'Grad Start' },
  { key: 'gradientEnd', label: 'Grad End' },
];

function flattenColorableLayers(nodes: LayerNode[]): LayerNode[] {
  const out: LayerNode[] = [];
  for (const l of nodes) {
    if (l.type === 'Bars' || l.type === 'Waveform' || l.type === 'Particles' || l.type === 'Text' || l.type === 'Image') {
      out.push(l);
    }
    if (l.children?.length) {
      out.push(...flattenColorableLayers(l.children));
    }
  }
  return out;
}

function getLayerBaseColor(layer: LayerNode): string {
  if (layer.bars) return cssColorToHex(layer.bars.colorFrom, '#a78bfa');
  if (layer.particles) return cssColorToHex(layer.particles.color, '#38bdf8');
  if (layer.text) return cssColorToHex(layer.text.color, '#ffffff');
  if (layer.image) return cssColorToHex(layer.image.color, '#ffffff');
  return '#a78bfa';
}

export const ColorCustomizerPanel: React.FC<ColorCustomizerPanelProps> = ({
  appearance,
  vizLayers,
  onChange,
  onReset,
}) => {
  const [activeTarget, setActiveTarget] = useState<string>('primary');
  const [editorMode, setEditorMode] = useState<'rgb' | 'hsl'>('rgb');

  const isLayerTarget = activeTarget.startsWith('layer:');
  const activeLayerId = isLayerTarget ? activeTarget.slice(6) : null;
  const colorableLayers = vizLayers ? flattenColorableLayers(vizLayers) : [];

  useEffect(() => {
    if (isLayerTarget && !colorableLayers.some((l) => l.id === activeLayerId)) {
      setActiveTarget('primary');
    }
  }, [isLayerTarget, activeLayerId, colorableLayers]);

  const currentHex = (() => {
    if (activeLayerId) {
      const override = appearance.layerColors[activeLayerId];
      if (override) return cssColorToHex(override);
      const found = colorableLayers.find((l) => l.id === activeLayerId);
      return found ? getLayerBaseColor(found) : '#a78bfa';
    }
    const key = activeTarget as ColorChannelKey;
    return cssColorToHex(appearance[key], DEFAULT_APPEARANCE[key]);
  })();

  const [hexDraft, setHexDraft] = useState<string>(currentHex);
  useEffect(() => {
    setHexDraft(currentHex.toUpperCase());
  }, [currentHex]);

  const rgb = hexToRgb(currentHex);
  const hsl = rgbToHsl(rgb);

  const commitHex = (nextHex: string) => {
    if (activeLayerId) {
      onChange({
        ...appearance,
        layerColors: { ...appearance.layerColors, [activeLayerId]: nextHex },
      });
      return;
    }
    const key = activeTarget as ColorChannelKey;
    const updated: AppearanceSettings = { ...appearance, [key]: nextHex };
    // Keep gradient stops linked when editing primary/secondary unless customized separately
    if (key === 'primary' && appearance.gradientStart === appearance.primary) {
      updated.gradientStart = nextHex;
      if (appearance.spectrum === appearance.primary) updated.spectrum = nextHex;
      if (appearance.glow === appearance.primary) updated.glow = nextHex;
    }
    if (key === 'secondary' && appearance.gradientEnd === appearance.secondary) {
      updated.gradientEnd = nextHex;
      if (appearance.waveform === appearance.secondary) updated.waveform = nextHex;
    }
    onChange(updated);
  };

  const handleRgbChange = (channel: 'r' | 'g' | 'b', raw: string) => {
    const num = raw === '' ? 0 : clampByte(Number(raw));
    commitHex(rgbToHex({ ...rgb, [channel]: num }));
  };

  const handleHslChange = (channel: 'h' | 's' | 'l', raw: string) => {
    const val = Number(raw);
    if (!Number.isFinite(val)) return;
    const nextHsl = {
      ...hsl,
      [channel]: channel === 'h' ? Math.max(0, Math.min(360, val)) : Math.max(0, Math.min(100, val)),
    };
    commitHex(rgbToHex(hslToRgb(nextHsl)));
  };

  const handleHexInput = (val: string) => {
    setHexDraft(val);
    const parsed = normalizeHex(val);
    if (parsed) {
      commitHex(parsed);
    }
  };

  return (
    <div className="color-customizer">
      {/* Quick Theme Presets */}
      <div className="palette" id="palette">
        {APPEARANCE_PRESETS.map((preset) => (
          <button
            key={preset.id}
            type="button"
            title={preset.name}
            className={`color${appearance.primary.toLowerCase() === preset.settings.primary.toLowerCase() ? ' active' : ''}`}
            style={{ '--c': preset.settings.primary } as React.CSSProperties}
            onClick={() =>
              onChange({
                ...preset.settings,
                layerColors: appearance.layerColors,
              })
            }
          />
        ))}
      </div>

      {/* Individual Element Channel Pills */}
      <div className="channel-grid">
        {CHANNELS.map((ch) => {
          const val = appearance[ch.key];
          const active = activeTarget === ch.key;
          return (
            <button
              key={ch.key}
              type="button"
              className={`channel-chip${active ? ' active' : ''}`}
              onClick={() => setActiveTarget(ch.key)}
            >
              <span className="channel-dot" style={{ background: val }} />
              <span>{ch.label}</span>
            </button>
          );
        })}
      </div>

      {/* Custom Gradient Preview & Toggle */}
      <div className="gradient-row">
        <div
          className="gradient-bar"
          style={{
            background: appearance.useGradient
              ? `linear-gradient(90deg, ${appearance.gradientStart}, ${appearance.gradientEnd})`
              : appearance.primary,
          }}
        />
        <label className="checkline" style={{ marginTop: 6 }}>
          <input
            type="checkbox"
            checked={appearance.useGradient}
            onChange={(e) => onChange({ ...appearance, useGradient: e.target.checked })}
          />
          Use dual-stop gradient
        </label>
      </div>

      {/* Synchronized Native Color Picker + HEX + RGB / HSL Editor */}
      <div className="rgb-editor">
        <div className="rgb-header">
          <input
            type="color"
            className="native-picker"
            value={currentHex}
            onChange={(e) => commitHex(e.target.value)}
            aria-label="Native color picker"
          />
          <div className="hex-wrap">
            <span>HEX</span>
            <input
              type="text"
              value={hexDraft}
              maxLength={7}
              onChange={(e) => handleHexInput(e.target.value)}
              onBlur={() => setHexDraft(currentHex.toUpperCase())}
              aria-label="HEX color code"
            />
          </div>
          <div className="mode-toggle">
            <button
              type="button"
              className={editorMode === 'rgb' ? 'active' : ''}
              onClick={() => setEditorMode('rgb')}
            >
              RGB
            </button>
            <button
              type="button"
              className={editorMode === 'hsl' ? 'active' : ''}
              onClick={() => setEditorMode('hsl')}
            >
              HSL
            </button>
          </div>
        </div>

        {editorMode === 'rgb' ? (
          <div className="rgb-inputs">
            {(['r', 'g', 'b'] as const).map((k) => (
              <label key={k}>
                <span>{k.toUpperCase()}</span>
                <input
                  type="number"
                  min={0}
                  max={255}
                  value={rgb[k]}
                  onChange={(e) => handleRgbChange(k, e.target.value)}
                  aria-label={`${k.toUpperCase()} channel`}
                />
              </label>
            ))}
          </div>
        ) : (
          <div className="rgb-inputs">
            <label>
              <span>H°</span>
              <input
                type="number"
                min={0}
                max={360}
                value={hsl.h}
                onChange={(e) => handleHslChange('h', e.target.value)}
              />
            </label>
            <label>
              <span>S%</span>
              <input
                type="number"
                min={0}
                max={100}
                value={hsl.s}
                onChange={(e) => handleHslChange('s', e.target.value)}
              />
            </label>
            <label>
              <span>L%</span>
              <input
                type="number"
                min={0}
                max={100}
                value={hsl.l}
                onChange={(e) => handleHslChange('l', e.target.value)}
              />
            </label>
          </div>
        )}
      </div>

      {/* Per-layer color customization for imported .viz projects */}
      {colorableLayers.length > 0 && (
        <div className="viz-color-layers">
          <div className="viz-color-head">
            <span>.VIZ ELEMENT COLORS</span>
            {Object.keys(appearance.layerColors).length > 0 && (
              <button
                type="button"
                className="text-button"
                onClick={() => onChange({ ...appearance, layerColors: {} })}
              >
                Clear overrides
              </button>
            )}
          </div>
          <div className="channel-grid">
            {colorableLayers.slice(0, 8).map((layer) => {
              const targetKey = `layer:${layer.id}`;
              const swatch = appearance.layerColors[layer.id] || getLayerBaseColor(layer);
              return (
                <button
                  key={layer.id}
                  type="button"
                  className={`channel-chip${activeTarget === targetKey ? ' active' : ''}`}
                  onClick={() => setActiveTarget(targetKey)}
                  title={`${layer.name} (${layer.type})`}
                >
                  <span className="channel-dot" style={{ background: swatch }} />
                  <span>{layer.name.slice(0, 12)}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      <button type="button" className="reset-colors-btn" onClick={onReset}>
        Reset Colors to Default
      </button>
    </div>
  );
};
