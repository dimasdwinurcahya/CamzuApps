import { GIFEncoder, applyPalette, quantize } from "gifenc"

const gif = GIFEncoder()

self.onmessage = (e: MessageEvent) => {
  const msg = e.data
  if (msg.type === "frame") {
    const rgba = new Uint8ClampedArray(msg.buffer)
    const palette = quantize(rgba, 256, { format: "rgb565" })
    const index = applyPalette(rgba, palette, "rgb565")
    gif.writeFrame(index, msg.width, msg.height, { palette, delay: msg.delay })
    ;(self as unknown as Worker).postMessage({ type: "ack" })
  } else if (msg.type === "finish") {
    gif.finish()
    const bytes = gif.bytes()
    ;(self as unknown as Worker).postMessage({ type: "done", bytes }, [
      bytes.buffer,
    ])
  }
}
