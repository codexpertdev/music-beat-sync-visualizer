import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

/**
 * Optional local FFmpeg fallback middleware for browsers where WebCodecs H.264/AAC
 * encoding is unavailable (e.g. open-source Chromium or Firefox). When available on PATH,
 * POST /api/transcode-mp4 accepts raw WebM bytes and returns a faststart H.264/AAC MP4.
 */
function localFfmpegFallbackPlugin(): Plugin {
  return {
    name: 'local-ffmpeg-mp4-fallback',
    configureServer(server) {
      server.middlewares.use('/api/ffmpeg-health', (_req, res) => {
        const probe = spawn('ffmpeg', ['-version']);
        probe.on('error', () => {
          res.statusCode = 200;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ available: false }));
        });
        probe.on('close', (code) => {
          res.statusCode = 200;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ available: code === 0 }));
        });
      });

      server.middlewares.use('/api/transcode-mp4', (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.end('Method Not Allowed');
          return;
        }
        const url = new URL(req.url || '/', 'http://localhost');
        const width = Math.max(16, Math.min(3840, Number(url.searchParams.get('w')) || 1920));
        const height = Math.max(16, Math.min(3840, Number(url.searchParams.get('h')) || 1080));
        const fps = Math.max(1, Math.min(120, Number(url.searchParams.get('fps')) || 30));

        const chunks: Buffer[] = [];
        req.on('data', (chunk: Buffer) => chunks.push(chunk));
        req.on('end', () => {
          const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'beat-viz-'));
          const inPath = path.join(tmpDir, 'input.webm');
          const outPath = path.join(tmpDir, 'output.mp4');
          fs.writeFileSync(inPath, Buffer.concat(chunks));

          const args = [
            '-y',
            '-i', inPath,
            '-vf', `scale=${width}:${height}:flags=lanczos,format=yuv420p`,
            '-r', String(fps),
            '-c:v', 'libx264',
            '-preset', 'veryfast',
            '-crf', '18',
            '-c:a', 'aac',
            '-b:a', '256k',
            '-movflags', '+faststart',
            outPath,
          ];

          const ff = spawn('ffmpeg', args);
          let errLog = '';
          ff.stderr.on('data', (d: Buffer) => {
            errLog += d.toString();
          });
          ff.on('error', (err) => {
            fs.rmSync(tmpDir, { recursive: true, force: true });
            res.statusCode = 500;
            res.end(`FFmpeg unavailable: ${err.message}`);
          });
          ff.on('close', (code) => {
            try {
              if (code !== 0 || !fs.existsSync(outPath)) {
                res.statusCode = 500;
                res.end(`FFmpeg failed (${code}): ${errLog.slice(-1000)}`);
                return;
              }
              const mp4 = fs.readFileSync(outPath);
              res.statusCode = 200;
              res.setHeader('Content-Type', 'video/mp4');
              res.setHeader('Content-Length', String(mp4.length));
              res.end(mp4);
            } finally {
              fs.rmSync(tmpDir, { recursive: true, force: true });
            }
          });
        });
      });
    },
  };
}

function isPublicHttpUrl(raw: string): URL | null {
  try {
    const u = new URL(raw);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    const h = u.hostname.toLowerCase();
    if (
      h === 'localhost' ||
      h === '127.0.0.1' ||
      h === '::1' ||
      h.endsWith('.local') ||
      /^10\./.test(h) ||
      /^192\.168\./.test(h) ||
      /^169\.254\./.test(h) ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(h)
    ) {
      return null;
    }
    return u;
  } catch {
    return null;
  }
}

