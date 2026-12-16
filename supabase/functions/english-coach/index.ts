// Supabase Edge Function: english-coach
// Stores shared AI API Key safely in Supabase Secrets (never exposed to browser/GitHub).

const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';
const DEFAULT_OPENAI_MODEL = 'gpt-4o-mini';
const REQUEST_TIMEOUT_MS = 25000;
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...CORS_HEADERS,
      'Content-Type': 'application/json; charset=utf-8',
    },
  });
}

function containsEnglish(text: string): boolean {
  const withoutUrls = text.replace(/https?:\/\/\S+/gi, ' ').trim();
  if (!withoutUrls) return false;
  return /[A-Za-z]{2,}/.test(withoutUrls) || /(?:^|\s)[IaA](?:\s|[,.!?]|$)/.test(withoutUrls);
}

function detectInputType(text: string): 'zh-to-en' | 'en-coach' {
  if (!containsEnglish(text) && /[\u4e00-\u9fff]/.test(text)) {
    return 'zh-to-en';
  }
  return 'en-coach';
}

function parseCoachJson(rawText: string, fallbackMode: 'zh-to-en' | 'en-coach') {
  if (!rawText || !rawText.trim()) {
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

function buildSystemPrompt(): string {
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

async function fetchWithTimeout(url: string, init: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error('AI 請求逾時，請稍後再試');
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

async function callGemini(text: string, apiKey: string, model: string, fallbackMode: 'zh-to-en' | 'en-coach') {
  const targetModel = (model || DEFAULT_GEMINI_MODEL).trim();
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(targetModel)}:generateContent`;

  const response = await fetchWithTimeout(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey,
    },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: buildSystemPrompt() }] },
      contents: [{ role: 'user', parts: [{ text: `Analyze this chat message:\n"""\n${text}\n"""` }] }],
      generationConfig: {
        temperature: 0.2,
        responseMimeType: 'application/json',
      },
    }),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const apiMsg = data?.error?.message || `HTTP ${response.status}`;
    throw new Error(`Gemini API 錯誤: ${apiMsg}`);
  }

  const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
  return {
    ...parseCoachJson(rawText, fallbackMode),
    provider: 'gemini',
    model: targetModel,
  };
}

async function callOpenAiCompatible(
  text: string,
  apiKey: string,
  model: string,
  baseUrl: string,
  fallbackMode: 'zh-to-en' | 'en-coach'
) {
  const targetModel = (model || DEFAULT_OPENAI_MODEL).trim();
  const cleanBase = (baseUrl || 'https://api.openai.com/v1').replace(/\/+$/, '');
  const endpoint = `${cleanBase}/chat/completions`;

  const response = await fetchWithTimeout(endpoint, {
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
        { role: 'user', content: `Analyze this chat message:\n"""\n${text}\n"""` },
      ],
    }),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const apiMsg = data?.error?.message || `HTTP ${response.status}`;
    throw new Error(`OpenAI 相容 API 錯誤: ${apiMsg}`);
  }

  const rawText = data?.choices?.[0]?.message?.content || '';
  return {
    ...parseCoachJson(rawText, fallbackMode),
    provider: 'openai',
    model: targetModel,
  };
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: CORS_HEADERS });
  }

  if (req.method !== 'POST') {
    return jsonResponse({ ok: false, error: 'Method not allowed' }, 405);
  }

  try {
    const body = await req.json().catch(() => ({}));
    const text = String(body?.text || '').trim();
    const messageId = body?.messageId ? String(body.messageId).trim() : '';

    if (!text) {
      return jsonResponse({ ok: false, error: '請輸入要翻譯或校正的文字內容' }, 400);
    }
    if (text.length > 2000) {
      return jsonResponse({ ok: false, error: '單次分析字數上限為 2000 字元' }, 400);
    }

    const provider = (Deno.env.get('AI_PROVIDER') || 'gemini').toLowerCase();
    const geminiKey = Deno.env.get('GEMINI_API_KEY') || '';
    const openaiKey = Deno.env.get('OPENAI_API_KEY') || '';
    const openaiBaseUrl = Deno.env.get('OPENAI_BASE_URL') || 'https://api.openai.com/v1';
    const customModel = Deno.env.get('AI_MODEL') || '';
    const fallbackMode = detectInputType(text);

    const apiKey = provider === 'openai' ? openaiKey : geminiKey;
    if (!apiKey) {
      return jsonResponse(
        {
          ok: false,
          error: 'Supabase Secrets 尚未設定共用 API Key（請設定 GEMINI_API_KEY 或 OPENAI_API_KEY）',
        },
        500
      );
    }

    const coach =
      provider === 'openai'
        ? await callOpenAiCompatible(text, apiKey, customModel, openaiBaseUrl, fallbackMode)
        : await callGemini(text, apiKey, customModel, fallbackMode);

    // Persist coach result to Postgres so Supabase Realtime broadcasts UPDATE to all clients
    if (messageId && UUID_REGEX.test(messageId)) {
      const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
      const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
      if (supabaseUrl && serviceRoleKey) {
        await fetch(
          `${supabaseUrl.replace(/\/+$/, '')}/rest/v1/messages?id=eq.${encodeURIComponent(messageId)}`,
          {
            method: 'PATCH',
            headers: {
              apikey: serviceRoleKey,
              Authorization: `Bearer ${serviceRoleKey}`,
              'Content-Type': 'application/json',
              Prefer: 'return=minimal',
            },
            body: JSON.stringify({ coach }),
          }
        );
      }
    }

    return jsonResponse({ ok: true, coach }, 200);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'AI 分析失敗';
    return jsonResponse({ ok: false, error: message }, 400);
  }
});
