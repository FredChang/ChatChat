import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  STICKERS,
  findMentions,
  stripMentions,
  trimEdgeMentions,
  getMentionQuery,
  createReplySnapshot,
  composeAttachment,
  getAddressedKind,
} from '../public/messageExtras.js';

const people = [
  { clientId: 'a', nickname: 'Al' },
  { clientId: 'b', nickname: 'Alex' },
  { clientId: 'c', nickname: '小明' },
  { clientId: 'd', nickname: 'Mary Lee' },
];
const names = (text) => findMentions(text, people).map((m) => m.nickname);

test('findMentions matches whole names, prefers the longest, and ignores emails', () => {
  assert.deepEqual(names('@Alex hi'), ['Alex']);
  assert.deepEqual(names('@Alexander hi'), []);
  assert.deepEqual(names('嗨@小明你好 @Mary Lee @小明'), ['小明', 'Mary Lee']);
  assert.deepEqual(names('me@Alex.com'), []);
});

test('mentions are excluded from coaching text', () => {
  assert.equal(stripMentions('@小明 ok', people), 'ok');
  assert.equal(trimEdgeMentions('@小明 @Al 今天開會嗎？', people), '今天開會嗎？');
  assert.equal(trimEdgeMentions('請問 @小明 今天來嗎', people), '請問 @小明 今天來嗎');
});

test('getMentionQuery detects an unfinished mention at the caret', () => {
  assert.deepEqual(getMentionQuery('hi @小'), { start: 3, query: '小' });
  assert.deepEqual(getMentionQuery('@'), { start: 0, query: '' });
  assert.equal(getMentionQuery('me@al'), null);
  assert.equal(getMentionQuery('@Alex '), null);
});

test('composeAttachment keeps plain messages null and preserves file fields', () => {
  const replyTo = createReplySnapshot({ id: '1', sender_nickname: 'Al', text: 'x'.repeat(200) });
  assert.equal(Array.from(replyTo.preview).length, 81);
  assert.equal(composeAttachment({}), null);
  assert.deepEqual(composeAttachment({ replyTo }), { kind: 'meta', replyTo });
  assert.deepEqual(composeAttachment({ file: { kind: 'image', url: 'u' }, replyTo }), {
    kind: 'image',
    url: 'u',
    replyTo,
  });
});

test('getAddressedKind recognises mentions and replies to me only', () => {
  const me = { clientId: 'c', nickname: '小明' };
  assert.equal(getAddressedKind({ attachment: { mentions: [people[2]] } }, me), 'mention');
  assert.equal(getAddressedKind({ attachment: { replyTo: { id: '1', clientId: 'c' } } }, me), 'reply');
  assert.equal(getAddressedKind({ attachment: { mentions: [people[0]] } }, me), null);
  assert.equal(getAddressedKind({ attachment: null }, me), null);
});

test('every sticker has an SVG file without duplicate attributes', () => {
  // Browsers refuse to load an SVG <img> whose XML repeats an attribute
  STICKERS.forEach(({ id }) => {
    const svg = fs.readFileSync(new URL(`../public/stickers/${id}.svg`, import.meta.url), 'utf8');
    (svg.match(/<[a-z][^>]*>/gi) || []).forEach((tag) => {
      const attrs = Array.from(tag.matchAll(/\s([\w:-]+)=/g), (m) => m[1]);
      assert.equal(new Set(attrs).size, attrs.length, `${id}: ${tag}`);
    });
  });
});
