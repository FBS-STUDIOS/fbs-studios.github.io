// Couleurs et polices. Le blog garde une copie de ces listes (blog.js) : les clés doivent rester les mêmes.
// Chaque palette : une couleur forte (ink) et un fond clair (paper) ; le reste en est déduit.
export const THEMES = {
  logo: ['Noir et crème', '#0d0d0b', '#f3f0e9'], encre: ['Bleu encre', '#1c2b3f', '#eef0f2'],
  olive: ['Olive', '#2e3a22', '#f0efe4'], bordeaux: ['Bordeaux', '#4b1621', '#f5eeea'],
  terre: ['Terre', '#3d2a1c', '#f1e7d8'], ardoise: ['Ardoise', '#2b2f33', '#e9eaea'],
  foret: ['Forêt', '#1f3d2b', '#edf2ec'], ocean: ['Océan', '#0f4c5c', '#ecf3f3'],
  ciel: ['Ciel', '#2b4c7e', '#eef3f9'], lavande: ['Lavande', '#4b3f72', '#f1eff7'],
  prune: ['Prune', '#4a2545', '#f4eef3'], rose: ['Rose', '#8c3b55', '#f9eef1'],
  rouille: ['Rouille', '#8a3b1d', '#f6eee6'], moutarde: ['Moutarde', '#6e5300', '#f7f1de'],
  sauge: ['Sauge', '#465a4b', '#eef1ec'], corail: ['Corail', '#a33b2f', '#fbefeb']
};
export const FONTS = {
  georgia: ['Georgia (actuelle)', 'Georgia, serif'], system: ['Système (sans empattement)', '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif'],
  playfair: ['Playfair Display', "'Playfair Display', serif"], cormorant: ['Cormorant Garamond', "'Cormorant Garamond', serif"],
  dmserif: ['DM Serif Display', "'DM Serif Display', serif"], lora: ['Lora', "'Lora', serif"],
  ebgaramond: ['EB Garamond', "'EB Garamond', serif"], baskerville: ['Libre Baskerville', "'Libre Baskerville', serif"],
  inter: ['Inter', "'Inter', sans-serif"], montserrat: ['Montserrat', "'Montserrat', sans-serif"],
  spacegrotesk: ['Space Grotesk', "'Space Grotesk', sans-serif"], bebas: ['Bebas Neue (majuscules)', "'Bebas Neue', sans-serif"]
};
// Les fichiers des polices sont hébergés dans le blog (même adresse que l'app en ligne)
const FONT_BASE = 'https://fbs-studios.github.io/from-both-sides-photography/fonts/';
export function loadFont(k) {
  if (!FONTS[k] || k === 'georgia' || k === 'system' || document.getElementById('font-' + k)) return;
  const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = FONT_BASE + k + '.css'; l.id = 'font-' + k;
  document.head.appendChild(l);
}

const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const mix = (a, b, t) => '#' + hex(a).map((v, i) => Math.round(v + (hex(b)[i] - v) * t).toString(16).padStart(2, '0')).join('');
// clé de palette, ou « custom:#rrggbb » pour une couleur libre
export function themeColors(key) {
  const c = /^custom:(#[0-9a-f]{6})$/i.exec(key || '');
  const [ink, paper] = c ? [c[1], mix(c[1], '#ffffff', 0.93)] : (THEMES[key] || THEMES.logo).slice(1);
  return { ink, paper, card: mix(paper, '#ffffff', 0.55), line: mix(paper, ink, 0.13), muted: mix(ink, paper, 0.42) };
}

let logoSrc = null;
export function applyTheme(key) {
  const t = themeColors(key), s = document.documentElement.style;
  s.setProperty('--bg', t.paper); s.setProperty('--card', t.card); s.setProperty('--line', t.line);
  s.setProperty('--ink', t.ink); s.setProperty('--muted', t.muted); s.setProperty('--paper', t.ink); s.setProperty('--accent', t.ink);
  const m = document.querySelector('meta[name="theme-color"]'); if (m) m.content = t.paper;
  // le logo en haut à gauche prend la couleur : noir → couleur forte, blanc → fond
  const mark = document.querySelector('.mark'); if (!mark) return;
  logoSrc ||= mark.getAttribute('src');
  const img = new Image();
  img.onload = () => {
    const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
    const x = c.getContext('2d'); x.drawImage(img, 0, 0);
    const d = x.getImageData(0, 0, c.width, c.height), p = d.data, A = hex(t.ink), B = hex(t.paper);
    for (let i = 0; i < p.length; i += 4) {
      const l = (0.2126 * p[i] + 0.7152 * p[i + 1] + 0.0722 * p[i + 2]) / 255;
      for (let k = 0; k < 3; k++) p[i + k] = A[k] + (B[k] - A[k]) * l;
    }
    x.putImageData(d, 0, 0); mark.src = c.toDataURL('image/png');
    document.querySelectorAll('link[rel~="icon"]').forEach(l => (l.href = mark.src)); // l'icône de l'onglet aussi
    // le logo de l'écran d'ouverture aussi, puis on peut le montrer
    const sp = document.getElementById('splash');
    if (sp) { sp.querySelector('.splash-logo').src = mark.src; sp.classList.add('ready'); }
  };
  img.onerror = () => { const sp = document.getElementById('splash'); if (sp) sp.classList.add('ready'); };
  img.src = logoSrc;
}

// Pastilles : moitié couleur forte, moitié fond ; la dernière ouvre une couleur libre
export function renderSwatches(el, current, onPick) {
  const custom = /^custom:(#[0-9a-f]{6})$/i.exec(current || '');
  el.innerHTML = Object.entries(THEMES).map(([k, [label, ink, paper]]) =>
    `<button type="button" class="swatch${k === current ? ' on' : ''}" data-k="${k}" style="--a:${ink};--b:${paper}"><i></i><span>${label}</span></button>`).join('')
    + `<label class="swatch custom${custom ? ' on' : ''}" style="--a:${custom ? custom[1] : '#888888'};--b:${custom ? themeColors(current).paper : '#ffffff'}"><i></i><span>Ma couleur</span><input type="color" value="${custom ? custom[1] : '#5a3e8c'}"></label>`;
  const all = () => el.querySelectorAll('.swatch');
  el.querySelectorAll('button.swatch').forEach(b => b.onclick = () => { all().forEach(x => x.classList.toggle('on', x === b)); onPick(b.dataset.k); });
  const lab = el.querySelector('.custom'), inp = lab.querySelector('input');
  inp.oninput = () => {
    const k = 'custom:' + inp.value, t = themeColors(k);
    lab.style.setProperty('--a', t.ink); lab.style.setProperty('--b', t.paper);
    all().forEach(x => x.classList.toggle('on', x === lab)); onPick(k);
  };
}
