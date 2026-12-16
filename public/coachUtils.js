const SAFE_IMAGE_MIMES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/gif',
  'image/webp',
]);

const SAFE_IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp']);
const MIN_ENGLISH_WORDS = 3;

function stripUrls(text) {
  return String(text || '').replace(/https?:\/\/\S+/gi, ' ').trim();
}

export function extractEnglishWords(text) {
  const withoutUrls = stripUrls(text);
  if (!withoutUrls) return [];
  return withoutUrls.match(/[A-Za-z]+(?:'[A-Za-z]+)?/g) || [];
}

export function containsChinese(text) {
  const withoutUrls = stripUrls(text);
  return /[\u4e00-\u9fff]/.test(withoutUrls);
}

export function containsEnglish(text) {
  return extractEnglishWords(text).length >= MIN_ENGLISH_WORDS;
}

/**
 * Check whether text should be translated/coached:
 * - Any message containing Chinese characters (excluding pure URLs/digits/symbols)
 * - Or pure English messages with at least 3 English words
 */
export function hasCoachableText(text) {
  if (typeof text !== 'string') return false;
  const withoutUrls = stripUrls(text);
  if (!withoutUrls) return false;
  if (containsChinese(withoutUrls)) return true;
  return extractEnglishWords(withoutUrls).length >= MIN_ENGLISH_WORDS;
}

export function detectInputType(text) {
  if (containsChinese(text) && extractEnglishWords(text).length < MIN_ENGLISH_WORDS) {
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
