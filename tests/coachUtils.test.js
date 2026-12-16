import test from 'node:test';
import assert from 'node:assert/strict';
import {
  containsEnglish,
  hasCoachableText,
  detectInputType,
  sanitizeFilename,
  isSafeInlineImage,
  normalizeRoomId,
  isValidSupabaseUrl,
} from '../public/coachUtils.js';

test('hasCoachableText skips short English (<3 words), numbers, symbols, and URLs', () => {
  // Skipped cases
  assert.equal(hasCoachableText('ok'), false);
  assert.equal(hasCoachableText('Thank you!'), false);
  assert.equal(hasCoachableText('Good job'), false);
  assert.equal(hasCoachableText('123456'), false);
  assert.equal(hasCoachableText('!@#$%^&*()'), false);
  assert.equal(hasCoachableText('👍🎉'), false);
  assert.equal(hasCoachableText('https://example.com/demo.png'), false);
  assert.equal(hasCoachableText('123 ok'), false);

  // Included cases
  assert.equal(hasCoachableText('How are you?'), true);
  assert.equal(hasCoachableText("I'm going home"), true);
  assert.equal(hasCoachableText('今天下午三點開會。'), true);
  assert.equal(hasCoachableText('請問這個 PR 可以 merge 嗎？'), true);

  assert.equal(containsEnglish('Thank you'), false);
  assert.equal(containsEnglish('See you at three.'), true);
});

test('detectInputType classifies Chinese-to-English vs English coaching', () => {
  assert.equal(detectInputType('方便的話可以傳檔案給我嗎？'), 'zh-to-en');
  assert.equal(detectInputType('這個 PR 可以 merge 嗎？'), 'zh-to-en');
  assert.equal(detectInputType('Can you send me the file?'), 'en-coach');
});

test('isSafeInlineImage blocks SVG/HTML and allows safe raster images', () => {
  assert.equal(isSafeInlineImage('image/png', 'pic.png'), true);
  assert.equal(isSafeInlineImage('image/jpeg', 'photo.jpg'), true);
  assert.equal(isSafeInlineImage('image/webp', 'anim.webp'), true);
  assert.equal(isSafeInlineImage('image/svg+xml', 'vector.svg'), false);
  assert.equal(isSafeInlineImage('text/html', 'index.html'), false);
  assert.equal(isSafeInlineImage('application/pdf', 'doc.pdf'), false);
});

test('sanitizeFilename strips traversal paths and control characters', () => {
  assert.equal(sanitizeFilename('../../etc/passwd'), 'passwd');
  assert.equal(sanitizeFilename('hello<world>.txt'), 'hello_world_.txt');
  assert.equal(sanitizeFilename(''), 'file');
});

test('normalizeRoomId and isValidSupabaseUrl validate inputs cleanly', () => {
  assert.equal(normalizeRoomId('English Practice!'), 'english-practice');
  assert.match(normalizeRoomId('中文聊天室'), /^room-/);
  assert.equal(isValidSupabaseUrl('https://abcdefg.supabase.co'), true);
  assert.equal(isValidSupabaseUrl('javascript:alert(1)'), false);
});
