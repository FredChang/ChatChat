import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

test('public/index.html uses relative paths for GitHub Pages compatibility', () => {
  const html = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
  assert.match(html, /href="\.\/styles\.css"/);
  assert.match(html, /src="\.\/config\.js"/);
  assert.match(html, /src="\.\/app\.js"/);
});

test('supabase/schema.sql defines rooms, messages, realtime publication, RLS, and storage bucket', () => {
  const sql = fs.readFileSync(path.join(ROOT, 'supabase', 'schema.sql'), 'utf8');
  assert.match(sql, /create table if not exists public\.rooms/i);
  assert.match(sql, /create table if not exists public\.messages/i);
  assert.match(sql, /supabase_realtime/);
  assert.match(sql, /enable row level security/i);
  assert.match(sql, /'chat-uploads'/);
});

test('supabase Edge Function includes CORS headers and reads AI keys from Deno.env', () => {
  const fnCode = fs.readFileSync(
    path.join(ROOT, 'supabase', 'functions', 'english-coach', 'index.ts'),
    'utf8'
  );
  assert.match(fnCode, /Access-Control-Allow-Origin/);
  assert.match(fnCode, /Deno\.env\.get\('GEMINI_API_KEY'\)/);
  assert.match(fnCode, /Deno\.env\.get\('OPENAI_API_KEY'\)/);
  assert.match(fnCode, /SUPABASE_SERVICE_ROLE_KEY/);
});
