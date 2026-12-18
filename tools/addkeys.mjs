// Adds i18n keys: node tools/addkeys.mjs <file>...
// A file is JSON {"key": ["Turkish", "English"]}, or source code that ends with /* I18N {...} */.
// From source code the block is removed after it was read. Existing keys keep their text.
import fs from 'node:fs';

const BLOCK = /\n*\/\*\s*I18N\s*([\s\S]*?)\*\/\s*$/;
const load = (lang) => JSON.parse(fs.readFileSync(`src/ui/i18n/${lang}.json`, 'utf8'));
const dicts = [load('tr'), load('en')];

for (const file of process.argv.slice(2)) {
  const text = fs.readFileSync(file, 'utf8');
  const block = file.endsWith('.json') ? text : BLOCK.exec(text)?.[1];
  if (!block) { console.log(`${file}: no keys`); continue; }
  let added = 0;
  for (const [key, pair] of Object.entries(JSON.parse(block))) {
    if (!Array.isArray(pair) || pair.length !== 2) throw new Error(`${file}: ${key} needs two texts`);
    if (key in dicts[0]) { if (dicts[0][key] !== pair[0]) console.log(`kept ${key}: "${dicts[0][key]}", not "${pair[0]}"`); continue; }
    dicts.forEach((d, i) => { d[key] = pair[i]; });
    added++;
  }
  if (!file.endsWith('.json')) fs.writeFileSync(file, text.replace(BLOCK, '\n'));
  console.log(`${file}: ${added} added`);
}
['tr', 'en'].forEach((lang, i) => fs.writeFileSync(`src/ui/i18n/${lang}.json`, `${JSON.stringify(dicts[i], null, 2)}\n`));
