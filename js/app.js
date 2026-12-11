import { analyzeImage, sampleImage } from './analyze.js';
import { interpret, guessSubject, SCORE_LABELS } from './advice.js';
import { makeCaptions, SUBJECTS, titleIdeas, STORY_STARTERS } from './captions.js';
import { readExif, formatExif } from './exif.js';
import { renderPreview } from './render.js';
import { askClaude, explainError } from './ai.js';
import { savePhoto, getPhoto, listPhotos, deletePhoto, settings } from './store.js';
import { publishPost, checkAccess, blogUrl, explainGhError, listPosts, updatePost, deletePost, listSeries, saveSeries, getSite, saveSite, editPosts, editSeries, uploadImage } from './github.js';
import { applyTheme, renderSwatches, FONTS, loadFont } from './themes.js';

export const APP_V = '2.10.0';
const BLOG_REPO = 'FBS-STUDIOS/from-both-sides-photography';
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

let cur = null;      // { id, img, measures, advice, exif, ai, subject, seed, fields }
let mode = 'orig';
const cache = {};    // canvases déjà calculés pour la photo courante

// ---------- Utilitaires ----------
function toast(msg) {
  const t = $('toast'); t.textContent = msg; t.hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => (t.hidden = true), 2200);
}
function busy(on, text = 'Analyse…') { $('busy').hidden = !on; $('busy-text').textContent = text; }
const loadImage = src => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
function toBlob(img, maxSide, q = 0.88) {
  const s = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement('canvas');
  c.width = Math.round(img.naturalWidth * s); c.height = Math.round(img.naturalHeight * s);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return new Promise(r => c.toBlob(r, 'image/jpeg', q));
}
async function copy(text) {
  try { await navigator.clipboard.writeText(text); toast('Caption copiée'); }
  catch { toast('Copie impossible : sélectionne le texte'); }
}

// ---------- Navigation ----------
// Changer d'onglet : obturateur et flash d'appareil photo
function camFlash(target) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  let f = document.getElementById('camflash');
  if (!f) { f = document.createElement('div'); f.id = 'camflash'; f.className = 'camflash'; f.setAttribute('aria-hidden', 'true'); document.body.appendChild(f); }
  f.classList.remove('go'); void f.offsetWidth; f.classList.add('go');
  if (navigator.vibrate) navigator.vibrate(12);
  if (target) { target.classList.remove('develop'); void target.offsetWidth; target.classList.add('develop'); setTimeout(() => target.classList.remove('develop'), 1400); }
}
document.querySelectorAll('.tabs button').forEach(b => b.onclick = () => { toggleMenu(false); camFlash(); setTimeout(() => { show(b.dataset.view); camFlash.dev = $('view-' + b.dataset.view); camFlash.dev.classList.remove('develop'); void camFlash.dev.offsetWidth; camFlash.dev.classList.add('develop'); setTimeout(() => camFlash.dev.classList.remove('develop'), 1400); }, 190); });
function toggleMenu(open) {
  $('menu').classList.toggle('open', open);
  $('menu-btn').setAttribute('aria-expanded', String(open));
}
$('menu-btn').onclick = e => { e.stopPropagation(); toggleMenu(!$('menu').classList.contains('open')); };
document.addEventListener('click', e => { if (!$('menu').contains(e.target)) toggleMenu(false); });
function show(v) {
  document.querySelectorAll('.tabs button').forEach(b => b.classList.toggle('on', b.dataset.view === v));
  document.querySelectorAll('.view').forEach(s => s.classList.toggle('active', s.id === 'view-' + v));
  if (v === 'journal') renderJournal();
  if (v === 'settings') loadStats();
  if (v === 'blog') { $('blog-open').href = blogUrl(settings.get('repo', BLOG_REPO)) || $('blog-open').href; if (!$('blog-manage').hidden) loadBlog(); }
  window.scrollTo(0, 0);
}

// ---------- Étapes de l'écran photo : 1 Analyse, 2 Retouche, 3 Caption, 4 Publier ----------
const goStep = id => { const el = $(id); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
document.querySelectorAll('[data-go]').forEach(b => b.onclick = () => goStep(b.dataset.go));
{
  const seen = new Map();
  const io = new IntersectionObserver(entries => {
    for (const e of entries) seen.set(e.target.id, e.isIntersecting ? e.intersectionRect.height : 0);
    let best = null, h = 0;
    for (const [id, v] of seen) if (v > h) { h = v; best = id; }
    if (best) document.querySelectorAll('#steps button').forEach(b => b.classList.toggle('on', b.dataset.go === best));
  }, { threshold: [0, 0.1, 0.3, 0.6] });
  document.querySelectorAll('.step').forEach(s => io.observe(s));
}

// ---------- Réseau ----------
function netState() {
  const on = navigator.onLine;
  $('net').textContent = on ? 'en ligne' : 'hors ligne';
  $('net').classList.toggle('on', on);
  $('an-off').hidden = on;
  updateAiButton();
  if (cur) updatePublish();
}
addEventListener('online', netState); addEventListener('offline', netState);

// ---------- Import ----------
$('file').onchange = async e => {
  const files = [...e.target.files];
  e.target.value = '';
  if (!files.length) return;
  busy(true, files.length > 1 ? `Analyse de ${files.length} photos…` : 'Analyse…');
  try {
    let first = null;
    for (const f of files) {
      const rec = await analyzeFile(f);
      if (!first) first = rec;
    }
    await openRecord(first);
    if (files.length > 1) toast(`${files.length} photos ajoutées au journal`);
  } catch (err) {
    console.error(err);
    toast('Impossible de lire cette photo');
  } finally { busy(false); }
};

async function analyzeFile(file) {
  const exif = await readExif(file);
  const url = URL.createObjectURL(file);
  const img = await loadImage(url);
  const blob = await toBlob(img, 2000);
  URL.revokeObjectURL(url);
  const small = await loadImage(URL.createObjectURL(blob));
  const measures = analyzeImage(small);
  delete measures.hist;
  const first = interpret(measures, exif);
  const subject = guessSubject(first.style, measures);
  const advice = interpret(measures, exif, subject);
  const thumb = sampleThumb(small);
  const rec = {
    id: Date.now() + '-' + Math.random().toString(36).slice(2, 7),
    date: Date.now(), name: file.name, blob, thumb, exif, measures, advice,
    subject, seed: 0,
    fields: { place: settings.get('place'), series: settings.get('series'), num: settings.get('num') },
    ai: null
  };
  await savePhoto(rec);
  return rec;
}
function sampleThumb(img) {
  const s = 360 / Math.max(img.naturalWidth, img.naturalHeight);
  const c = document.createElement('canvas');
  c.width = Math.round(img.naturalWidth * s); c.height = Math.round(img.naturalHeight * s);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.75);
}

// Mesures et avis d'une version retouchée (dans l'app, Snapseed ou une autre photo du journal)
function measureOf(src) { const m = analyzeImage(src); delete m.hist; return m; }
async function measureBlob(blob) {
  const url = URL.createObjectURL(blob);
  try { const img = await loadImage(url); return measureOf(img); } finally { URL.revokeObjectURL(url); }
}
// l'avis affiché : celui de la version retouchée s'il y en a une
function refreshAfterAdvice() { cur.afterAdvice = cur.after && cur.afterMeasures ? interpret(cur.afterMeasures, cur.exif, cur.subject) : null; }
const shown = () => cur.afterAdvice || cur.advice;
const shownMeasures = () => (cur.afterAdvice && cur.afterMeasures) || cur.measures;

// ---------- Affichage d'une photo ----------
async function openRecord(rec) {
  const img = await loadImage(URL.createObjectURL(rec.blob));
  cur = { ...rec, img };
  cur.advice = interpret(cur.measures, cur.exif, cur.subject); // recette toujours à jour
  if (cur.after && !cur.afterMeasures) { try { cur.afterMeasures = await measureBlob(cur.after); persist(); } catch { /* ancienne photo */ } }
  refreshAfterAdvice();
  for (const k in cache) delete cache[k];
  $('drop').hidden = true; $('home-intro').hidden = true; $('result').hidden = false;
  show('analyse');
  closeRetouch();
  setMode(cur.after ? 'edit' : 'orig');
  renderRetouch();
  renderAnalysis();
  renderCaptionFields();
  renderCaptions();
  renderAi();
  updatePublish();
  window.scrollTo(0, 0);
}

