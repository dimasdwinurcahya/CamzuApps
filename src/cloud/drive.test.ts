import { describe, expect, it } from "vitest"
import { CHUNK, uploadResumable } from "./drive"

type Call = { url: string; method: string; range?: string }

/** Fake Drive endpoint: records calls and replies from a script. */
function fake(script: (c: Call, n: number) => Response) {
  const calls: Call[] = []
  const f = (async (url: string, init: RequestInit = {}) => {
    const h = (init.headers ?? {}) as Record<string, string>
    const c = { url: String(url), method: init.method ?? "GET", range: h["Content-Range"] }
    calls.push(c)
    return script(c, calls.length)
  }) as typeof fetch
  return { calls, f }
}
const json = (o: unknown, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { "Content-Type": "application/json" } })
const session = () =>
  new Response(null, { status: 200, headers: { Location: "https://upload/session" } })
const deps = (f: typeof fetch) => ({
  fetch: f,
  token: async () => "tok",
  invalidate: () => {},
  sleep: async () => {},
})

describe("uploadResumable", () => {
  it("uploads in chunks with Content-Range", async () => {
    const blob = new Blob([new Uint8Array(CHUNK + 10)], { type: "video/mp4" })
    const { calls, f } = fake((c) => {
      if (c.url.includes("uploadType=resumable")) return session()
      if (c.url.includes("/files") && c.method === "POST") return json({ id: "folder" })
      if (c.range === `bytes 0-${CHUNK - 1}/${CHUNK + 10}`)
        return new Response(null, { status: 308, headers: { Range: `bytes=0-${CHUNK - 1}` } })
      if (c.range === `bytes ${CHUNK}-${CHUNK + 9}/${CHUNK + 10}`) return json({ id: "file1" })
      return json({}, 400)
    })
    const progress: number[] = []
    const id = await uploadResumable(blob, "a.mp4", (s) => progress.push(s), undefined, deps(f))
    expect(id).toBe("file1")
    expect(calls.filter((c) => c.url === "https://upload/session")).toHaveLength(2)
    expect(progress.at(-1)).toBe(CHUNK + 10)
  })

  it("resumes from the committed offset after a server error", async () => {
    const blob = new Blob([new Uint8Array(100)])
    let failed = false
    const { f } = fake((c) => {
      if (c.url.includes("uploadType=resumable")) return session()
      if (c.url.includes("/files") && c.method === "POST") return json({ id: "folder" })
      if (c.range === "bytes */100") return new Response(null, { status: 308, headers: { Range: "bytes=0-49" } })
      if (c.range === "bytes 0-99/100" && !failed) {
        failed = true
        return new Response(null, { status: 503 })
      }
      if (c.range === "bytes 50-99/100") return json({ id: "resumed" })
      return json({}, 400)
    })
    expect(await uploadResumable(blob, "a.webm", () => {}, undefined, deps(f))).toBe("resumed")
  })

  it("refreshes the token once on 401", async () => {
    const blob = new Blob([new Uint8Array(10)])
    let invalidated = 0
    let first = true
    const { f } = fake((c) => {
      if (c.url.includes("uploadType=resumable")) {
        if (first) {
          first = false
          return new Response(null, { status: 401 })
        }
        return session()
      }
      if (c.url.includes("/files") && c.method === "POST") return json({ id: "folder" })
      return json({ id: "ok" })
    })
    const id = await uploadResumable(blob, "a.gif", () => {}, undefined, {
      ...deps(f),
      invalidate: () => invalidated++,
    })
    expect(id).toBe("ok")
    expect(invalidated).toBeGreaterThanOrEqual(1)
  })

  it("reports a full Drive clearly", async () => {
    const { f } = fake((c) =>
      c.url.includes("uploadType=resumable")
        ? json({ error: { message: "quota", errors: [{ reason: "storageQuotaExceeded" }] } }, 403)
        : json({ id: "folder" }),
    )
    await expect(uploadResumable(new Blob(["x"]), "a", () => {}, undefined, deps(f))).rejects.toThrow(/Drive is full/)
  })
})
