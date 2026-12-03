import { defineConfig, type Plugin } from 'vite';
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

export default defineConfig({
  plugins: [react(), localFfmpegFallbackPlugin()],
  server: {
    port: 5173,
  },
});
