// Fija en el instalador de Vocalis TTS la versión, el SHA-256 y el peso del zip armado (nivel 0: sin copiar a mano).
// Uso: node ambience/publicar.mjs [ruta de vocalis-setup.cmd]
// Por defecto busca ../TTS - Piper Pro/scripts/vocalis-setup.cmd. Conserva los CRLF (cmd.exe los necesita).
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { version } = JSON.parse(fs.readFileSync(path.join(ROOT, 'ambience', 'fuentes.json'), 'utf8'));
const zip = path.join(ROOT, '_dist', `${version}.zip`);
if (!fs.existsSync(zip)) throw new Error(`falta ${zip}: corre antes node ambience/armar.mjs`);
const setup = process.argv[2] || path.join(ROOT, '..', 'TTS - Piper Pro', 'scripts', 'vocalis-setup.cmd');

const sha = crypto.createHash('sha256').update(fs.readFileSync(zip)).digest('hex');
const mb = Math.ceil(fs.statSync(zip).size / 1048576);
let text = fs.readFileSync(setup, 'utf8');
const replace = (re, value, name) => {
  if (!re.test(text)) throw new Error(`no encontré ${name} en ${setup}`);
  text = text.replace(re, (m, before) => `${before}${value}`);
};
replace(/(\$ambienceVersion = ')[^']*/, version, '$ambienceVersion');
replace(/(\$ambienceSha = ')[0-9a-f]*/, sha, '$ambienceSha');
replace(/(\$ambienceMB = )\d+/, String(mb), '$ambienceMB');
fs.writeFileSync(setup, text);
console.log(`${path.basename(setup)}: ${version}, ${mb} MB, sha256 ${sha}`);
