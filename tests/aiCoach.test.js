const test = require('node:test');
const assert = require('node:assert/strict');
const {
  containsEnglish,
  hasCoachableText,
  detectInputType,
  parseCoachJson,
  analyzeEnglishMessage,
} = require('../src/aiCoach');

test('containsEnglish and hasCoachableText detect English, Chinese, and ignore URLs/numbers', () => {
  assert.equal(containsEnglish('I am going to the store.'), true);
  assert.equal(containsEnglish('請問這個 API response 要怎麼看？'), true);
  assert.equal(containsEnglish('大家好，今天天氣真好！'), false);

  assert.equal(hasCoachableText('大家好，今天天氣真好！'), true);
  assert.equal(hasCoachableText('I am going to the store.'), true);
  assert.equal(hasCoachableText('https://example.com/path/to/file.png'), false);
  assert.equal(hasCoachableText('12345 !!!'), false);
});

test('detectInputType distinguishes Chinese-to-English vs English coaching', () => {
  assert.equal(detectInputType('請問這個檔案什麼時候可以給我？'), 'zh-to-en');
  assert.equal(detectInputType('When can you send me this file?'), 'en-coach');
  assert.equal(detectInputType('這個 PR 可以 merge 嗎？'), 'en-coach');
});

test('parseCoachJson extracts JSON wrapped in markdown fences and preserves mode', () => {
  const raw = '```json\n{"mode":"en-coach","isNatural":false,"corrected":"I went there yesterday.","simpler":"I went there yesterday.","explanation":"過去式要用 went","tip":"go -> went"}\n```';
  const parsed = parseCoachJson(raw);
  assert.equal(parsed.mode, 'en-coach');
  assert.equal(parsed.isNatural, false);
  assert.equal(parsed.corrected, 'I went there yesterday.');
  assert.equal(parsed.simpler, 'I went there yesterday.');
  assert.equal(parsed.explanation, '過去式要用 went');
  assert.equal(parsed.tip, 'go -> went');
});

test('analyzeEnglishMessage rejects when API key is missing', async () => {
  await assert.rejects(
    () => analyzeEnglishMessage({ text: 'Me no understand this.' }, {}),
    /尚未設定 API Key/
  );
});

test('analyzeEnglishMessage translates Chinese to plain English via Gemini API', async () => {
  let capturedUrl = '';
  let capturedHeaders = null;
  const mockFetch = async (url, options) => {
    capturedUrl = url;
    capturedHeaders = options.headers;
    return {
      ok: true,
      status: 200,
      async json() {
        return {
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      mode: 'zh-to-en',
                      isNatural: true,
                      corrected: 'Could you send me the file when you have a moment?',
                      simpler: 'Can you send me the file?',
                      explanation: '日常對話直接用 Can you send me the file? 最自然好懂。',
                      tip: 'Can you send me ...?',
                    }),
                  },
                ],
              },
            },
          ],
        };
      },
    };
  };

  const result = await analyzeEnglishMessage(
    { text: '方便的話可以傳檔案給我嗎？', provider: 'gemini', apiKey: 'test-gemini-key' },
    {},
    mockFetch
  );

  assert.match(capturedUrl, /generativelanguage\.googleapis\.com/);
  assert.equal(capturedHeaders['x-goog-api-key'], 'test-gemini-key');
  assert.equal(result.provider, 'gemini');
  assert.equal(result.mode, 'zh-to-en');
  assert.equal(result.simpler, 'Can you send me the file?');
});

test('analyzeEnglishMessage calls OpenAI-compatible API cleanly with mocked fetch', async () => {
  let capturedUrl = '';
  let capturedAuth = '';
  const mockFetch = async (url, options) => {
    capturedUrl = url;
    capturedAuth = options.headers.Authorization;
    return {
      ok: true,
      status: 200,
      async json() {
        return {
          choices: [
            {
              message: {
                content: JSON.stringify({
                  mode: 'en-coach',
                  isNatural: true,
                  corrected: 'Let us meet at 3 PM.',
                  simpler: "Let's meet at 3 PM.",
                  explanation: '已經很自然，使用縮寫 Let\'s 更口語。',
                  tip: "Let's meet at ...",
                }),
              },
            },
          ],
        };
      },
    };
  };

  const result = await analyzeEnglishMessage(
    {
      text: 'Let us meet at 3 PM.',
      provider: 'openai',
      apiKey: 'test-openai-key',
      baseUrl: 'https://api.groq.com/openai/v1/',
      model: 'llama-3.3-70b-versatile',
    },
    {},
    mockFetch
  );

  assert.equal(capturedUrl, 'https://api.groq.com/openai/v1/chat/completions');
  assert.equal(capturedAuth, 'Bearer test-openai-key');
  assert.equal(result.provider, 'openai');
  assert.equal(result.mode, 'en-coach');
  assert.equal(result.model, 'llama-3.3-70b-versatile');
  assert.equal(result.simpler, "Let's meet at 3 PM.");
});