function setMode(m) {
  mode = m;
  document.querySelectorAll('.stage .seg button').forEach(b => b.classList.toggle('on', b.dataset.mode === m));
  const canvas = $('canvas');
  let src;
  if (m === 'orig') src = cache.orig ||= drawPlain(cur.img);
  else if (m === 'edit') {
    // la version retouchée enregistrée (dans l'app ou importée de Snapseed), sinon l'aperçu de la recette
    if (!cache.edit && cur.after) {
      const at = cur;
      loadImage(URL.createObjectURL(cur.after)).then(img => { if (cur === at && mode === 'edit') { cache.edit = drawPlain(img); setMode('edit'); } });
      return;
    }
    src = cache.edit ||= renderPreview(cur.img, cur.advice.preview, cur.measures.interest, cur.measures.skyTop || 0);
  }
  else src = cache.clip ||= drawClipping(cur.img);
  canvas.width = src.width; canvas.height = src.height;
  canvas.getContext('2d').drawImage(src, 0, 0);
}
function drawPlain(img) {
  const s = Math.min(1, 1200 / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement('canvas');
  c.width = Math.round(img.naturalWidth * s); c.height = Math.round(img.naturalHeight * s);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return c;
}
function drawClipping(img) {
  const id = sampleImage(img, 1200);
  const d = id.data;
  for (let p = 0; p < d.length; p += 4) {
    const l = 0.2126 * d[p] + 0.7152 * d[p + 1] + 0.0722 * d[p + 2];
    if (l >= 250) { d[p] = 255; d[p + 1] = 40; d[p + 2] = 60; }
    else if (l <= 6) { d[p] = 40; d[p + 1] = 110; d[p + 2] = 255; }
    else { const g = l * 0.55; d[p] = d[p + 1] = d[p + 2] = g; }
  }
  const c = document.createElement('canvas');
  c.width = id.width; c.height = id.height;
  c.getContext('2d').putImageData(id, 0, 0);
  return c;
}
document.querySelectorAll('.stage .seg button').forEach(b => b.onclick = () => {
  setMode(b.dataset.mode);
  if (b.dataset.mode === 'clip') toast('Rouge : blanc brûlé · Bleu : noir bouché');
});
$('btn-thirds').onclick = () => { const t = $('thirds'); t.hidden = !t.hidden; $('btn-thirds').classList.toggle('on', !t.hidden); };
$('btn-new').onclick = () => $('file').click();

// ---------- Retouches dans l'app ----------
const SLIDERS = [
  ['exposure', 'Luminosité', -60, 60, 1], ['contrast', 'Contraste', -50, 60, 1],
  ['highlights', 'Hautes lumières', -60, 40, 1], ['shadows', 'Ombres', -40, 60, 1],
  ['sat', 'Saturation', -60, 60, 1], ['warmth', 'Chaleur', -40, 40, 1],
  ['skyDarken', 'Assombrir le ciel', 0, 60, 1], ['vignette', 'Vignettage', 0, 60, 1],
  ['rotate', 'Redresser (°)', -10, 10, 0.1]
];
let draft = null, draftT = 0;
const toSlider = (k, v) => k === 'skyDarken' ? Math.round((v || 0) * 100) : (v || 0);
const fromSlider = (k, v) => k === 'skyDarken' ? v / 100 : v;
const fmt = (k, v) => k === 'rotate' ? (v > 0 ? '+' : '') + (+v).toFixed(1).replace('.', ',') + '°' : (v > 0 ? '+' : '') + Math.round(v);
function renderRetouch() {
  $('rt-state').textContent = cur.edits ? 'appliquées' : cur.after ? 'version Snapseed' : '';
  $('rt-apply').textContent = cur.edits ? 'Réappliquer la recette' : 'Appliquer la recette';
  $('rt-undo').hidden = !cur.after;
}
function fillSliders(pv) {
  draft = { ...pv };
  $('rt-sliders').innerHTML = SLIDERS.map(([k, label, min, max, step]) => `<label>${label}<b id="rv-${k}">${fmt(k, toSlider(k, draft[k]))}</b><input type="range" data-k="${k}" min="${min}" max="${max}" step="${step}" value="${toSlider(k, draft[k])}"></label>`).join('');
  $('rt-sliders').querySelectorAll('input').forEach(i => i.oninput = () => {
    const k = i.dataset.k; draft[k] = fromSlider(k, +i.value); $('rv-' + k).textContent = fmt(k, +i.value); livePreview();
  });
  $('rt-crop').checked = !!draft.crop45; $('rt-bw').checked = !!draft.bw;
  livePreview();
}
$('rt-crop').onchange = () => { draft.crop45 = $('rt-crop').checked; livePreview(); };
$('rt-bw').onchange = () => { draft.bw = $('rt-bw').checked; livePreview(); };
// Aperçu en direct, réduit pour rester fluide pendant qu'on bouge un curseur
function livePreview() {
  cancelAnimationFrame(draftT);
  draftT = requestAnimationFrame(() => {
    const c = renderPreview(cur.img, draft, cur.measures.interest, cur.measures.skyTop || 0, 900);
    mode = 'edit'; document.querySelectorAll('.stage .seg button').forEach(b => b.classList.toggle('on', b.dataset.mode === 'edit'));
    const canvas = $('canvas'); canvas.width = c.width; canvas.height = c.height; canvas.getContext('2d').drawImage(c, 0, 0);
    clearTimeout(liveT); liveT = setTimeout(() => liveAdvice(c), 220);
  });
}
// Avis en temps réel : la photo telle que tu la règles est réanalysée, et comparée à l'originale
let liveT = 0;
function liveAdvice(c) {
  if (!draft) return;
  const m = measureOf(c), a = interpret(m, cur.exif, cur.subject), o = cur.advice, rec = o.preview;
  const d = Math.round((a.global - o.global) * 10) / 10, f1 = x => String(x).replace('.', ',');
  const tips = [];
  const pc = x => Math.round(x * 1000) / 10 + ' %';
  if (m.clipHigh > Math.max(0.01, cur.measures.clipHigh * 1.5)) tips.push(`Les blancs brûlent (${pc(m.clipHigh)} de la photo) : baisse la luminosité ou les hautes lumières.`);
  if (m.clipLow > Math.max(0.03, cur.measures.clipLow * 1.5)) tips.push(`Les noirs se bouchent (${pc(m.clipLow)}) : remonte un peu les ombres.`);
  if (!draft.bw && m.meanSat > 0.5 && draft.sat > 15) tips.push('Couleurs très poussées : ça commence à faire artificiel.');
  if (!draft.bw && m.meanSat < 0.12 && draft.sat < -25) tips.push('Presque plus de couleur : passe en noir et blanc si c\'est voulu.');
  if (draft.vignette > 40) tips.push('Vignettage fort : il attire l\'œil, mais peut faire « filtre ».');
  const far = SLIDERS.filter(([k]) => k !== 'rotate' && Math.abs(toSlider(k, draft[k]) - toSlider(k, rec[k])) >= 25).map(([k, l]) => `${l.toLowerCase()} ${toSlider(k, draft[k]) > toSlider(k, rec[k]) ? 'au-dessus' : 'en dessous'} de la recette (${fmt(k, toSlider(k, rec[k]))})`);
  if (far.length) tips.push('Tu t\'éloignes de la recette : ' + far.join(', ') + '. Si ça te plaît, c\'est ton choix.');
  const li = arr => arr.slice(0, 3).map(x => `<li>${esc(x)}</li>`).join('');
  // résumé toujours visible sous la photo pendant qu'on fait défiler les réglages
  $('rt-mini').innerHTML = `<b>${f1(a.global)}/10</b> <span class="${d > 0 ? 'up' : d < 0 ? 'down' : ''}">${d > 0 ? '▲ +' + f1(d) : d < 0 ? '▼ ' + f1(d) : '='}</span> · ${esc(tips[0] || a.ameliorer[0] || 'Rien à redire techniquement.')}`;
  $('rt-live').innerHTML = `
    <div class="live-score"><b>${f1(a.global)}</b><small>/10</small><span class="${d > 0 ? 'up' : d < 0 ? 'down' : ''}">${d > 0 ? '▲ +' + f1(d) : d < 0 ? '▼ ' + f1(d) : '='} par rapport à l'originale (${f1(o.global)})</span></div>
    ${tips.length ? `<ul class="list note">${li(tips)}</ul>` : ''}
    ${a.forts.length ? `<h3>Ce qui marche</h3><ul class="list ok">${li(a.forts)}</ul>` : ''}
    ${a.ameliorer.length ? `<h3>À améliorer</h3><ul class="list ko">${li(a.ameliorer)}</ul>` : '<p class="fine">Plus de défaut technique majeur.</p>'}`;
}
function openRetouch() {
  $('rt-panel').hidden = false; $('rt-apply').hidden = $('rt-adjust').hidden = true;
  document.body.classList.add('editing'); toggleMenu(false);
  fillSliders(cur.edits || cur.advice.preview);
  window.scrollTo({ top: 0, behavior: 'smooth' });
}
function closeRetouch() {
  $('rt-panel').hidden = true; $('rt-apply').hidden = $('rt-adjust').hidden = false;
  document.body.classList.remove('editing'); draft = null; clearTimeout(liveT); $('rt-live').innerHTML = $('rt-mini').innerHTML = '';
}
async function saveRetouch(pv) {
  busy(true, 'Retouche en cours…');
  try {
    await new Promise(r => setTimeout(r, 30)); // laisse l'écran d'attente s'afficher
    const c = renderPreview(cur.img, pv, cur.measures.interest, cur.measures.skyTop || 0, 2000);
    cur.after = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.9));
    cur.edits = { ...pv };
    cur.afterMeasures = measureOf(c); refreshAfterAdvice();
    const t = document.createElement('canvas'), s = 360 / Math.max(c.width, c.height);
    t.width = Math.round(c.width * s); t.height = Math.round(c.height * s); t.getContext('2d').drawImage(c, 0, 0, t.width, t.height);
    cur.thumb = t.toDataURL('image/jpeg', 0.75);
    cache.edit = drawPlainCanvas(c);
    persist(); closeRetouch(); setMode('edit'); renderRetouch(); renderAnalysis(); renderCaptionFields(); renderCaptions();
    toast('Photo retouchée, gardée dans le journal');
  } finally { busy(false); }
}
function drawPlainCanvas(c) {
  const s = Math.min(1, 1200 / Math.max(c.width, c.height));
  const o = document.createElement('canvas'); o.width = Math.round(c.width * s); o.height = Math.round(c.height * s);
  o.getContext('2d').drawImage(c, 0, 0, o.width, o.height); return o;
}
$('rt-apply').onclick = () => saveRetouch(cur.advice.preview);
$('rt-adjust').onclick = openRetouch;
$('rt-reset').onclick = () => fillSliders(cur.advice.preview);
$('rt-zero').onclick = () => fillSliders({ rotate: 0, crop45: false, exposure: 0, contrast: 0, shadows: 0, highlights: 0, warmth: 0, sat: 0, vignette: 0, bw: false, skyDarken: 0 });
$('rt-save').onclick = () => saveRetouch(draft);
$('rt-close').onclick = () => { closeRetouch(); delete cache.edit; setMode(cur.after ? 'edit' : 'orig'); };
$('rt-undo').onclick = () => {
  if (!confirm('Revenir à la photo d\'origine ? La version retouchée sera retirée du journal.')) return;
  cur.after = null; cur.edits = null; cur.afterMeasures = null; cur.afterAdvice = null; cur.thumb = sampleThumb(cur.img); delete cache.edit;
  persist(); renderRetouch(); renderAnalysis(); renderCaptionFields(); renderCaptions(); setMode('orig');
  toast('Photo d\'origine rétablie');
};

