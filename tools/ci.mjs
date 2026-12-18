// Every check before a release, in order: types, unit tests, build, calibration, a 30-season soak.
// Run: npm run ci   (about 4 minutes). Stops at the first failure and exits with its code.
import { spawnSync } from 'node:child_process';

const steps = [
  ['typecheck', 'npm run typecheck'],
  ['unit tests', 'npm test'],
  ['build', 'npm run build'],
  ['calibration', 'npm run calibrate'],
  ['30-season soak', 'npm run soak -- --disable-console-intercept'],
];
const results = [];
for (const [name, cmd] of steps) {
  const start = Date.now();
  const r = spawnSync(cmd, { stdio: 'inherit', shell: true, env: { ...process.env, SOAK_SEASONS: process.env.SOAK_SEASONS ?? '30' } });
  results.push(`${r.status === 0 ? 'ok  ' : 'FAIL'} ${name} (${((Date.now() - start) / 1000).toFixed(0)} s)`);
  if (r.status !== 0) {
    console.log(results.join('\n'));
    process.exit(r.status ?? 1);
  }
}
console.log(results.join('\n'));