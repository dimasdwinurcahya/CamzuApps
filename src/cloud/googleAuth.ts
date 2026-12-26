import { isExtensionContext } from "../editor/context"

/** Only files this app creates are visible to it (non-sensitive scope). */
export const DRIVE_SCOPE = "https://www.googleapis.com/auth/drive.file"

const CLIENT_KEY = "cursorful:google-client-id"

/**
 * OAuth client ID: build-time VITE_GOOGLE_CLIENT_ID, or one pasted in the app
 * (saved per browser — needed for extension builds made without the env var).
 * Client IDs are public identifiers, not secrets.
 */
export const googleClientId = (): string => {
  const env = (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined)?.trim()
  if (env) return env
  try {
    return localStorage.getItem(CLIENT_KEY)?.trim() ?? ""
  } catch {
    return ""
  }
}
export const driveConfigured = () => !!googleClientId()
export const hasBuiltInClientId = () =>
  !!(import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined)?.trim()
export const isValidClientId = (v: string) => /^[\w-]+\.apps\.googleusercontent\.com$/.test(v.trim())
export function setGoogleClientId(v: string | null) {
  cached = null
  if (v) localStorage.setItem(CLIENT_KEY, v.trim())
  else localStorage.removeItem(CLIENT_KEY)
}
/** Redirect URI to register for the extension (shown in setup). */
export const extensionRedirectUri = () =>
  typeof chrome !== "undefined" && chrome.identity ? chrome.identity.getRedirectURL() : ""

let cached: { token: string; expires: number } | null = null

export class AuthCancelled extends Error {
  constructor() {
    super("Google sign-in was cancelled.")
  }
}

/**
 * Access token for Google Drive. Web: Google Identity Services token client.
 * Extension: chrome.identity.launchWebAuthFlow (no remote scripts under MV3).
 */
export async function getToken(interactive = true): Promise<string> {
  if (cached && cached.expires - Date.now() > 60_000) return cached.token
  const id = googleClientId()
  if (!id) throw new Error("Google Drive is not configured (VITE_GOOGLE_CLIENT_ID).")
  const r = isExtensionContext() ? await extensionToken(id, interactive) : await webToken(id)
  cached = { token: r.token, expires: Date.now() + r.expiresIn * 1000 }
  return r.token
}

/** Forget the token (e.g. after a 401) so the next call fetches a new one. */
export function invalidateToken() {
  cached = null
}

export async function signOut() {
  const t = cached?.token
  cached = null
  if (t)
    await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(t)}`, {
      method: "POST",
    }).catch(() => {})
}

// ---- Web: Google Identity Services ---------------------------------------

type TokenResponse = { access_token?: string; expires_in?: number; error?: string }
type TokenClient = { requestAccessToken: (o?: { prompt?: string }) => void }
type Gis = {
  accounts: {
    oauth2: {
      initTokenClient: (c: {
        client_id: string
        scope: string
        callback: (r: TokenResponse) => void
        error_callback?: (e: { type?: string; message?: string }) => void
      }) => TokenClient
    }
  }
}

let gisLoad: Promise<Gis> | null = null
function loadGis(): Promise<Gis> {
  const w = window as unknown as { google?: Gis }
  if (w.google?.accounts?.oauth2) return Promise.resolve(w.google)
  gisLoad ??= new Promise<Gis>((resolve, reject) => {
    const s = document.createElement("script")
    s.src = "https://accounts.google.com/gsi/client"
    s.async = true
    s.onload = () => resolve((window as unknown as { google: Gis }).google)
    s.onerror = () => {
      gisLoad = null
      reject(new Error("Could not load Google sign-in. Check your connection."))
    }
    document.head.appendChild(s)
  })
  return gisLoad
}

let consented = false
async function webToken(clientId: string) {
  const g = await loadGis()
  return new Promise<{ token: string; expiresIn: number }>((resolve, reject) => {
    const client = g.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: DRIVE_SCOPE,
      callback: (r) => {
        if (r.error || !r.access_token)
          return reject(r.error === "access_denied" ? new AuthCancelled() : new Error(r.error ?? "Sign-in failed"))
        consented = true
        resolve({ token: r.access_token, expiresIn: r.expires_in ?? 3600 })
      },
      error_callback: (e) =>
        reject(e.type === "popup_closed" || e.type === "popup_failed_to_open" ? new AuthCancelled() : new Error(e.message ?? "Sign-in failed")),
    })
    // Skip the consent screen once the user has already granted access.
    client.requestAccessToken({ prompt: consented ? "" : "consent" })
  })
}

// ---- Extension: chrome.identity -----------------------------------------

async function extensionToken(clientId: string, interactive: boolean) {
  const redirect = chrome.identity.getRedirectURL()
  const url =
    "https://accounts.google.com/o/oauth2/v2/auth?" +
    new URLSearchParams({
      client_id: clientId,
      response_type: "token",
      redirect_uri: redirect,
      scope: DRIVE_SCOPE,
      include_granted_scopes: "true",
      prompt: interactive ? "select_account" : "none",
    })
  let result: string | undefined
  try {
    result = await chrome.identity.launchWebAuthFlow({ url, interactive })
  } catch (e) {
    const m = (e as Error)?.message ?? ""
    if (/cancel|closed|did not approve/i.test(m)) throw new AuthCancelled()
    throw new Error(`Google sign-in failed: ${m}`)
  }
  if (!result) throw new AuthCancelled()
  const params = new URLSearchParams(new URL(result).hash.slice(1))
  const token = params.get("access_token")
  if (!token) throw new Error(params.get("error") ?? "Google sign-in failed")
  return { token, expiresIn: Number(params.get("expires_in") ?? 3600) }
}
