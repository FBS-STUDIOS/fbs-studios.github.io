// Palettes : une couleur forte (ink) et un fond clair (paper), comme le logo noir et crème.
// Le blog garde sa propre copie de cette liste (blog.js) : les clés doivent rester les mêmes.
export const THEMES = {
  logo:     { label: 'Noir et crème', ink: '#0d0d0b', paper: '#f3f0e9', card: '#faf8f3', line: '#e2dccf', muted: '#6f6a62' },
  encre:    { label: 'Bleu encre',    ink: '#1c2b3f', paper: '#eef0f2', card: '#f8f9fa', line: '#d9dee4', muted: '#5f6b78' },
  olive:    { label: 'Olive',         ink: '#2e3a22', paper: '#f0efe4', card: '#f8f7ef', line: '#dddcc9', muted: '#676b58' },
  bordeaux: { label: 'Bordeaux',      ink: '#4b1621', paper: '#f5eeea', card: '#fbf7f4', line: '#e6d7d0', muted: '#7a6460' },
  terre:    { label: 'Terre',         ink: '#3d2a1c', paper: '#f1e7d8', card: '#f9f3ea', line: '#e1d2bc', muted: '#7a6a58' },
  ardoise:  { label: 'Ardoise',       ink: '#2b2f33', paper: '#e9eaea', card: '#f5f5f4', line: '#d5d7d8', muted: '#676c70' }
};

export function applyTheme(key) {
  const t = THEMES[key] || THEMES.logo, s = document.documentElement.style;
  s.setProperty('--bg', t.paper); s.setProperty('--card', t.card); s.setProperty('--line', t.line);
  s.setProperty('--ink', t.ink); s.setProperty('--muted', t.muted); s.setProperty('--paper', t.ink); s.setProperty('--accent', t.ink);
  const m = document.querySelector('meta[name="theme-color"]'); if (m) m.content = t.paper;
}

// Pastilles de choix : moitié couleur forte, moitié fond
export function renderSwatches(el, current, onPick) {
  el.innerHTML = Object.entries(THEMES).map(([k, t]) =>
    `<button type="button" class="swatch${k === current ? ' on' : ''}" data-k="${k}" style="--a:${t.ink};--b:${t.paper}"><i></i><span>${t.label}</span></button>`).join('');
  el.querySelectorAll('.swatch').forEach(b => b.onclick = () => {
    el.querySelectorAll('.swatch').forEach(x => x.classList.toggle('on', x === b));
    onPick(b.dataset.k);
  });
}
