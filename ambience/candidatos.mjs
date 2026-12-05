// Efectos de sonido: verifica candidatos de Freesound y arma una página para escucharlos y aprobarlos (nivel 0: sin IA).
//
//   node ambience/candidatos.mjs <candidatos.json>      verifica y genera _dist/escuchar.html
//   node ambience/candidatos.mjs --aplicar <aprobados.json>   pasa lo aprobado a ambience/fuentes.json → efectos
//
// candidatos.json: { efectos: [{ id, candidatos: [{ url, titulo, autor, licencia, duracion_s, inicio_s?, por_que }] }] }
// (la búsqueda la hace un agente; aquí no se confía en lo que dice: licencia, autor, título y duración se leen de la
// página de cada sonido). Solo pasan CC0 y CC BY 3.0/4.0. Una consulta cada 400 ms, con User-Agent honesto.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FUENTES = path.join(ROOT, 'ambience', 'fuentes.json');
const CACHE = path.join(ROOT, '_fuentes', 'efectos');
const VERIFIED = path.join(ROOT, '_dist', 'efectos-verificados.json');
const UA = { 'User-Agent': 'vocalis-engine-builder (+https://github.com/Mack-Yilman/vocalis-engine)' };
const MAX_S = 8;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const LICENSES = [
  [/creativecommons\.org\/publicdomain\/zero\/1\.0/, 'CC0'],
  [/creativecommons\.org\/licenses\/by\/4\.0/, 'CC BY 4.0'],
  [/creativecommons\.org\/licenses\/by\/3\.0/, 'CC BY 3.0']
];

// Lee de la página del sonido lo que importa; null si no es una página de sonido de Freesound
export function parseSoundPage(html) {
  const meta = (prop) => {
    const m = html.match(new RegExp(`property="${prop}" content="([^"]*)"`));
    return m ? m[1].replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"') : null;
  };
  const audio = meta('og:audio');
  if (!audio) return null;
  const links = [...new Set(html.match(/creativecommons\.org\/(?:licenses|publicdomain)\/[a-z-]+\/[0-9.]+/g) || [])];
  const matched = links.map((l) => (LICENSES.find(([re]) => re.test(l)) || [null, null])[1]);
  const duration = html.match(/data-duration="([0-9.]+)"/);
  return {
    autor: meta('og:audio:artist'),
    titulo: meta('og:audio:title'),
    // Una sola licencia en la página y aceptada: si aparecen varias (o una NC), no se adivina
    licencia: links.length === 1 && matched[0] ? matched[0] : null,
    licencias_vistas: links,
    duracion_s: duration ? parseFloat(duration[1]) : null,
    preview: audio.replace(/^https:\/\/freesound\.org(?=https:)/, '').replace(/-lq\.mp3$/, '-hq.mp3')
  };
}

async function verify(file) {
  const input = JSON.parse(fs.readFileSync(file, 'utf8'));
  fs.mkdirSync(CACHE, { recursive: true });
  const out = [];
  const rejected = [];
  for (const efecto of input.efectos) {
    // El id forma nombres de archivo y viene de un agente: solo minúsculas, dígitos y guiones
    if (!/^[a-z0-9-]{1,40}$/.test(efecto.id || '')) {
      rejected.push(`id no válido: ${JSON.stringify(efecto.id)}`);
      continue;
    }
    const ok = [];
    for (const [n, c] of (efecto.candidatos || []).entries()) {
      const pagina = String(c.url || '').replace(/\/?$/, '/');
      if (!/^https:\/\/freesound\.org\/people\/[^/]+\/sounds\/\d+\/$/.test(pagina)) {
        rejected.push(`${efecto.id}: URL no es de un sonido de Freesound: ${c.url}`);
        continue;
      }
      await sleep(400);
      const res = await fetch(pagina, { headers: UA });
      if (!res.ok) {
        rejected.push(`${efecto.id}: ${res.status} en ${pagina}`);
        continue;
      }
      const info = parseSoundPage(await res.text());
      if (!info || !info.licencia) {
        rejected.push(`${efecto.id}: licencia no aceptada (${info ? info.licencias_vistas.join(', ') || 'ninguna' : 'página sin audio'}) ${pagina}`);
        continue;
      }
      const local = path.join(CACHE, `${efecto.id}-${n + 1}.mp3`);
      if (!fs.existsSync(local)) {
        await sleep(400);
        const audio = await fetch(info.preview, { headers: UA });
        const type = audio.headers.get('content-type') || '';
        if (!audio.ok || type.startsWith('text/')) {
          rejected.push(`${efecto.id}: no se pudo bajar la vista previa ${info.preview}`);
          continue;
        }
        fs.writeFileSync(local, Buffer.from(await audio.arrayBuffer()));
      }
      ok.push({
        titulo: info.titulo,
        autor: info.autor,
        licencia: info.licencia,
        pagina,
        url: info.preview,
        duracion_s: info.duracion_s,
        inicio_s: info.duracion_s > MAX_S ? Math.max(0, Math.min(c.inicio_s || 0, info.duracion_s - 1)) : 0,
        local: path.relative(path.join(ROOT, '_dist'), local).replace(/\\/g, '/'),
        por_que: c.por_que || ''
      });
      console.log('ok', efecto.id, info.licencia, info.autor, '-', info.titulo);
    }
    out.push({ id: efecto.id, candidatos: ok });
  }
  fs.mkdirSync(path.dirname(VERIFIED), { recursive: true });
  fs.writeFileSync(VERIFIED, JSON.stringify(out, null, 2) + '\n');
  fs.writeFileSync(path.join(ROOT, '_dist', 'escuchar.html'), page(out));
  console.log(`\n${out.reduce((n, e) => n + e.candidatos.length, 0)} candidatos verificados, ${rejected.length} descartados`);
  for (const r of rejected) console.log('  descartado:', r);
  const empty = out.filter((e) => e.candidatos.length === 0).map((e) => e.id);
  if (empty.length) console.log('  sin candidatos:', empty.join(', '));
  console.log(`\nAbre ${path.join(ROOT, '_dist', 'escuchar.html')}`);
}

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

