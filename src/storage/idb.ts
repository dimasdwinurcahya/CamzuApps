import type { CursorEvent, Project } from "../model/types"

/**
 * Tiny promise wrapper over IndexedDB. The extension (offscreen recorder) and
 * the bundled editor share the same chrome-extension:// origin, so recordings
 * written by the recorder are readable by the editor.
 */

const DB_NAME = "cursorful"
const VERSION = 1

export interface RecordingMeta {
  id: string
  name: string
  createdAt: number
  duration: number
  screenKey: string
  webcamKey?: string
  micKey?: string
  webcamOffset: number
  micOffset: number
  width: number
  height: number
  events: CursorEvent[]
  pageTitle?: string
  pageUrl?: string
}

let dbPromise: Promise<IDBDatabase> | null = null

function open(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, VERSION)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains("blobs")) db.createObjectStore("blobs")
      if (!db.objectStoreNames.contains("recordings"))
        db.createObjectStore("recordings", { keyPath: "id" })
      if (!db.objectStoreNames.contains("projects"))
        db.createObjectStore("projects", { keyPath: "id" })
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
  return dbPromise
}

function tx<T>(
  store: string,
  mode: IDBTransactionMode,
  fn: (s: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  return open().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const t = db.transaction(store, mode)
        const req = fn(t.objectStore(store))
        t.oncomplete = () => resolve(req.result)
        t.onerror = () => reject(t.error ?? req.error)
        t.onabort = () => reject(t.error ?? new Error("Transaction aborted"))
      }),
  )
}

export const putBlob = (key: string, blob: Blob) =>
  tx("blobs", "readwrite", (s) => s.put(blob, key))
export const getBlob = (key: string) =>
  tx<Blob | undefined>("blobs", "readonly", (s) => s.get(key))
export const deleteBlob = (key: string) =>
  tx("blobs", "readwrite", (s) => s.delete(key))

export const putRecording = (r: RecordingMeta) =>
  tx("recordings", "readwrite", (s) => s.put(r))
export const getRecording = (id: string) =>
  tx<RecordingMeta | undefined>("recordings", "readonly", (s) => s.get(id))
export const listRecordings = () =>
  tx<RecordingMeta[]>("recordings", "readonly", (s) => s.getAll())
export const deleteRecording = (id: string) =>
  tx("recordings", "readwrite", (s) => s.delete(id))

export const putProject = (p: Project) =>
  tx("projects", "readwrite", (s) => s.put(p))
export const getProject = (id: string) =>
  tx<Project | undefined>("projects", "readonly", (s) => s.get(id))
export const listProjects = () =>
  tx<Project[]>("projects", "readonly", (s) => s.getAll())
export const deleteProject = (id: string) =>
  tx("projects", "readwrite", (s) => s.delete(id))

/** Remove a project and the media blobs it owns (recordings keep theirs). */
export async function deleteProjectAndMedia(p: Project) {
  await deleteProject(p.id)
  const rec = await getRecording(p.id)
  if (rec) return
  for (const k of [
    p.sources.screen,
    p.sources.webcam,
    p.sources.mic,
    p.style.background.customImage,
  ]) {
    if (k) await deleteBlob(k).catch(() => {})
  }
}

export async function deleteRecordingAndMedia(r: RecordingMeta) {
  await deleteRecording(r.id)
  const proj = await getProject(r.id)
  if (proj) return
  for (const k of [r.screenKey, r.webcamKey, r.micKey])
    if (k) await deleteBlob(k).catch(() => {})
}

export async function storageEstimate() {
  try {
    const e = await navigator.storage?.estimate?.()
    if (!e) return null
    return { usage: e.usage ?? 0, quota: e.quota ?? 0 }
  } catch {
    return null
  }
}
