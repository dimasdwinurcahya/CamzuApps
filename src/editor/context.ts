import { createContext, useContext } from "react"
import type { Playback } from "../media/playback"
import type { LoadedMedia } from "../media/assets"

export interface EditorCtx {
  playback: Playback
  media: LoadedMedia
  isExtension: boolean
  openFile: () => void
  openLibrary: () => void
  startExport: () => void
}

export const EditorContext = createContext<EditorCtx | null>(null)

export function useEditorCtx() {
  const c = useContext(EditorContext)
  if (!c) throw new Error("EditorContext missing")
  return c
}

export const isExtensionContext = () =>
  typeof chrome !== "undefined" &&
  typeof chrome.runtime !== "undefined" &&
  !!chrome.runtime.id
