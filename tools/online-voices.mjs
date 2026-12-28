// Gives the characters' own performances to DeepInfra, so live lines sound like the recordings.
// Needs DEEPINFRA_API_KEY, with the scopes "inference" and "voice". Run it once: node tools/online-voices.mjs
import { readFile, readdir, writeFile } from 'node:fs/promises';

const key = process.env.DEEPINFRA_API_KEY;
if (!key) { console.error('Set DEEPINFRA_API_KEY first.'); process.exit(1); }
const TAKES = new URL('../art/voices/takes/', import.meta.url);
const FILE = new URL('../art/voices/online.json', import.meta.url);
const online = JSON.parse(await readFile(FILE, 'utf8'));
for (const file of (await readdir(TAKES)).filter((f) => f.endsWith('.flac')).sort()) {
  const name = file.replace('.flac', '');
  if (online[name]) continue;
  const form = new FormData();
  form.append('name', `dead-crew-${name}`);
  form.append('description', `Dead Crew: ${name.replace('-', ', ')}`);
  form.append('files', new Blob([await readFile(new URL(file, TAKES))], { type: 'audio/flac' }), file);
  const answer = await fetch('https://api.deepinfra.com/v1/voices/add', { method: 'POST', headers: { authorization: `Bearer ${key}` }, body: form });
  const said = await answer.json().catch(() => ({}));
  if (!answer.ok || !said.voice_id) { console.error(`${name}: error ${answer.status} ${JSON.stringify(said.detail ?? said.error ?? '').slice(0, 300)}`); process.exit(1); }
  online[name] = said.voice_id;
  // Saved each time, so a second run picks up where this one stopped.
  await writeFile(FILE, `${JSON.stringify(online, null, 1)}\n`);
  console.log(`${name} is ready`);
}
