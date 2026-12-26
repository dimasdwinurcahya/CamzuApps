import { getToken, invalidateToken } from "./googleAuth"

const API = "https://www.googleapis.com/drive/v3"
const UPLOAD = "https://www.googleapis.com/upload/drive/v3/files"
/** Must be a multiple of 256 KiB. */
export const CHUNK = 8 * 1024 * 1024
const FOLDER_KEY = "cursorful:drive-folder"
const MAX_RETRIES = 5

export class DriveError extends Error {
  constructor(message: string, readonly status = 0) {
    super(message)
  }
}

type Fetch = typeof fetch
export interface DriveDeps {
  fetch: Fetch
  token: (interactive?: boolean) => Promise<string>
  invalidate: () => void
  sleep: (ms: number) => Promise<void>
}
const defaults: DriveDeps = {
  fetch: (...a) => fetch(...a),
  token: getToken,
  invalidate: invalidateToken,
  sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
}

async function errorOf(res: Response) {
  let reason = ""
  let message = `Google Drive error ${res.status}`
  try {
    const j = await res.json()
    reason = j?.error?.errors?.[0]?.reason ?? j?.error?.status ?? ""
    message = j?.error?.message ?? message
  } catch {
    /* not JSON */
  }
  if (reason === "storageQuotaExceeded" || /quota/i.test(message))
    return new DriveError("Your Google Drive is full. Free up space and try again.", res.status)
  return new DriveError(message, res.status)
}

/** Authorized request with one silent token refresh on 401. */
async function call(d: DriveDeps, url: string, init: RequestInit = {}, signal?: AbortSignal) {
  for (let attempt = 0; ; attempt++) {
    const token = await d.token(attempt === 0)
    const res = await d.fetch(url, {
      ...init,
      signal,
      headers: { ...(init.headers as Record<string, string>), Authorization: `Bearer ${token}` },
    })
    if (res.status === 401 && attempt === 0) {
      d.invalidate()
      continue
    }
    return res
  }
}

async function folderId(d: DriveDeps, signal?: AbortSignal) {
  const known = localStorage.getItem(FOLDER_KEY)
  if (known) {
    const r = await call(d, `${API}/files/${known}?fields=id,trashed`, {}, signal)
    if (r.ok && !(await r.json()).trashed) return known
  }
  const r = await call(
    d,
    `${API}/files?fields=id`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Camzu", mimeType: "application/vnd.google-apps.folder" }),
    },
    signal,
  )
  if (!r.ok) throw await errorOf(r)
  const { id } = await r.json()
  localStorage.setItem(FOLDER_KEY, id)
  return id as string
}

/** Bytes the server has already received for a resumable session. */
async function committed(d: DriveDeps, session: string, total: number, signal?: AbortSignal) {
  const r = await call(d, session, { method: "PUT", headers: { "Content-Range": `bytes */${total}` } }, signal)
  if (r.status === 200 || r.status === 201) return { done: (await r.json()).id as string, offset: total }
  const range = r.headers.get("Range")
  return { done: null, offset: range ? Number(range.split("-")[1]) + 1 : 0 }
}

/**
 * Resumable upload in CHUNK-sized pieces. Retries network/5xx errors with
 * backoff and resumes from the server's committed offset.
 */
export async function uploadResumable(
  blob: Blob,
  name: string,
  onProgress: (sent: number, total: number) => void,
  signal?: AbortSignal,
  deps: Partial<DriveDeps> = {},
): Promise<string> {
  const d = { ...defaults, ...deps }
  const parent = await folderId(d, signal).catch(() => null)
  const total = blob.size
  const mimeType = blob.type || "application/octet-stream"
  const init = await call(
    d,
    `${UPLOAD}?uploadType=resumable&fields=id`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json; charset=UTF-8",
        "X-Upload-Content-Type": mimeType,
        "X-Upload-Content-Length": String(total),
      },
      body: JSON.stringify({ name, mimeType, ...(parent ? { parents: [parent] } : {}) }),
    },
    signal,
  )
  if (!init.ok) throw await errorOf(init)
  const session = init.headers.get("Location")
  if (!session) throw new DriveError("Google Drive did not start the upload.")

  let offset = 0
  let retries = 0
  onProgress(0, total)
  while (true) {
    const end = Math.min(offset + CHUNK, total)
    let res: Response
    try {
      res = await call(
        d,
        session,
        {
          method: "PUT",
          headers: { "Content-Range": total === 0 ? `bytes */0` : `bytes ${offset}-${end - 1}/${total}` },
          body: blob.slice(offset, end),
        },
        signal,
      )
    } catch (e) {
      if (signal?.aborted) throw e
      res = new Response(null, { status: 599 })
    }
    if (res.status === 200 || res.status === 201) {
      onProgress(total, total)
      return (await res.json()).id
    }
    if (res.status === 308) {
      const range = res.headers.get("Range")
      offset = range ? Number(range.split("-")[1]) + 1 : 0
      retries = 0
      onProgress(offset, total)
      continue
    }
    if ((res.status >= 500 || res.status === 429) && retries < MAX_RETRIES) {
      retries++
      await d.sleep(Math.min(16_000, 500 * 2 ** retries))
      const c = await committed(d, session, total, signal).catch(() => null)
      if (c?.done) return c.done
      if (c) offset = c.offset
      continue
    }
    throw await errorOf(res)
  }
}

/** Make the file viewable by anyone with the link. Returns false if blocked (e.g. Workspace policy). */
export async function makePublic(id: string, deps: Partial<DriveDeps> = {}) {
  const d = { ...defaults, ...deps }
  const r = await call(d, `${API}/files/${id}/permissions`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ role: "reader", type: "anyone" }),
  })
  return r.ok
}

export const viewLink = (id: string) => `https://drive.google.com/file/d/${id}/view`
