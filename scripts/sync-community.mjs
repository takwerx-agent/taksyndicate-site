// Fetches the approved accounts for /community/ from the private repo takwerx/community-tak-projects.
//
//   COMMUNITY_TOKEN=... node scripts/sync-community.mjs
//
// Token: fine-grained, Contents: Read on that one repo. Locally, falls back to `gh auth token`.
// Output (not in git): src/data/community.json (avatar is null here) and .cache/community-avatar-sources.json.
// This script holds the token and writes JSON only. It never loads sharp or any image data.
// The next step, scripts/community-avatars.mjs, runs with no token: it downloads the avatars,
// turns them into public/community-avatars/<account>.webp and sets `avatar` in community.json.
// If the fetch fails, the previous file stays and the build goes on.

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const URL_ = 'https://api.github.com/repos/takwerx/community-tak-projects/contents/accounts.json';
const OUT_JSON = path.join(ROOT, 'src/data/community.json');
const SOURCES = path.join(ROOT, '.cache/community-avatar-sources.json');

// An old list of avatar sources must never outlive this run (the avatar step reads it).
fs.rmSync(SOURCES, { force: true });

function token() {
  if (process.env.COMMUNITY_TOKEN) return process.env.COMMUNITY_TOKEN;
  try { return execFileSync('gh', ['auth', 'token'], { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch { return ''; }
}

function keepOld(why) {
  console.warn(`  ! community sync: ${why}`);
  if (!fs.existsSync(OUT_JSON)) {
    fs.mkdirSync(path.dirname(OUT_JSON), { recursive: true });
    fs.writeFileSync(OUT_JSON, JSON.stringify({ synced: null, accounts: [] }, null, 2) + '\n');
  }
  process.exit(0);
}

const t = token();
if (!t) keepOld('no COMMUNITY_TOKEN (and no gh login); keeping the previous list');

let accounts;
try {
  const res = await fetch(URL_, { headers: { Authorization: `Bearer ${t}`, Accept: 'application/vnd.github.raw+json', 'User-Agent': 'taksyndicate-site-build' } });
  if (!res.ok) keepOld(`accounts.json ${res.status}`);
  accounts = await res.json();
  if (!Array.isArray(accounts)) keepOld('accounts.json is not an array');
} catch (e) { keepOld(String(e.message || e)); }

// Accounts that are always listed, even if they are not in accounts.json yet.
const PINNED = [
  { account: 'takwerx', name: 'TAKwerx', url: 'https://github.com/takwerx', avatar: 'https://avatars.githubusercontent.com/u/256680328' },
  { account: 'ValleyTacticalSolutions', name: 'Valley Tactical Solutions', url: 'https://github.com/ValleyTacticalSolutions', avatar: 'https://avatars.githubusercontent.com/u/42650546' },
];
for (const p of PINNED) {
  if (!accounts.some((a) => a.account?.toLowerCase() === p.account.toLowerCase())) accounts.push(p);
}

const out = [];
const sources = [];
for (const a of accounts) {
  if (!/^[\w-]+$/.test(a.account || '') || !/^https:\/\/github\.com\//.test(a.url || '')) continue;
  if (/^https:\/\/avatars\.githubusercontent\.com\//.test(a.avatar || '')) sources.push({ account: a.account, avatar: a.avatar });
  out.push({ account: a.account, name: (a.name || '').trim() || a.account, url: a.url, avatar: null });
}
out.sort((x, y) => x.name.localeCompare(y.name, 'en', { sensitivity: 'base' }));

fs.mkdirSync(path.dirname(OUT_JSON), { recursive: true });
fs.writeFileSync(OUT_JSON, JSON.stringify({ synced: new Date().toISOString(), accounts: out }, null, 2) + '\n');
fs.mkdirSync(path.dirname(SOURCES), { recursive: true });
fs.writeFileSync(SOURCES, JSON.stringify(sources, null, 2) + '\n');
console.log(`${out.length} community accounts -> ${path.relative(ROOT, OUT_JSON)}`);
