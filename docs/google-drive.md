# Google Drive sharing

"Share via Google Drive" (Export panel) renders the video, uploads it to the
user's own Drive (folder "Camzu"), sets *Anyone with the link → Viewer*
and copies `https://drive.google.com/file/d/<id>/view`. No backend.

## One-time setup (Google Cloud Console)
1. Create a project → enable **Google Drive API**.
2. OAuth consent screen → External → scope `https://www.googleapis.com/auth/drive.file`.
   While in *Testing*, add the Google accounts that may sign in as test users.
3. Credentials → **OAuth client ID** → type **Web application**:
   - Authorized JavaScript origins: every URL the web app runs on
     (dev preview URL, production URL, `http://localhost:5173`).
   - Authorized redirect URIs (for the Chrome extension):
     `https://akecchijpogcbhknojkmedmigkokoobk.chromiumapp.org/`
4. Put the client ID in `VITE_GOOGLE_CLIENT_ID` (public value, not a secret).
   Both `pnpm build` and `pnpm build:extension` read it.

The extension ID above is fixed by the `key` in `extension/public/manifest.json`.
The Chrome Web Store assigns its own key when you publish. After publishing,
replace `key` with the store's public key and add the new
`https://<store-id>.chromiumapp.org/` redirect URI.
