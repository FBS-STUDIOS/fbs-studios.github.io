// Transforme les mesures en notes, avis et recette de retouche Snapseed.

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const r5 = x => Math.round(x / 5) * 5;
const fr = x => Math.abs(x).toFixed(1).replace('.', ',');

export function interpret(m, exif, subject) {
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

  // ---------- Recette Snapseed : chaque valeur est calculée depuis la photo ----------
  const step = (outil, reglage, pourquoi) => recipe.push({ outil, reglage, pourquoi });
  const pv = { rotate: 0, crop45: false, exposure: 0, contrast: 0, shadows: 0, highlights: 0, warmth: 0, sat: 0, structure: 0, vignette: 0, bw: style.bw, skyDarken: 0 };
  const Z = m.zones || {}, K = m.colors || { skin: 0, green: 0, blue: 0, gold: 0 };
  const subj = subject || guessSubject(style, m);
  const people = subj === 'personnes', nature = subj === 'nature', street = subj === 'rue', lightsSubj = subj === 'lumieres';
  const archi = subj === 'architecture' || subj === 'monument';
  const sg = v => (v > 0 ? '+' : '−') + Math.abs(v);
  const pos = (x, y) => {
    const v = y < 0.36 ? 'en haut' : y > 0.64 ? 'en bas' : 'au milieu';
    const h = x < 0.36 ? 'à gauche' : x > 0.64 ? 'à droite' : (v === 'au milieu' ? '' : 'au centre');
    return v === 'au milieu' && !h ? 'au centre' : `${v}${h ? ' ' + h : ''}`;
  };
  const pct = x => Math.round(x * 100) + ' %';

  // 1. Géométrie
  if (perspective && style.architecture) {
    step('Perspective', `Inclinaison verticale vers le bas, jusqu'à annuler les ${fr(conv)}° de convergence de chaque côté${leanSure && !allSameSign && Math.abs(lean) > 0.8 ? `, puis Rotation de ${fr(lean)}°` : ''}`,
      conv > 5 ? `Convergence forte (${fr(conv)}°) : corriger va beaucoup rogner les bords. Tu peux aussi la garder comme un choix assumé.` : `Une convergence de ${fr(conv)}° paraît accidentelle : redresse-la complètement.`);
  }
  if ((leanSure && Math.abs(lean) > 0.8 && allSameSign) || Math.abs(horizonTilt) > 0.6) {
    const a = Math.abs(lean) > 0.8 ? lean : horizonTilt;
    step('Rotation', `${fr(a)}° dans le sens ${a > 0 ? 'inverse des aiguilles d\'une montre' : 'des aiguilles d\'une montre'}`, `${Math.abs(lean) > 0.8 ? 'Les verticales' : 'L\'horizon'} penchent de ${fr(a)}° : à redresser avant tout le reste.`);
    pv.rotate = -a;
  }

  // 2. Recadrage 4:5 : on retire d'abord le vide, puis on place le sujet
  const ar = m.aspect;
  if (ar < 0.78) {
    const f = 1 - ar / 0.8; // part de la hauteur à retirer
    let top = Math.min(f, m.skyTop || 0), bot = Math.min(f - top, m.emptyBottom || 0);
    let rest = f - top - bot;
    if (rest > 0) { const k = clamp((m.interest.y - 0.33) / 0.34, 0, 1); top += rest * k; bot += rest * (1 - k); }
    step('Recadrer', `Format 4:5 (5:4 tourné) : retire environ ${pct(top)} en haut et ${pct(bot)} en bas`,
      (m.skyTop || 0) > 0.05 ? `Les ${pct(m.skyTop)} du haut sont du ${isSky ? 'ciel' : 'vide'} sans détail : c'est là qu'on coupe d'abord.` : `Le sujet est ${pos(m.interest.x, m.interest.y)} : on le garde vers un tiers de la hauteur.`);
    pv.crop45 = true;
  } else if (ar > 1.05) {
    const keep = 0.8 / ar, f = 1 - keep;
    const left = clamp(m.interest.x - keep / 2, 0, f);
    step('Recadrer', `Format 4:5 dans le paysage : garde la bande de ${pct(keep)} de large autour du sujet (retire ${pct(left)} à gauche, ${pct(f - left)} à droite)`,
      `Le sujet est ${pos(m.interest.x, m.interest.y)}. Ou garde le paysage complet si la largeur est le propos.`);
  }

  // 3. Réglages de base, proportionnels aux mesures
  const tune = [], why = [];
  if (!style.night) {
    const ref = people && K.skinMean ? K.skinMean + 15 : (m.skyFrac > 0.2 && Z.ground != null ? Z.ground + 8 : m.mean);
    const target = style.bw ? 125 : people ? 135 : nature ? 118 : 122;
    let v = Math.round(clamp((target - ref) / 1.6, -40, 40));
    if (Math.abs(v) >= 4) { tune.push(`Luminosité ${sg(v)}`); pv.exposure = v; why.push(people && K.skinMean ? `visages à ${Math.round(K.skinMean)}/255` : `luminosité moyenne ${Math.round(m.mean)}/255`); }
  }
  if (!style.night) {
    const target = people ? 56 : style.bw ? 72 : nature ? 60 : street ? 66 : 64;
    const d = target - m.sd;
    const v = Math.round(d > 0 ? clamp(d * 0.9, 0, 40) : d < -15 ? clamp((d + 15) * 0.6, -20, 0) : 0);
    if (Math.abs(v) >= 5) { tune.push(`Contraste ${sg(v)}`); pv.contrast = v; why.push(`contraste mesuré ${Math.round(m.sd)} pour ${target} visé`); }
  } else if (m.p99 - m.p50 < 120) {
    const v = Math.round(clamp((120 - (m.p99 - m.p50)) * 0.4, 8, 30)); tune.push(`Contraste +${v}`); pv.contrast = v; why.push('lumières trop proches du fond');
  }
  {
    let v = 0;
    if (m.p99 > 232 || m.clipHigh > 0.003) v = (m.p99 - 225) * 1.3 + m.clipHigh * 700;
    if (style.overcast && m.skyMean > 185) v = Math.max(v, (m.skyMean - 170) * 0.6);
    if (style.night && m.p99 > 240) v = Math.max(v, (m.p99 - 230) * 1.5);
    v = Math.round(clamp(v, 0, 60));
    if (v >= 5) { tune.push(`Hautes lumières −${v}`); pv.highlights = -v; why.push(m.clipHigh > 0.003 ? `${(m.clipHigh * 100).toFixed(1)} % de blancs brûlés` : `clairs à ${Math.round(Math.max(m.p99, m.skyMean || 0))}/255`); }
  }
  {
    let v = style.night ? m.clipLow * 45 : (m.p5 < 18 ? (18 - m.p5) * 1.4 : 0) + m.clipLow * 90;
    if (people && K.skinMean && K.skinMean < 100) v = Math.max(v, (100 - K.skinMean) * 0.5);
    v = Math.round(clamp(v, 0, 45));
    if (v >= 5) { tune.push(`Ombres +${v}`); pv.shadows = v; why.push(m.clipLow > 0.02 ? `${pct(m.clipLow)} de noir pur` : `ombres à ${m.p5}/255`); }
  }
  if (!style.bw) {
    const target = nature ? 0.34 : people ? 0.24 : lightsSubj ? m.meanSat : street ? 0.26 : 0.28;
    const d = target - m.meanSat;
    if (d > 0.04) { const v = Math.round(clamp(d * 90, 5, 35)); tune.push(`Ambiance +${v}`); pv.sat = Math.round(v * 0.7); why.push(`couleurs à ${pct(m.meanSat)} de saturation`); }
    else if (d < -0.12 && !lightsSubj) { const v = Math.round(clamp(-d * 60, 5, 30)); tune.push(`Saturation −${v}`); pv.sat = -v; why.push(`couleurs à ${pct(m.meanSat)}, trop poussées`); }
    if (m.cast && !style.night) {
      let w = Math.round(clamp(-m.cast.rb * 0.9, -25, 25));
      if (people && w < 0) w = Math.round(w / 2); // ne pas refroidir la peau
      if (nature && K.gold > 0.05 && w < 0) w = 0; // lumière dorée voulue
      if (Math.abs(w) >= 4) { tune.push(`Chaleur ${sg(w)}`); pv.warmth = w; why.push(`dominante ${m.cast.rb > 0 ? 'chaude' : 'froide'} (${fr(m.cast.rb)})`); }
    }
  }
  if (tune.length) step('Réglage de l\'image', tune.join(' · '), why.length ? 'Mesuré sur ta photo : ' + why.join(', ') + '.' : '');
  if (!style.bw && !style.night && m.cast && Math.abs(m.cast.g) > 5) {
    const t = Math.round(clamp(-m.cast.g * 1.2, -20, 20));
    step('Balance des blancs', `Teinte ${sg(t)}`, `Les gris tirent vers le ${m.cast.g < 0 ? 'magenta' : 'vert'} (${fr(m.cast.g)}).`);
  }

  // 4. Détails, selon le sujet et la texture déjà présente
  {
    const tex = clamp((m.sharpMed || 400) / 900, 0, 1); // 0 = lisse, 1 = déjà très texturé
    let st = 0;
    if (people) st = 0;
    else if (archi || (style.architecture && !nature)) st = 15 + (1 - tex) * 20;
    else if (nature) st = 8 + (1 - tex) * 12;
    else if (street) st = 6 + (1 - tex) * 10;
    if (style.night || (exif && exif.iso >= 3200)) st = Math.min(st, 8);
    st = Math.round(st);
    const ns = Math.round(clamp(sharp >= 8 ? 6 + (1 - tex) * 10 : 15, 0, 20));
    const parts = [st >= 4 ? `Structure +${st}` : null, `Netteté +${ns}`].filter(Boolean);
    step('Détails', parts.join(' · '),
      people ? 'Pas de Structure sur un portrait : elle durcit la peau. Juste un peu de netteté.' :
      sharp < 8 ? 'Netteté moyenne : ça aide un peu, sans rattraper un vrai flou.' :
      `Texture ${tex > 0.6 ? 'déjà riche, on dose léger' : 'assez douce, on peut la faire ressortir'}${style.night || (exif && exif.iso >= 3200) ? ' (prudence : bruit dans les ombres)' : ''}.`);
    pv.structure = st;
  }

  // 5. Le sujet : visages, végétation, ou zone d'intérêt
  if (people && K.skin > 0.01 && K.skinAt) {
    step('Portrait', `Visage ${pos(K.skinAt.x, K.skinAt.y)} : Projecteur +${Math.round(clamp((130 - (K.skinMean || 120)) / 3, 5, 25))} · Lissage de la peau 1 · Éclat des yeux +15`,
      `Peau détectée sur ${pct(K.skin)} de l'image, à ${Math.round(K.skinMean)}/255 de luminosité : on éclaire le visage sans le figer.`);
  } else if (nature && K.green > 0.08) {
    const v = Math.round(clamp((0.4 - m.meanSat) * 60, 5, 20));
    step('Retouche sélective', `Point sur la végétation : Saturation +${v}${K.greenMean < 90 ? ` · Luminosité +${Math.round(clamp((100 - K.greenMean) / 3, 5, 15))}` : ''}`,
      `La végétation occupe ${pct(K.green)} de l'image${K.greenMean < 90 ? ', un peu sombre' : ''} : on la fait vivre sans toucher au reste.`);
  } else if (Z.subject != null && !style.night) {
    const d = Math.round(Z.subject - (Z.ground != null ? Z.ground : m.mean));
    if (d < -8) step('Retouche sélective', `Point ${pos(m.interest.x, m.interest.y)} : Luminosité +${Math.round(clamp(-d / 2, 5, 25))} · Contraste +10`,
      `Le sujet est ${-d} points plus sombre que le reste de la scène : l'œil doit y aller en premier.`);
  }
  if (style.night && style.lights) {
    step('Pinceau', `Dodge & Burn +${m.p99 < 200 ? 10 : 5} sur les sources lumineuses`, `Les lumières plafonnent à ${m.p99}/255 : fais-les briller un peu plus que le reste.`);
  }

  // 6. Ciel et grandes zones claires
  if (m.skyFrac > 0.2 && m.skyMean > 150 && !style.night) {
    const e = clamp((m.skyMean - 150) / 150, 0.1, 0.7);
    step('Pinceau', `Exposition −${fr(Math.round(e * 10) / 10)} sur le ciel`, `Le ciel prend ${pct(m.skyFrac)} du cadre à ${Math.round(m.skyMean)}/255 : l'assombrir donne du poids au haut de l'image.`);
    pv.skyDarken = e * 0.6;
  } else if (nature && Z.top != null && Z.bottom != null && Z.top - Z.bottom > 60) {
    const v = Math.round(clamp((Z.top - Z.bottom - 40) / 3, 10, 40));
    step('HDR Scape', `Style Nature, Force ${v}`, `Le haut de l'image est ${Math.round(Z.top - Z.bottom)} points plus clair que le bas : on rapproche les deux.`);
  }
  if (!style.bw && (style.overcast || (m.meanSat < 0.12 && !nature))) {
    const filt = K.blue > 0.08 ? 'Rouge (fonce le ciel bleu)' : people ? 'Orange (adoucit la peau)' : nature ? 'Vert (éclaircit le feuillage)' : 'Orange';
    step('Noir et blanc (à tester)', `Filtre ${filt} · Contraste +${Math.round(clamp((70 - m.sd) * 0.8, 10, 30))}`, style.overcast ? 'Par ciel gris, les couleurs n\'apportent rien : le N&B fait ressortir la matière.' : `Couleurs très éteintes (${pct(m.meanSat)}) : le N&B peut être plus fort.`);
  }
  if (style.bw && range < 205) {
    const d = Math.round(clamp((220 - range) / 4, 5, 20));
    step('Courbes', `Courbe en S : point bas −${d}, point haut +${d}`, `Les gris vont de ${m.p1} à ${m.p99} sur 255 : il manque ${Math.round(255 - range)} points de gamme.`);
  }
  if (style.bw && street) step('Grain du film', `Grain ${Math.round(clamp(m.sd / 4, 10, 25))}, style neutre`, 'Un léger grain donne la matière d\'un tirage de rue argentique.');

  // 7. Vignettage : seulement si les bords attirent autant l'œil que le centre
  if (Z.border != null && Z.center != null) {
    const d = Z.border - Z.center; // bords plus clairs que le centre = l'œil s'échappe
    if (d > -15) {
      const v = Math.round(clamp((d + 20) * 0.5, 5, 30));
      step('Vignettage', `Luminosité extérieure −${v}, centre sur le sujet (${pos(m.interest.x, m.interest.y)})`, d > 0 ? `Les bords sont ${Math.round(d)} points plus clairs que le centre : ils tirent l'œil hors de l'image.` : 'Les bords sont presque aussi clairs que le centre.');
      pv.vignette = v;
    }
  }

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

// Sujet probable de la photo (modifiable dans l'app)
export function guessSubject(style, m) {
  const K = (m && m.colors) || {};
  // « Personnes » n'est jamais deviné : la pierre beige ou les lumières rouges ressemblent trop à de la peau
  if (style.night && style.lights && !style.architecture) return 'lumieres';
  if (K.green > 0.22 && !(style.architecture && K.green < 0.35)) return 'nature';
  if (style.night) return 'rue';
  if (style.architecture) return 'architecture';
  return 'rue';
}

export const SCORE_LABELS = {
  exposition: 'Exposition', contraste: 'Contraste', couleur: 'Couleur', nettete: 'Netteté', lignes: 'Lignes', composition: 'Composition'
};
