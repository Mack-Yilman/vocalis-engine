// Arma el paquete de sonidos de fondo de Vocalis TTS (nivel 0: sin IA).
// Uso: node ambience/armar.mjs   (desde la raíz del repo; requiere ffmpeg en el PATH)
//
// Lee ambience/fuentes.json. Cada sonido trae `url` (descarga pública) o `archivo` (ruta en _fuentes/, para lo que
// el autor solo ofrece desde su página). Deja en _dist/ambience-<versión>/: los .ogg (Opus), scenes.json, CREDITS.md
// y SHA256SUMS.txt; y el zip para la release.
//
// Proceso por archivo:
// - Sonoridad igualada con loudnorm en dos pasadas (lineal: sin bombeo), a -20 LUFS.
// - Ambientes: bucle de `bucle_s` segundos con la unión fundida (crossfade de 3 s de igual potencia), para que el
//   plugin lo repita sin hueco y con poca memoria (decodificado ocupa ~11 MB por minuto estéreo a 48 kHz).
// - Música: entera (el plugin la reproduce en streaming y funde entre temas).
// - Opus en Ogg: 64 kbps los ambientes, 96 kbps la música.
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { execFileSync, spawnSync } from 'child_process';
import { fileURLToPath } from 'url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = JSON.parse(fs.readFileSync(path.join(ROOT, 'ambience', 'fuentes.json'), 'utf8'));
const DIST = path.join(ROOT, '_dist', src.version);
const CACHE = path.join(ROOT, '_dist', 'descargas');
const XFADE = 3;
const TARGET_LUFS = -20;

fs.rmSync(DIST, { recursive: true, force: true });
fs.mkdirSync(path.join(DIST, 'ambience'), { recursive: true });
fs.mkdirSync(path.join(DIST, 'music'), { recursive: true });
fs.mkdirSync(CACHE, { recursive: true });

const ffmpeg = (args) => execFileSync('ffmpeg', ['-hide_banner', '-nostdin', '-y', ...args], { stdio: ['ignore', 'pipe', 'pipe'] });
// La medición de loudnorm sale por stderr aunque ffmpeg termine bien
const ffmpegStderr = (args) => String(spawnSync('ffmpeg', ['-hide_banner', '-nostdin', ...args], { encoding: 'utf8' }).stderr);
const duration = (file) => {
  const out = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file]).toString();
  return parseFloat(out);
};
const sha256 = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');

async function obtain(item) {
  if (item.archivo) {
    const file = path.join(ROOT, '_fuentes', item.archivo);
    if (!fs.existsSync(file)) throw new Error(`falta ${file} (descárgalo desde ${item.pagina})`);
    return file;
  }
  const file = path.join(CACHE, item.id + path.extname(new URL(item.url).pathname));
  if (!fs.existsSync(file)) {
    const res = await fetch(item.url, { headers: { 'User-Agent': 'vocalis-engine-builder' } });
    if (!res.ok) throw new Error(`${res.status} al bajar ${item.url}`);
    const type = res.headers.get('content-type') || '';
    if (type.startsWith('text/')) throw new Error(`${item.url} devolvió ${type}, no audio`);
    fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  }
  return file;
}

// Primera pasada de loudnorm: mide la sonoridad para que la segunda sea lineal
function measure(file, filterPrefix, lufs = TARGET_LUFS, tp = -2) {
  const err = ffmpegStderr(['-i', file, '-af', `${filterPrefix}loudnorm=I=${lufs}:TP=${tp}:LRA=11:print_format=json`, '-f', 'null', '-']);
  const json = JSON.parse(err.slice(err.lastIndexOf('{'), err.lastIndexOf('}') + 1));
  return `loudnorm=I=${lufs}:TP=${tp}:LRA=11:measured_I=${json.input_i}:measured_TP=${json.input_tp}:measured_LRA=${json.input_lra}:measured_thresh=${json.input_thresh}:offset=${json.target_offset}:linear=true`;
}

