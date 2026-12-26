import type { Project } from "../model/types"
import { normalizeProject } from "../model/defaults"
import { getBlob, putBlob } from "./idb"

/**
 * `.camzu` bundle (legacy: `.cursorful`): a self-contained project file. The
 * magic header is kept for backwards compatibility with existing files.
 *   "CURSORFUL1\n" | u32 LE json length | JSON manifest | blob bytes...
 * The manifest lists each blob with its byte offset relative to the data section.
 */
const MAGIC = "CURSORFUL1\n"

interface Manifest {
  project: Project
  blobs: { key: string; type: string; offset: number; size: number }[]
}

export async function exportProjectFile(project: Project): Promise<Blob> {
  const keys = [
    project.sources.screen,
    project.sources.webcam,
    project.sources.mic,
    project.style.background.customImage,
  ].filter((k): k is string => !!k)
  const blobs: Blob[] = []
  const entries: Manifest["blobs"] = []
  let offset = 0
  for (const key of keys) {
    const b = await getBlob(key)
    if (!b) continue
    entries.push({ key, type: b.type, offset, size: b.size })
    blobs.push(b)
    offset += b.size
  }
  const json = new TextEncoder().encode(
    JSON.stringify({ project, blobs: entries } satisfies Manifest),
  )
  const len = new Uint8Array(4)
  new DataView(len.buffer).setUint32(0, json.byteLength, true)
  return new Blob([MAGIC, len, json, ...blobs], {
    type: "application/octet-stream",
  })
}

export async function isProjectFile(file: Blob) {
  const head = await file.slice(0, MAGIC.length).text()
  return head === MAGIC
}

export async function importProjectFile(file: Blob): Promise<Project> {
  if (!(await isProjectFile(file)))
    throw new Error("Not a Camzu project file")
  const lenBuf = await file.slice(MAGIC.length, MAGIC.length + 4).arrayBuffer()
  const len = new DataView(lenBuf).getUint32(0, true)
  const jsonStart = MAGIC.length + 4
  const manifest: Manifest = JSON.parse(
    await file.slice(jsonStart, jsonStart + len).text(),
  )
  const dataStart = jsonStart + len
  for (const e of manifest.blobs) {
    const part = file.slice(
      dataStart + e.offset,
      dataStart + e.offset + e.size,
      e.type,
    )
    await putBlob(e.key, new Blob([part], { type: e.type }))
  }
  return normalizeProject(manifest.project)
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement("a")
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

/** Use the native save dialog when available so the user can pick a name. */
export async function saveWithPicker(
  blob: Blob,
  suggestedName: string,
  description: string,
  ext: string,
) {
  const w = window as unknown as {
    showSaveFilePicker?: (
      o: unknown,
    ) => Promise<{
      createWritable: () => Promise<{
        write: (b: Blob) => Promise<void>
        close: () => Promise<void>
      }>
    }>
  }
  if (w.showSaveFilePicker && window.self === window.top) {
    try {
      const handle = await w.showSaveFilePicker({
        suggestedName,
        types: [
          {
            description,
            accept: { [blob.type || "application/octet-stream"]: [ext] },
          },
        ],
      })
      const writable = await handle.createWritable()
      await writable.write(blob)
      await writable.close()
      return true
    } catch (e) {
      if ((e as DOMException)?.name === "AbortError") return false
    }
  }
  downloadBlob(blob, suggestedName)
  return true
}

export const safeFilename = (s: string) =>
  s.replace(/[\\/:*?"<>|]+/g, "-").trim() || "camzu"
