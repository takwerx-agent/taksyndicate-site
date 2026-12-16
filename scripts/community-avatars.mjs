// Turns the GitHub avatars of the /community/ accounts into small webp files.
//
//   node scripts/community-avatars.mjs      (run it after scripts/sync-community.mjs)
//
// This step runs sharp on images from other people's accounts, so it must never see COMMUNITY_TOKEN
// (or any other secret). It does not read the environment. Its inputs are two files that
// scripts/sync-community.mjs wrote: .cache/community-avatar-sources.json and src/data/community.json.
// Output (not in git): public/community-avatars/<account>.webp, and `avatar` set in community.json.
// If an avatar fails, that account has no avatar and the build goes on.
// If the sources file is missing (the sync was skipped or failed), nothing changes.

import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const SOURCES = path.join(ROOT, '.cache/community-avatar-sources.json');
const OUT_JSON = path.join(ROOT, 'src/data/community.json');
const AVATARS = path.join(ROOT, 'public/community-avatars');

if (!fs.existsSync(SOURCES) || !fs.existsSync(OUT_JSON)) {
  console.warn('  ! community avatars: no avatar list from the community sync; nothing to do');
  process.exit(0);
}

let sources, data;
try {
  sources = JSON.parse(fs.readFileSync(SOURCES, 'utf8'));
  data = JSON.parse(fs.readFileSync(OUT_JSON, 'utf8'));
  if (!Array.isArray(sources) || !Array.isArray(data.accounts)) throw new Error('unexpected shape');
} catch (e) {
  console.warn(`  ! community avatars: cannot read the sync files (${String(e.message || e)}); nothing to do`);
  process.exit(0);
}

fs.mkdirSync(AVATARS, { recursive: true });
const done = new Map();
for (const s of sources) {
  // Check again: these files are input, not trusted.
  if (!/^[\w-]+$/.test(s.account || '') || !/^https:\/\/avatars\.githubusercontent\.com\//.test(s.avatar || '')) continue;
  try {
    const r = await fetch(s.avatar + (s.avatar.includes('?') ? '&' : '?') + 's=200');
    if (r.ok) {
      await sharp(Buffer.from(await r.arrayBuffer())).resize(160, 160).webp({ quality: 85 }).toFile(path.join(AVATARS, `${s.account}.webp`));
      done.set(s.account, `/community-avatars/${s.account}.webp`);
    }
  } catch (e) { console.warn(`  ! avatar failed for ${s.account}`); }
}

for (const a of data.accounts) a.avatar = done.get(a.account) ?? null;
fs.writeFileSync(OUT_JSON, JSON.stringify(data, null, 2) + '\n');
console.log(`${done.size} community avatars -> ${path.relative(ROOT, AVATARS)}`);