// Devuelve la descripción del cambio para CREDITS.md
function buildAmbience(input, out, item) {
  const total = duration(input);
  const s = item.inicio_s || 0;
  const length = item.bucle_s || 50;
  // Más corto que el bucle pedido: ya es un bucle editado (Blanket los publica así); se conserva entero
  if (total < s + length + XFADE) {
    ffmpeg(['-i', input, '-af', `aformat=channel_layouts=stereo,${measure(input, 'aformat=channel_layouts=stereo,')}`, '-ar', '48000', '-c:a', 'libopus', '-b:a', '64k', out]);
    return 'sonoridad igualada y convertido a Opus';
  }
  // Bucle sin unión audible: cuerpo [s+X, s+L) seguido de la mezcla de la cola [s+L, s+L+X) (sale) con la cabeza
  // [s, s+X) (entra). Al repetirse, la cabeza desemboca en s+X, que es donde empieza el cuerpo.
  const graph = [
    `[0:a]atrim=${s + XFADE}:${s + length},asetpts=PTS-STARTPTS[body]`,
    `[0:a]atrim=${s + length}:${s + length + XFADE},asetpts=PTS-STARTPTS,afade=t=out:d=${XFADE}:curve=qsin[tail]`,
    `[0:a]atrim=${s}:${s + XFADE},asetpts=PTS-STARTPTS,afade=t=in:d=${XFADE}:curve=qsin[head]`,
    `[tail][head]amix=inputs=2:normalize=0[mix]`,
    `[body][mix]concat=n=2:v=0:a=1,aformat=channel_layouts=stereo[loop]`
  ].join(';');
  const tmp = out.replace(/\.ogg$/, '.tmp.wav');
  ffmpeg(['-i', input, '-filter_complex', graph, '-map', '[loop]', '-ar', '48000', tmp]);
  ffmpeg(['-i', tmp, '-af', measure(tmp, ''), '-ar', '48000', '-c:a', 'libopus', '-b:a', '64k', out]);
  fs.rmSync(tmp);
  return `recortado a un bucle de ${length} s con unión fundida, sonoridad igualada y convertido a Opus`;
}

function buildMusic(input, out) {
  ffmpeg(['-i', input, '-af', `aformat=channel_layouts=stereo,${measure(input, 'aformat=channel_layouts=stereo,')}`, '-ar', '48000', '-c:a', 'libopus', '-b:a', '96k', '-vn', out]);
}

// Efectos: hasta SFX_MAX_S desde inicio_s, sin silencio al principio ni al final, fundido de salida, mono a -18 LUFS
// (un poco por encima del fondo: el plugin los mezcla con su propia ganancia) y Opus de 64 kbps
const SFX_MAX_S = 8;
const SFX_LUFS = -18;
function buildSfx(input, out, item) {
  const total = duration(input);
  const s = Math.min(item.inicio_s || 0, Math.max(0, total - 0.5));
  const length = Math.min(SFX_MAX_S, total - s);
  const fade = Math.min(0.3, length / 4);
  const trim = [
    `atrim=${s}:${s + length},asetpts=PTS-STARTPTS`,
    'silenceremove=start_periods=1:start_threshold=-50dB',
    'areverse,silenceremove=start_periods=1:start_threshold=-50dB,areverse',
    `afade=t=out:st=${Math.max(0, length - fade)}:d=${fade}`,
    'aformat=channel_layouts=mono'
  ].join(',');
  const tmp = out.replace(/\.ogg$/, '.tmp.wav');
  ffmpeg(['-i', input, '-af', trim, '-ar', '48000', tmp]);
  const norm = measure(tmp, '', SFX_LUFS, -1);
  ffmpeg(['-i', tmp, '-af', norm, '-ar', '48000', '-c:a', 'libopus', '-b:a', '64k', out]);
  fs.rmSync(tmp);
  const cut = s > 0 || length < total - 0.05 ? `recortado a ${Math.round(length * 10) / 10} s${s ? ` desde el segundo ${s}` : ''}, ` : '';
  return `${cut}silencios quitados, fundido de salida, mono, sonoridad igualada y convertido a Opus`;
}

const credits = [];
const sums = [];
const pack = { version: src.version, ambience: {}, music: {}, sfx: {}, scenes: src.escenas };

for (const [id, a] of Object.entries(src.ambientes)) {
  const out = path.join(DIST, 'ambience', `${id}.ogg`);
  const cambios = buildAmbience(await obtain({ id: `amb-${id}`, ...a }), out, a);
  pack.ambience[id] = { file: `ambience/${id}.ogg`, name: a.nombre };
  credits.push({ file: `ambience/${id}.ogg`, ...a, cambios });
  console.log('ambiente', id, Math.round(duration(out)), 's');
}