function authorizedMediaMiddlewarePlugin(): Plugin {
  return {
    name: 'authorized-media-info',
    configureServer(server) {
      server.middlewares.use('/api/media-info', async (req, res) => {
        const reqUrl = new URL(req.url || '/', 'http://localhost');
        const platform = reqUrl.searchParams.get('platform') || 'direct';
        const target = reqUrl.searchParams.get('url') || '';
        const parsed = isPublicHttpUrl(target);

        res.setHeader('Content-Type', 'application/json');
        if (!parsed) {
          res.statusCode = 400;
          res.end(JSON.stringify({ error: 'Invalid or non-public URL.' }));
          return;
        }

        if (platform === 'youtube') {
          try {
            const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(parsed.toString())}&format=json`;
            const resp = await fetch(oembedUrl);
            if (!resp.ok) {
              res.statusCode = 404;
              res.end(JSON.stringify({ error: 'YouTube video unavailable or private (oEmbed returned ' + resp.status + ').' }));
              return;
            }
            const data = (await resp.json()) as {
              title?: string;
              author_name?: string;
              thumbnail_url?: string;
            };
            res.statusCode = 200;
            res.end(
              JSON.stringify({
                platform: 'youtube',
                url: parsed.toString(),
                title: data.title || 'YouTube Video',
                author: data.author_name || 'YouTube Creator',
                thumbnailUrl: data.thumbnail_url,
                directDownloadable: false,
                restrictionNotice:
                  'Arbitrary YouTube stream downloading is restricted by YouTube Terms of Service, signed expiring streams, and DRM protections. This app does not bypass platform protections.',
                officialAlternatives: [
                  'Download your own uploads from YouTube Studio or Google Takeout.',
                  'Use YouTube Premium offline downloads inside the official YouTube app.',
                  'Import an authorized direct MP3/WAV/MP4 file or royalty-free direct media URL into Musico Studio.',
                ],
              })
            );
          } catch (err) {
            res.statusCode = 502;
            res.end(
              JSON.stringify({
                error: `Could not query YouTube oEmbed: ${err instanceof Error ? err.message : 'Network error'}`,
              })
            );
          }
          return;
        }

        if (platform === 'instagram') {
          res.statusCode = 200;
          res.end(
            JSON.stringify({
              platform: 'instagram',
              url: parsed.toString(),
              title: 'Instagram Reel',
              author: 'Instagram',
              directDownloadable: false,
              restrictionNotice:
                'Direct downloading of arbitrary Instagram Reels requires authenticated Meta Graph API access for owned accounts and is restricted by Instagram authentication walls and Terms of Service.',
              officialAlternatives: [
                'Use Instagram’s built-in Download button (when enabled by the creator) inside the Instagram app.',
                'Export your own Reels via Meta Accounts Center → Your Information and Permissions.',
                'Import a local MP4/MP3/WAV or authorized direct media URL into Musico Studio.',
              ],
            })
          );
          return;
        }

        // Direct authorized audio/video URL check
        try {
          const head = await fetch(parsed.toString(), { method: 'HEAD' });
          const contentType = (head.headers.get('content-type') || '').toLowerCase();
          const lenHeader = head.headers.get('content-length');
          const contentLength = lenHeader ? Number(lenHeader) : undefined;
          const isMedia = contentType.startsWith('audio/') || contentType.startsWith('video/');

          if (!head.ok || !isMedia) {
            res.statusCode = 400;
            res.end(
              JSON.stringify({
                error: isMedia
                  ? `Upstream returned HTTP ${head.status}.`
                  : `URL returned "${contentType || 'unknown'}" instead of a direct audio/* or video/* file.`,
              })
            );
            return;
          }

          const fileLabel = parsed.pathname.split('/').filter(Boolean).pop() || 'Direct Media';
          res.statusCode = 200;
          res.end(
            JSON.stringify({
              platform: 'direct',
              url: parsed.toString(),
              title: decodeURIComponent(fileLabel),
              contentType,
              contentLength: Number.isFinite(contentLength) ? contentLength : undefined,
              directDownloadable: true,
              officialAlternatives: [],
            })
          );
        } catch (err) {
          res.statusCode = 502;
          res.end(
            JSON.stringify({
              error: `Could not inspect media URL: ${err instanceof Error ? err.message : 'Network error'}`,
            })
          );
        }
      });

      server.middlewares.use('/api/authorized-download', async (req, res) => {
        const reqUrl = new URL(req.url || '/', 'http://localhost');
        const target = reqUrl.searchParams.get('url') || '';
        const parsed = isPublicHttpUrl(target);
        if (!parsed) {
          res.statusCode = 400;
          res.end('Invalid or non-public URL.');
          return;
        }
        try {
          const upstream = await fetch(parsed.toString());
          const contentType = (upstream.headers.get('content-type') || '').toLowerCase();
          if (!upstream.ok || (!contentType.startsWith('audio/') && !contentType.startsWith('video/'))) {
            res.statusCode = 403;
            res.end('Only direct authorized audio/* or video/* media responses can be downloaded.');
            return;
          }
          res.statusCode = 200;
          res.setHeader('Content-Type', contentType);
          const len = upstream.headers.get('content-length');
          if (len) res.setHeader('Content-Length', len);
          const buf = Buffer.from(await upstream.arrayBuffer());
          res.end(buf);
        } catch (err) {
          res.statusCode = 502;
          res.end(err instanceof Error ? err.message : 'Download failed');
        }
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const rawBase = (env.VITE_BASE_PATH || '/').trim();
  const base = rawBase.endsWith('/') ? rawBase : `${rawBase}/`;

  return {
    base,
    plugins: [react(), localFfmpegFallbackPlugin(), authorizedMediaMiddlewarePlugin()],
    server: {
      port: 5173,
    },
  };
});
