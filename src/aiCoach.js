const DEFAULT_GEMINI_MODEL = 'gemini-2.5-flash';
const DEFAULT_OPENAI_MODEL = 'gpt-4o-mini';
const REQUEST_TIMEOUT_MS = 25000;

/**
 * Check whether text contains meaningful English words (excluding URLs).
 */
function containsEnglish(text) {
  if (typeof text !== 'string') return false;
  const withoutUrls = text.replace(/https?:\/\/\S+/gi, ' ').trim();
  if (!withoutUrls) return false;
  return /[A-Za-z]{2,}/.test(withoutUrls) || /(?:^|\s)[IaA](?:\s|[,.!?]|$)/.test(withoutUrls);
}

/**
 * Check whether text contains meaningful CJK or English content worth translating/coaching.
 */
function hasCoachableText(text) {
  if (typeof text !== 'string') return false;
  const withoutUrls = text.replace(/https?:\/\/\S+/gi, ' ').trim();
  if (!withoutUrls) return false;
  return containsEnglish(withoutUrls) || /[\u4e00-\u9fff]/.test(withoutUrls);
}

/**
 * Determine whether input is primarily Chinese-to-English translation or English coaching.
 */
function detectInputType(text) {
  if (!containsEnglish(text) && /[\u4e00-\u9fff]/.test(String(text || ''))) {
    return 'zh-to-en';
  }
  return 'en-coach';
}

/**
 * Strip markdown code fences if the model wrapped its JSON output.
 */
function parseCoachJson(rawText, fallbackMode = 'en-coach') {
  if (typeof rawText !== 'string' || !rawText.trim()) {
    throw new Error('AI 回傳內容為空');
  }
  let cleaned = rawText.trim();
  const fenceMatch = cleaned.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  if (fenceMatch && fenceMatch[1]) {
    cleaned = fenceMatch[1].trim();
  }
  if (!cleaned.startsWith('{')) {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start !== -1 && end > start) {
      cleaned = cleaned.slice(start, end + 1);
    }
  }

  const parsed = JSON.parse(cleaned);
  const mode = parsed.mode === 'zh-to-en' || parsed.mode === 'en-coach' ? parsed.mode : fallbackMode;

  return {
    mode,
    isNatural: Boolean(parsed.isNatural),
    corrected: String(parsed.corrected || '').trim(),
    simpler: String(parsed.simpler || '').trim(),
    explanation: String(parsed.explanation || '').trim(),
    tip: String(parsed.tip || '').trim(),
  };
}

function buildSystemPrompt() {
  return [
    'You are a practical, friendly bilingual English communication coach inside a dual-pane live chatroom.',
    'Left pane shows the raw chat (Chinese, English, or mixed). Right pane shows plain, simple, natural English for EVERY sentence.',
    'Determine the input type:',
    '- Case A ("mode": "zh-to-en"): The message is primarily in Chinese (Traditional/Simplified) without English sentences.',
    '  * "simpler": Translate the Chinese into the most direct, plain, simple, conversational everyday English ("直白簡單的英文說法") that native speakers actually say.',
    '  * "corrected": A slightly more complete or standard natural English phrasing (if different from "simpler", otherwise repeat "simpler").',
    '  * "isNatural": true.',
    '  * "explanation": Briefly explain in Traditional Chinese (繁體中文) why this English phrasing fits the situation.',
    '  * "tip": A short reusable key phrase or pattern (optional, under 15 words).',
    '- Case B ("mode": "en-coach"): The message contains English or mixed Chinese+English.',
    '  * "corrected": Fix grammar, spelling, word choice, and punctuation errors while keeping original intent (translate any inline Chinese parts smoothly into English if mixed).',
    '  * "simpler": Rewrite the full sentence into the most direct, plain, simple, and natural everyday English ("直白簡單的敘述").',
    '  * "isNatural": true if the original English has no grammar/spelling errors AND is already clear; false otherwise.',
    '  * "explanation": Explain clearly and concisely in Traditional Chinese (繁體中文) what was corrected and why the simpler phrasing is easier or more natural.',
    '  * "tip": A short useful takeaway phrase or pattern (optional, under 15 words).',
    'Output MUST be strictly valid JSON matching:',
    '{"mode": "zh-to-en" | "en-coach", "isNatural": boolean, "corrected": string, "simpler": string, "explanation": string, "tip": string}',
    'Do not include any text outside the JSON object.',
  ].join('\n');
}

function buildUserPrompt(text) {
  return `Analyze this chat message and produce the plain-English coaching output:\n"""\n${text}\n"""`;
}

