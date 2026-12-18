// Usage: node extract.mjs <transcript.jsonl> [outDir]
// Writes the =====FILE path sha256=…===== blocks found in a session transcript.
// A block whose hash does not match is reported and NOT written.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const [, , file, outDir = '.'] = process.argv;
if (!file) { console.error('usage: node extract.mjs <transcript.jsonl> [outDir]'); process.exit(2); }

const texts = [];
const collect = (v) => {
  if (typeof v === 'string') { if (v.includes('=====FILE ')) texts.push(v); }
  else if (v && typeof v === 'object') for (const k of Object.keys(v)) collect(v[k]);
};
for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
  if (!line.includes('=====FILE ')) continue;
  try { collect(JSON.parse(line)); } catch { /* not JSON */ }
}

const unescape = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
const sha = (s) => crypto.createHash('sha256').update(s, 'utf8').digest('hex');
const re = /^([ \t]*)=====FILE (\S+) sha256=([0-9a-f]{64})=====\r?\n([\s\S]*?)^[ \t]*=====END FILE=====/gm;

const root = path.resolve(outDir);
const results = new Map(); // rel -> matching text, or null
for (const t of texts) for (const [, indent, rel, want, raw] of t.matchAll(re)) {
  if (results.get(rel)) continue;
  const lf = raw.replace(/\r\n/g, '\n');
  const flat = indent ? lf.split('\n').map((l) => (l.startsWith(indent) ? l.slice(indent.length) : l.trimStart() === '' ? '' : l)).join('\n') : lf;
  const candidates = [raw, lf, flat].flatMap((c) => [c, unescape(c), unescape(unescape(c))]);
  results.set(rel, candidates.find((c) => sha(c) === want) ?? null);
}

let bad = 0;
for (const [rel, body] of results) {
  const dst = path.resolve(root, rel);
  if (!dst.startsWith(root + path.sep)) { console.log(`REFUSED  ${rel} (outside target)`); bad++; continue; }
  if (body === null) { console.log(`MISMATCH ${rel}`); bad++; continue; }
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.writeFileSync(dst, body);
  console.log(`OK       ${rel}`);
}
console.log(`${results.size} files, ${bad} mismatches`);
process.exit(bad ? 1 : 0);
