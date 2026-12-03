import React, { useState } from 'react';
import { Activity, Sliders, Zap } from 'lucide-react';
import type { AudioAnalysisFrame, EqBand } from '../types/audio';

interface AudioMetersPanelProps {
  frame: AudioAnalysisFrame;
  sensitivity: number;
  onSensitivityChange: (v: number) => void;
  eqBands: EqBand[];
  onEqChange: (idx: number, gain: number) => void;
  onEqReset: () => void;
}

export const AudioMetersPanel: React.FC<AudioMetersPanelProps> = ({
  frame,
  sensitivity,
  onSensitivityChange,
  eqBands,
  onEqChange,
  onEqReset,
}) => {
  const [showEq, setShowEq] = useState(false);

  const bands = [
    { label: 'Sub', val: frame.bands.subBass, color: '#f43f5e' },
    { label: 'Bass', val: frame.bands.bass, color: '#fb923c' },
    { label: 'LowMid', val: frame.bands.lowMid, color: '#facc15' },
    { label: 'Mid', val: frame.bands.mid, color: '#34d399' },
    { label: 'HighMid', val: frame.bands.highMid, color: '#38bdf8' },
    { label: 'Treble', val: frame.bands.treble, color: '#a855f7' },
  ];

  return (
    <section className="panel" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Activity size={15} color="#00d5ff" />
          <strong style={{ fontSize: 12, letterSpacing: '0.1em', textTransform: 'uppercase' }}>
            Beat & Frequency Engine
          </strong>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
              fontSize: 11,
              fontWeight: 700,
              padding: '3px 8px',
              borderRadius: 999,
              border: '1px solid rgba(0,213,255,0.35)',
              background: frame.beat.beatIntensity > 0.45 ? 'rgba(0,213,255,0.22)' : 'rgba(15,23,42,0.8)',
              color: frame.beat.beatIntensity > 0.45 ? '#fff' : '#7dd3fc',
              transition: 'background 0.08s',
            }}
          >
            <Zap size={11} />
            {frame.beat.bpm} BPM
          </span>
          <button
            className="btn"
            style={{ padding: '4px 8px', fontSize: 11 }}
            onClick={() => setShowEq((v) => !v)}
            title="Toggle 5-Band Equalizer"
          >
            <Sliders size={12} /> EQ
          </button>
        </div>
      </div>

      {/* Live 6-band frequency meters */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: 6, height: 68, alignItems: 'end' }}>
        {bands.map((b) => (
          <div
            key={b.label}
            style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, height: '100%' }}
          >
            <div
              style={{
                flex: 1,
                width: '100%',
                background: '#0b111d',
                borderRadius: 6,
                border: '1px solid #1f2b40',
                display: 'flex',
                alignItems: 'flex-end',
                overflow: 'hidden',
                padding: 2,
              }}
            >
              <div
                style={{
                  width: '100%',
                  height: `${Math.round(Math.min(1, b.val) * 100)}%`,
                  background: b.color,
                  borderRadius: 4,
                  transition: 'height 0.05s linear',
                }}
              />
            </div>
            <span style={{ fontSize: 10, color: '#8b9bb4' }}>{b.label}</span>
          </div>
        ))}
      </div>

      {/* Beat pulse bar & sensitivity */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: '#8b9bb4' }}>
          <span>Beat Pulse · Count {frame.beat.beatCount}</span>
          <span>Amplitude {Math.round(frame.bands.rms * 100)}%</span>
        </div>
        <div
          style={{
            height: 6,
            background: '#0b111d',
            borderRadius: 999,
            overflow: 'hidden',
            border: '1px solid #1f2b40',
          }}
        >
          <div
            style={{
              height: '100%',
              width: `${Math.round(frame.beat.beatIntensity * 100)}%`,
              background: 'linear-gradient(90deg, #00d5ff, #ec4899)',
            }}
          />
        </div>

        <label style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: '#8b9bb4', marginTop: 4 }}>
          <span>Beat Sensitivity</span>
          <span>{Math.round(sensitivity * 100)}%</span>
        </label>
        <input
          type="range"
          min={0.5}
          max={2.0}
          step={0.05}
          value={sensitivity}
          onChange={(e) => onSensitivityChange(Number(e.target.value))}
        />
      </div>

      {showEq && (
        <div
          style={{
            borderTop: '1px solid #232f46',
            paddingTop: 10,
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: 11, color: '#94a3b8', fontWeight: 600 }}>5-Band Equalizer</span>
            <button className="btn" style={{ padding: '2px 8px', fontSize: 10 }} onClick={onEqReset}>
              Flat
            </button>
          </div>
          {eqBands.map((band, idx) => (
            <div key={band.freq} style={{ display: 'grid', gridTemplateColumns: '52px 1fr 42px', alignItems: 'center', gap: 8 }}>
              <span style={{ fontSize: 11, color: '#8b9bb4' }}>{band.label}</span>
              <input
                type="range"
                min={-12}
                max={12}
                step={0.5}
                value={band.gain}
                onChange={(e) => onEqChange(idx, Number(e.target.value))}
              />
              <span style={{ fontSize: 11, textAlign: 'right', color: '#cbd5e1' }}>
                {band.gain > 0 ? `+${band.gain}` : band.gain}dB
              </span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
};
