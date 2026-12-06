import React, { useState } from 'react';
import { AlertCircle, CheckCircle2, Download, ExternalLink, Music, ShieldAlert } from 'lucide-react';
import { buildApiUrl, isJsonResponse } from '../utils/api';
import {
  validateDirectMediaUrl,
  validateInstagramUrl,
  validateYouTubeUrl,
  type MediaPlatform,
  type MediaPreviewInfo,
} from '../utils/mediaDownloader';

interface MediaDownloaderViewProps {
  onImportAudioFile: (file: File) => void;
}

export const MediaDownloaderView: React.FC<MediaDownloaderViewProps> = ({ onImportAudioFile }) => {
  const [platform, setPlatform] = useState<MediaPlatform>('youtube');
  const [urlInput, setUrlInput] = useState<string>('');
  const [checking, setChecking] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<MediaPreviewInfo | null>(null);

  const [downloading, setDownloading] = useState<boolean>(false);
  const [downloadProgress, setDownloadProgress] = useState<number>(0);
  const [downloadedBlobUrl, setDownloadedBlobUrl] = useState<string | null>(null);
  const [downloadedFile, setDownloadedFile] = useState<File | null>(null);

  const switchPlatform = (next: MediaPlatform) => {
    setPlatform(next);
    setError(null);
    setPreview(null);
    setDownloadProgress(0);
    if (downloadedBlobUrl) {
      URL.revokeObjectURL(downloadedBlobUrl);
      setDownloadedBlobUrl(null);
    }
    setDownloadedFile(null);
  };

  const handleInspectUrl = async () => {
    setError(null);
    setPreview(null);
    setDownloadProgress(0);
    if (downloadedBlobUrl) {
      URL.revokeObjectURL(downloadedBlobUrl);
      setDownloadedBlobUrl(null);
    }
    setDownloadedFile(null);

    const check =
      platform === 'youtube'
        ? validateYouTubeUrl(urlInput)
        : platform === 'instagram'
          ? validateInstagramUrl(urlInput)
          : validateDirectMediaUrl(urlInput);

    if (!check.valid || !check.normalizedUrl) {
      setError(check.error || 'Invalid URL.');
      return;
    }

    setChecking(true);
    try {
      const resp = await fetch(
        buildApiUrl(
          `/api/media-info?platform=${encodeURIComponent(platform)}&url=${encodeURIComponent(check.normalizedUrl)}`
        )
      );
      if (!isJsonResponse(resp)) {
        setError(
          'Media URL inspection requires the optional Node.js backend (/api/media-info), which is unavailable on static file hosting. Upload local MP3, WAV, M4A, OGG, or FLAC audio directly in Studio, or set VITE_API_BASE_URL before building.'
        );
        return;
      }
      const data = (await resp.json()) as MediaPreviewInfo & { error?: string };
      if (!resp.ok || data.error) {
        setError(data.error || `Request failed (${resp.status}).`);
        return;
      }
      setPreview(data);
    } catch (err) {
      setError(
        err instanceof Error
          ? `Could not inspect URL: ${err.message}`
          : 'Could not reach media inspection endpoint.'
      );
    } finally {
      setChecking(false);
    }
  };

  const handleDirectDownload = async () => {
    if (!preview || !preview.directDownloadable) return;
    setDownloading(true);
    setDownloadProgress(0);
    setError(null);

    try {
      const resp = await fetch(
        buildApiUrl(`/api/authorized-download?url=${encodeURIComponent(preview.url)}`)
      );
      if (!resp.ok || (resp.headers.get('content-type') || '').toLowerCase().includes('text/html')) {
        const txt = resp.ok ? 'Media download proxy is unavailable on static hosting.' : await resp.text();
        throw new Error(txt || `Download failed (${resp.status})`);
      }

      const total = Number(resp.headers.get('content-length') || preview.contentLength || 0);
      const reader = resp.body?.getReader();
      if (!reader) {
        const blob = await resp.blob();
        finishDownload(blob, preview.title, preview.contentType || blob.type);
        return;
      }

      const chunks: Uint8Array[] = [];
      let received = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          chunks.push(value);
          received += value.byteLength;
          if (total > 0) {
            setDownloadProgress(Math.min(1, received / total));
          } else {
            setDownloadProgress((p) => Math.min(0.95, p + 0.08));
          }
        }
      }

      const combined = new Uint8Array(received);
      let offset = 0;
      for (const ch of chunks) {
        combined.set(ch, offset);
        offset += ch.byteLength;
      }
      const mime = preview.contentType || resp.headers.get('content-type') || 'audio/mpeg';
      const blob = new Blob([combined.buffer], { type: mime });
      setDownloadProgress(1);
      finishDownload(blob, preview.title, mime);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Download failed.');
    } finally {
      setDownloading(false);
    }
  };

  const finishDownload = (blob: Blob, title: string, mime: string) => {
    if (downloadedBlobUrl) URL.revokeObjectURL(downloadedBlobUrl);
    const url = URL.createObjectURL(blob);
    const safeName = title.replace(/[^\w.-]+/g, '_') || 'authorized-media';
    const file = new File([blob], safeName, { type: mime });
    setDownloadedBlobUrl(url);
    setDownloadedFile(file);
  };

  return (
    <div className="downloader-shell">
      <div className="category-tabs">
        <button
          type="button"
          className={`cat-pill${platform === 'youtube' ? ' active' : ''}`}
          onClick={() => switchPlatform('youtube')}
        >
          YouTube Video / Shorts
        </button>
        <button
          type="button"
          className={`cat-pill${platform === 'instagram' ? ' active' : ''}`}
          onClick={() => switchPlatform('instagram')}
        >
          Instagram Reels
        </button>
        <button
          type="button"
          className={`cat-pill${platform === 'direct' ? ' active' : ''}`}
          onClick={() => switchPlatform('direct')}
        >
          Authorized Direct Media URL
        </button>
      </div>

      <div className="downloader-card">
        <div className="downloader-input-row">
          <input
            type="url"
            className="downloader-input"
            placeholder={
              platform === 'youtube'
                ? 'https://www.youtube.com/watch?v=... or https://youtu.be/...'
                : platform === 'instagram'
                  ? 'https://www.instagram.com/reel/...'
                  : 'https://example.com/audio.mp3 (direct authorized audio/video file)'
            }
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void handleInspectUrl();
            }}
          />
          <button
            type="button"
            className="button primary"
            disabled={checking}
            onClick={() => void handleInspectUrl()}
          >
            {checking ? 'Checking…' : 'Check URL'}
          </button>
        </div>

        <p className="downloader-hint">
          {platform === 'youtube' &&
            'Validates YouTube URLs and retrieves official public metadata via YouTube oEmbed.'}
          {platform === 'instagram' &&
            'Validates Instagram Reel URLs and checks authorization & official download options.'}
          {platform === 'direct' &&
            'Inspects and downloads direct user-authorized MP3, WAV, M4A, OGG, WebM, or MP4 media URLs.'}
        </p>

        {error && (
          <div className="downloader-alert error">
            <AlertCircle size={15} />
            <span>{error}</span>
          </div>
        )}

        {preview && (
          <div className="downloader-preview">
            <div className="downloader-preview-top">
              {preview.thumbnailUrl && (
                <img
                  src={preview.thumbnailUrl}
                  alt={preview.title}
                  className="downloader-thumb"
                />
              )}
              <div style={{ minWidth: 0, flex: 1 }}>
                <span className="overline">{preview.platform.toUpperCase()} PREVIEW</span>
                <h4>{preview.title}</h4>
                {preview.author && <small>By {preview.author}</small>}
                {preview.contentType && (
                  <small>
                    {preview.contentType}
                    {preview.contentLength
                      ? ` · ${(preview.contentLength / (1024 * 1024)).toFixed(2)} MB`
                      : ''}
                  </small>
                )}
              </div>
              <a
                href={preview.url}
                target="_blank"
                rel="noreferrer"
                className="button secondary"
                style={{ textDecoration: 'none' }}
              >
                Open Source <ExternalLink size={12} style={{ marginLeft: 4 }} />
              </a>
            </div>

            {preview.restrictionNotice && (
              <div className="downloader-alert warn">
                <ShieldAlert size={16} style={{ flexShrink: 0, marginTop: 2 }} />
                <div>
                  <b>Platform Download Restriction</b>
                  <p>{preview.restrictionNotice}</p>
                  {preview.officialAlternatives.length > 0 && (
                    <ul className="downloader-alts">
                      {preview.officialAlternatives.map((alt) => (
                        <li key={alt}>{alt}</li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            )}

            {preview.directDownloadable && (
              <div className="downloader-direct-actions">
                <button
                  type="button"
                  className="button primary"
                  disabled={downloading}
                  onClick={() => void handleDirectDownload()}
                >
                  <Download size={13} style={{ verticalAlign: 'middle', marginRight: 6 }} />
                  {downloading
                    ? `Downloading (${Math.round(downloadProgress * 100)}%)…`
                    : 'Download Authorized Media'}
                </button>

                {downloading && (
                  <div className="export-progress-track" style={{ marginTop: 10 }}>
                    <div
                      className="export-progress-fill"
                      style={{ width: `${Math.round(downloadProgress * 100)}%` }}
                    />
                  </div>
                )}

                {downloadedBlobUrl && downloadedFile && (
                  <div className="downloader-alert ok" style={{ marginTop: 10 }}>
                    <CheckCircle2 size={15} />
                    <span style={{ flex: 1 }}>
                      Downloaded <b>{downloadedFile.name}</b>
                    </span>
                    <a
                      href={downloadedBlobUrl}
                      download={downloadedFile.name}
                      className="button secondary"
                      style={{ textDecoration: 'none' }}
                    >
                      Save File
                    </a>
                    <button
                      type="button"
                      className="button primary"
                      onClick={() => onImportAudioFile(downloadedFile)}
                    >
                      <Music size={13} style={{ verticalAlign: 'middle', marginRight: 5 }} />
                      Import into Studio
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
