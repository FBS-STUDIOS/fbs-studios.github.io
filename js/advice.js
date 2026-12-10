// Transforme les mesures en notes, avis et recette de retouche Snapseed.

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const r5 = x => Math.round(x / 5) * 5;
const fr = x => Math.abs(x).toFixed(1).replace('.', ',');

export function interpret(m, exif) {
  const forts = [], ameliorer = [], recipe = [], notes = [];
  const style = {};
  style.bw = m.isBW;
  style.night = m.mean < 70 && m.p50 < 45;
  style.lowkey = style.night || (m.mean < 85 && m.p50 < 70);
  style.lights = m.lightSpots > 0.01 || (style.night && m.p99 > 160);
  style.overcast = !style.night && m.skyMean !== null && m.skyMean > 150 && m.skyFrac > 0.12 && (m.skySat === null || m.skySat < 0.18);
  style.emptyFrac = m.skyFrac;
  const L = m.lines;
  style.architecture = L.vertical.strength > 0.05 || (L.left.strength + L.right.strength) > 0.05;

  // ---------- Exposition ----------
  let expo = 10;
  if (style.night) {
    if (m.clipLow > 0.5) { expo -= 3; ameliorer.push(`${Math.round(m.clipLow * 100)} % de l'image est du noir pur : sur un écran de téléphone, ces zones deviennent des aplats sans matière.`); }
    else if (m.clipLow > 0.3) { expo -= 1.5; notes.push(`Beaucoup de noir pur (${Math.round(m.clipLow * 100)} %) : c'est l'ambiance, mais garde un peu de matière dans les ombres.`); }
    else forts.push('Exposition de nuit maîtrisée : les lumières sont lisibles sans tout déboucher.');
    if (m.p99 < 140) { expo -= 1.5; ameliorer.push('Même les zones les plus claires restent ternes : il manque un vrai point de lumière.'); }
  } else {
    if (m.mean < 85) { expo -= 2.5; ameliorer.push('Photo globalement sous-exposée.'); }
    else if (m.mean > 175) { expo -= 2; ameliorer.push('Photo globalement surexposée, elle paraît délavée.'); }
    if (m.clipHigh > 0.02) { expo -= clamp(m.clipHigh * 100, 1, 4); ameliorer.push(`${(m.clipHigh * 100).toFixed(1)} % de hautes lumières brûlées (blanc pur, irrécupérable).`); }
    if (m.clipLow > 0.05) { expo -= clamp(m.clipLow * 40, 1, 3); ameliorer.push(`${Math.round(m.clipLow * 100)} % d'ombres bouchées (noir pur).`); }
    if (expo >= 9) forts.push('Bonne exposition : ni hautes lumières brûlées, ni ombres bouchées.');
  }

  // ---------- Contraste ----------
  let contr = 10;
  const range = m.p99 - m.p1;
  if (!style.night) {
    if (m.sd < 40) { contr -= 3.5; ameliorer.push('Image plate : peu d\'écart entre clairs et foncés.'); }
    else if (m.sd < 52) { contr -= 1.5; notes.push('Contraste un peu sage.'); }
    else if (m.sd > (m.isBW ? 95 : 88)) { contr -= 1; notes.push('Contraste très fort : vérifie qu\'il ne durcit pas les détails.'); }
    if (range < 170) { contr -= 2; ameliorer.push('Il manque un vrai noir et un vrai blanc : l\'image paraît grisâtre.'); }
    if (contr >= 9) forts.push('Contraste franc, les volumes ressortent.');
  } else {
    if (m.p99 - m.p50 > 120) { forts.push('Fort contraste entre les lumières et la nuit : c\'est ce qui donne l\'ambiance.'); }
    else { contr -= 2; ameliorer.push('La nuit manque de punch : les lumières ne se détachent pas assez du fond.'); }
  }

  // ---------- Couleur / tons ----------
  let color = 10;
  if (style.bw) {
    if (range >= 200) forts.push('Noir et blanc avec une vraie gamme de gris, du noir au blanc.');
    else { color -= 2.5; ameliorer.push('Noir et blanc un peu gris : creuse les noirs et ouvre les blancs.'); }
  } else {
    if (m.cast && !style.night) {
      if (m.cast.rb > 12) { color -= 1.5; notes.push('Dominante chaude (jaune/orangée) sur les zones neutres.'); }
      else if (m.cast.rb < -10) { color -= 1.5; notes.push('Dominante froide (bleutée) sur les zones neutres.'); }
      if (m.cast.g < -6) { color -= 1; notes.push('Légère dominante magenta (le gris tire vers le mauve).'); }
      else if (m.cast.g > 6) { color -= 1; notes.push('Légère dominante verte.'); }
    }
    if (!style.night && m.meanSat < 0.12) { color -= 1.5; notes.push('Couleurs très éteintes : soit tu les ravives, soit tu assumes le noir et blanc.'); }
    if (m.meanSat > 0.55 && !style.lights) { color -= 1.5; ameliorer.push('Couleurs très saturées, elles risquent de paraître artificielles.'); }
    if (style.overcast) { color -= 2; notes.push('Lumière plate de ciel couvert : les couleurs sortent ternes.'); }
    if (style.lights) forts.push('Belles lumières colorées dans la nuit.');
    if (color >= 9.5 && !style.lights && !style.night) forts.push('Couleurs justes, sans dominante marquée.');
  }

  // ---------- Netteté ----------
  let sharp = 10;
  const sh = m.sharp;
  if (sh < 350) { sharp = 4; ameliorer.push('Image floue : mise au point ratée ou bougé. Aucune retouche ne rattrapera vraiment ça.'); }
  else if (sh < 700) { sharp = 6.5; notes.push('Netteté moyenne.'); }
  else if (sh < 1200) { sharp = 8; }
  else { sharp = 10; forts.push('Image nette, les détails tiennent.'); }
  if (exif && exif.exposureTime && exif.focalLength) {
    const limit = 1 / (Math.max(exif.focal35 || exif.focalLength * 1.5, 1) * 1.2);
    if (exif.exposureTime > limit && sh < 1200) {
      notes.push(`Vitesse de ${exif.exposureTime >= 1 ? exif.exposureTime + ' s' : '1/' + Math.round(1 / exif.exposureTime)} à ${Math.round(exif.focalLength)} mm : risque de flou de bougé. Monte les ISO ou cale-toi.`);
      sharp = Math.min(sharp, 7);
    }
  }
  if (exif && exif.iso >= 3200) notes.push(`ISO ${exif.iso} : du bruit est probable dans les ombres, n'y pousse pas trop la Structure.`);

  // ---------- Lignes ----------
  let lines = 10;
  const conv = (L.left.strength > 0.012 && L.right.strength > 0.012) ? (L.left.angle - L.right.angle) / 2 : 0;
  let lean = 0, leanSure = false;
  if (style.architecture && L.center.strength > 0.02) { lean = L.center.angle; leanSure = true; }
  else if (style.architecture && L.vertical.strength > 0.04) { lean = L.vertical.angle; leanSure = true; }
  const allSameSign = [L.left, L.center, L.right].filter(v => v.strength > 0.012).every(v => Math.sign(v.angle) === Math.sign(lean) && Math.abs(v.angle) > 0.4);
  let horizonTilt = 0;
  if (!style.architecture && L.horizontal.strength > 0.03) horizonTilt = L.horizontal.angle;

  const perspective = conv > 2;
  if (perspective) {
    notes.push(`Contre-plongée : les verticales convergent vers le haut (environ ${fr(conv)}° de chaque côté).`);
    lines -= conv > 5 ? 1 : 2; // à mi-chemin, c'est le pire : ni droit ni franchement assumé
  }
  if (leanSure && Math.abs(lean) > 0.8) {
    const dir = lean > 0 ? 'droite' : 'gauche';
    if (allSameSign) {
      ameliorer.push(`L'image penche d'environ ${fr(lean)}° vers la ${dir}.`);
      lines -= clamp(Math.abs(lean), 1.5, 4);
    } else {
      notes.push(`L'axe principal penche d'environ ${fr(lean)}° vers la ${dir}.`);
      lines -= 1.5;
    }
  } else if (Math.abs(horizonTilt) > 0.6) {
    ameliorer.push(`L'horizon penche d'environ ${fr(horizonTilt)}°.`);
    lines -= clamp(Math.abs(horizonTilt) * 1.5, 1.5, 4);
  } else if (style.architecture && !perspective) {
    forts.push('Verticales droites : l\'architecture se tient.');
  }
  if (!style.architecture && L.horizontal.strength <= 0.03) lines = Math.max(lines, 8);

  // ---------- Composition ----------
  let compo = 10;
  const ix = m.interest.x, iy = m.interest.y;
  const thirds = [[1 / 3, 1 / 3], [2 / 3, 1 / 3], [1 / 3, 2 / 3], [2 / 3, 2 / 3]];
  const dThird = Math.min(...thirds.map(([x, y]) => Math.hypot(ix - x, iy - y)));
  const dCenter = Math.hypot(ix - 0.5, iy - 0.5);
  const edge = Math.min(ix, 1 - ix, iy, 1 - iy);
  const isSky = m.skyMean !== null && m.skyMean > 120;
  const emptyTxt = isSky ? 'du ciel' : 'faite de zones sombres uniformes';
  if (m.skyFrac > 0.5 && style.night) {
    compo -= 2;
    notes.push(`${Math.round(m.skyFrac * 100)} % de l'image est ${emptyTxt}. Ça peut être le propos (silhouettes, mystère), mais vérifie que le sujet se lit encore.`);
  } else if (m.skyFrac > 0.5) {
    compo -= 3.5;
    ameliorer.push(`${Math.round(m.skyFrac * 100)} % de l'image est ${emptyTxt} sans détail : soit tu recadres, soit ce vide doit devenir le sujet.`);
  } else if (m.skyFrac > 0.35 && style.overcast) {
    compo -= 2.5;
    notes.push(`Le ciel gris et vide prend ${Math.round(m.skyFrac * 100)} % du cadre : il n'apporte ${style.bw ? 'aucune matière' : 'ni couleur ni matière'}.`);
  } else if (m.skyFrac > 0.15 && m.skyFrac <= 0.35) {
    forts.push('Bon équilibre entre le sujet et l\'espace vide autour.');
  }
  if (edge < 0.12) { compo -= 2; ameliorer.push('Le centre d\'intérêt est collé au bord du cadre.'); }
  else if (dThird < 0.1) forts.push('La zone la plus contrastée tombe près d\'un point fort (règle des tiers).');
  else if (dCenter < 0.08 && Math.abs(m.balance) < 0.2) forts.push('Composition centrée et équilibrée : ça marche bien pour un sujet frontal.');
  if (Math.abs(m.balance) > 0.5) notes.push(`Le poids visuel est concentré à ${m.balance > 0 ? 'droite' : 'gauche'}.`);
  const portrait = m.aspect < 1;
  if (Math.abs(m.aspect - 4 / 5) > 0.03 && portrait) notes.push('Format 2:3 : Instagram le coupera. Recadre toi-même en 4:5 pour choisir ce qui reste.');
  if (!portrait && m.aspect > 1.05) notes.push('Format paysage : sur Instagram, un portrait 4:5 prend beaucoup plus de place à l\'écran.');

  // ---------- Recette Snapseed ----------
  const step = (outil, reglage, pourquoi) => recipe.push({ outil, reglage, pourquoi });
  const pv = { rotate: 0, crop45: false, exposure: 0, contrast: 0, shadows: 0, highlights: 0, warmth: 0, sat: 0, structure: 0, vignette: 0, bw: style.bw, skyDarken: 0 };

  if (perspective && style.architecture) {
    step('Perspective', `Inclinaison verticale (glisse vers le bas) jusqu'à ce que les verticales soient parallèles${leanSure && !allSameSign && Math.abs(lean) > 0.8 ? ', puis Rotation pour redresser l\'axe' : ''}`,
      'Effet carte postale propre. Autre option : assumer une contre-plongée encore plus forte à la prise de vue, pour que ça se voie comme un choix.');
  }
  if ((leanSure && Math.abs(lean) > 0.8 && allSameSign) || Math.abs(horizonTilt) > 0.6) {
    const a = Math.abs(lean) > 0.8 ? lean : horizonTilt;
    const sens = a > 0 ? 'sens inverse des aiguilles d\'une montre' : 'sens des aiguilles d\'une montre';
    step('Rotation', `${fr(a)}° dans le ${sens}`, 'Redresser l\'image avant tout le reste.');
    pv.rotate = -a;
  }
  if (portrait && Math.abs(m.aspect - 4 / 5) > 0.03) {
    const where = m.skyTop > 0.08 ? (isSky ? 'en retirant d\'abord le ciel vide en haut' : 'en retirant d\'abord le vide en haut') : 'en retirant plutôt du bas';
    step('Recadrer', `Format 5:4 tourné en portrait (4:5), ${where}`, 'Le format portrait maximal d\'Instagram.');
    pv.crop45 = true;
  }

  const tune = [];
  if (style.night) {
    const sh = m.clipLow > 0.5 ? 25 : m.clipLow > 0.3 ? 15 : 5;
    if (sh > 5) { tune.push(`Ombres +${sh}`); pv.shadows = sh; }
    if (m.p99 - m.p50 < 120) { tune.push('Contraste +15'); pv.contrast = 15; }
    if (m.p99 > 240) { tune.push('Hautes lumières −15'); pv.highlights = -15; }
  } else {
    if (m.mean < 95) { const v = r5(clamp((110 - m.mean) / 2, 5, 30)); tune.push(`Luminosité +${v}`); pv.exposure = v; }
    else if (m.mean > 170) { const v = r5(clamp((m.mean - 150) / 2, 5, 25)); tune.push(`Luminosité −${v}`); pv.exposure = -v; }
    if (m.clipHigh > 0.005 || (style.overcast && m.skyMean > 190)) { const v = r5(clamp(15 + m.clipHigh * 800, 20, 50)); tune.push(`Hautes lumières −${v}`); pv.highlights = -v; }
    if (m.clipLow > 0.02 || m.p5 < 12) { const v = r5(clamp(10 + m.clipLow * 300, 10, 35)); tune.push(`Ombres +${v}`); pv.shadows = v; }
    if (m.sd < 52 || range < 170) { const v = m.sd < 40 ? 25 : 15; tune.push(`Contraste +${v}`); pv.contrast = v; }
    else if (m.sd > (m.isBW ? 95 : 88)) { tune.push('Contraste −10'); pv.contrast = -10; }
    if (!style.bw && m.meanSat < 0.12) { tune.push('Ambiance +15'); pv.sat = 10; }
    else if (!style.bw && m.meanSat > 0.55 && !style.lights) { tune.push('Saturation −15'); pv.sat = -15; }
    if (!style.bw && m.cast) {
      if (m.cast.rb > 12) { tune.push('Chaleur −10'); pv.warmth = -10; }
      else if (m.cast.rb < -10) { tune.push('Chaleur +10'); pv.warmth = 10; }
    }
  }
  if (tune.length) step('Réglage de l\'image', tune.join(' · '), 'Les réglages de base, dans cet ordre.');
  if (!style.bw && !style.night && m.cast && Math.abs(m.cast.g) > 6) {
    step('Balance des blancs', `Teinte ${m.cast.g < 0 ? '+8 (vers le vert)' : '−8 (vers le magenta)'}`, 'Remettre les gris vraiment gris.');
  }
  if (style.architecture && !style.night && sharp >= 8) {
    step('Détails', 'Structure +20 · Netteté +10', 'Fait ressortir la pierre, les balcons et les ferronneries.');
    pv.structure = 20;
  } else if (sharp < 8) {
    step('Détails', 'Netteté +15 (pas plus)', 'Aide un peu, mais ne rattrape pas un vrai flou.');
  }
  if (style.overcast && m.skyFrac > 0.25) {
    if (style.bw) step('Pinceau', 'Exposition −0,3 sur le ciel', 'Un ciel légèrement assombri donne du poids au haut de l\'image au lieu d\'un blanc vide.');
    else step('Noir et blanc (à tester)', 'Filtre de couleur Orange ou Rouge, Contraste +20', 'Par ciel gris, les couleurs n\'apportent rien et le N&B fait ressortir la matière. Le filtre orange ou rouge fonce le ciel.');
    pv.skyDarken = 0.25;
  }
  if (style.bw && range < 200) step('Courbes', 'Petite courbe en S (baisse le quart bas, monte le quart haut)', 'Des noirs plus profonds et des blancs plus lumineux.');
  if (style.night && style.lights) step('Pinceau', 'Dodge & Burn +5 sur les sources lumineuses', 'Les lumières, c\'est ton sujet : fais-les briller un peu plus que le reste.');
  if ((dCenter < 0.15 || style.night) && !style.bw) { step('Vignettage', 'Luminosité extérieure −15', 'Ramène l\'œil vers le centre.'); pv.vignette = 15; }
  else if (style.bw) { step('Vignettage', 'Luminosité extérieure −10', 'Ramène l\'œil vers le sujet.'); pv.vignette = 10; }

  // ---------- Note globale ----------
  const scores = {
    exposition: clamp(expo, 1, 10), contraste: clamp(contr, 1, 10), couleur: clamp(color, 1, 10),
    nettete: clamp(sharp, 1, 10), lignes: clamp(lines, 1, 10), composition: clamp(compo, 1, 10)
  };
  const w = { exposition: 0.2, contraste: 0.15, couleur: 0.12, nettete: 0.18, lignes: 0.15, composition: 0.2 };
  let global = 0;
  for (const k in scores) global += scores[k] * w[k];
  global = 1 + 0.85 * (global - 1); // la technique seule ne fait pas une photo à 10
  global = Math.round(global * 2) / 2;

  const verdict = global >= 8 ? 'Techniquement prête à publier, quelques touches suffisent.'
    : global >= 7 ? 'Bonne base, une retouche ciblée la fera passer au niveau au-dessus.'
    : global >= 5.5 ? 'Il y a une photo dedans, mais elle demande du travail.'
    : 'Difficile à sauver par la retouche : à garder comme essai, ou à refaire.';

  // Conseils pour la prochaine prise de vue
  const prise = [];
  if (style.overcast) prise.push('Par ciel gris, cadre plus serré sur la façade, ou reviens à l\'heure dorée : une lumière rasante sculpte la pierre.');
  if (perspective && conv < 5) prise.push('Contre-plongée à mi-chemin : soit tu recules pour garder les verticales droites, soit tu te colles au mur et tu vises franchement le ciel.');
  if (style.night && m.clipLow > 0.5) prise.push('De nuit, expose pour les lumières puis remonte les ombres au développement. En RAW, tu gardes bien plus de matière.');
  if (sharp < 8) prise.push('Pour la netteté : une vitesse d\'au moins 1/(2 × focale) s, ou appuie-toi contre un mur.');
  if (!prise.length) prise.push('Essaie la même scène « de l\'autre côté » : un autre angle, une autre heure, un passant dans le cadre. C\'est l\'esprit From Both Sides.');

  return { scores, global, verdict, forts, ameliorer, notes, recipe, style, preview: pv, prise };
}

export const SCORE_LABELS = {
  exposition: 'Exposition', contraste: 'Contraste', couleur: 'Couleur', nettete: 'Netteté', lignes: 'Lignes', composition: 'Composition'
};
