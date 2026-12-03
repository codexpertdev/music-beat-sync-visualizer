import React, { useRef, useState } from 'react';
import { Film, FileCode2, Image as ImageIcon, Layers, Sparkles, Upload } from 'lucide-react';
import { BUILTIN_STUDIO_PRESETS, VIZ_PACK_PRESETS } from '../engine/BuiltinPresets';
import type { StudioPresetSummary, UploadedAnimationAsset } from '../types/project';

interface TemplateBrowserProps {
  activePresetId: string;
  uploadedAssets: UploadedAnimationAsset[];
  loadingPresetId: string | null;
  onSelectPreset: (preset: StudioPresetSummary) => void;
  onUploadAnimation: (files: FileList) => void;
  onActivateAsset: (asset: UploadedAnimationAsset) => void;
}

export const TemplateBrowser: React.FC<TemplateBrowserProps> = ({
  activePresetId,
  uploadedAssets,
  loadingPresetId,
  onSelectPreset,
  onUploadAnimation,
  onActivateAsset,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [tab, setTab] = useState<'studio' | 'vizpack' | 'uploads'>('studio');
  const [dragging, setDragging] = useState(false);

  const renderAssetIcon = (kind: UploadedAnimationAsset['kind']) => {
    switch (kind) {
      case 'viz':
        return <Layers size={15} color="#38bdf8" />;
      case 'lottie':
        return <FileCode2 size={15} color="#a855f7" />;
      case 'video':
        return <Film size={15} color="#f43f5e" />;
      default:
        return <ImageIcon size={15} color="#34d399" />;
    }
  };

  return (
    <section className="panel" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Sparkles size={15} color="#00d5ff" />
          <strong style={{ fontSize: 12, letterSpacing: '0.1em', textTransform: 'uppercase' }}>
            Animations & Templates
          </strong>
        </div>

        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <button
            className={`btn ${tab === 'studio' ? 'btn-primary' : ''}`}
            style={{ padding: '5px 10px', fontSize: 11 }}
            onClick={() => setTab('studio')}
          >
            Studio (6)
          </button>
          <button
            className={`btn ${tab === 'vizpack' ? 'btn-primary' : ''}`}
            style={{ padding: '5px 10px', fontSize: 11 }}
            onClick={() => setTab('vizpack')}
          >
            AVEE .VIZ Pack (30)
          </button>
          <button
            className={`btn ${tab === 'uploads' ? 'btn-primary' : ''}`}
            style={{ padding: '5px 10px', fontSize: 11 }}
            onClick={() => setTab('uploads')}
          >
            Uploaded ({uploadedAssets.length})
          </button>
        </div>
      </div>

      {/* Upload Animation / Design dropzone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          if (e.dataTransfer.files?.length) onUploadAnimation(e.dataTransfer.files);
        }}
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          padding: '10px 12px',
          borderRadius: 12,
          border: `1px dashed ${dragging ? '#00d5ff' : '#314563'}`,
          background: dragging ? 'rgba(0,213,255,0.08)' : '#0b1220',
          flexWrap: 'wrap',
        }}
      >
        <div>
          <div style={{ fontWeight: 600, fontSize: 12 }}>Upload Animation / Visualization Resource</div>
          <div style={{ fontSize: 11, color: '#8b9bb4' }}>
            Supports AVEE <code>.viz</code> / <code>.zip</code>, Lottie <code>.json</code>, <code>.svg</code>,{' '}
            <code>.png/.jpg/.gif</code>, or <code>.mp4/.webm</code>
          </div>
        </div>
        <button className="btn btn-primary" onClick={() => inputRef.current?.click()}>
          <Upload size={14} /> Upload Resource
        </button>
        <input
          ref={inputRef}
          type="file"
          hidden
          multiple
          accept=".viz,.zip,.json,.svg,.png,.jpg,.jpeg,.webp,.gif,.mp4,.webm,.mov,image/*,video/*"
          onChange={(e) => {
            if (e.target.files?.length) {
              onUploadAnimation(e.target.files);
              e.target.value = '';
            }
          }}
        />
      </div>

      {tab === 'studio' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 9 }}>
          {BUILTIN_STUDIO_PRESETS.map((preset) => {
            const active = activePresetId === preset.id;
            return (
              <button
                key={preset.id}
                onClick={() => onSelectPreset(preset)}
                style={{
                  textAlign: 'left',
                  padding: 0,
                  borderRadius: 11,
                  overflow: 'hidden',
                  border: active ? `1px solid ${preset.primaryColor}` : '1px solid #232f46',
                  background: '#0b111d',
                  boxShadow: active ? `0 0 18px ${preset.primaryColor}33` : 'none',
                }}
              >
                <div
                  style={{
                    height: 44,
                    background: `radial-gradient(circle at 50% 60%, ${preset.primaryColor}45, transparent 70%), linear-gradient(120deg, #060911, #0d1525)`,
                    borderBottom: '1px solid #1e293b',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 4,
                  }}
                >
                  {[0.4, 0.85, 0.55, 1, 0.7, 0.9, 0.45].map((h, i) => (
                    <span
                      key={i}
                      style={{
                        width: 4,
                        height: `${Math.round(h * 26)}px`,
                        borderRadius: 3,
                        background: `linear-gradient(180deg, ${preset.primaryColor}, ${preset.secondaryColor})`,
                      }}
                    />
                  ))}
                </div>
                <div style={{ padding: '7px 9px' }}>
                  <div style={{ fontWeight: 600, fontSize: 12 }}>{preset.name}</div>
                  <div style={{ fontSize: 10, color: '#8b9bb4' }}>{preset.styleTag}</div>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {tab === 'vizpack' && (
        <div
          className="scroll-thin"
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))',
            gap: 8,
            maxHeight: 230,
            overflowY: 'auto',
            paddingRight: 4,
          }}
        >
          {VIZ_PACK_PRESETS.map((preset, idx) => {
            const active = activePresetId === preset.id;
            const loading = loadingPresetId === preset.id;
            return (
              <button
                key={preset.id}
                onClick={() => onSelectPreset(preset)}
                style={{
                  textAlign: 'left',
                  padding: '8px 10px',
                  borderRadius: 10,
                  border: active ? `1px solid ${preset.primaryColor}` : '1px solid #232f46',
                  background: active ? '#131f33' : '#0b111d',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 4,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <span
                    style={{
                      width: 24,
                      height: 6,
                      borderRadius: 99,
                      background: `linear-gradient(90deg, ${preset.primaryColor}, ${preset.secondaryColor})`,
                    }}
                  />
                  <span style={{ fontSize: 10, color: '#64748b' }}>#{String(idx + 1).padStart(2, '0')}</span>
                </div>
                <div style={{ fontWeight: 600, fontSize: 11.5 }}>
                  {loading ? 'Loading…' : preset.name}
                </div>
              </button>
            );
          })}
        </div>
      )}

      {tab === 'uploads' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {uploadedAssets.length === 0 ? (
            <div
              style={{
                padding: 18,
                textAlign: 'center',
                borderRadius: 10,
                border: '1px dashed #25344d',
                color: '#8b9bb4',
                fontSize: 12,
              }}
            >
              No uploaded animation or design resources yet. Upload a <code>.viz</code>, Lottie <code>.json</code>,{' '}
              <code>.svg</code>, image, or video above to synchronize it with the beat.
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(175px, 1fr))', gap: 8 }}>
              {uploadedAssets.map((asset) => (
                <button
                  key={asset.id}
                  onClick={() => onActivateAsset(asset)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    padding: 8,
                    borderRadius: 10,
                    border: activePresetId === asset.id ? '1px solid #00d5ff' : '1px solid #232f46',
                    background: '#0b111d',
                    textAlign: 'left',
                  }}
                >
                  {asset.previewUrl && (asset.kind === 'image' || asset.kind === 'svg') ? (
                    <img
                      src={asset.previewUrl}
                      alt={asset.name}
                      style={{ width: 34, height: 34, objectFit: 'cover', borderRadius: 6 }}
                    />
                  ) : (
                    <div
                      style={{
                        width: 34,
                        height: 34,
                        borderRadius: 6,
                        background: '#131d2e',
                        display: 'grid',
                        placeItems: 'center',
                      }}
                    >
                      {renderAssetIcon(asset.kind)}
                    </div>
                  )}
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontWeight: 600, fontSize: 12, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {asset.name}
                    </div>
                    <div style={{ fontSize: 10, color: '#8b9bb4', textTransform: 'uppercase' }}>{asset.kind}</div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
