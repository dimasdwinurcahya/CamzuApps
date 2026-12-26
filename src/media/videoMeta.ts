/** Read duration and dimensions of a media blob, working around MediaRecorder
 * WebM files that report `Infinity` duration until the end is seeked. */
export function getMediaMeta(blob: Blob, kind: "video" | "audio" = "video") {
  return new Promise<{ duration: number; width: number; height: number }>(
    (resolve, reject) => {
      const el = document.createElement(kind)
      el.preload = "metadata"
      el.muted = true
      const url = URL.createObjectURL(blob)
      let done = false
      const finish = () => {
        if (done) return
        done = true
        const v = el as HTMLVideoElement
        resolve({
          duration: el.duration,
          width: v.videoWidth || 0,
          height: v.videoHeight || 0,
        })
        URL.revokeObjectURL(url)
        el.removeAttribute("src")
        el.load()
      }
      el.onloadedmetadata = () => {
        if (Number.isFinite(el.duration) && el.duration > 0) return finish()
        el.ondurationchange = () => {
          if (Number.isFinite(el.duration) && el.duration > 0) finish()
        }
        el.currentTime = 1e7
        setTimeout(finish, 4000)
      }
      el.onerror = () => {
        URL.revokeObjectURL(url)
        reject(new Error("This file could not be decoded by the browser."))
      }
      el.src = url
    },
  )
}

/** Force a media element to know its real duration (MediaRecorder WebM). */
export function fixDuration(el: HTMLMediaElement) {
  return new Promise<void>((resolve) => {
    if (Number.isFinite(el.duration) && el.duration > 0) return resolve()
    const prev = el.currentTime
    const on = () => {
      if (!Number.isFinite(el.duration)) return
      el.removeEventListener("durationchange", on)
      el.currentTime = prev
      resolve()
    }
    el.addEventListener("durationchange", on)
    el.currentTime = 1e7
    setTimeout(() => {
      el.removeEventListener("durationchange", on)
      resolve()
    }, 4000)
  })
}