function fillList(id, items, empty) {
  $(id).innerHTML = items.length ? items.map(x => `<li>${esc(x)}</li>`).join('') : `<li class="empty">${esc(empty)}</li>`;
}
function renderAnalysis() {
  const a = shown(), after = !!cur.afterAdvice;
  $('an-title').textContent = after ? 'Analyse de la version retouchée' : 'Analyse';
  const d = Math.round((a.global - cur.advice.global) * 10) / 10;
  $('an-delta').hidden = !after;
  if (after) $('an-delta').textContent = `Originale : ${String(cur.advice.global).replace('.', ',')}/10 (${d > 0 ? '+' : ''}${String(d).replace('.', ',')})`;
  $('recipe-h').textContent = after ? 'Ce qu\'il reste à faire' : 'Recette Snapseed';
  $('recipe-note').textContent = after ? 'Calculé sur la version retouchée : ce que tu peux encore ajuster, dans l\'app ou dans Snapseed.' : 'Tu peux l\'appliquer dans l\'app à l\'étape 2. Pour un rendu fin, refais-la dans Snapseed puis ajoute la version finale à l\'étape 4.';
  $('score').textContent = String(a.global).replace('.', ',');
  $('verdict').textContent = a.verdict;
  $('exif').textContent = [formatExif(cur.exif), `${cur.measures.width} × ${cur.measures.height}`, cur.advice.style.bw ? 'Noir et blanc' : ''].filter(Boolean).join(' · ');
  $('meters').innerHTML = Object.entries(a.scores).map(([k, v]) => {
    const cls = v >= 8 ? '' : v >= 6 ? 'mid' : 'low';
    return `<div><div class="meter-top"><span>${SCORE_LABELS[k]}</span><b>${String(Math.round(v * 2) / 2).replace('.', ',')}</b></div><div class="bar"><i class="${cls}" style="width:${v * 10}%"></i></div></div>`;
  }).join('');
  fillList('forts', a.forts, a.emptyForts || 'Rien de marquant.');
  fillList('ameliorer', a.ameliorer, a.emptyAmeliorer || 'Pas de défaut technique majeur.');
  $('notes-wrap').hidden = !a.notes.length;
  fillList('notes', a.notes, '');
  $('recipe').innerHTML = a.recipe.length
    ? a.recipe.map(s => `<li><span class="tool">${esc(s.outil)}</span><span class="set">${esc(s.reglage)}</span><span class="why">${esc(s.pourquoi)}</span></li>`).join('')
    : `<li><span class="tool">${after ? 'Rien à ajouter' : 'Rien d\'indispensable'}</span><span class="why">La photo tient telle quelle.</span></li>`;
  fillList('prise', a.prise, '');
}

// ---------- Captions ----------
function renderCaptionFields() {
  $('f-place').value = cur.fields.place || '';
  $('f-series').value = cur.fields.series || '';
  $('f-num').value = cur.fields.num || '';
  $('f-context').value = cur.fields.context || '';
  $('f-title').value = cur.fields.title || '';
  $('f-text').value = cur.fields.text || '';
  $('f-insta').value = cur.fields.insta || '';
  $('pub-thumb').src = cur.thumb;
  $('after-state').textContent = cur.edits ? 'Photo publiée : ta version retouchée dans l\'app. Tu peux la remplacer par ta version Snapseed.'
    : cur.after ? 'Photo publiée : la version finale que tu as choisie.' : 'Photo publiée : celle-ci, telle quelle. Ajoute ta version retouchée si tu en as une.';
  $('subjects').innerHTML = SUBJECTS.map(([k, l]) => `<button class="chip${k === cur.subject ? ' on' : ''}" data-k="${k}">${l}</button>`).join('');
  const on = $('subjects').querySelector('.on'); if (on) $('subjects').scrollLeft = on.offsetLeft - 20;
  $('subjects').querySelectorAll('button').forEach(b => b.onclick = () => {
    cur.subject = b.dataset.k;
    cur.advice = interpret(cur.measures, cur.exif, cur.subject); // la recette dépend du sujet
    refreshAfterAdvice();
    delete cache.edit; renderAnalysis(); if (mode === 'edit') setMode('edit');
    renderCaptionFields(); renderCaptions(); persist();
    toast('Captions et recette adaptées au sujet');
  });
  renderStoryHelp();
}
// Idées de titre et débuts d'histoire pour le blog
function renderStoryHelp() {
  const ideas = titleIdeas({ style: shown().style, measures: shownMeasures(), subject: cur.subject, place: cur.fields.place, seed: cur.seed });
  $('title-ideas').innerHTML = ideas.map(t => `<button class="chip">${esc(t)}</button>`).join('');
  $('title-ideas').querySelectorAll('button').forEach(b => b.onclick = () => { $('f-title').value = cur.fields.title = b.textContent; persist(); });
  $('story-starters').innerHTML = STORY_STARTERS.map(([l, t], i) => `<button class="chip" data-i="${i}">${esc(l)}</button>`).join('');
  $('story-starters').querySelectorAll('button').forEach(b => b.onclick = () => {
    const t = $('f-text'), start = STORY_STARTERS[+b.dataset.i][1];
    t.value = (t.value.trim() ? t.value.trim() + '\n\n' : '') + start; cur.fields.text = t.value; persist();
    t.focus(); t.setSelectionRange(t.value.length, t.value.length);
  });
}
function renderCaptions() {
  const caps = makeCaptions({ style: shown().style, measures: shownMeasures(), subject: cur.subject, place: cur.fields.place, series: cur.fields.series, number: cur.fields.num, seed: cur.seed });
  $('captions').innerHTML = caps.map((c, i) => `<div class="cap">${esc(c)}<button class="chip use" data-use="${i}">Choisir</button><button class="chip" data-i="${i}">Copier</button></div>`).join('');
  $('captions').querySelectorAll('[data-use]').forEach(b => b.onclick = () => useCaption(caps[+b.dataset.use]));
  if (!cur.fields.insta) $('f-insta').value = caps[0];
  $('captions').querySelectorAll('[data-i]').forEach(b => b.onclick = () => copy(caps[+b.dataset.i]));
}
const FREE = ['context', 'title', 'text', 'insta'];
for (const [id, key] of [['f-place', 'place'], ['f-series', 'series'], ['f-num', 'num'], ['f-context', 'context'], ['f-title', 'title'], ['f-text', 'text'], ['f-insta', 'insta']]) {
  $(id).oninput = () => { cur.fields[key] = FREE.includes(key) ? $(id).value : $(id).value.trim(); if (!FREE.includes(key)) renderCaptions(); persist(); };
}
// Les captions servent à Instagram : on les copie
function useCaption(text) {
  cur.fields.insta = text; $('f-insta').value = text; persist();
  $('f-insta').scrollIntoView({ behavior: 'smooth', block: 'center' });
  toast('Caption choisie pour Instagram');
}
$('f-after').onchange = async () => {
  const f = $('f-after').files[0]; if (!f) return;
  try {
    const url = URL.createObjectURL(f); const img = await loadImage(url); URL.revokeObjectURL(url);
    cur.after = await toBlob(img, 2000); // ré-encodée : sans EXIF ni GPS
    cur.edits = null; cur.thumb = sampleThumb(img); delete cache.edit;
    cur.afterMeasures = measureOf(img); refreshAfterAdvice();
    persist(); renderCaptionFields(); renderRetouch(); renderAnalysis(); renderCaptions(); setMode('edit'); toast('Version finale ajoutée : l\'avis porte maintenant sur elle');
  } catch (e) { toast('Impossible de lire cette image'); }
  $('f-after').value = '';
};
$('btn-more').onclick = () => { cur.seed++; renderCaptions(); renderStoryHelp(); persist(); };

// Choisir la version à publier parmi les photos du journal
$('pick-journal').onclick = async () => {
  const all = (await listPhotos()).filter(p => p.id !== cur.id);
  $('picker-grid').innerHTML = all.length ? all.map(p => `<button class="tile" data-id="${p.id}" style="background-image:url(${p.thumb})"></button>`).join('') : '<p class="fine">Aucune autre photo dans le journal.</p>';
  $('picker').hidden = false;
  $('picker-grid').querySelectorAll('.tile').forEach(t => t.onclick = async () => {
    const r = await getPhoto(t.dataset.id);
    cur.after = r.after || r.blob; cur.edits = null; cur.thumb = r.thumb;
    cur.afterMeasures = r.after ? (r.afterMeasures || await measureBlob(r.after)) : r.measures;
    refreshAfterAdvice(); delete cache.edit;
    $('picker').hidden = true;
    persist(); renderCaptionFields(); renderRetouch(); renderAnalysis(); renderCaptions(); setMode('edit');
    toast('Photo choisie : c\'est elle qui sera publiée');
  });
};
$('picker-close').onclick = () => { $('picker').hidden = true; };
$('picker').onclick = e => { if (e.target === $('picker')) $('picker').hidden = true; };

let persistT;
function persist() {
  clearTimeout(persistT);
  persistT = setTimeout(() => { const { img, afterAdvice, ...rec } = cur; savePhoto(rec); }, 400);
}

