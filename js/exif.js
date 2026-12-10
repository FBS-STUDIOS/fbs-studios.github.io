// Lecture minimale des métadonnées EXIF d'un JPEG (appareil, ISO, vitesse, ouverture, focale).
// Tout se fait sur le téléphone, rien n'est envoyé.

const TAGS = {
  0x010f: 'make', 0x0110: 'model', 0x0112: 'orientation', 0x8769: 'exifPointer',
  0x829a: 'exposureTime', 0x829d: 'fNumber', 0x8827: 'iso', 0x9003: 'dateTaken',
  0x920a: 'focalLength', 0xa405: 'focal35', 0xa434: 'lens'
};

export async function readExif(file) {
  try {
    const buf = await file.slice(0, 256 * 1024).arrayBuffer();
    const v = new DataView(buf);
    if (v.getUint16(0) !== 0xffd8) return null;
    let off = 2;
    while (off + 4 < v.byteLength) {
      const marker = v.getUint16(off);
      const len = v.getUint16(off + 2);
      if (marker === 0xffe1 && v.getUint32(off + 4) === 0x45786966) return parseTiff(v, off + 10);
      if ((marker & 0xff00) !== 0xff00) break;
      off += 2 + len;
    }
  } catch (e) { /* pas d'EXIF lisible */ }
  return null;
}

function parseTiff(v, start) {
  const le = v.getUint16(start) === 0x4949;
  const u16 = o => v.getUint16(start + o, le);
  const u32 = o => v.getUint32(start + o, le);
  const out = {};
  const readIfd = (ifdOff) => {
    const n = u16(ifdOff);
    for (let i = 0; i < n; i++) {
      const e = ifdOff + 2 + i * 12;
      const name = TAGS[u16(e)];
      if (!name) continue;
      const type = u16(e + 2), count = u32(e + 4);
      const valOff = (type === 5 || type === 10 || (type === 2 && count > 4)) ? u32(e + 8) : e + 8;
      if (type === 2) {
        let s = '';
        for (let k = 0; k < count - 1; k++) s += String.fromCharCode(v.getUint8(start + valOff + k));
        out[name] = s.trim();
      } else if (type === 3) out[name] = u16(valOff);
      else if (type === 4) out[name] = u32(valOff);
      else if (type === 5 || type === 10) {
        const num = u32(valOff), den = u32(valOff + 4);
        out[name] = den ? num / den : 0;
      }
    }
  };
  readIfd(u32(4));
  if (out.exifPointer) readIfd(out.exifPointer);
  delete out.exifPointer;
  return Object.keys(out).length ? out : null;
}

export function formatExif(x) {
  if (!x) return '';
  const parts = [];
  if (x.model) parts.push(x.model.startsWith(x.make || '#') ? x.model : [x.make, x.model].filter(Boolean).join(' '));
  if (x.focalLength) parts.push(Math.round(x.focalLength) + ' mm');
  if (x.fNumber) parts.push('f/' + (+x.fNumber.toFixed(1)));
  if (x.exposureTime) parts.push(x.exposureTime >= 1 ? x.exposureTime + ' s' : '1/' + Math.round(1 / x.exposureTime) + ' s');
  if (x.iso) parts.push('ISO ' + x.iso);
  return parts.join(' · ');
}