async function fetchWithTimeout(url, options, fetchImpl = fetch) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    return await fetchImpl(url, { ...options, signal: controller.signal });
  } catch (err) {
    if (err.name === 'AbortError') {
      throw new Error('AI 請求逾時，請稍後再試');
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

async function callGemini({ text, apiKey, model, fallbackMode, fetchImpl }) {
  const targetModel = (model || DEFAULT_GEMINI_MODEL).trim();
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(targetModel)}:generateContent`;

  const response = await fetchWithTimeout(
    endpoint,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: buildSystemPrompt() }],
        },
        contents: [
          {
            role: 'user',
            parts: [{ text: buildUserPrompt(text) }],
          },
        ],
        generationConfig: {
          temperature: 0.2,
          responseMimeType: 'application/json',
        },
      }),
    },
    fetchImpl
  );

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const apiMessage = data?.error?.message || `HTTP ${response.status}`;
    if (response.status === 400 || response.status === 401 || response.status === 403) {
      throw new Error(`Gemini API Key 無效或權限不足 (${apiMessage})`);
    }
    if (response.status === 429) {
      throw new Error(`Gemini API 達到速率限制，請稍後再試 (${apiMessage})`);
    }
    throw new Error(`Gemini API 錯誤: ${apiMessage}`);
  }

  const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
  return {
    ...parseCoachJson(rawText, fallbackMode),
    provider: 'gemini',
    model: targetModel,
  };
}

async function callOpenAiCompatible({ text, apiKey, model, baseUrl, fallbackMode, fetchImpl }) {
  const targetModel = (model || DEFAULT_OPENAI_MODEL).trim();
  const cleanBase = (baseUrl || 'https://api.openai.com/v1').replace(/\/+$/, '');
  const endpoint = `${cleanBase}/chat/completions`;

  const response = await fetchWithTimeout(
    endpoint,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: targetModel,
        temperature: 0.2,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: buildSystemPrompt() },
          { role: 'user', content: buildUserPrompt(text) },
        ],
      }),
    },
    fetchImpl
  );

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const apiMessage = data?.error?.message || `HTTP ${response.status}`;
    if (response.status === 401 || response.status === 403) {
      throw new Error(`API Key 無效或權限不足 (${apiMessage})`);
    }
    if (response.status === 429) {
      throw new Error(`API 達到速率限制，請稍後再試 (${apiMessage})`);
    }
    throw new Error(`OpenAI 相容 API 錯誤: ${apiMessage}`);
  }

  const rawText = data?.choices?.[0]?.message?.content || '';
  return {
    ...parseCoachJson(rawText, fallbackMode),
    provider: 'openai',
    model: targetModel,
  };
}

/**
 * Analyze a chat message (Chinese -> plain English, or English -> corrected + plain English).
 */
async function analyzeEnglishMessage(
  { text, provider, apiKey, model, baseUrl },
  serverAiConfig = {},
  fetchImpl = fetch
) {
  const trimmed = String(text || '').trim();
  if (!trimmed) {
    throw new Error('請輸入要翻譯或檢查的文字內容');
  }
  if (trimmed.length > 2000) {
    throw new Error('單次分析字數上限為 2000 字元');
  }

  const resolvedProvider = (provider || serverAiConfig.provider || 'gemini').toLowerCase();
  const resolvedKey =
    (apiKey && String(apiKey).trim()) ||
    (resolvedProvider === 'openai' ? serverAiConfig.openaiApiKey : serverAiConfig.geminiApiKey) ||
    '';

  if (!resolvedKey) {
    throw new Error('尚未設定 API Key，請於右上角「API Key」輸入您的 Gemini 或 OpenAI API Key');
  }

  const resolvedModel = (model && String(model).trim()) || serverAiConfig.model || '';
  const resolvedBaseUrl = (baseUrl && String(baseUrl).trim()) || serverAiConfig.openaiBaseUrl || 'https://api.openai.com/v1';
  const fallbackMode = detectInputType(trimmed);

  if (resolvedProvider === 'openai') {
    return callOpenAiCompatible({
      text: trimmed,
      apiKey: resolvedKey,
      model: resolvedModel,
      baseUrl: resolvedBaseUrl,
      fallbackMode,
      fetchImpl,
    });
  }

  return callGemini({
    text: trimmed,
    apiKey: resolvedKey,
    model: resolvedModel,
    fallbackMode,
    fetchImpl,
  });
}

module.exports = {
  containsEnglish,
  hasCoachableText,
  detectInputType,
  parseCoachJson,
  analyzeEnglishMessage,
  DEFAULT_GEMINI_MODEL,
  DEFAULT_OPENAI_MODEL,
};
