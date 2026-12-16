// Stickers, replies and @mentions.
// All three are stored inside the existing `messages.attachment` jsonb column,
// so no database migration is required:
//   { kind: 'image' | 'file' | 'sticker' | 'meta', stickerId?, replyTo?, mentions?, ...file fields }

const SHIBA_STICKERS = [
  { id: 'hi', label: '嗨！' },
  { id: 'ok', label: '收到！' },
  { id: 'thanks', label: '謝謝' },
  { id: 'haha', label: '哈哈哈' },
  { id: 'love', label: '愛你' },
  { id: 'cheer', label: '加油！' },
  { id: 'what', label: '蛤？' },
  { id: 'cry', label: '嗚嗚' },
  { id: 'angry', label: '生氣！' },
  { id: 'sorry', label: '抱歉' },
  { id: 'busy', label: '忙碌中' },
  { id: 'night', label: '晚安' },
];

const BUNNY_STICKERS = [
  { id: 'bunny-hello', label: '是在哈囉？' },
  { id: 'bunny-lol', label: '笑死' },
  { id: 'bunny-nope', label: '先不要' },
  { id: 'bunny-whatever', label: '好喔…' },
  { id: 'bunny-notmine', label: '關我屁事' },
  { id: 'bunny-youdo', label: '你行你上' },
  { id: 'bunny-trash', label: '我就爛' },
  { id: 'bunny-run', label: '塊陶啊！' },
  { id: 'bunny-flat', label: '躺平中' },
  { id: 'bunny-bluff', label: '繼續掰啊' },
  { id: 'bunny-right', label: '你說的都對' },
  { id: 'bunny-pay', label: '錢還來' },
];

const CAT_STICKERS = [
  { id: 'cat-nowork', label: '不想上班' },
  { id: 'cat-salary', label: '薪水呢？' },
  { id: 'cat-offwork', label: '下班！' },
  { id: 'cat-seen', label: '已讀不回' },
  { id: 'cat-dead', label: '裝死中' },
  { id: 'cat-what', label: '蝦毀？！' },
  { id: 'cat-nono', label: '母湯喔' },
  { id: 'cat-hard', label: '我太難了' },
  { id: 'cat-eat', label: '吃飯皇帝大' },
  { id: 'cat-boss', label: '老闆在看' },
  { id: 'cat-friday', label: '終於週五' },
  { id: 'cat-great', label: '讚啦！' },
];

export const STICKER_PACKS = [
  { id: 'shiba', name: '🐕 柴柴', stickers: SHIBA_STICKERS },
  { id: 'bunny', name: '🐰 嘴砲兔', stickers: BUNNY_STICKERS },
  { id: 'cat', name: '🐱 社畜貓', stickers: CAT_STICKERS },
];

export const STICKERS = STICKER_PACKS.flatMap((pack) => pack.stickers);

const PREVIEW_LENGTH = 80;
const MAX_MENTIONS = 20;

export function getSticker(id) {
  return STICKERS.find((s) => s.id === id) || null;
}

export function stickerUrl(id) {
  return `./stickers/${id}.svg`;
}

/** Split text into plain and mention segments, preferring the longest matching name. */
export function splitMentions(text, people) {
  const source = String(text || '');
  const sorted = (people || [])
    .filter((p) => p?.nickname)
    .sort((a, b) => b.nickname.length - a.nickname.length);
  const segments = [];
  let plain = '';
  let i = 0;

  while (i < source.length) {
    // "me@alex.com" is an email address, not a mention of alex
    const canStart = source[i] === '@' && !/[A-Za-z0-9._]/.test(source[i - 1] || '');
    const person =
      canStart &&
      sorted.find((p) => {
        if (!source.startsWith(p.nickname, i + 1)) return false;
        const next = source[i + 1 + p.nickname.length] || '';
        return !(/[A-Za-z0-9_]$/.test(p.nickname) && /[A-Za-z0-9_]/.test(next));
      });
    if (person) {
      if (plain) segments.push({ text: plain });
      plain = '';
      segments.push({ text: `@${person.nickname}`, person });
      i += person.nickname.length + 1;
    } else {
      plain += source[i];
      i += 1;
    }
  }
  if (plain) segments.push({ text: plain });
  return segments;
}

export function findMentions(text, people) {
  const found = new Map();
  splitMentions(text, people).forEach(({ person }) => {
    if (person) {
      found.set(person.nickname, { clientId: person.clientId || '', nickname: person.nickname });
    }
  });
  return Array.from(found.values()).slice(0, MAX_MENTIONS);
}

/** Text without any mentions: decides whether a message is worth coaching. */
export function stripMentions(text, people) {
  return splitMentions(text, people)
    .map((s) => (s.person ? ' ' : s.text))
    .join('')
    .trim();
}

/** Text without leading/trailing mentions: sent to the AI, keeping names used mid-sentence. */
export function trimEdgeMentions(text, people) {
  const segments = splitMentions(text, people);
  const isNoise = (s) => s && (s.person || !s.text.trim());
  while (isNoise(segments[0])) segments.shift();
  while (isNoise(segments[segments.length - 1])) segments.pop();
  return segments
    .map((s) => s.text)
    .join('')
    .trim();
}

/** Returns { start, query } when the caret is right after an unfinished "@name". */
export function getMentionQuery(textBeforeCaret) {
  const match = /(?:^|[^A-Za-z0-9._])@([^\s@]{0,24})$/.exec(String(textBeforeCaret || ''));
  if (!match) return null;
  return { start: textBeforeCaret.length - match[1].length - 1, query: match[1] };
}

export function getMentions(msg) {
  const list = msg?.attachment?.mentions;
  if (!Array.isArray(list)) return [];
  return list.filter((m) => m && typeof m.nickname === 'string' && m.nickname).slice(0, MAX_MENTIONS);
}

export function getReply(msg) {
  const reply = msg?.attachment?.replyTo;
  return reply && typeof reply.id === 'string' ? reply : null;
}

export function previewMessage(msg) {
  const text = String(msg?.text || '').replace(/\s+/g, ' ').trim();
  if (text) {
    const chars = Array.from(text);
    return chars.length > PREVIEW_LENGTH ? `${chars.slice(0, PREVIEW_LENGTH).join('')}…` : text;
  }
  const att = msg?.attachment;
  if (att?.kind === 'sticker') return `[貼圖] ${getSticker(att.stickerId)?.label || ''}`.trim();
  if (att?.kind === 'image') return '[圖片]';
  if (att?.kind === 'file') return `[檔案] ${att.originalName || ''}`.trim();
  return '訊息';
}

export function createReplySnapshot(msg) {
  return {
    id: msg.id,
    clientId: msg.sender_client_id || '',
    nickname: msg.sender_nickname || 'Guest',
    preview: previewMessage(msg),
  };
}

export function composeAttachment({ file = null, stickerId = null, replyTo = null, mentions = [] }) {
  if (!file && !stickerId && !replyTo && mentions.length === 0) return null;
  const base = stickerId ? { kind: 'sticker', stickerId } : file ? { ...file } : { kind: 'meta' };
  if (replyTo) base.replyTo = replyTo;
  if (mentions.length > 0) base.mentions = mentions;
  return base;
}

/** 'mention' | 'reply' | null, depending on how the message addresses this user. */
export function getAddressedKind(msg, { clientId, nickname }) {
  const isMe = (p) => (p.clientId && p.clientId === clientId) || (nickname && p.nickname === nickname);
  if (getMentions(msg).some(isMe)) return 'mention';
  const reply = getReply(msg);
  return reply && isMe(reply) ? 'reply' : null;
}
