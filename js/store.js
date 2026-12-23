// Videoteca en IndexedDB: metadatos y archivos por separado para listar rápido
let db; const mem = new Map();
const req = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
async function open() {
  if (db) return db; const r = indexedDB.open('rebobina', 1);
  r.onupgradeneeded = () => { r.result.createObjectStore('meta', { keyPath: 'id' }); r.result.createObjectStore('file'); };
  return db = await req(r);
}
export async function add(meta, blob) {
  try {
    const t = (await open()).transaction(['meta', 'file'], 'readwrite');
    t.objectStore('meta').put(meta); t.objectStore('file').put(blob, meta.id);
    await new Promise((ok, no) => { t.oncomplete = ok; t.onerror = t.onabort = () => no(t.error); }); return true;
  } catch { mem.set(meta.id, { meta, blob }); return false; }
}
export async function list() {
  let a = []; try { a = await req((await open()).transaction('meta').objectStore('meta').getAll()); } catch {}
  return [...a, ...[...mem.values()].map(x => x.meta)].sort((x, y) => y.at - x.at);
}
export async function file(id) { return mem.get(id)?.blob || req((await open()).transaction('file').objectStore('file').get(id)); }
export async function mark(meta) { if (mem.has(meta.id)) return; try { await req((await open()).transaction('meta', 'readwrite').objectStore('meta').put(meta)); } catch {} }
export async function del(id) { if (mem.delete(id)) return; const t = (await open()).transaction(['meta', 'file'], 'readwrite'); t.objectStore('meta').delete(id); await req(t.objectStore('file').delete(id)); }
