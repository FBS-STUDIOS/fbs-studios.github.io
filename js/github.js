// Publication d'une photo sur le blog : envoi dans le dépôt GitHub du blog.
// Le jeton GitHub reste sur le téléphone et part seulement vers api.github.com.

const API = 'https://api.github.com';

function headers(token) {
  return { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
}
const b64FromBytes = bytes => {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
};
const b64FromText = t => b64FromBytes(new TextEncoder().encode(t));
const textFromB64 = b => new TextDecoder().decode(Uint8Array.from(atob(b.replace(/\s/g, '')), c => c.charCodeAt(0)));

// Auteur des commits faits depuis le téléphone : l'adresse anonyme GitHub, jamais l'e-mail du compte
const AUTHOR = { name: 'KDWann1', email: 'KDWann1@users.noreply.github.com' };
async function gh(method, url, token, body) {
  if (body && (method === 'PUT' || method === 'DELETE') && url.includes('/contents/')) body = { ...body, author: AUTHOR, committer: AUTHOR };
  const r = await fetch(API + url, { method, headers: headers(token), body: body ? JSON.stringify(body) : undefined });
  if (!r.ok) {
    const e = new Error((await r.json().catch(() => ({}))).message || r.statusText);
    e.status = r.status;
    throw e;
  }
  return r.status === 204 ? null : r.json();
}

export function blogUrl(repo) {
  const [owner, name] = (repo || '').split('/');
  if (!owner || !name) return '';
  return name.toLowerCase() === owner.toLowerCase() + '.github.io' ? `https://${name.toLowerCase()}/` : `https://${owner.toLowerCase()}.github.io/${name}/`;
}

export async function checkAccess({ token, repo }) {
  const r = await gh('GET', `/repos/${repo}`, token);
  if (!r.permissions || !r.permissions.push) throw Object.assign(new Error('Ce jeton ne peut pas écrire dans ' + repo), { status: 403 });
  return r;
}

// Envoie (ou remplace) un fichier binaire dans le dépôt
async function putFile(token, repo, path, blob, message) {
  let sha;
  try { sha = (await gh('GET', `/repos/${repo}/contents/${path}`, token)).sha; } catch (e) { if (e.status !== 404) throw e; }
  await gh('PUT', `/repos/${repo}/contents/${path}`, token, {
    message, content: b64FromBytes(new Uint8Array(await blob.arrayBuffer())), ...(sha ? { sha } : {})
  });
}
const slug = s => (s || '').toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-');

// post : { id, date, series, number, place, title, text, camera, width, height }
// blob = photo publiée (la version finale)
export async function publishPost({ token, repo, blob, post }) {
  const path = `photos/${post.id}.jpg`;
  await putFile(token, repo, path, blob, `Photo : ${post.title || post.id}`);
  const entry = { ...post, image: path };
  await writePosts(token, repo, list => [entry, ...list.filter(p => p.id !== entry.id)], `Journal : ${post.title || post.id}`);
  return blogUrl(repo) + (entry.series ? '#serie=' + slug(entry.series).replace(/^-|-$/g, '') : '#photos');
}

// Lit un fichier JSON directement dans le dépôt (toujours à jour, contrairement au site qui met ~1 min)
async function readJson(token, repo, path) {
  try {
    const cur = await gh('GET', `/repos/${repo}/contents/${path}?t=${Date.now()}`, token);
    return { sha: cur.sha, list: JSON.parse(textFromB64(cur.content)) };
  } catch (e) { if (e.status === 404) return { sha: null, list: [] }; throw e; }
}
// Modifie un fichier JSON ; on relit et on réessaie si le fichier a bougé entre-temps
async function writeJson(token, repo, path, mutate, message) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const { sha, list } = await readJson(token, repo, path);
    const next = mutate(list);
    try {
      await gh('PUT', `/repos/${repo}/contents/${path}`, token, {
        message, content: b64FromText(JSON.stringify(next, null, 1) + '\n'), ...(sha ? { sha } : {})
      });
      return next;
    } catch (e) { if (e.status !== 409 && e.status !== 422) throw e; }
  }
  throw new Error('Le blog a été modifié en même temps, réessaie.');
}
const readPosts = (token, repo) => readJson(token, repo, 'posts.json');
const writePosts = (token, repo, mutate, message) => writeJson(token, repo, 'posts.json', mutate, message);

// Récit des séries : series.json = [{ name, story, cover }]
export async function listSeries({ token, repo }) {
  return (await readJson(token, repo, 'series.json')).list;
}
export async function saveSeries({ token, repo, name, story, cover }) {
  return writeJson(token, repo, 'series.json', l => [...l.filter(x => x.name !== name), { name, story, cover }], `Série : ${name}`);
}

// Page d'accueil et textes libres : site.json = { tagline, about, theme, texts: [{ id, date, title, body }] }
export async function getSite({ token, repo }) {
  const { list } = await readJson(token, repo, 'site.json');
  return Array.isArray(list) ? {} : list;
}
export async function saveSite({ token, repo, mutate, message }) {
  return writeJson(token, repo, 'site.json', s => mutate(Array.isArray(s) ? {} : s), message);
}

// Modifications groupées (séries, ordre) en une seule écriture
export const editPosts = ({ token, repo, mutate, message }) => writePosts(token, repo, mutate, message);
export const editSeries = ({ token, repo, mutate, message }) => writeJson(token, repo, 'series.json', mutate, message);
export const uploadImage = ({ token, repo, path, blob, message }) => putFile(token, repo, path, blob, message);

export async function listPosts({ token, repo }) {
  return (await readPosts(token, repo)).list;
}

// changes : champs texte à remplacer ; blob : nouvelle photo affichée (facultatif)
export async function updatePost({ token, repo, id, changes, blob }) {
  const { list } = await readPosts(token, repo);
  const old = list.find(p => p.id === id);
  if (!old) throw Object.assign(new Error('Cet article n\'existe plus sur le blog.'), { status: 410 });
  if (blob) await putFile(token, repo, old.image, blob, `Photo remplacée : ${changes.title || old.title || id}`);
  const stamp = blob ? { v: Date.now() } : {};
  return writePosts(token, repo, l => l.map(p => p.id === id ? { ...p, ...changes, ...stamp } : p), `Journal modifié : ${changes.title || old.title || id}`);
}

export async function deletePost({ token, repo, id }) {
  const { list } = await readPosts(token, repo);
  const old = list.find(p => p.id === id);
  if (!old) return list;
  const next = await writePosts(token, repo, l => l.filter(p => p.id !== id), `Journal : suppression de ${old.title || id}`);
  for (const path of [old.image, old.before].filter(Boolean)) {
    try {
      const f = await gh('GET', `/repos/${repo}/contents/${path}`, token);
      await gh('DELETE', `/repos/${repo}/contents/${path}`, token, { message: `Photo supprimée : ${old.title || id}`, sha: f.sha });
    } catch (e) { if (e.status !== 404) throw e; }
  }
  return next;
}

export function explainGhError(e) {
  if (!navigator.onLine) return 'Pas de réseau : publie quand tu seras connecté.';
  if (e.status === 401) return 'Jeton GitHub refusé ou expiré : recrée-le et colle-le dans les réglages (appui long sur le logo).';
  if (e.status === 403) return 'Ce jeton n\'a pas le droit d\'écrire dans le dépôt du blog (permission Contents : Read and write).';
  if (e.status === 404) return 'Dépôt du blog introuvable : vérifie son nom dans les réglages (appui long sur le logo) (ex. FBS-STUDIOS/from-both-sides-photography).';
  return e.message || 'Erreur inconnue.';
}
