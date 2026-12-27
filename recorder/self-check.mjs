import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseCsvRows, parseLrc, resolveThemeId, buildZipBuffer } from './lib.mjs';

const csv = fs.readFileSync(new URL('./songs-trending.csv', import.meta.url), 'utf8');
const songs = parseCsvRows(csv);
assert.equal(songs.length, 30, 'expected 30 trending songs in songs-trending.csv');
for (const s of songs) {
  assert.ok(s.title && s.artist, `missing title/artist for ${s.id}`);
}
assert.equal(songs[0].themeId, 'unsent', 'legacy rows must lock to the first theme');
assert.equal(songs[0].theme, 'LEFT ON READ');
assert.equal(resolveThemeId('ATLAS'), 'atlas');
assert.throws(() => resolveThemeId('missing'));
assert.equal(songs[2].spray, true);
assert.ok(fs.existsSync(new URL('./gatekeep-30-songs.xlsx', import.meta.url)), 'xlsx exists');
assert.equal(resolveThemeId('LEFT ON READ'), 'unsent');
assert.equal(resolveThemeId('CRAFT WORLD'), 'overworld');
assert.equal(resolveThemeId('JS TERMINAL'), 'js-terminal');
assert.equal(resolveThemeId('PUNK'), 'vandal');

const lrc = parseLrc('[00:37.75] And when I am back in Chicago\r\n[00:43.84]\r\n[00:49.80] I wave goodbye');
assert.deepEqual(lrc, [
  { timeMs: 37750, text: 'And when I am back in Chicago' },
  { timeMs: 49800, text: 'I wave goodbye' },
]);

const zip = buildZipBuffer([{ name: 'hello.txt', data: Buffer.from('gatekeep') }]);
assert.equal(zip.readUInt32LE(0), 0x04034b50, 'valid ZIP local header');
assert.equal(zip.readUInt32LE(zip.length - 22), 0x06054b50, 'valid ZIP EOCD');
console.log('recorder self-check passed:', songs.length, 'songs,', zip.length, 'zip bytes');
