// Analyse mesurée d'une photo, 100 % hors ligne.
// Produit des mesures brutes ; l'interprétation (notes, conseils) est dans advice.js.

export function sampleImage(img, maxSide) {
  const w0 = img.naturalWidth || img.width, h0 = img.naturalHeight || img.height;
  const s = Math.min(1, maxSide / Math.max(w0, h0));
  const w = Math.max(1, Math.round(w0 * s)), h = Math.max(1, Math.round(h0 * s));
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, w, h);
  return ctx.getImageData(0, 0, w, h);
}

const pct = (hist, total, p) => {
  let acc = 0;
  const target = total * p;
  for (let i = 0; i < hist.length; i++) { acc += hist[i]; if (acc >= target) return i; }
  return hist.length - 1;
};

export function analyzeImage(img) {
  const id = sampleImage(img, 900);
  const { width: W, height: H, data } = id;
  const N = W * H;
  const L = new Float32Array(N), S = new Float32Array(N), C = new Float32Array(N);
  const hist = new Uint32Array(256);
  let sumL = 0, sumL2 = 0, sumS = 0, sumC = 0;
  let neutralRB = 0, neutralG = 0, neutralN = 0;
  let warmLightPx = 0;
  // Familles de couleurs : peau, végétation, bleu (ciel/eau), lumière dorée
  let skinN = 0, skinL = 0, skinX = 0, skinY = 0, greenN = 0, greenL = 0, blueN = 0, goldN = 0;

  for (let i = 0, p = 0; i < N; i++, p += 4) {
    const r = data[p], g = data[p + 1], b = data[p + 2];
    const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    const chroma = mx - mn;
    const sat = mx ? chroma / mx : 0;
    L[i] = l; S[i] = sat; C[i] = chroma;
    hist[Math.min(255, Math.round(l))]++;
    sumL += l; sumL2 += l * l; sumS += sat; sumC += chroma;
    if (l > 40 && l < 220 && sat < 0.22) { neutralRB += r - b; neutralG += g - (r + b) / 2; neutralN++; }
    if (l > 150 && r > b + 40 && sat > 0.35) warmLightPx++;
    if (l > 60 && r > 95 && g > 40 && b > 20 && r > g && r > b && r - g > 20 && r - b < 150 && g > b * 0.9 && sat > 0.18 && sat < 0.6) {
      skinN++; skinL += l; skinX += i % W; skinY += (i / W) | 0;
    } else if (g > r + 8 && g > b && sat > 0.18 && l > 25) { greenN++; greenL += l; }
    else if (b > r + 20 && b >= g - 5 && sat > 0.2 && l > 40) blueN++;
    else if (r > g && g > b && sat > 0.35 && l > 90 && r - b > 60) goldN++;
  }
  const mean = sumL / N;
  const sd = Math.sqrt(Math.max(0, sumL2 / N - mean * mean));
  const meanSat = sumS / N, meanChroma = sumC / N;
  const p1 = pct(hist, N, 0.01), p5 = pct(hist, N, 0.05), p50 = pct(hist, N, 0.5), p95 = pct(hist, N, 0.95), p99 = pct(hist, N, 0.99);
  let clipHigh = 0, clipLow = 0;
  for (let i = 250; i < 256; i++) clipHigh += hist[i];
  for (let i = 0; i <= 6; i++) clipLow += hist[i];
  clipHigh /= N; clipLow /= N;

  // Chroma au 95e centile : sert à reconnaître un noir et blanc
  const chist = new Uint32Array(256);
  for (let i = 0; i < N; i++) chist[Math.min(255, C[i] | 0)]++;
  const chroma95 = pct(chist, N, 0.95);
  const isBW = meanChroma < 6 && chroma95 < 16;

  // Gradients (Sobel) et Laplacien
  const gx = new Float32Array(N), gy = new Float32Array(N), mag = new Float32Array(N), lap = new Float32Array(N);
  for (let y = 1; y < H - 1; y++) {
    for (let x = 1; x < W - 1; x++) {
      const i = y * W + x;
      const a = L[i - W - 1], b = L[i - W], c = L[i - W + 1], d = L[i - 1], f = L[i + 1], g = L[i + W - 1], h = L[i + W], k = L[i + W + 1];
      const sx = (c + 2 * f + k) - (a + 2 * d + g);
      const sy = (g + 2 * h + k) - (a + 2 * b + c);
      gx[i] = sx; gy[i] = sy; mag[i] = Math.hypot(sx, sy);
      lap[i] = b + d + f + h - 4 * L[i];
    }
  }

  // Grille de blocs : contraste local, netteté locale, saturation
  const B = Math.max(8, Math.round(Math.max(W, H) / 24));
  const bw = Math.ceil(W / B), bh = Math.ceil(H / B);
  const blocks = [];
  for (let by = 0; by < bh; by++) {
    for (let bx = 0; bx < bw; bx++) {
      let n = 0, sl = 0, sl2 = 0, ss = 0, sg = 0, sp = 0, sp2 = 0;
      const x0 = bx * B, y0 = by * B, x1 = Math.min(W, x0 + B), y1 = Math.min(H, y0 + B);
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
        const i = y * W + x;
        const l = L[i];
        n++; sl += l; sl2 += l * l; ss += S[i]; sg += mag[i]; sp += lap[i]; sp2 += lap[i] * lap[i];
      }
      const m = sl / n;
      blocks.push({
        bx, by, n, mean: m,
        sd: Math.sqrt(Math.max(0, sl2 / n - m * m)),
        sat: ss / n, grad: sg / n,
        lapVar: Math.max(0, sp2 / n - (sp / n) ** 2),
        sky: false
      });
    }
  }

  // Ciel / zone vide : blocs lisses reliés au bord haut
  const smooth = b => b.sd < 9 && b.grad < 28;
  const queue = [];
  for (let bx = 0; bx < bw; bx++) { const b = blocks[bx]; if (smooth(b)) { b.sky = true; queue.push(b); } }
  while (queue.length) {
    const b = queue.shift();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = b.bx + dx, ny = b.by + dy;
      if (nx < 0 || ny < 0 || nx >= bw || ny >= bh) continue;
      const nb = blocks[ny * bw + nx];
      if (!nb.sky && smooth(nb) && Math.abs(nb.mean - b.mean) < 14) { nb.sky = true; queue.push(nb); }
    }
  }
  let skyN = 0, skyL = 0, skySat = 0;
  for (const b of blocks) if (b.sky) { skyN += b.n; skyL += b.mean * b.n; skySat += b.sat * b.n; }
  const skyFrac = skyN / N;
  // Hauteur (depuis le haut) entièrement occupée par le ciel ou le vide
  let skyRows = 0;
  for (let by = 0; by < bh; by++) {
    let k = 0;
    for (let bx = 0; bx < bw; bx++) if (blocks[by * bw + bx].sky) k++;
    if (k >= bw * 0.9) skyRows = by + 1; else break;
  }
  const skyTop = Math.min(1, skyRows * B / H);
  const skyMean = skyN ? skyL / skyN : null;
  const skySat0 = skyN ? skySat / skyN : null;

  // Netteté : 90e centile de la variance du Laplacien sur les blocs texturés
  const textured = blocks.filter(b => !b.sky && b.sd > 6).map(b => b.lapVar).sort((a, b) => a - b);
  const sharp = textured.length ? textured[Math.floor(textured.length * 0.9)] : 0;
  const sharpMed = textured.length ? textured[Math.floor(textured.length * 0.5)] : 0;

  // Zone d'intérêt : contraste local + couleur + écart de luminosité
  const cand = blocks.filter(b => !b.sky).map(b => ({ b, s: b.sd * (1 + 2 * b.sat) + Math.abs(b.mean - mean) * 0.35 }));
  cand.sort((a, b) => b.s - a.s);
  const top = cand.slice(0, Math.max(3, Math.round(cand.length * 0.15)));
  let wsum = 0, cx = 0, cy = 0;
  for (const { b, s } of top) { wsum += s; cx += s * (b.bx + 0.5) * B; cy += s * (b.by + 0.5) * B; }
  cx = wsum ? cx / wsum / W : 0.5; cy = wsum ? cy / wsum / H : 0.5;
  // Poids visuel gauche / droite
  let wl = 0, wr = 0;
  for (const { b, s } of cand) { if ((b.bx + 0.5) * B < W / 2) wl += s; else wr += s; }
  const balance = (wr - wl) / ((wr + wl) || 1);

  // Lignes : verticales (par tiers de largeur) et horizontales
  const lines = measureLines(W, H, gx, gy, mag);

  // Sources lumineuses (nuit) : petits points très clairs
  const lightSpots = (warmLightPx / N);

  // Luminosité par zone : sujet, bords, centre, sol (hors ciel), moitiés haute/basse
  const zoneMean = pred => { let n = 0, s = 0; for (const b of blocks) { const x = (b.bx + 0.5) * B / W, y = (b.by + 0.5) * B / H; if (pred(b, x, y)) { n += b.n; s += b.mean * b.n; } } return n ? s / n : null; };
  const zones = {
    subject: zoneMean((b, x, y) => Math.hypot(x - cx, y - cy) < 0.18),
    border: zoneMean((b, x, y) => Math.min(x, 1 - x, y, 1 - y) < 0.12),
    center: zoneMean((b, x, y) => Math.abs(x - 0.5) < 0.25 && Math.abs(y - 0.5) < 0.25),
    ground: zoneMean(b => !b.sky),
    top: zoneMean((b, x, y) => y < 0.5),
    bottom: zoneMean((b, x, y) => y >= 0.5)
  };
  // Hauteur vide en bas (zones lisses et sombres reliées au bord bas)
  let botRows = 0;
  for (let by = bh - 1; by >= 0; by--) {
    let k = 0;
    for (let bx = 0; bx < bw; bx++) { const b = blocks[by * bw + bx]; if (smooth(b)) k++; }
    if (k >= bw * 0.9) botRows++; else break;
  }
  const emptyBottom = Math.min(1, botRows * B / H);

  return {
    width: img.naturalWidth || img.width, height: img.naturalHeight || img.height,
    aspect: (img.naturalWidth || img.width) / (img.naturalHeight || img.height),
    mean, sd, p1, p5, p50, p95, p99, clipHigh, clipLow,
    meanSat, meanChroma, chroma95, isBW,
    cast: neutralN > N * 0.05 ? { rb: neutralRB / neutralN, g: neutralG / neutralN } : null,
    skyFrac, skyTop, skyMean, skySat: skySat0,
    sharp, sharpMed,
    interest: { x: cx, y: cy }, balance,
    lines, lightSpots, zones, emptyBottom,
    colors: {
      skin: skinN / N, skinMean: skinN ? skinL / skinN : null,
      skinAt: skinN ? { x: skinX / skinN / W, y: skinY / skinN / H } : null,
      green: greenN / N, greenMean: greenN ? greenL / greenN : null,
      blue: blueN / N, gold: goldN / N
    },
    hist: Array.from(hist)
  };
}

