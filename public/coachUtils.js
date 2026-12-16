const SAFE_IMAGE_MIMES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/gif',
  'image/webp',
]);

const SAFE_IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp']);

export function containsEnglish(text) {
  if (typeof text !== 'string') return false;
  const withoutUrls = text.replace(/https?:\/\/\S+/gi, ' ').trim();
  if (!withoutUrls) return false;
  return /[A-Za-z]{2,}/.test(withoutUrls) || /(?:^|\s)[IaA](?:\s|[,.!?]|$)/.test(withoutUrls);
}

export function hasCoachableText(text) {
  if (typeof text !== 'string') return false;
  const withoutUrls = text.replace(/https?:\/\/\S+/gi, ' ').trim();
  if (!withoutUrls) return false;
  return containsEnglish(withoutUrls) || /[\u4e00-\u9fff]/.test(withoutUrls);
}

export function detectInputType(text) {
  if (!containsEnglish(text) && /[\u4e00-\u9fff]/.test(String(text || ''))) {
    return 'zh-to-en';
  }
  return 'en-coach';
}

export function sanitizeFilename(name) {
  const base = String(name || 'file').split(/[/\\]/).pop() || 'file';
  return base.replace(/[\r\n<>:"/\\|?*\x00-\x1f]/g, '_').slice(0, 120) || 'file';
}

export function isSafeInlineImage(mimeType, fileName = '') {
  const mime = String(mimeType || '').toLowerCase().trim();
  if (mime === 'image/svg+xml') return false;
  if (SAFE_IMAGE_MIMES.has(mime)) return true;
  const lower = String(fileName || '').toLowerCase();
  const dot = lower.lastIndexOf('.');
  if (dot !== -1) {
    return SAFE_IMAGE_EXTS.has(lower.slice(dot));
  }
  return false;
}

export function normalizeRoomId(name, fallbackId) {
  const normalized = String(name || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40);
  if (normalized) return normalized;
  return fallbackId || `room-${Math.random().toString(36).slice(2, 10)}`;
}

export function isValidSupabaseUrl(url) {
  try {
    const parsed = new URL(String(url || '').trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}
