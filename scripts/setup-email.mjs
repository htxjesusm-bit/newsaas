#!/usr/bin/env node
/**
 * Connects Ractify's Supabase Auth to Gmail SMTP so customers receive "confirm your email" and
 * "reset your password" messages.
 *
 * Reads .smtp-gmail in the repo root (git-ignored), with two lines:
 *   GMAIL_ADDRESS=you@gmail.com
 *   GMAIL_APP_PASSWORD=abcd efgh ijkl mnop     (a Google "App password", not your normal password)
 * The file is deleted after reading. Only the SMTP settings are sent to Supabase: every other
 * project setting is left as it is (the temporary config declares nothing else).
 *
 * Usage: node scripts/setup-email.mjs
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname;
const PROJECT_REF = 'qphomcpqlmfzjquhsylz'; // Ractify's Supabase project
const FILE = join(ROOT, '.smtp-gmail');

const linked = JSON.parse(readFileSync(join(ROOT, '.vercel/project.json'), 'utf8'));
if (linked.projectName !== 'ractify') { console.error('This script only configures Ractify. Nothing was changed.'); process.exit(1); }
if (!existsSync(FILE)) { console.error('Missing .smtp-gmail. Nothing was changed.'); process.exit(1); }

const vals = Object.fromEntries(readFileSync(FILE, 'utf8').split(/\r?\n/).map((l) => l.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/)).filter(Boolean).map((m) => [m[1], m[2]]));
const address = (vals.GMAIL_ADDRESS ?? '').toLowerCase();
const appPassword = (vals.GMAIL_APP_PASSWORD ?? '').replace(/\s+/g, '');
if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) { console.error('GMAIL_ADDRESS is not an email address. Nothing was changed.'); process.exit(1); }
if (!/^[a-z]{16}$/i.test(appPassword)) {
  console.error('GMAIL_APP_PASSWORD must be the 16-letter App password from myaccount.google.com/apppasswords (spaces are fine). Nothing was changed.');
  process.exit(1);
}
unlinkSync(FILE);
console.log('Read the Gmail details from .smtp-gmail and deleted that file.');

const dir = mkdtempSync(join(tmpdir(), 'ractify-smtp-'));
try {
  execFileSync('mkdir', ['-p', join(dir, 'supabase')]);
  writeFileSync(join(dir, 'supabase', 'config.toml'), [
    'project_id = "ractify"',
    '',
    '[auth.email.smtp]',
    'enabled = true',
    'host = "smtp.gmail.com"',
    'port = 587',
    `user = "${address}"`,
    'pass = "env(SMTP_PASS)"',
    `admin_email = "${address}"`,
    'sender_name = "Ractify"',
    '',
  ].join('\n'));
  const out = execFileSync('npx', ['supabase', 'config', 'push', '--workdir', dir, `--remote=${PROJECT_REF}`, '--yes'], {
    cwd: ROOT, env: { ...process.env, SMTP_PASS: appPassword }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
  });
  const msg = out.match(/"message":"([^"]*)"/)?.[1];
  console.log(msg ? `Supabase: ${msg}` : 'Supabase settings updated.');
  console.log(`Done. Confirmation and password-reset emails now come from ${address} (sender name "Ractify").`);
} catch (e) {
  console.error('Supabase did not accept the settings:', String(e.stderr || e.message).replace(appPassword, '***').slice(0, 600));
  process.exit(1);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
