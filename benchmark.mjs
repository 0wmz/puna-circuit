// Run the published test plan against the official simulator, kept outside this repository.
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

if (!process.argv[2]) throw Error('Usage: node benchmark.mjs <directory containing the two SDK files>');
const sdk = resolve(process.argv[2]);
const controller = fileURLToPath(new URL('./controller.js', import.meta.url));
const pins = {
  'arena-sim.mjs': 'e1bb4b8845628237f9a420ae9f248d3b99ba227094936a4769385b6d78c8184a',
  'local-test.mjs': '007c84da28ec3c8c5c42f64fcb240feb64fd596ba8c5d65d8b86c7337217ed67',
};
for (const [name, hash] of Object.entries(pins)) {
  const got = createHash('sha256').update(readFileSync(join(sdk, name))).digest('hex');
  assert.equal(got, hash, name + ' differs from the tested SDK. Review changes before using a new version.');
}

let wins = 0, games = 0;
for (const family of ['city', 'bridge', 'nature']) {
  const result = spawnSync(process.execPath, [
    '--permission', '--allow-fs-read=' + sdk, '--allow-fs-read=' + controller,
    join(sdk, 'local-test.mjs'), controller, '--rules', 's3', '--family', family,
    '--seeds', '7', '--vs', 'hunter,brawler,holder,random', '--profile',
  ], { encoding: 'utf8', timeout: 300000 });
  if (result.error) throw result.error;
  assert.equal(result.status, 0, result.stderr);
  const text = result.stdout;
  assert.match(text, /replays verified 56\/56/);
  assert.match(text, /tick errors 0 in 0\/56 games\s+matches aborted 0/);
  const score = /games (\d+)\s+W-L-D (\d+)-(\d+)-(\d+)/.exec(text);
  assert.ok(score);
  games += Number(score[1]);
  wins += Number(score[2]);
  console.log(family, score.slice(2).join('-'), 'W-L-D');
  for (const line of text.split(/\r?\n/)) if (/^LOSS/.test(line)) console.log(' ', line);
}
console.log(wins + '/' + games + ' wins (' + (100 * wins / games).toFixed(1) + '%)');
