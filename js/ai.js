// Avis IA (Claude), uniquement quand le téléphone a du réseau.
// La clé API reste sur le téléphone (localStorage) et part seulement vers api.anthropic.com.

const MODEL = 'claude-opus-5-5';

const SYSTEM = `Tu es le coach photo de K, photographe amateur qui tient le compte Instagram @fbsk1.visuals.
Le projet s'appelle "From Both Sides by K" : montrer chaque lieu sous deux angles opposés (lumière/ombre, accès/distance, monument/vie de quartier).
Les séries sont nommées comme "D.C. Series #004" ou "Paris Series #001". K retouche sur iPhone avec Snapseed.
Ton rôle : un avis franc et précis, comme un bon mentor. Pas de compliments creux, pas de jargon inutile.
Les mesures automatiques fournies sont fiables pour l'exposition et la netteté ; les angles des lignes sont des estimations.
Les réglages Snapseed utilisent les noms français de l'app (Réglage de l'image : Luminosité, Contraste, Saturation, Ambiance, Hautes lumières, Ombres, Chaleur ; Détails : Structure, Netteté ; Courbes ; Balance des blancs ; Recadrer ; Rotation ; Perspective ; Pinceau ; Retouche sélective ; Vignettage ; Noir et blanc ; Correcteur), avec des valeurs chiffrées entre −100 et +100.
Les captions sont en anglais, courtes (une ou deux phrases), dans le ton du compte, et se terminent par des hashtags dont #frombothsides et #k1.
Réponds en français, sauf les captions.`;

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['note', 'verdict', 'points_forts', 'a_ameliorer', 'recette', 'captions', 'prochaine_prise'],
  properties: {
    note: { type: 'number', description: 'Note sur 10, demi-points possibles' },
    verdict: { type: 'string', description: 'Une ou deux phrases' },
    points_forts: { type: 'array', items: { type: 'string' } },
    a_ameliorer: { type: 'array', items: { type: 'string' } },
    recette: {
      type: 'array',
      items: {
        type: 'object', additionalProperties: false, required: ['outil', 'reglage', 'pourquoi'],
        properties: { outil: { type: 'string' }, reglage: { type: 'string' }, pourquoi: { type: 'string' } }
      }
    },
    captions: { type: 'array', items: { type: 'string' } },
    prochaine_prise: { type: 'string', description: 'Un conseil concret pour la prochaine prise de vue' }
  }
};

let sdkPromise = null;
const loadSdk = () => (sdkPromise ||= import('https://esm.sh/@anthropic-ai/sdk').then(m => m.default));

export function imageToBase64(img, maxSide = 1568) {
  const w0 = img.naturalWidth, h0 = img.naturalHeight;
  const s = Math.min(1, maxSide / Math.max(w0, h0));
  const c = document.createElement('canvas');
  c.width = Math.round(w0 * s); c.height = Math.round(h0 * s);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.85).split(',')[1];
}

export async function askClaude({ apiKey, img, measures, local, exifText, context }) {
  if (!navigator.onLine) throw new Error('Pas de réseau : l\'avis IA sera possible dès que tu seras connecté.');
  const Anthropic = await loadSdk().catch(() => { throw new Error('Impossible de charger le module Claude (réseau ?).'); });
  const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true });

  const facts = {
    mesures: {
      luminosite_moyenne: Math.round(measures.mean), ecart_type: Math.round(measures.sd),
      hautes_lumieres_brulees_pct: +(measures.clipHigh * 100).toFixed(1), ombres_bouchees_pct: +(measures.clipLow * 100).toFixed(1),
      noir_et_blanc: measures.isBW, part_zone_vide_pct: Math.round(measures.skyFrac * 100),
      nettete_indice: Math.round(measures.sharp), format: `${measures.width}×${measures.height}`
    },
    analyse_locale: { note: local.global, notes_par_critere: local.scores, style: local.style },
    exif: exifText || 'inconnu',
    contexte_donne_par_K: context
  };

  const response = await client.beta.messages.create({
    model: MODEL,
    max_tokens: 16000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: 'high', format: { type: 'json_schema', schema: SCHEMA } },
    system: SYSTEM,
    messages: [{
      role: 'user',
      content: [
        { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: imageToBase64(img) } },
        { type: 'text', text: `Voici une photo que je veux publier. Mesures et contexte :\n${JSON.stringify(facts, null, 1)}\n\nDonne ton avis, une recette Snapseed dans l'ordre d'application (5 à 8 étapes), 3 captions et un conseil pour la prochaine prise de vue.` }
      ]
    }]
  });

  if (response.stop_reason === 'refusal') throw new Error('Claude n\'a pas pu analyser cette photo.');
  if (response.stop_reason === 'max_tokens') throw new Error('Réponse coupée, réessaie.');
  const text = response.content.filter(b => b.type === 'text').map(b => b.text).join('');
  try { return JSON.parse(text); }
  catch { throw new Error('Réponse illisible, réessaie.'); }
}

export function explainError(e) {
  const s = e && (e.status || (e.error && e.error.status));
  if (s === 401) return 'Clé API refusée : vérifie-la dans Réglages.';
  if (s === 429) return 'Trop de demandes d\'un coup : réessaie dans une minute.';
  if (s === 400 && /credit/i.test(e.message || '')) return 'Crédit API épuisé : recharge ton compte sur console.anthropic.com.';
  if (s === 529 || s === 503) return 'Claude est surchargé en ce moment : réessaie un peu plus tard.';
  return (e && e.message) || 'Erreur inconnue.';
}