// ---------- Avis IA ----------
function updateAiButton() {
  const b = $('btn-ai'); if (!b) return;
  const key = settings.get('apikey');
  b.disabled = !navigator.onLine || !key;
  $('ai-status').textContent = !key ? 'Ajoute ta clé API dans les réglages (appui long sur le logo) pour activer l\'avis de Claude.'
    : !navigator.onLine ? 'Pas de réseau : l\'analyse hors ligne ci-dessus reste disponible.'
    : 'Environ 5 à 10 centimes par avis.';
}
$('btn-ai').onclick = async () => {
  busy(true, 'Claude regarde ta photo…');
  try {
    const res = await askClaude({
      apiKey: settings.get('apikey'), img: cur.img, measures: cur.measures, local: cur.advice,
      exifText: formatExif(cur.exif),
      context: { lieu: cur.fields.place, serie: cur.fields.series, numero: cur.fields.num, sujet: cur.subject, intention: cur.fields.context }
    });
    cur.ai = { ...res, date: Date.now() };
    persist();
    renderAi();
    $('ai-result').scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (e) {
    console.error(e);
    $('ai-status').textContent = explainError(e);
  } finally { busy(false); }
};
function renderAi() {
  updateAiButton();
  const r = cur.ai;
  if (!r) { $('ai-result').innerHTML = ''; $('btn-ai').textContent = 'Demander l\'avis de Claude'; return; }
  $('btn-ai').textContent = 'Redemander un avis';
  const li = arr => (arr || []).map(x => `<li>${esc(x)}</li>`).join('');
  $('ai-result').innerHTML = `
    <div class="ai-block">
      <div class="hero" style="padding:0"><div class="score">${String(r.note).replace('.', ',')}<small>/10</small></div><p class="verdict">${esc(r.verdict)}</p></div>
      <h2>Ce qui marche</h2><ul class="list ok">${li(r.points_forts)}</ul>
      <h2>À améliorer</h2><ul class="list ko">${li(r.a_ameliorer)}</ul>
      <h2>Recette Snapseed de Claude</h2>
      <ol class="recipe">${(r.recette || []).map(s => `<li><span class="tool">${esc(s.outil)}</span><span class="set">${esc(s.reglage)}</span><span class="why">${esc(s.pourquoi)}</span></li>`).join('')}</ol>
      <h2>Prochaine prise de vue</h2><ul class="list tip"><li>${esc(r.prochaine_prise)}</li></ul>
      <h2>Captions de Claude</h2>
      ${(r.captions || []).map((c, i) => `<div class="cap">${esc(c)}<button class="chip use" data-aiuse="${i}">Choisir</button><button class="chip" data-ai="${i}">Copier</button></div>`).join('')}
    </div>`;
  $('ai-result').querySelectorAll('[data-ai]').forEach(b => b.onclick = () => copy(r.captions[+b.dataset.ai]));
  $('ai-result').querySelectorAll('[data-aiuse]').forEach(b => b.onclick = () => useCaption(r.captions[+b.dataset.aiuse]));
}

// ---------- Publication : blog, Instagram, ou les deux ----------
function updatePublish() {
  const token = settings.get('ghtoken'), repo = settings.get('repo', BLOG_REPO);
  const blogOk = navigator.onLine && token && repo;
  $('btn-blog').disabled = $('btn-both').disabled = !blogOk;
  $('btn-blog').textContent = cur && cur.published ? 'Mettre à jour le blog' : 'Blog seulement';
  const lines = [];
  if (cur && cur.published) lines.push(`Sur le blog depuis le ${new Date(cur.published.date).toLocaleDateString('fr-FR')} · <a href="${esc(cur.published.url)}" target="_blank" rel="noopener">voir</a>`);
  if (cur && cur.instagram) lines.push(`Envoyée vers Instagram le ${new Date(cur.instagram.date).toLocaleDateString('fr-FR')}`);
  if (!lines.length) lines.push(!token || !repo ? 'Pour le blog : ajoute ton jeton GitHub dans les réglages (appui long sur le logo). Instagram marche sans.'
    : !navigator.onLine ? 'Pas de réseau : le blog attendra que tu sois connecté.'
    : 'La photo et le texte seront visibles par tout le monde.');
  $('pub-status').innerHTML = lines.join('<br>');
}
const finalBlob = () => cur.after || cur.blob;
// La phrase de la caption Instagram, sans hashtags ni ligne de série
function captionLine() {
  const series = (cur.fields.series || '').trim();
  return ($('f-insta').value || '').split('\n').map(l => l.replace(/(^|\s)#[\w\u00c0-\u017f]+/g, '').trim())
    .filter(l => l && !(series && l.startsWith(series))).join(' ').trim();
}
function takenHour() {
  const m = /^(\d{4}):(\d\d):(\d\d) (\d\d)/.exec((cur.exif && cur.exif.dateTaken) || '');
  return m ? `${m[1]}-${m[2]}-${m[3]}T${m[4]}:00` : '';
}

async function publishBlog() {
  const post = {
    id: cur.published ? cur.published.id : new Date().toISOString().slice(0, 10) + '-' + cur.id.split('-').pop(),
    date: cur.published ? cur.published.postDate : new Date().toISOString(),
    series: cur.fields.series || '', number: cur.fields.num || '', place: cur.fields.place || '',
    title: (cur.fields.title || '').trim(), text: (cur.fields.text || '').trim() || captionLine(),
    taken: takenHour(),
    camera: $('f-cam').checked ? formatExif(cur.exif) : '',
    width: cur.measures.width, height: cur.measures.height
  };
  const url = await publishPost({ token: settings.get('ghtoken'), repo: settings.get('repo', BLOG_REPO), blob: finalBlob(), post });
  const first = !cur.published;
  cur.published = { id: post.id, postDate: post.date, url, date: Date.now() };
  persist();
  // numéro suivant pour la série par défaut
  if (first && cur.fields.num && cur.fields.series === settings.get('series') && cur.fields.num === settings.get('num')) {
    settings.set('num', String(+cur.fields.num + 1)); renderSettings();
  }
}

// Instagram n'accepte pas de publication directe depuis une app web :
// on copie la caption puis on ouvre le menu Partager de l'iPhone avec la photo.
// Doit être appelé directement dans le geste (appui), sans attente avant.
async function shareInstagram() {
  const text = $('f-insta').value.trim();
  const clip = text && navigator.clipboard ? navigator.clipboard.writeText(text).catch(() => null) : Promise.resolve();
  const file = new File([finalBlob()], (cur.fields.series || 'fbs').replace(/[^\w-]+/g, '-') + '-' + (cur.fields.num || '1') + '.jpg', { type: 'image/jpeg' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    await clip;
    try { await navigator.share({ files: [file] }); }
    catch (e) { if (e.name === 'AbortError') return false; throw e; }
  } else {
    // Ordinateur : on télécharge la photo, à envoyer ensuite sur le téléphone
    const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    await clip;
    toast('Photo téléchargée et caption copiée : Instagram se publie depuis le téléphone');
  }
  cur.instagram = { date: Date.now() }; persist();
  return true;
}

$('btn-blog').onclick = async () => {
  busy(true, 'Publication sur le blog…');
  try { await publishBlog(); toast('Sur le blog ! En ligne dans une minute environ'); }
  catch (e) { console.error(e); $('pub-status').textContent = explainGhError(e); }
  finally { busy(false); updatePublish(); }
};
$('btn-insta').onclick = async () => {
  try { if (await shareInstagram()) toast('Caption copiée : colle-la dans Instagram'); }
  catch (e) { console.error(e); toast('Partage impossible : ' + (e.message || e)); }
  updatePublish();
};
$('btn-both').onclick = async () => {
  // Instagram d'abord : le menu Partager doit s'ouvrir tout de suite après l'appui
  let shared = false;
  try { shared = await shareInstagram(); }
  catch (e) { console.error(e); toast('Partage Instagram impossible, publication sur le blog seulement'); }
  busy(true, 'Publication sur le blog…');
  try { await publishBlog(); toast(shared ? 'Sur le blog, et caption prête pour Instagram' : 'Sur le blog ! (Instagram annulé)'); }
  catch (e) { console.error(e); $('pub-status').textContent = explainGhError(e); }
  finally { busy(false); updatePublish(); }
};

// ---------- Journal ----------
async function renderJournal() {
  const all = await listPhotos();
  $('grid').innerHTML = all.length
    ? all.map(p => `<button class="tile" data-id="${p.id}" style="background-image:url(${p.thumb})"><b>${String(p.advice.global).replace('.', ',')}</b>${p.ai ? '<span class="ai-dot" title="Avis de Claude"></span>' : ''}${p.published || p.instagram ? `<span class="pub">${[p.published ? 'blog' : '', p.instagram ? 'insta' : ''].filter(Boolean).join(' · ')}</span>` : ''}</button>`).join('')
    : '<p class="fine">Aucune photo pour l\'instant.</p>';
  $('grid').querySelectorAll('.tile').forEach(t => {
    let timer;
    t.onclick = async () => { busy(true, 'Ouverture…'); try { await openRecord(await getPhoto(t.dataset.id)); } finally { busy(false); } };
    t.oncontextmenu = async e => {
      e.preventDefault();
      if (confirm('Retirer cette photo du journal ?')) { await deletePhoto(t.dataset.id); renderJournal(); }
    };
    t.ontouchstart = () => { timer = setTimeout(() => t.oncontextmenu(new Event('x')), 650); };
    t.ontouchend = t.ontouchmove = () => clearTimeout(timer);
  });
}

// ---------- Mon blog : modifier / supprimer les articles en ligne ----------
let blogPosts = [], blogSeries = [], site = {}, editing = null, newBlob = null;
const ghAuth = () => ({ token: settings.get('ghtoken'), repo: settings.get('repo', BLOG_REPO) });
const imgUrl = p => blogUrl(ghAuth().repo) + p.image + (p.v ? '?v=' + p.v : '');
$('blog-manage-btn').onclick = () => {
  const open = $('blog-manage').hidden;
  $('blog-manage').hidden = !open;
  $('blog-manage-btn').textContent = open ? 'Fermer la modification' : 'Modifier ou réorganiser le blog';
  if (open) loadBlog();
};
async function loadBlog() {
  const { token } = ghAuth();
  $('blog-edit').hidden = true; editing = null; srDrafts = [];
  if (!token) { $('blog-state').textContent = 'Ajoute ton jeton GitHub dans les réglages (appui long sur le logo) pour gérer ton blog.'; $('blog-list').innerHTML = ''; return; }
  if (!navigator.onLine) { $('blog-state').textContent = 'Pas de réseau : reviens ici une fois connecté.'; return; }
  $('blog-state').textContent = 'Chargement…';
  try { [blogPosts, blogSeries, site] = await Promise.all([listPosts(ghAuth()), listSeries(ghAuth()), getSite(ghAuth())]); renderSiteEdit(); renderBlogList(); }
  catch (e) { console.error(e); $('blog-state').textContent = explainGhError(e); }
}
// ---------- Organisation du blog : ordre et affichage des parties, ordre des séries et des photos ----------
const SECTIONS = { journal: 'Récits (Stories)', series: 'Séries (accueil)', words: 'Textes (Words)', photos: 'Toutes les photos', whoami: 'Who am I' };
let layout = null;
function renderLayout() {
  const lo = site.layout || {};
  const known = (lo.sections || []).filter(x => SECTIONS[x.id]);
  const sections = [...known, ...Object.keys(SECTIONS).filter(id => id !== 'journal' && !known.some(x => x.id === id)).map(id => ({ id, show: true }))];
  if (!known.some(x => x.id === 'journal')) sections.unshift({ id: 'journal', show: true }); // comme sur le blog : en tête par défaut
  const names = [...new Set(blogPosts.filter(p => p.series).map(p => p.series))];
  const last = n => blogPosts.filter(p => p.series === n).reduce((m, p) => (p.date > m ? p.date : m), '');
  const order = lo.seriesOrder || [];
  names.sort((a, b) => {
    const ia = order.indexOf(a), ib = order.indexOf(b);
    if (ia >= 0 || ib >= 0) return (ia < 0 ? 1e9 : ia) - (ib < 0 ? 1e9 : ib);
    return last(b).localeCompare(last(a));
  });
  // ordre à la main : celui enregistré, les nouvelles photos en tête
  const saved = Array.isArray(lo.photoIds) ? lo.photoIds : [];
  const recent = blogPosts.slice().sort((a, b) => (b.date || '').localeCompare(a.date || '')).map(p => p.id);
  const photoIds = [...recent.filter(id => !saved.includes(id)), ...saved.filter(id => recent.includes(id))];
  layout = { sections, series: names, photoOrder: lo.photoOrder || 'recent', photoIds };
  drawLayout();
}
function drawLayout() {
  const row = (label, i, n, extra = '') => `<div class="order-row${extra.includes('data-off') ? ' off' : ''}" data-i="${i}">${extra.replace('data-off', '')}<span>${esc(label)}</span><button data-d="-1" ${i === 0 ? 'disabled' : ''} aria-label="Monter">↑</button><button data-d="1" ${i === n - 1 ? 'disabled' : ''} aria-label="Descendre">↓</button></div>`;
  const S = layout.sections;
  $('lo-sections').innerHTML = S.map((x, i) => row(SECTIONS[x.id], i, S.length, `<input type="checkbox" ${x.show ? 'checked' : ''} aria-label="Afficher">${x.show ? '' : 'data-off'}`)).join('');
  $('lo-series').innerHTML = layout.series.map((n, i) => row(n, i, layout.series.length)).join('');
  $('lo-series').hidden = $('lo-series-h').hidden = layout.series.length < 2;
  $('lo-photos').value = layout.photoOrder;
  $('lo-custom').hidden = layout.photoOrder !== 'custom';
  if (layout.photoOrder === 'custom') {
    const P = layout.photoIds, n = P.length;
    $('lo-custom').innerHTML = P.map((id, i) => { const p = blogPosts.find(x => x.id === id); return `<div class="order-row" data-i="${i}"><img src="${esc(imgUrl(p))}" alt=""><span>${i + 1}. ${esc(postLabel(p))}</span><button data-d="top" ${i === 0 ? 'disabled' : ''} aria-label="Tout en haut">⤒</button><button data-d="-1" ${i === 0 ? 'disabled' : ''} aria-label="Monter">↑</button><button data-d="1" ${i === n - 1 ? 'disabled' : ''} aria-label="Descendre">↓</button></div>`; }).join('');
    $('lo-custom').querySelectorAll('.order-row').forEach(r => r.querySelectorAll('button').forEach(b => b.onclick = () => {
      const i = +r.dataset.i;
      if (b.dataset.d === 'top') P.unshift(...P.splice(i, 1)); else { const j = i + +b.dataset.d; [P[i], P[j]] = [P[j], P[i]]; }
      drawLayout(); renderBlogList(); $('bl-save').hidden = false;
    }));
  }
  const move = (arr, i, d) => { const j = i + d; [arr[i], arr[j]] = [arr[j], arr[i]]; drawLayout(); };
  $('lo-sections').querySelectorAll('.order-row').forEach(r => {
    const i = +r.dataset.i;
    r.querySelectorAll('button').forEach(b => b.onclick = () => move(S, i, +b.dataset.d));
    r.querySelector('input').onchange = e => { S[i].show = e.target.checked; drawLayout(); };
  });
  $('lo-series').querySelectorAll('.order-row').forEach(r => r.querySelectorAll('button').forEach(b => b.onclick = () => move(layout.series, +r.dataset.i, +b.dataset.d)));
}
$('lo-photos').onchange = () => { layout.photoOrder = $('lo-photos').value; drawLayout(); renderBlogList(); };
$('bl-save').onclick = () => $('lo-save').click();
$('lo-save').onclick = async () => {
  const value = { sections: layout.sections, seriesOrder: layout.series, photoOrder: layout.photoOrder, photoIds: layout.photoIds };
  busy(true, 'Enregistrement…');
  try {
    site = await saveSite({ ...ghAuth(), mutate: s => ({ ...s, layout: value }), message: 'Organisation du blog modifiée' });
    $('bl-save').hidden = true;
    toast('Organisation enregistrée : en ligne dans une minute environ');
  } catch (e) { console.error(e); toast(explainGhError(e)); }
  finally { busy(false); }
};

// ---------- Page d'accueil du blog et textes libres ----------
const DEFAULT_TAGLINE = 'Every frame has two sides:\nthe one you see, and the one I felt.';
let siteTheme = 'logo', siteFonts = {}, textEditing = null;
// Aperçu des polices choisies pour le blog
function fontDemo() {
  for (const [role, cls] of [['title', 'fd-title'], ['sub', 'fd-sub'], ['body', 'fd-body']]) {
    loadFont(siteFonts[role]);
    document.querySelector('.' + cls).style.fontFamily = FONTS[siteFonts[role]][1];
  }
}
function renderSiteEdit() {
  $('site-box').hidden = false;
  $('si-tagline').value = site.tagline != null ? site.tagline : DEFAULT_TAGLINE;
  $('si-about').value = site.about || '';
  siteTheme = site.theme || 'logo';
  siteFonts = { title: 'georgia', sub: 'georgia', body: 'georgia', ...(site.fonts || {}) };
  for (const role of ['title', 'sub', 'body']) {
    const sel = $('si-f-' + role);
    sel.innerHTML = Object.entries(FONTS).map(([k, [label]]) => `<option value="${k}"${k === siteFonts[role] ? ' selected' : ''}>${label}</option>`).join('');
    sel.onchange = () => { siteFonts[role] = sel.value; fontDemo(); };
  }
  fontDemo();
  // couleurs liées : l'app suit celles du blog (case cochée par défaut)
  $('si-theme-app').checked = settings.get('themeLink', '1') === '1';
  $('si-theme-app').onchange = () => {
    settings.set('themeLink', $('si-theme-app').checked ? '1' : '0');
    if ($('si-theme-app').checked) { settings.set('theme', siteTheme); applyTheme(siteTheme); renderSettings(); }
  };
  if ($('si-theme-app').checked && site.theme && settings.get('theme', 'logo') !== site.theme) { settings.set('theme', site.theme); applyTheme(site.theme); renderSettings(); }
  renderSwatches($('si-theme'), siteTheme, k => {
    siteTheme = k;
    if ($('si-theme-app').checked) { settings.set('theme', k); applyTheme(k); } // l'app change tout de suite
  });
  renderLayout();
  renderTexts();
  renderHero();
  waDrafts = JSON.parse(JSON.stringify((site.whoami && site.whoami.sections) || []));
  renderWhoami();
}
// ---------- Who am I : parties libres (titre, texte, photo du blog) ----------
let waDrafts = [];
function renderWhoami() {
  $('wa-edit').innerHTML = waDrafts.length ? waDrafts.map((x, i) => {
    const p = x.image && blogPosts.find(q => q.id === x.image);
    return `<div class="serie-card" data-i="${i}">
      <div class="order-row"><span><b>Partie ${i + 1}</b></span><button data-a="-1" ${i === 0 ? 'disabled' : ''} aria-label="Monter">↑</button><button data-a="1" ${i === waDrafts.length - 1 ? 'disabled' : ''} aria-label="Descendre">↓</button><button data-a="del" aria-label="Supprimer la partie">✕</button></div>
      <label class="ctx">Titre<input class="wa-title" value="${esc(x.title || '')}" placeholder="${i ? 'Ex. : Why both sides' : 'Ex. : Hi, I\'m K'}"></label>
      <label class="ctx">Texte (sépare les paragraphes par une ligne vide)<textarea class="wa-text" rows="5">${esc(x.text || '')}</textarea></label>
      <div class="chips">${p ? `<img class="wa-thumb" src="${esc(imgUrl(p))}" alt="">` : ''}<button class="chip wa-pic">${p ? 'Changer la photo' : '+ Photo du blog'}</button>${p ? '<button class="chip wa-nopic">Sans photo</button>' : ''}</div>
    </div>`;
  }).join('') : '<p class="fine">Aucune partie pour l\'instant.</p>';
  $('wa-edit').querySelectorAll('.serie-card').forEach(c => {
    const i = +c.dataset.i, x = waDrafts[i];
    c.querySelector('.wa-title').oninput = e => { x.title = e.target.value; };
    c.querySelector('.wa-text').oninput = e => { x.text = e.target.value; };
    c.querySelectorAll('.order-row button').forEach(b => b.onclick = () => {
      if (b.dataset.a === 'del') { if ((x.title || x.text) && !confirm('Supprimer cette partie ?')) return; waDrafts.splice(i, 1); }
      else { const j = i + +b.dataset.a; [waDrafts[i], waDrafts[j]] = [waDrafts[j], waDrafts[i]]; }
      renderWhoami();
    });
    c.querySelector('.wa-pic').onclick = async () => {
      const [id] = await pickPosts({ title: 'Photo de cette partie', posts: blogPosts.slice().sort((a, b) => (b.date || '').localeCompare(a.date || '')) });
      if (id) { x.image = id; renderWhoami(); }
    };
    const np = c.querySelector('.wa-nopic'); if (np) np.onclick = () => { x.image = ''; renderWhoami(); };
  });
}
$('wa-new').onclick = () => { waDrafts.push({ title: '', text: '', image: '' }); renderWhoami(); const t = $('wa-edit').querySelectorAll('.wa-title'); t[t.length - 1].focus(); };
$('wa-save').onclick = async () => {
  const sections = waDrafts.map(x => ({ title: (x.title || '').trim(), text: (x.text || '').trim(), image: x.image || '' })).filter(x => x.title || x.text || x.image);
  busy(true, 'Enregistrement…');
  try {
    site = await saveSite({ ...ghAuth(), message: 'Who am I modifié', mutate: s => ({ ...s, whoami: { sections } }) });
    waDrafts = JSON.parse(JSON.stringify(sections)); renderWhoami();
    toast(sections.length ? '« Who am I » en ligne dans une minute environ' : '« Who am I » retiré du blog');
  } catch (e) { console.error(e); toast(explainGhError(e)); }
  finally { busy(false); }
};
// Photo d'en-tête : toujours enregistrée sous photos/hero.jpg (une seule, remplacée à chaque changement)
function renderHero() {
  const h = site.hero;
  $('hero-img').hidden = $('hero-del').hidden = !h;
  if (h) $('hero-img').src = blogUrl(ghAuth().repo) + h.image + '?v=' + (h.v || 0);
  $('hero-state').textContent = h ? 'En haut de la page d\'accueil du blog.' : 'Aucune : le blog commence directement par l\'accroche.';
}
async function setHero(blob) {
  busy(true, 'Envoi de la photo d\'en-tête…');
  try {
    await uploadImage({ ...ghAuth(), path: 'photos/hero.jpg', blob, message: 'Photo d\'en-tête' });
    site = await saveSite({ ...ghAuth(), message: 'Photo d\'en-tête', mutate: s => ({ ...s, hero: { image: 'photos/hero.jpg', v: Date.now() } }) });
    renderHero(); toast('Photo d\'en-tête en ligne dans une minute environ');
  } catch (e) { console.error(e); toast(explainGhError(e)); }
  finally { busy(false); }
}
$('hero-pick').onclick = async () => {
  const [id] = await pickPosts({ title: 'Photo d\'en-tête', posts: blogPosts.slice().sort((a, b) => (b.date || '').localeCompare(a.date || '')) });
  const p = id && blogPosts.find(x => x.id === id); if (!p) return;
  try { await setHero(await (await fetch(imgUrl(p))).blob()); } catch (e) { toast('Impossible de récupérer cette photo'); }
};
$('hero-file').onchange = async () => {
  const f = $('hero-file').files[0]; $('hero-file').value = ''; if (!f) return;
  const url = URL.createObjectURL(f);
  try { const img = await loadImage(url); await setHero(await toBlob(img, 2400)); } // ré-encodée : sans EXIF ni GPS
  catch { toast('Impossible de lire cette image'); } finally { URL.revokeObjectURL(url); }
};
$('hero-del').onclick = async () => {
  if (!confirm('Retirer la photo d\'en-tête du blog ?')) return;
  busy(true, 'Enregistrement…');
  try { site = await saveSite({ ...ghAuth(), message: 'Photo d\'en-tête retirée', mutate: s => { const { hero, ...rest } = s; return rest; } }); renderHero(); toast('Photo d\'en-tête retirée'); }
  catch (e) { console.error(e); toast(explainGhError(e)); } finally { busy(false); }
};
$('si-save').onclick = async () => {
  const tagline = $('si-tagline').value.trim(), about = $('si-about').value.trim();
  busy(true, 'Enregistrement…');
  try {
    site = await saveSite({ ...ghAuth(), mutate: s => ({ ...s, tagline, about, theme: siteTheme, fonts: { ...siteFonts } }), message: 'Page d\'accueil modifiée' });
    toast('Enregistré : en ligne dans une minute environ');
  } catch (e) { console.error(e); toast(explainGhError(e)); }
  finally { busy(false); }
};
function renderTexts() {
  const texts = (site.texts || []).slice().sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  $('tx-list').innerHTML = texts.length
    ? texts.map(t => `<button class="bitem txt${textEditing && textEditing.id === t.id ? ' on' : ''}" data-id="${esc(t.id)}"><span><b>${esc(t.title || 'Sans titre')}</b><small>${new Date(t.date).toLocaleDateString('fr-FR')} · ${String(t.body || '').split(/\s+/).filter(Boolean).length} mots</small></span></button>`).join('')
    : '<p class="fine">Aucun texte pour l\'instant.</p>';
  $('tx-list').querySelectorAll('.bitem').forEach(b => b.onclick = () => editText(b.dataset.id));
}
function editText(id) {
  textEditing = id ? (site.texts || []).find(t => t.id === id) : { id: null };
  $('tx-title').value = textEditing.title || ''; $('tx-body').value = textEditing.body || '';
  $('tx-del').hidden = !id; $('tx-save').textContent = id ? 'Mettre à jour le texte' : 'Publier le texte';
  $('tx-edit').hidden = false; renderTexts();
  $('tx-title').focus();
}
function closeText() { textEditing = null; $('tx-edit').hidden = true; renderTexts(); }
$('tx-new').onclick = () => editText(null);
$('tx-cancel').onclick = closeText;
$('tx-save').onclick = async () => {
  const title = $('tx-title').value.trim(), body = $('tx-body').value.trim();
  if (!body) { toast('Le texte est vide'); return; }
  const id = textEditing.id || new Date().toISOString().slice(0, 10) + '-' + Math.random().toString(36).slice(2, 7);
  busy(true, 'Publication du texte…');
  try {
    site = await saveSite({ ...ghAuth(), message: `Texte : ${title || id}`, mutate: s => {
      const texts = s.texts || [], old = texts.find(t => t.id === id);
      const entry = { id, date: old ? old.date : new Date().toISOString(), title, body };
      return { ...s, texts: old ? texts.map(t => t.id === id ? entry : t) : [entry, ...texts] };
    } });
    closeText();
    toast('Texte en ligne dans une minute environ');
  } catch (e) { console.error(e); toast(explainGhError(e)); }
  finally { busy(false); }
};
$('tx-del').onclick = async () => {
  if (!textEditing || !textEditing.id || !confirm('Supprimer ce texte du blog ?')) return;
  const id = textEditing.id;
  busy(true, 'Suppression…');
  try {
    site = await saveSite({ ...ghAuth(), message: `Texte supprimé : ${textEditing.title || id}`, mutate: s => ({ ...s, texts: (s.texts || []).filter(t => t.id !== id) }) });
    closeText(); toast('Texte supprimé');
  } catch (e) { console.error(e); toast(explainGhError(e)); }
  finally { busy(false); }
};

// ---------- Choisir des photos déjà sur le blog ----------
function pickPosts({ title, posts, multi, label }) {
  return new Promise(resolve => {
    const chosen = new Set();
    $('bp-title').textContent = title;
    $('bp-grid').innerHTML = posts.length ? posts.map(p => `<button class="tile" data-id="${esc(p.id)}" style="background-image:url('${esc(imgUrl(p))}')">${label && label(p) ? `<span class="pub">${esc(label(p))}</span>` : ''}</button>`).join('') : '<p class="fine">Aucune photo à proposer.</p>';
    $('bp-ok').hidden = !multi; $('bp-ok').textContent = 'Ajouter';
    const close = ids => { $('bpicker').hidden = true; resolve(ids); };
    $('bp-grid').querySelectorAll('.tile').forEach(t => t.onclick = () => {
      if (!multi) return close([t.dataset.id]);
      chosen.has(t.dataset.id) ? chosen.delete(t.dataset.id) : chosen.add(t.dataset.id);
      t.classList.toggle('picked', chosen.has(t.dataset.id));
      $('bp-ok').textContent = chosen.size ? `Ajouter ${chosen.size} photo${chosen.size > 1 ? 's' : ''}` : 'Ajouter';
    });
    $('bp-ok').onclick = () => close([...chosen]);
    $('bp-close').onclick = () => close([]);
    $('bpicker').hidden = false;
  });
}
const postLabel = p => p.title || (p.series ? `${p.series} n°${p.number || '?'}` : new Date(p.date).toLocaleDateString('fr-FR'));

// ---------- Séries : créer, ajouter des photos, ranger, renommer, supprimer ----------
let srDrafts = [];
function buildSeriesDrafts() {
  const names = [...new Set([...blogSeries.map(x => x.name), ...blogPosts.filter(p => p.series).map(p => p.series)])].filter(Boolean);
  srDrafts = names.map(n => {
    const meta = blogSeries.find(x => x.name === n) || {};
    const ids = blogPosts.filter(p => p.series === n).sort((a, b) => (+a.number || 0) - (+b.number || 0) || (a.date || '').localeCompare(b.date || '')).map(p => p.id);
    return { orig: n, name: n, story: meta.story || '', cover: meta.cover || '', ids };
  });
}
function renderSeriesEdit() {
  $('series-box').hidden = false;
  const byId = id => blogPosts.find(p => p.id === id);
  $('series-edit').innerHTML = srDrafts.length ? srDrafts.map((d, i) => `<div class="serie-card" data-i="${i}">
      <label class="ctx">Nom de la série<input class="sr-name" value="${esc(d.name)}"></label>
      <textarea class="sr-story" rows="4" placeholder="L'histoire de cette série : ce qui l'a fait naître, ce qu'elle raconte… (sépare les paragraphes par une ligne vide)">${esc(d.story)}</textarea>
      <p class="ctx" style="margin-bottom:6px">${d.ids.length ? `${d.ids.length} photo${d.ids.length > 1 ? 's' : ''}, dans l'ordre du récit` : 'Aucune photo pour l\'instant'}</p>
      <div class="order photos">${d.ids.map((id, k) => { const p = byId(id); return p ? `<div class="order-row" data-k="${k}"><img src="${esc(imgUrl(p))}" alt=""><span>${k + 1}. ${esc(postLabel(p))}${(d.cover || d.ids[0]) === id ? ' <em>couverture</em>' : ''}</span><button data-a="cover" title="Couverture" aria-label="Couverture">★</button><button data-a="-1" ${k === 0 ? 'disabled' : ''} aria-label="Monter">↑</button><button data-a="1" ${k === d.ids.length - 1 ? 'disabled' : ''} aria-label="Descendre">↓</button><button data-a="del" aria-label="Retirer de la série">✕</button></div>` : ''; }).join('')}</div>
      <button class="chip sr-add">+ Ajouter des photos</button>
      <button class="btn sr-save">Enregistrer la série</button>
      <button class="link danger sr-del">Supprimer la série (les photos restent sur le blog)</button>
    </div>`).join('') : '<p class="fine">Aucune série pour l\'instant.</p>';
  $('series-edit').querySelectorAll('.serie-card').forEach(c => {
    const d = srDrafts[+c.dataset.i];
    c.querySelector('.sr-name').oninput = e => { d.name = e.target.value.trim(); };
    c.querySelector('.sr-story').oninput = e => { d.story = e.target.value; };
    c.querySelectorAll('.order-row').forEach(r => r.querySelectorAll('button').forEach(b => b.onclick = () => {
      const k = +r.dataset.k, a = b.dataset.a;
      if (a === 'del') d.ids.splice(k, 1);
      else if (a === 'cover') d.cover = d.ids[k];
      else { const j = k + +a; [d.ids[k], d.ids[j]] = [d.ids[j], d.ids[k]]; }
      renderSeriesEdit();
    }));
    c.querySelector('.sr-add').onclick = async () => {
      const ids = await pickPosts({ title: `Ajouter à « ${d.name || 'la série'} »`, multi: true, posts: blogPosts.filter(p => !d.ids.includes(p.id)), label: p => p.series ? 'dans ' + p.series : '' });
      if (ids.length) { d.ids.push(...ids); renderSeriesEdit(); toast('Pense à enregistrer la série'); }
    };
    c.querySelector('.sr-save').onclick = () => saveSerie(d);
    c.querySelector('.sr-del').onclick = () => deleteSerie(d);
  });
}
$('sr-new').onclick = () => {
  const name = (prompt('Nom de la nouvelle série (ex. : Paris After Dark)') || '').trim();
  if (!name) return;
  if (srDrafts.some(d => d.name.toLowerCase() === name.toLowerCase())) { toast('Cette série existe déjà'); return; }
  srDrafts.unshift({ orig: null, name, story: '', cover: '', ids: [] });
  renderSeriesEdit();
  $('series-edit').querySelector('.sr-add').click();
};
async function saveSerie(d) {
  if (!d.name) { toast('Donne un nom à la série'); return; }
  if (srDrafts.some(x => x !== d && x.name.toLowerCase() === d.name.toLowerCase())) { toast('Une autre série porte déjà ce nom'); return; }
  busy(true, 'Enregistrement de la série…');
  try {
    blogPosts = await editPosts({ ...ghAuth(), message: `Série : ${d.name}`, mutate: list => list.map(p => {
      const k = d.ids.indexOf(p.id);
      if (k >= 0) return { ...p, series: d.name, number: String(k + 1) };
      if (p.series && (p.series === d.orig || p.series === d.name)) return { ...p, series: '', number: '' };
      return p;
    }) });
    const cover = d.ids.includes(d.cover) ? d.cover : (d.ids[0] || '');
    blogSeries = await editSeries({ ...ghAuth(), message: `Série : ${d.name}`, mutate: l => [...l.filter(x => x.name !== d.orig && x.name !== d.name), { name: d.name, story: d.story.trim(), cover }] });
    toast(d.ids.length ? 'Série enregistrée : en ligne dans une minute environ' : 'Série enregistrée (elle apparaîtra sur le blog dès qu\'elle aura une photo)');
    buildSeriesDrafts(); renderBlogList(); renderLayout();
  } catch (e) { console.error(e); toast(explainGhError(e)); }
  finally { busy(false); }
}
async function deleteSerie(d) {
  if (!d.orig) { srDrafts = srDrafts.filter(x => x !== d); renderSeriesEdit(); return; }
  if (!confirm(`Supprimer la série « ${d.orig} » ?\n\nSes photos restent sur le blog, simplement hors série. Son récit est effacé.`)) return;
  busy(true, 'Suppression de la série…');
  try {
    blogPosts = await editPosts({ ...ghAuth(), message: `Série supprimée : ${d.orig}`, mutate: list => list.map(p => p.series === d.orig ? { ...p, series: '', number: '' } : p) });
    blogSeries = await editSeries({ ...ghAuth(), message: `Série supprimée : ${d.orig}`, mutate: l => l.filter(x => x.name !== d.orig) });
    toast('Série supprimée'); buildSeriesDrafts(); renderBlogList(); renderLayout();
  } catch (e) { console.error(e); toast(explainGhError(e)); }
  finally { busy(false); }
}
function renderBlogList() {
  if (!srDrafts.length || srDrafts.every(d => d.orig)) buildSeriesDrafts(); // garde une nouvelle série pas encore enregistrée
  renderSeriesEdit();
  $('blog-state').textContent = blogPosts.length ? `${blogPosts.length} article${blogPosts.length > 1 ? 's' : ''} en ligne.` : 'Aucun article en ligne pour l\'instant.';
  // l'ordre affiché est celui du blog : à la main (flèches) ou du plus récent au plus ancien
  const custom = layout && layout.photoOrder === 'custom';
  const sorted = custom ? layout.photoIds.map(id => blogPosts.find(p => p.id === id)).filter(Boolean) : blogPosts.slice().sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  $('blog-list').innerHTML = sorted.map((p, i) => `<div class="brow"><button class="bitem${editing && editing.id === p.id ? ' on' : ''}" data-id="${esc(p.id)}"><img src="${esc(imgUrl(p))}" alt="" loading="lazy"><span><b>${esc(p.title || (p.series ? p.series + (p.number ? ' n°' + p.number : '') : 'Sans titre'))}</b><small>${new Date(p.date).toLocaleDateString('fr-FR')}${p.place ? ' · ' + esc(p.place) : ''}${p.global != null ? ' · ' + String(p.global).replace('.', ',') + '/10' : ''}</small></span></button><div class="bmove"><button data-m="-1" data-i="${i}" ${i === 0 ? 'disabled' : ''} aria-label="Monter">↑</button><button data-m="1" data-i="${i}" ${i === sorted.length - 1 ? 'disabled' : ''} aria-label="Descendre">↓</button></div></div>`).join('');
  $('blog-list').querySelectorAll('.bmove button').forEach(b => b.onclick = () => {
    if (!layout) return;
    const ids = sorted.map(p => p.id), i = +b.dataset.i, j = i + +b.dataset.m;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    layout.photoIds = ids; layout.photoOrder = 'custom';
    drawLayout(); renderBlogList();
    $('bl-save').hidden = false;
  });
  $('blog-list').querySelectorAll('.bitem').forEach(b => b.onclick = () => editPost(b.dataset.id));
}
function editPost(id) {
  editing = blogPosts.find(p => p.id === id); newBlob = null;
  if (!editing) return;
  $('be-img').src = imgUrl(editing);
  $('be-title').value = editing.title || ''; $('be-text').value = editing.text || '';
  $('be-place').value = editing.place || ''; $('be-series').value = editing.series || ''; $('be-num').value = editing.number || '';
  $('be-file-state').textContent = '';
  $('blog-edit').hidden = false; renderBlogList();
  $('blog-edit').scrollIntoView({ behavior: 'smooth' });
}
$('be-close').onclick = () => { $('blog-edit').hidden = true; editing = null; renderBlogList(); };
$('be-file').onchange = async () => {
  const f = $('be-file').files[0]; if (!f) return;
  try {
    const url = URL.createObjectURL(f); const img = await loadImage(url); URL.revokeObjectURL(url);
    newBlob = await toBlob(img, 2000); // ré-encodée : sans EXIF ni GPS
    $('be-img').src = URL.createObjectURL(newBlob);
    $('be-file-state').textContent = 'Nouvelle photo prête : elle remplacera l\'ancienne à l\'enregistrement.';
  } catch (e) { toast('Impossible de lire cette image'); }
  $('be-file').value = '';
};
$('be-save').onclick = async () => {
  if (!editing) return;
  const changes = { title: $('be-title').value.trim(), text: $('be-text').value.trim(),
    place: $('be-place').value.trim(), series: $('be-series').value.trim(), number: $('be-num').value.trim() };
  busy(true, 'Mise à jour du blog…');
  try {
    blogPosts = await updatePost({ ...ghAuth(), id: editing.id, changes, blob: newBlob });
    toast('Article mis à jour'); editPost(editing.id);
  } catch (e) { console.error(e); toast(explainGhError(e)); }
  finally { busy(false); }
};
$('be-del').onclick = async () => {
  if (!editing) return;
  if (!confirm(`Supprimer « ${editing.title || 'cet article'} » du blog ?\n\nL'article et ses photos seront retirés du site. Ta photo reste dans le Journal de l'app.`)) return;
  busy(true, 'Suppression…');
  try {
    const id = editing.id;
    blogPosts = await deletePost({ ...ghAuth(), id });
    // la photo du Journal n'est plus publiée
    for (const r of await listPhotos()) if (r.published && r.published.id === id) { const { published, ...rest } = r; await savePhoto(rest); if (cur && cur.id === r.id) { delete cur.published; updatePublish(); } }
    $('blog-edit').hidden = true; editing = null; renderBlogList(); toast('Article supprimé du blog');
  } catch (e) { console.error(e); toast(explainGhError(e)); }
  finally { busy(false); }
};

// ---------- Réglages cachés : appui long sur le logo (téléphone), 3 clics (ordinateur) ----------
{
  const mark = document.querySelector('.mark');
  let clicks = 0, clickT, pressT;
  mark.addEventListener('contextmenu', e => e.preventDefault());
  mark.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse') return;
    pressT = setTimeout(() => { if (navigator.vibrate) navigator.vibrate(15); show('settings'); }, 600);
  });
  for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) mark.addEventListener(ev, () => clearTimeout(pressT));
  mark.addEventListener('click', e => {
    if (e.pointerType && e.pointerType !== 'mouse') return;
    clicks++; clearTimeout(clickT); clickT = setTimeout(() => (clicks = 0), 700);
    if (clicks >= 3) { clicks = 0; show('settings'); }
  });
  $('set-back').onclick = () => show('analyse');
}

// ---------- Plein écran ----------
function fullscreen(src) { $('fs-img').src = src; $('fs').hidden = false; }
$('fs').onclick = () => { $('fs').hidden = true; $('fs-img').removeAttribute('src'); };
$('canvas').addEventListener('click', () => fullscreen($('canvas').toDataURL('image/jpeg', 0.92)));
$('be-img').addEventListener('click', () => fullscreen($('be-img').src));

// ---------- Réglages ----------
function renderSettings() {
  renderSwatches($('s-theme'), settings.get('theme', 'logo'), k => { settings.set('theme', k); applyTheme(k); });
  const lang = settings.get('lang', 'en');
  $('s-lang').querySelectorAll('button').forEach(b => {
    b.classList.toggle('on', b.dataset.l === lang);
    b.onclick = () => { settings.set('lang', b.dataset.l); renderHomeIntro(); renderSettings(); };
  });
  const key = settings.get('apikey');
  $('s-key').value = '';
  $('s-key-state').textContent = key ? `Clé enregistrée (…${key.slice(-4)}).` : 'Aucune clé enregistrée.';
  $('s-place').value = settings.get('place');
  $('s-series').value = settings.get('series');
  $('s-num').value = settings.get('num');
  $('s-repo').value = settings.get('repo', BLOG_REPO);
  $('s-token').value = '';
  const tok = settings.get('ghtoken');
  const url = blogUrl(settings.get('repo', BLOG_REPO));
  $('s-blog-state').innerHTML = (tok ? `Jeton enregistré (…${esc(tok.slice(-4))}).` : 'Aucun jeton enregistré.') + (url ? ` · <a href="${esc(url)}" target="_blank" rel="noopener">ouvrir le blog</a>` : '');
  $('version').textContent = 'Version ' + APP_V + ' · appui long sur une photo du journal pour la retirer.';
}
// Recharge la dernière version en ligne (ne touche ni au journal, ni à la clé, ni au jeton)
$('s-update').onclick = async () => {
  if (!navigator.onLine) { toast('Pas de réseau : réessaie une fois connecté'); return; }
  busy(true, 'Mise à jour…');
  try {
    for (const r of await navigator.serviceWorker?.getRegistrations?.() || []) await r.unregister();
    for (const k of await caches.keys()) await caches.delete(k);
  } catch (e) { console.error(e); }
  location.reload();
};
$('s-key-save').onclick = () => {
  const v = $('s-key').value.trim();
  if (!v.startsWith('sk-ant-')) { toast('Une clé commence par sk-ant-'); return; }
  settings.set('apikey', v); renderSettings(); updateAiButton(); toast('Clé enregistrée');
};
$('s-blog-save').onclick = async () => {
  const repo = $('s-repo').value.trim().replace(/^https:\/\/github\.com\//, '').replace(/\/$/, '');
  const tok = $('s-token').value.trim() || settings.get('ghtoken');
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) { toast('Format attendu : compte/dépôt'); return; }
  settings.set('repo', repo);
  if (!tok) { renderSettings(); toast('Dépôt enregistré'); return; }
  busy(true, 'Vérification…');
  try {
    await checkAccess({ token: tok, repo });
    settings.set('ghtoken', tok); renderSettings(); toast('Jeton vérifié : tu peux publier');
  } catch (e) { $('s-blog-state').textContent = explainGhError(e); }
  finally { busy(false); if (cur) updatePublish(); }
};
$('s-token-del').onclick = () => { localStorage.removeItem('fbs.ghtoken'); renderSettings(); if (cur) updatePublish(); toast('Jeton supprimé'); };
$('s-key-del').onclick = () => { localStorage.removeItem('fbs.apikey'); renderSettings(); updateAiButton(); toast('Clé supprimée'); };
$('s-save').onclick = () => {
  settings.set('place', $('s-place').value.trim());
  settings.set('series', $('s-series').value.trim());
  settings.set('num', $('s-num').value.trim());
  toast('Enregistré');
};
$('s-clear').onclick = async () => {
  if (!confirm('Vider tout le journal ? Les photos de ta photothèque ne sont pas touchées.')) return;
  for (const p of await listPhotos()) await deletePhoto(p.id);
  toast('Journal vidé');
};

// ---------- Statistiques du blog (GoatCounter) ----------
// Totaux : compteur public de GoatCounter (réglage « Allow adding visitor counts » à activer chez eux).
// Détail (sources, pages) : API avec clé, gardée sur ce téléphone ; sinon le tableau de bord en ligne.
const gcCode = () => settings.get('gc', '');
function renderStatsForm() {
  $('st-code').value = gcCode(); $('st-key').value = '';
  $('st-key').placeholder = settings.get('gckey') ? 'clé enregistrée (…' + settings.get('gckey').slice(-4) + ')' : 'gardée sur ce téléphone';
}
$('st-save').onclick = async () => {
  const code = $('st-code').value.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\.goatcounter\.com.*$/, '');
  if (code && !/^[a-z0-9-]{2,50}$/.test(code)) { toast('Code invalide : seulement lettres, chiffres et tirets'); return; }
  settings.set('gc', code);
  if ($('st-key').value.trim()) settings.set('gckey', $('st-key').value.trim());
  renderStatsForm();
  if (!ghAuth().token) { $('st-state').textContent = 'Code enregistré. Pour l\'activer sur le blog, ajoute aussi ton jeton GitHub ci-dessus.'; loadStats(); return; }
  busy(true, 'Activation sur le blog…');
  try {
    site = await saveSite({ ...ghAuth(), mutate: s => ({ ...s, stats: code ? { goatcounter: code } : undefined }), message: code ? 'Statistiques activées' : 'Statistiques désactivées' });
    toast(code ? 'Statistiques actives sur le blog dans une minute environ' : 'Statistiques désactivées');
  } catch (e) { console.error(e); toast(explainGhError(e)); }
  finally { busy(false); }
  loadStats();
};
$('st-refresh').onclick = () => loadStats();
async function loadStats() {
  renderStatsForm();
  const code = gcCode();
  $('st-box').hidden = !code;
  if (!code) { $('st-state').textContent = ''; return; }
  if (!navigator.onLine) { $('st-state').textContent = 'Pas de réseau : les chiffres s\'afficheront une fois connecté.'; return; }
  const base = `https://${code}.goatcounter.com`;
  $('st-dash').href = base;
  $('st-me').href = blogUrl(settings.get('repo', BLOG_REPO)) + '?nostats';
  const key = settings.get('gckey');
  const day = n => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10), today = day(0);
  const api = p => fetch(`${base}/api/v0/${p}`, { headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' } }).then(r => r.ok ? r.json() : Promise.reject(r.status));
  const nf = n => Number(n || 0).toLocaleString('fr-FR');
  const cells = ['st-week', 'st-month', 'st-all', 'st-share-m', 'st-share-all'];
  let failed = 0, why = '';
  if (key) {
    // avec la clé : chiffres exacts via l'API (rien n'est rendu public)
    const res = await Promise.allSettled([day(6), day(29), '2020-01-01'].map(st => api(`stats/total?start=${st}&end=${today}`)));
    const v = res.map(r => (r.status === 'fulfilled' ? r.value : null));
    const vals = [v[0] && nf(v[0].total - (v[0].total_events || 0)), v[1] && nf(v[1].total - (v[1].total_events || 0)), v[2] && nf(v[2].total - (v[2].total_events || 0)), v[1] && nf(v[1].total_events), v[2] && nf(v[2].total_events)];
    vals.forEach((x, i) => { $(cells[i]).textContent = x == null ? '–' : x; if (x == null) failed++; });
    const err = res.find(r => r.status === 'rejected');
    if (err) why = err.reason === 401 || err.reason === 403 ? 'La clé API est refusée : elle doit avoir la permission « Read statistics » sur ce site.' : 'GoatCounter ne répond pas pour le moment, réessaie plus tard.';
  } else {
    // sans clé : compteur public (réglage « Allow adding visitor counts » à activer chez GoatCounter)
    const counter = (path, start) => fetch(`${base}/counter/${encodeURIComponent(path)}.json${start ? '?start=' + start : ''}`).then(r => r.ok ? r.json().then(j => j.count) : (r.status === 404 ? '0' : Promise.reject(r.status)));
    const q = [['TOTAL', 'week'], ['TOTAL', 'month'], ['TOTAL', ''], ['partage', 'month'], ['partage', '']];
    const res = await Promise.allSettled(q.map(([p, st]) => counter(p, st)));
    res.forEach((r, i) => { $(cells[i]).textContent = r.status === 'fulfilled' ? r.value : '–'; if (r.status !== 'fulfilled') failed++; });
    why = 'Ajoute ta clé API ci-dessus (permission « Read statistics »), ou active « Allow adding visitor counts on your website » dans les réglages de GoatCounter.';
  }
  $('st-state').textContent = failed ? 'Chiffres indisponibles. ' + why : 'Mis à jour à l\'instant.';
  // Détail : d'où viennent les visiteurs (Instagram, WhatsApp…) et pages les plus vues
  $('st-detail').innerHTML = '';
  if (!key) return;
  const start = day(29);
  try {
    const [refs, hits] = await Promise.all([api(`stats/toprefs?start=${start}&limit=6`), api(`stats/hits?start=${start}&limit=8`)]);
    const li = (n, c) => `<li><span>${esc(n)}</span><b>${c}</b></li>`;
    const pages = (hits.hits || []).filter(h => !h.event).slice(0, 5).map(h => li(h.title || h.path, h.count));
    const shares = (hits.hits || []).filter(h => h.event).map(h => li(h.title || h.path, h.count));
    $('st-detail').innerHTML = `<ul class="st-list">
      <h3>D'où viennent les visiteurs (30 jours)</h3>${(refs.stats || []).map(r => li(r.name || 'Accès direct', r.count)).join('') || '<li><span>Pas encore de données</span></li>'}
      <h3>Pages les plus vues</h3>${pages.join('') || '<li><span>Pas encore de données</span></li>'}
      ${shares.length ? `<h3>Partages</h3>${shares.join('')}` : ''}</ul>`;
  } catch (e) {
    console.error(e);
    $('st-detail').innerHTML = `<p class="fine">Le détail (sources, pages) n'est pas lisible depuis l'app ${e === 401 || e === 403 ? ': la clé API est refusée (elle doit avoir la permission de lecture des statistiques).' : 'pour le moment : retrouve-le dans le tableau de bord complet.'}</p>`;
  }
}

// ---------- Phrase d'accueil, en anglais ou en français ----------
const HOME_INTRO = {
  en: 'This is where I keep the photographs I don\'t want to lose in a feed. Streets, faces, nature, light: anything that makes me stop for a second. Some come alone, others come in series: small stories to walk through, one frame at a time.',
  fr: 'C\'est ici que je garde les photos que je ne veux pas voir se perdre dans un fil. Des rues, des visages, la nature, la lumière : tout ce qui m\'arrête une seconde. Certaines viennent seules, d\'autres en séries : de petites histoires à parcourir, une image après l\'autre.'
};
function renderHomeIntro() {
  const fr = settings.get('lang', 'en') === 'fr';
  $('home-intro').textContent = fr ? HOME_INTRO.fr : HOME_INTRO.en;
  document.querySelectorAll('.drop-title').forEach(t => (t.textContent = fr ? 'Choisir une photo' : 'Choose a photo'));
}

// ---------- Ouverture : le logo, un flash d'appareil photo, puis il s'envole à sa place ----------
function intro() {
  const sp = $('splash'); if (!sp) return;
  const logo = sp.querySelector('.splash-logo'), mark = document.querySelector('.mark');
  const done = () => { sp.remove(); document.body.classList.remove('intro'); };
  setTimeout(() => sp.classList.add('ready'), 700); // au cas où le logo coloré tarde
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { setTimeout(() => { sp.classList.add('gone'); setTimeout(done, 400); }, 1000); return; }
  setTimeout(() => {
    sp.classList.add('ready', 'flash'); // l'éclair
    if (navigator.vibrate) navigator.vibrate(10);
    setTimeout(() => {
      if (mark.src) logo.src = mark.src; // le logo prend les couleurs choisies, caché par l'éclair
      const a = logo.getBoundingClientRect(), b = mark.getBoundingClientRect();
      logo.style.transform = `translate(${b.left + b.width / 2 - (a.left + a.width / 2)}px, ${b.top + b.height / 2 - (a.top + a.height / 2)}px) scale(${b.width / a.width})`;
      sp.classList.add('fly');
      setTimeout(done, 850);
    }, 220);
  }, 1500);
}

// ---------- Démarrage ----------
intro();
renderHomeIntro();
applyTheme(settings.get('theme', 'logo'));
renderSettings();
netState();
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  // updateViaCache 'none' : le téléphone revérifie sw.js à chaque fois ; on vérifie aussi au retour dans l'app
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(reg => {
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
  });
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (!reloaded) { reloaded = true; location.reload(); } });
}
// Pour les tests
window.__fbs = { analyzeFile, openRecord };
