import React from 'react';
import { ArrowDown, ArrowUp, Eye, EyeOff, Layers, Plus, Trash2, Zap } from 'lucide-react';
import { createDefaultBeatBinding } from '../engine/BeatModulator';
import type { AudioSourceFeature, BeatTargetProperty, BlendMode, LayerNode } from '../types/viz';

interface LayerInspectorProps {
  layers: LayerNode[];
  selectedLayerId: string | null;
  onSelectLayer: (id: string) => void;
  onUpdateLayer: (id: string, updater: (l: LayerNode) => LayerNode) => void;
  onMoveLayer: (id: string, dir: -1 | 1) => void;
  onDeleteLayer: (id: string) => void;
  onAddLayer: (type: LayerNode['type']) => void;
}

const AUDIO_SOURCES: { value: AudioSourceFeature; label: string }[] = [
  { value: 'bass', label: 'Bass (60-250 Hz)' },
  { value: 'subBass', label: 'Sub-Bass (20-60 Hz)' },
  { value: 'beatIntensity', label: 'Beat Onset Pulse' },
  { value: 'beatPhase', label: 'Rhythm Phase (BPM)' },
  { value: 'lowMid', label: 'Low-Mid' },
  { value: 'mid', label: 'Mid (500-2k Hz)' },
  { value: 'highMid', label: 'High-Mid' },
  { value: 'treble', label: 'Treble (6-16k Hz)' },
  { value: 'rms', label: 'Overall Amplitude' },
];

const TARGET_PROPS: { value: BeatTargetProperty; label: string }[] = [
  { value: 'scale', label: 'Scale Pulse' },
  { value: 'shakePos', label: 'Position Shake' },
  { value: 'rotation', label: 'Rotation Angle' },
  { value: 'glow', label: 'Glow Intensity' },
  { value: 'opacity', label: 'Opacity Pulse' },
  { value: 'hueRotate', label: 'Hue Shift' },
  { value: 'animSpeed', label: 'Animation Speed' },
  { value: 'beatSeek', label: 'Rhythm Frame Sync' },
];

function flattenLayers(layers: LayerNode[], depth = 0): { layer: LayerNode; depth: number }[] {
  const out: { layer: LayerNode; depth: number }[] = [];
  for (const l of layers) {
    out.push({ layer: l, depth });
    if (l.children?.length) {
      out.push(...flattenLayers(l.children, depth + 1));
    }
  }
  return out;
}

