export type MediaPlatform = 'youtube' | 'instagram' | 'direct';

export interface ParsedMediaUrl {
  valid: boolean;
  platform: MediaPlatform;
  normalizedUrl?: string;
  mediaId?: string;
  error?: string;
}

export interface MediaPreviewInfo {
  platform: MediaPlatform;
  url: string;
  title: string;
  author?: string;
  thumbnailUrl?: string;
  contentType?: string;
  contentLength?: number;
  directDownloadable: boolean;
  restrictionNotice?: string;
  officialAlternatives: string[];
}

export function validateYouTubeUrl(rawUrl: string): ParsedMediaUrl {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { valid: false, platform: 'youtube', error: 'Please enter a YouTube video or Shorts URL.' };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, platform: 'youtube', error: 'Invalid URL format. Include https://.' };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { valid: false, platform: 'youtube', error: 'Only http/https URLs are supported.' };
  }

  const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
  let videoId = '';

  if (host === 'youtu.be') {
    videoId = parsed.pathname.split('/').filter(Boolean)[0] || '';
  } else if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'music.youtube.com') {
    if (parsed.pathname === '/watch') {
      videoId = parsed.searchParams.get('v') || '';
    } else if (parsed.pathname.startsWith('/shorts/')) {
      videoId = parsed.pathname.split('/')[2] || '';
    } else if (parsed.pathname.startsWith('/embed/')) {
      videoId = parsed.pathname.split('/')[2] || '';
    }
  } else {
    return {
      valid: false,
      platform: 'youtube',
      error: 'URL is not a recognized YouTube domain (youtube.com or youtu.be).',
    };
  }

  if (!/^[a-zA-Z0-9_-]{6,20}$/.test(videoId)) {
    return {
      valid: false,
      platform: 'youtube',
      error: 'Could not extract a valid YouTube video ID from this URL.',
    };
  }

  return {
    valid: true,
    platform: 'youtube',
    mediaId: videoId,
    normalizedUrl: `https://www.youtube.com/watch?v=${videoId}`,
  };
}

export function validateInstagramUrl(rawUrl: string): ParsedMediaUrl {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { valid: false, platform: 'instagram', error: 'Please enter an Instagram Reel URL.' };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, platform: 'instagram', error: 'Invalid URL format. Include https://.' };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { valid: false, platform: 'instagram', error: 'Only http/https URLs are supported.' };
  }

  const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
  if (host !== 'instagram.com' && host !== 'm.instagram.com') {
    return {
      valid: false,
      platform: 'instagram',
      error: 'URL must be from instagram.com (e.g. https://www.instagram.com/reel/...).',
    };
  }

  const parts = parsed.pathname.split('/').filter(Boolean);
  const kind = parts[0]?.toLowerCase();
  const shortcode = parts[1] || '';
  if (!['reel', 'reels', 'p', 'tv'].includes(kind || '') || !/^[a-zA-Z0-9_-]{5,30}$/.test(shortcode)) {
    return {
      valid: false,
      platform: 'instagram',
      error: 'Enter a valid Instagram Reel or Post URL (/reel/..., /reels/..., or /p/...).',
    };
  }

  return {
    valid: true,
    platform: 'instagram',
    mediaId: shortcode,
    normalizedUrl: `https://www.instagram.com/reel/${shortcode}/`,
  };
}

export function validateDirectMediaUrl(rawUrl: string): ParsedMediaUrl {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { valid: false, platform: 'direct', error: 'Please enter a direct audio or video URL.' };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, platform: 'direct', error: 'Invalid URL format. Include https://.' };
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { valid: false, platform: 'direct', error: 'Only http/https URLs are supported.' };
  }
  return {
    valid: true,
    platform: 'direct',
    normalizedUrl: parsed.toString(),
  };
}