function measureLines(W, H, gx, gy, mag) {
  // Seuil : 88e centile de la magnitude
  const mh = new Uint32Array(512);
  let n = 0;
  for (let i = 0; i < mag.length; i++) if (mag[i] > 0) { mh[Math.min(511, mag[i] / 4 | 0)]++; n++; }
  let acc = 0, thr = 0;
  for (let i = 0; i < 512; i++) { acc += mh[i]; if (acc >= n * 0.88) { thr = i * 4; break; } }
  thr = Math.max(thr, 40);

  const BINS = 81; // -20..+20 par 0,5°
  const mk = () => new Float64Array(BINS);
  const vert = [mk(), mk(), mk()], horiz = mk();
  let totalW = 0;
  for (let y = 1; y < H - 1; y++) {
    for (let x = 1; x < W - 1; x++) {
      const i = y * W + x;
      const m = mag[i];
      if (m < thr) continue;
      totalW += m;
      let sx = gx[i], sy = gy[i];
      if (Math.abs(sx) >= Math.abs(sy)) {
        // bord quasi vertical : écart à la verticale, positif si le haut penche à droite
        if (sx < 0) { sx = -sx; sy = -sy; }
        const d = Math.atan2(sy, sx) * 180 / Math.PI;
        if (Math.abs(d) <= 20) vert[Math.min(2, (3 * x / W) | 0)][Math.round((d + 20) * 2)] += m;
      } else {
        // bord quasi horizontal : positif si l'extrémité droite descend
        if (sy < 0) { sx = -sx; sy = -sy; }
        const bta = Math.atan2(-sx, sy) * 180 / Math.PI;
        if (Math.abs(bta) <= 20) horiz[Math.round((bta + 20) * 2)] += m;
      }
    }
  }
  const peak = (h) => {
    // lissage puis pic, affiné par la moyenne pondérée à ±1,5°
    const sm = new Float64Array(BINS);
    for (let i = 0; i < BINS; i++) for (let k = -2; k <= 2; k++) { const j = i + k; if (j >= 0 && j < BINS) sm[i] += h[j] * (3 - Math.abs(k)); }
    let best = 0;
    for (let i = 1; i < BINS; i++) if (sm[i] > sm[best]) best = i;
    let s = 0, w = 0, tot = 0;
    for (let i = 0; i < BINS; i++) tot += h[i];
    for (let i = Math.max(0, best - 3); i <= Math.min(BINS - 1, best + 3); i++) { s += h[i] * (i / 2 - 20); w += h[i]; }
    return { angle: w ? s / w : 0, strength: totalW ? w / totalW : 0, share: tot ? w / tot : 0 };
  };
  const [vl, vc, vr] = vert.map(peak);
  const allV = mk();
  for (const v of vert) for (let i = 0; i < BINS; i++) allV[i] += v[i];
  return { left: vl, center: vc, right: vr, vertical: peak(allV), horizontal: peak(horiz) };
}
