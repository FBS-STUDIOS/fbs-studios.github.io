// Aperçu approximatif de la retouche conseillée (pour se faire une idée avant Snapseed).

export function renderPreview(img, pv, interest = { x: 0.5, y: 0.5 }, skyTop = 0, maxSide = 1200) {
  const w0 = img.naturalWidth, h0 = img.naturalHeight;
  const s = Math.min(1, maxSide / Math.max(w0, h0));
  let W = Math.round(w0 * s), H = Math.round(h0 * s);

  // 1. Rotation avec recadrage pour ne pas voir de coins vides
  const rad = (pv.rotate || 0) * Math.PI / 180;
  const cos = Math.abs(Math.cos(rad)), sin = Math.abs(Math.sin(rad));
  const zoom = rad ? Math.max((W * cos + H * sin) / W, (W * sin + H * cos) / H) : 1;

  // 2. Recadrage 4:5 (portrait), centré horizontalement sur l'intérêt, en retirant du ciel si besoin
  let cw = W, ch = H, ox = 0, oy = 0;
  if (pv.crop45) {
    if (W / H > 0.8) { cw = Math.round(H * 0.8); ox = Math.round(Math.min(Math.max(interest.x * W - cw / 2, 0), W - cw)); }
    else {
      ch = Math.round(W / 0.8);
      const cut = H - ch;
      // on retire d'abord le ciel vide en haut, le reste en bas
      oy = Math.round(Math.min(cut, skyTop * H));
    }
  }
  const c = document.createElement('canvas');
  c.width = cw; c.height = ch;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.translate(-ox, -oy);
  ctx.translate(W / 2, H / 2);
  ctx.rotate(rad);
  ctx.scale(zoom, zoom);
  ctx.drawImage(img, -W / 2, -H / 2, W, H);
  ctx.setTransform(1, 0, 0, 1, 0, 0);

  // 3. Tons et couleurs
  const id = ctx.getImageData(0, 0, cw, ch);
  const d = id.data;
  const ex = 1 + (pv.exposure || 0) * 0.006;
  const ct = 1 + (pv.contrast || 0) / 100;
  const shd = (pv.shadows || 0) * 1.1, hil = (pv.highlights || 0) * 0.9;
  const wm = (pv.warmth || 0) * 0.5, sat = 1 + (pv.sat || 0) / 100;
  const vig = (pv.vignette || 0) / 100 * 0.7, sky = pv.skyDarken || 0;
  const cx = cw / 2, cy = ch / 2, rmax = Math.hypot(cx, cy);
  for (let y = 0; y < ch; y++) {
    const skyK = sky && y < ch * 0.5 ? 1 - sky * (1 - y / (ch * 0.5)) : 1;
    for (let x = 0; x < cw; x++) {
      const p = (y * cw + x) * 4;
      let r = d[p] * ex, g = d[p + 1] * ex, b = d[p + 2] * ex;
      const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      let add = 0;
      if (l < 128) add += shd * (1 - l / 128) ** 2;
      else add += hil * ((l - 128) / 127) ** 2;
      r += add; g += add; b += add;
      r = (r - 128) * ct + 128; g = (g - 128) * ct + 128; b = (b - 128) * ct + 128;
      r += wm; b -= wm;
      const l2 = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      if (pv.bw) { r = g = b = l2; }
      else if (sat !== 1) { r = l2 + (r - l2) * sat; g = l2 + (g - l2) * sat; b = l2 + (b - l2) * sat; }
      let k = skyK;
      if (vig) { const rr = Math.hypot(x - cx, y - cy) / rmax; k *= 1 - vig * rr * rr; }
      d[p] = r * k; d[p + 1] = g * k; d[p + 2] = b * k;
    }
  }
  ctx.putImageData(id, 0, 0);
  return c;
}
