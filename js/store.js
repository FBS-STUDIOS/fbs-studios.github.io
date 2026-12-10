// Journal des photos analysées, stocké uniquement sur le téléphone (IndexedDB).

const DB = 'fbs-studio', STORE = 'photos';
let dbp = null;
const open = () => (dbp ||= new Promise((res, rej) => {
  const r = indexedDB.open(DB, 1);
  r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'id' });
  r.onsuccess = () => res(r.result);
  r.onerror = () => rej(r.error);
}));
const tx = async (mode, fn) => {
  const db = await open();
  return new Promise((res, rej) => {
    const t = db.transaction(STORE, mode);
    const out = fn(t.objectStore(STORE));
    t.oncomplete = () => res(out && out.result !== undefined ? out.result : out);
    t.onerror = () => rej(t.error);
  });
};

export const savePhoto = rec => tx('readwrite', s => s.put(rec));
export const getPhoto = id => tx('readonly', s => s.get(id));
export const deletePhoto = id => tx('readwrite', s => s.delete(id));
export async function listPhotos() {
  const all = await tx('readonly', s => s.getAll());
  return (all || []).sort((a, b) => b.date - a.date);
}

export const settings = {
  get(k, d = '') { const v = localStorage.getItem('fbs.' + k); return v === null ? d : v; },
  set(k, v) { localStorage.setItem('fbs.' + k, v); }
};