function page(efectos) {
  const sections = efectos.map((e) => `
  <section>
    <h2>${esc(e.id)}</h2>
    ${e.candidatos.length ? e.candidatos.map((c, i) => `
    <label class="cand">
      <input type="checkbox" data-id="${esc(e.id)}" data-i="${i}">
      <audio controls preload="none" src="${esc(c.local)}"${c.inicio_s ? ` data-start="${c.inicio_s}"` : ''}></audio>
      <span><b>${esc(c.titulo)}</b> · ${esc(c.autor)} · ${esc(c.licencia)} · ${Math.round(c.duracion_s * 10) / 10} s${c.inicio_s ? ` · desde ${c.inicio_s} s` : ''}
      <a href="${esc(c.pagina)}" target="_blank">página</a><br><small>${esc(c.por_que)}</small></span>
    </label>`).join('') : '<p class="vacio">Sin candidatos válidos: este efecto se quita.</p>'}
  </section>`).join('');
  return `<!DOCTYPE html>
<html lang="es"><head><meta charset="utf-8"><title>Vocalis · Efectos para aprobar</title>
<style>
  body { font: 15px/1.45 system-ui, sans-serif; max-width: 860px; margin: 2rem auto; padding: 0 1rem; color: #222; }
  header { position: sticky; top: 0; background: #fff; padding: .6rem 0; border-bottom: 1px solid #ddd; z-index: 1; }
  section { border-bottom: 1px solid #eee; padding: .6rem 0; }
  h2 { font-size: 1.05rem; margin: .3rem 0; }
  .cand { display: grid; grid-template-columns: auto 260px 1fr; gap: .6rem; align-items: center; margin: .35rem 0; }
  audio { width: 260px; }
  small { color: #666; } .vacio { color: #a33; }
  button { font-size: 1rem; padding: .45rem 1rem; }
</style></head><body>
<header>
  <h1 style="font-size:1.3rem;margin:0">Efectos de sonido para Vocalis</h1>
  <p style="margin:.3rem 0">Escucha y marca los que te gusten (puedes marcar varios por efecto: se usará uno al azar). Un efecto sin marcas se quita.
  <button id="guardar">Guardar aprobados</button> <span id="cuenta"></span></p>
</header>
${sections}
<script>
  const data = ${JSON.stringify(efectos.map((e) => ({ id: e.id, candidatos: e.candidatos.map((c) => ({ pagina: c.pagina, inicio_s: c.inicio_s })) })))};
  const boxes = [...document.querySelectorAll('input[type=checkbox]')];
  const count = () => { document.getElementById('cuenta').textContent = boxes.filter((b) => b.checked).length + ' marcados'; };
  boxes.forEach((b) => b.addEventListener('change', count)); count();
  // Los audios con inicio empiezan en su parte útil
  document.querySelectorAll('audio[data-start]').forEach((a) => a.addEventListener('play', () => {
    if (a.currentTime < 0.1) a.currentTime = parseFloat(a.dataset.start);
  }));
  document.getElementById('guardar').onclick = () => {
    const out = {};
    for (const b of boxes.filter((x) => x.checked)) (out[b.dataset.id] = out[b.dataset.id] || []).push(data.find((e) => e.id === b.dataset.id).candidatos[+b.dataset.i].pagina);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(out, null, 2)], { type: 'application/json' }));
    a.download = 'aprobados.json';
    a.click();
  };
</script>
</body></html>
`;
}

// aprobados.json: { id: [pagina, …] } → fuentes.json → efectos: { id: [{ titulo, autor, licencia, pagina, url, inicio_s }] }
function apply(file) {
  const approved = JSON.parse(fs.readFileSync(file, 'utf8'));
  const verified = JSON.parse(fs.readFileSync(VERIFIED, 'utf8'));
  const src = JSON.parse(fs.readFileSync(FUENTES, 'utf8'));
  src.efectos = {};
  for (const [id, pages] of Object.entries(approved)) {
    const pool = (verified.find((e) => e.id === id) || { candidatos: [] }).candidatos;
    src.efectos[id] = pages.map((p) => {
      const c = pool.find((x) => x.pagina === p);
      if (!c) throw new Error(`${id}: ${p} no está entre los verificados`);
      return { titulo: c.titulo, autor: c.autor, licencia: c.licencia, pagina: c.pagina, url: c.url, inicio_s: c.inicio_s };
    });
  }
  fs.writeFileSync(FUENTES, JSON.stringify(src, null, 2) + '\n');
  console.log(`${Object.keys(src.efectos).length} efectos en fuentes.json (${Object.values(src.efectos).flat().length} archivos)`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  if (args[0] === '--aplicar' && args[1]) apply(args[1]);
  else if (args[0]) await verify(args[0]);
  else console.log('Uso: node ambience/candidatos.mjs <candidatos.json> | --aplicar <aprobados.json>');
}
