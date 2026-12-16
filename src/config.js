const path = require('path');
require('dotenv').config();

const ROOT_DIR = path.resolve(__dirname, '..');

function getConfig(overrides = {}) {
  const maxFileSizeMb = Number(overrides.maxFileSizeMb ?? process.env.MAX_FILE_SIZE_MB ?? 20);
  const safeMaxMb = Number.isFinite(maxFileSizeMb) && maxFileSizeMb > 0 ? maxFileSizeMb : 20;

  return {
    port: Number(overrides.port ?? process.env.PORT ?? 3000),
    rootDir: ROOT_DIR,
    publicDir: overrides.publicDir || path.join(ROOT_DIR, 'public'),
    uploadDir: overrides.uploadDir || path.join(ROOT_DIR, 'uploads'),
    dataDir: overrides.dataDir || path.join(ROOT_DIR, 'data'),
    maxFileSizeBytes: Math.floor(safeMaxMb * 1024 * 1024),
    maxFileSizeMb: safeMaxMb,
    ai: {
      provider: (overrides.aiProvider ?? process.env.AI_PROVIDER ?? 'gemini').toLowerCase(),
      geminiApiKey: overrides.geminiApiKey ?? process.env.GEMINI_API_KEY ?? '',
      openaiApiKey: overrides.openaiApiKey ?? process.env.OPENAI_API_KEY ?? '',
      openaiBaseUrl: (overrides.openaiBaseUrl ?? process.env.OPENAI_BASE_URL ?? 'https://api.openai.com/v1').replace(/\/+$/, ''),
      model: overrides.aiModel ?? process.env.AI_MODEL ?? '',
    },
  };
}

module.exports = { getConfig };