export const LayerInspector: React.FC<LayerInspectorProps> = ({
  layers,
  selectedLayerId,
  onSelectLayer,
  onUpdateLayer,
  onMoveLayer,
  onDeleteLayer,
  onAddLayer,
}) => {
  const flat = flattenLayers(layers);
  const selected = flat.find((x) => x.layer.id === selectedLayerId)?.layer ?? flat[0]?.layer ?? null;

  return (
    <section className="panel" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Layers size={15} color="#00d5ff" />
          <strong style={{ fontSize: 12, letterSpacing: '0.1em', textTransform: 'uppercase' }}>
            Layer Stack & Beat Sync
          </strong>
        </div>
        <select
          className="select-dark"
          style={{ width: 'auto', padding: '4px 8px', fontSize: 11 }}
          value=""
          onChange={(e) => {
            if (e.target.value) onAddLayer(e.target.value as LayerNode['type']);
          }}
        >
          <option value="" disabled>
            + Add Layer
          </option>
          <option value="Bars">Spectrum Bars</option>
          <option value="Waveform">Waveform Ribbon</option>
          <option value="Particles">Particles</option>
          <option value="Text">Text Overlay</option>
          <option value="RgbSplitEffect">RGB Split FX</option>
          <option value="MirrorEffect">Mirror FX</option>
          <option value="MotionBlurEffect">Motion Blur FX</option>
        </select>
      </div>

      {/* Layer list */}
      <div
        className="scroll-thin"
        style={{
          maxHeight: 165,
          overflowY: 'auto',
          border: '1px solid #1e293b',
          borderRadius: 10,
          background: '#090e18',
        }}
      >
        {flat.map(({ layer, depth }) => {
          const isSelected = selected?.id === layer.id;
          return (
            <div
              key={layer.id}
              onClick={() => onSelectLayer(layer.id)}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                padding: `6px 8px 6px ${10 + depth * 14}px`,
                borderBottom: '1px solid #162032',
                background: isSelected ? 'rgba(0,213,255,0.14)' : 'transparent',
                cursor: 'pointer',
              }}
            >
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onUpdateLayer(layer.id, (prev) => ({ ...prev, visible: !prev.visible }));
                }}
                style={{ background: 'transparent', border: 0, padding: 2, color: layer.visible ? '#00d5ff' : '#475569' }}
                title={layer.visible ? 'Hide layer' : 'Show layer'}
              >
                {layer.visible ? <Eye size={13} /> : <EyeOff size={13} />}
              </button>
              <span
                style={{
                  flex: 1,
                  fontSize: 12,
                  fontWeight: isSelected ? 600 : 400,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                  opacity: layer.visible ? 1 : 0.45,
                }}
              >
                {layer.name}
              </span>
              {layer.bindings.length > 0 && (
                <span title={`${layer.bindings.length} beat binding(s)`} style={{ color: '#facc15', fontSize: 10 }}>
                  ⚡{layer.bindings.length}
                </span>
              )}
              <span style={{ fontSize: 10, color: '#64748b' }}>{layer.type}</span>
            </div>
          );
        })}
      </div>

      {selected && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, borderTop: '1px solid #1e293b', paddingTop: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
            <input
              className="input-dark"
              value={selected.name}
              onChange={(e) => onUpdateLayer(selected.id, (l) => ({ ...l, name: e.target.value }))}
              style={{ fontWeight: 600 }}
            />
            <button className="btn" style={{ padding: 6 }} onClick={() => onMoveLayer(selected.id, -1)} title="Move up">
              <ArrowUp size={13} />
            </button>
            <button className="btn" style={{ padding: 6 }} onClick={() => onMoveLayer(selected.id, 1)} title="Move down">
              <ArrowDown size={13} />
            </button>
            <button
              className="btn btn-danger"
              style={{ padding: 6 }}
              onClick={() => onDeleteLayer(selected.id)}
              title="Delete layer"
            >
              <Trash2 size={13} />
            </button>
          </div>

          {/* Position / Scale / Blend / Glow */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <label style={{ fontSize: 11, color: '#8b9bb4' }}>
              Pos X ({selected.positionX.toFixed(2)})
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={selected.positionX}
                style={{ width: '100%' }}
                onChange={(e) => onUpdateLayer(selected.id, (l) => ({ ...l, positionX: Number(e.target.value) }))}
              />
            </label>
            <label style={{ fontSize: 11, color: '#8b9bb4' }}>
              Pos Y ({selected.positionY.toFixed(2)})
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={selected.positionY}
                style={{ width: '100%' }}
                onChange={(e) => onUpdateLayer(selected.id, (l) => ({ ...l, positionY: Number(e.target.value) }))}
              />
            </label>
            <label style={{ fontSize: 11, color: '#8b9bb4' }}>
              Scale ({selected.scaleX.toFixed(2)}×)
              <input
                type="range"
                min={0.08}
                max={2}
                step={0.02}
                value={selected.scaleX}
                style={{ width: '100%' }}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  onUpdateLayer(selected.id, (l) => ({ ...l, scaleX: v, scaleY: v }));
                }}
              />
            </label>
            <label style={{ fontSize: 11, color: '#8b9bb4' }}>
              Rotation ({Math.round(selected.rotation)}°)
              <input
                type="range"
                min={-180}
                max={180}
                step={1}
                value={selected.rotation}
                style={{ width: '100%' }}
                onChange={(e) => onUpdateLayer(selected.id, (l) => ({ ...l, rotation: Number(e.target.value) }))}
              />
            </label>
            <label style={{ fontSize: 11, color: '#8b9bb4' }}>
              Opacity ({Math.round(selected.opacity * 100)}%)
              <input
                type="range"
                min={0.05}
                max={1}
                step={0.05}
                value={selected.opacity}
                style={{ width: '100%' }}
                onChange={(e) => onUpdateLayer(selected.id, (l) => ({ ...l, opacity: Number(e.target.value) }))}
              />
            </label>
            <label style={{ fontSize: 11, color: '#8b9bb4' }}>
              Blend Mode
              <select
                className="select-dark"
                value={selected.blendMode}
                onChange={(e) =>
                  onUpdateLayer(selected.id, (l) => ({ ...l, blendMode: e.target.value as BlendMode }))
                }
              >
                {['Alpha', 'PreMulAlpha', 'Add', 'Screen', 'Multiply', 'Overlay'].map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {/* Type-specific settings */}
          {selected.bars && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, borderTop: '1px solid #1e293b', paddingTop: 8 }}>
              <label style={{ fontSize: 11, color: '#8b9bb4' }}>
                Color From
                <input
                  type="color"
                  value={selected.bars.colorFrom.startsWith('#') ? selected.bars.colorFrom : '#00d5ff'}
                  onChange={(e) =>
                    onUpdateLayer(selected.id, (l) =>
                      l.bars ? { ...l, bars: { ...l.bars, colorFrom: e.target.value } } : l
                    )
                  }
                  style={{ width: '100%', height: 28, background: '#0b111c', border: '1px solid #232f46', borderRadius: 6 }}
                />
              </label>
              <label style={{ fontSize: 11, color: '#8b9bb4' }}>
                Color To
                <input
                  type="color"
                  value={selected.bars.colorTo.startsWith('#') ? selected.bars.colorTo : '#6366f1'}
                  onChange={(e) =>
                    onUpdateLayer(selected.id, (l) =>
                      l.bars ? { ...l, bars: { ...l.bars, colorTo: e.target.value } } : l
                    )
                  }
                  style={{ width: '100%', height: 28, background: '#0b111c', border: '1px solid #232f46', borderRadius: 6 }}
                />
              </label>
              <label style={{ fontSize: 11, color: '#8b9bb4' }}>
                Shape Path
                <select
                  className="select-dark"
                  value={selected.bars.shapePath}
                  onChange={(e) =>
                    onUpdateLayer(selected.id, (l) =>
                      l.bars
                        ? { ...l, bars: { ...l.bars, shapePath: e.target.value as 'Circle' | 'HorizontalLine' | 'SidedPolygon' } }
                        : l
                    )
                  }
                >
                  <option value="Circle">Circle</option>
                  <option value="HorizontalLine">Horizontal Line</option>
                  <option value="SidedPolygon">Polygon</option>
                </select>
              </label>
              <label style={{ fontSize: 11, color: '#8b9bb4' }}>
                Segment Style
                <select
                  className="select-dark"
                  value={selected.bars.segmentStyle}
                  onChange={(e) =>
                    onUpdateLayer(selected.id, (l) =>
                      l.bars
                        ? {
                            ...l,
                            bars: {
                              ...l.bars,
                              segmentStyle: e.target.value as 'Bars' | 'Line' | 'SharpBars' | 'RoundBars',
                            },
                          }
                        : l
                    )
                  }
                >
                  <option value="Bars">Bars</option>
                  <option value="RoundBars">Round Bars</option>
                  <option value="SharpBars">Sharp Spikes</option>
                  <option value="Line">Continuous Line</option>
                </select>
              </label>
            </div>
          )}

          {selected.lottie && (
            <div style={{ borderTop: '1px solid #1e293b', paddingTop: 8 }}>
              <label style={{ fontSize: 11, color: '#8b9bb4' }}>
                Lottie Beat Sync Mode
                <select
                  className="select-dark"
                  value={selected.lottie.syncMode}
                  onChange={(e) =>
                    onUpdateLayer(selected.id, (l) =>
                      l.lottie
                        ? { ...l, lottie: { ...l.lottie, syncMode: e.target.value as 'speed' | 'beatStep' | 'rhythmCycle' } }
                        : l
                    )
                  }
                >
                  <option value="speed">Music-Driven Speed</option>
                  <option value="beatStep">Beat Kick Boost</option>
                  <option value="rhythmCycle">Lock Frame to BPM Rhythm</option>
                </select>
              </label>
            </div>
          )}

          {selected.text && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 80px', gap: 8, borderTop: '1px solid #1e293b', paddingTop: 8 }}>
              <label style={{ fontSize: 11, color: '#8b9bb4' }}>
                Text (tokens: {'{title}'}, {'{artist}'}, {'{bpm}'}, {'{time}'})
                <input
                  className="input-dark"
                  value={selected.text.text}
                  onChange={(e) =>
                    onUpdateLayer(selected.id, (l) =>
                      l.text ? { ...l, text: { ...l.text, text: e.target.value } } : l
                    )
                  }
                />
              </label>
              <label style={{ fontSize: 11, color: '#8b9bb4' }}>
                Size
                <input
                  type="number"
                  className="input-dark"
                  min={10}
                  max={140}
                  value={selected.text.fontSize}
                  onChange={(e) =>
                    onUpdateLayer(selected.id, (l) =>
                      l.text ? { ...l, text: { ...l.text, fontSize: Number(e.target.value) } } : l
                    )
                  }
                />
              </label>
            </div>
          )}

          {/* Beat Sync Bindings */}
          <div style={{ borderTop: '1px solid #1e293b', paddingTop: 8, display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 11, fontWeight: 600, color: '#7dd3fc' }}>
                <Zap size={12} /> Beat Reactive Bindings
              </span>
              <button
                className="btn"
                style={{ padding: '3px 8px', fontSize: 10 }}
                onClick={() =>
                  onUpdateLayer(selected.id, (l) => ({
                    ...l,
                    bindings: [...l.bindings, createDefaultBeatBinding('bass', 'scale', 0.25)],
                  }))
                }
              >
                <Plus size={11} /> Add Binding
              </button>
            </div>

            {selected.bindings.length === 0 && (
              <div style={{ fontSize: 11, color: '#64748b' }}>
                No beat bindings on this layer. Add one to make it react to bass, mids, or beats.
              </div>
            )}

            {selected.bindings.map((b) => (
              <div
                key={b.id}
                style={{
                  display: 'grid',
                  gridTemplateColumns: '1fr 1fr 64px 24px',
                  gap: 5,
                  alignItems: 'center',
                  background: '#090e18',
                  padding: 6,
                  borderRadius: 8,
                  border: '1px solid #1d283b',
                }}
              >
                <select
                  className="select-dark"
                  style={{ fontSize: 11, padding: '4px 6px' }}
                  value={b.source}
                  onChange={(e) =>
                    onUpdateLayer(selected.id, (l) => ({
                      ...l,
                      bindings: l.bindings.map((x) =>
                        x.id === b.id ? { ...x, source: e.target.value as AudioSourceFeature } : x
                      ),
                    }))
                  }
                >
                  {AUDIO_SOURCES.map((s) => (
                    <option key={s.value} value={s.value}>
                      {s.label}
                    </option>
                  ))}
                </select>
                <select
                  className="select-dark"
                  style={{ fontSize: 11, padding: '4px 6px' }}
                  value={b.target}
                  onChange={(e) =>
                    onUpdateLayer(selected.id, (l) => ({
                      ...l,
                      bindings: l.bindings.map((x) =>
                        x.id === b.id ? { ...x, target: e.target.value as BeatTargetProperty } : x
                      ),
                    }))
                  }
                >
                  {TARGET_PROPS.map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  step={0.05}
                  className="input-dark"
                  style={{ fontSize: 11, padding: '4px 6px' }}
                  value={Number(b.amount.toFixed(2))}
                  onChange={(e) =>
                    onUpdateLayer(selected.id, (l) => ({
                      ...l,
                      bindings: l.bindings.map((x) =>
                        x.id === b.id ? { ...x, amount: Number(e.target.value) } : x
                      ),
                    }))
                  }
                />
                <button
                  onClick={() =>
                    onUpdateLayer(selected.id, (l) => ({
                      ...l,
                      bindings: l.bindings.filter((x) => x.id !== b.id),
                    }))
                  }
                  style={{ background: 'transparent', border: 0, color: '#f87171', padding: 2 }}
                  title="Remove binding"
                >
                  ×
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
};