for (const [id, m] of Object.entries(src.musica)) {
  pack.music[id] = { files: [], name: m.nombre };
  for (const [n, track] of m.temas.entries()) {
    const rel = `music/${id}-${String(n + 1).padStart(2, '0')}.ogg`;
    buildMusic(await obtain({ id: `mus-${id}-${n}`, ...track }), path.join(DIST, rel));
    pack.music[id].files.push(rel);
    credits.push({ file: rel, ...track, cambios: 'sonoridad igualada y convertido a Opus' });
    console.log('música', rel);
  }
}

fs.mkdirSync(path.join(DIST, 'sfx'), { recursive: true });
for (const [id, variants] of Object.entries(src.efectos || {})) {
  if (!/^[a-z0-9-]{1,40}$/.test(id)) throw new Error(`id de efecto no válido: ${JSON.stringify(id)}`);
  pack.sfx[id] = [];
  for (const [n, item] of variants.entries()) {
    if (!item.autor || !item.licencia || !item.pagina) throw new Error(`efecto ${id}: falta autor, licencia o página`);
    const rel = `sfx/${id}-${n + 1}.ogg`;
    const cambios = buildSfx(await obtain({ id: `sfx-${id}-${n}`, ...item }), path.join(DIST, rel), item);
    pack.sfx[id].push(rel);
    credits.push({ file: rel, ...item, cambios });
  }
  console.log('efecto', id, variants.length);
}

// Cada escena debe apuntar a capas que existen
for (const scene of pack.scenes) {
  if (scene.ambience && !pack.ambience[scene.ambience]) throw new Error(`escena ${scene.id}: ambiente ${scene.ambience} no existe`);
  if (scene.music && !pack.music[scene.music]) throw new Error(`escena ${scene.id}: música ${scene.music} no existe`);
}
fs.writeFileSync(path.join(DIST, 'scenes.json'), JSON.stringify(pack, null, 2) + '\n');

const lines = [
  `# Créditos de los sonidos de fondo (${src.version})`,
  '',
  'Paquete opcional de Vocalis TTS. Cada archivo conserva la licencia de su obra original. Lectura de buena fe de',
  'cada licencia, no asesoría legal. CC BY exige dar crédito e indicar los cambios: van en esta tabla.',
  '',
  '| Archivo | Obra | Autor | Licencia | Fuente | Cambios |',
  '|---|---|---|---|---|---|'
];
for (const c of credits) lines.push(`| ${c.file} | ${c.titulo} | ${c.autor} | ${c.licencia} | ${c.pagina} | ${c.cambios} |`);
lines.push('', 'Licencias: CC0 https://creativecommons.org/publicdomain/zero/1.0/ · CC BY 3.0 https://creativecommons.org/licenses/by/3.0/ · CC BY 4.0 https://creativecommons.org/licenses/by/4.0/', '');
fs.writeFileSync(path.join(DIST, 'CREDITS.md'), lines.join('\n'));

for (const rel of ['scenes.json', 'CREDITS.md', ...Object.values(pack.ambience).map((a) => a.file), ...Object.values(pack.music).flatMap((m) => m.files), ...Object.values(pack.sfx).flat()]) {
  sums.push(`${sha256(path.join(DIST, rel))}  ${rel}`);
}
fs.writeFileSync(path.join(DIST, 'SHA256SUMS.txt'), sums.join('\n') + '\n');

// Zip para la release (Compress-Archive de PowerShell: viene con Windows)
const zip = path.join(ROOT, '_dist', `${src.version}.zip`);
fs.rmSync(zip, { force: true });
execFileSync('powershell', ['-NoProfile', '-Command', `Compress-Archive -Path '${DIST}\\*' -DestinationPath '${zip}'`]);
const size = (dir) => fs.readdirSync(dir, { withFileTypes: true }).reduce((n, d) => n + (d.isDirectory() ? size(path.join(dir, d.name)) : fs.statSync(path.join(dir, d.name)).size), 0);
console.log(`\nzip: ${zip}\nsha256: ${sha256(zip)}\npeso: ${(size(DIST) / 1048576).toFixed(1)} MB sin comprimir, ${(fs.statSync(zip).size / 1048576).toFixed(1)} MB el zip`);
const MAX_MB = 55;
if (fs.statSync(zip).size > MAX_MB * 1048576) throw new Error(`el zip pasa de ${MAX_MB} MB: quita variantes de efectos`);
