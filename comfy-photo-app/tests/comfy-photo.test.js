import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createSupabaseStore } from '../src/db/supabase-store.js';
import { createCheckoutSession } from '../src/integrations/payments/stripe.js';
import { chat as aiChat } from '../src/ai/index.js';
import { route } from '../src/api/routes.js';
import { isAllowedImageType } from '../src/storage/uploads.js';

const root = path.resolve(import.meta.dirname, '..');

test('comfy-photo-app has all required Master Prompt public pages, assets, and src layers', () => {
  const requiredFiles = [
    'public/index.html',
    'public/dashboard.html',
    'public/auth.html',
    'public/privacy.html',
    'public/terms.html',
    'public/css/landing.css',
    'public/css/app.css',
    'public/css/auth.css',
    'public/js/landing.js',
    'public/js/dashboard.js',
    'public/js/auth-ui.js',
    'public/downloads/FaceEnhanced-macOS.zip',
    'src/server.js',
    'src/worker.js',
    'src/api/routes.js',
    'src/services/auth.js',
    'src/services/jobs.js',
    'src/services/billing.js',
    'src/services/support.js',
    'src/ai/index.js',
    'src/db/supabase-store.js',
    'src/storage/uploads.js',
    'src/jobs/handlers/comfy-edit.js',
    'src/integrations/payments/stripe.js',
    'supabase/schema.sql',
    'docs/api-routes.md',
    'SETUP.md',
    'ARCHITECTURE.md',
  ];

  for (const rel of requiredFiles) {
    assert.equal(fs.existsSync(path.join(root, rel)), true, `Missing ${rel}`);
  }
});

test('src/api/routes.js does not import src/db directly (Architecture Rule #2)', () => {
  const routesSource = fs.readFileSync(path.join(root, 'src/api/routes.js'), 'utf8');
  assert.doesNotMatch(routesSource, /\.\.\/db\//);
});

test('supabase/schema.sql enables and forces row-level security on user tables', () => {
  const sql = fs.readFileSync(path.join(root, 'supabase/schema.sql'), 'utf8');
  for (const table of ['profiles', 'subscriptions', 'photo_jobs', 'bug_reports']) {
    assert.match(sql, new RegExp(`alter table public\\.${table} enable row level security`, 'i'));
    assert.match(sql, new RegExp(`alter table public\\.${table} force row level security`, 'i'));
  }
});

test('supabase-store, stripe, and upload validator work cleanly', async () => {
  const store = createSupabaseStore({ url: '', anonKey: '' });
  assert.equal(store.configured(), false);
  const checkout = await createCheckoutSession({ secretKey: '', priceId: '' });
  assert.equal(checkout.configured, false);
  assert.equal(isAllowedImageType('image/jpeg'), true);
  assert.equal(isAllowedImageType('application/pdf'), false);
});

test('POST /api/bugs and POST /api/chat work through route()', async () => {
  const bugRes = await route(new Request('http://127.0.0.1:3000/api/bugs', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title: 'Upload timeout', description: 'Large PNG took too long' }),
  }));
  assert.equal(bugRes.status, 201);
  const bugBody = await bugRes.json();
  assert.equal(bugBody.ok, true);

  const chatRes = await route(new Request('http://127.0.0.1:3000/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: 'How do I connect ComfyUI?' }),
  }));
  assert.equal(chatRes.status, 200);
  const chatBody = await chatRes.json();
  assert.equal(chatBody.ok, true);
  assert.match(chatBody.reply, /Photo Enhanced/i);

  const directChat = await aiChat({ message: 'Test', provider: 'openai' });
  assert.match(directChat.reply, /Photo Enhanced/i);
});

test('dashboard.html contains upgrade button, bug modal, and floating support chat widget', () => {
  const html = fs.readFileSync(path.join(root, 'public/dashboard.html'), 'utf8');
  assert.match(html, /upgrade-pro-btn/);
  assert.match(html, /bug-dialog/);
  assert.match(html, /support-chat-panel/);
});
