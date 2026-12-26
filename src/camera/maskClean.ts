/**
 * Post-processing for person-matting masks so cut-outs look clean:
 * contrast curve (drops faint blotches), hole filling via morphological
 * closing, removal of small detached islands, and light temporal smoothing.
 */

const smooth = (a: number, lo: number, hi: number) => {
  const x = Math.min(1, Math.max(0, (a - lo) / (hi - lo)))
  return x * x * (3 - 2 * x)
}

/** Separable max (dilate) or min (erode) filter with a square window. */
function morph(src: Uint8ClampedArray, w: number, h: number, r: number, max: boolean): Uint8ClampedArray {
  const tmp = new Uint8ClampedArray(src.length)
  const out = new Uint8ClampedArray(src.length)
  const pick = max ? Math.max : Math.min
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let v = src[y * w + x]
      for (let k = Math.max(0, x - r); k <= Math.min(w - 1, x + r); k++) v = pick(v, src[y * w + k])
      tmp[y * w + x] = v
    }
  for (let x = 0; x < w; x++)
    for (let y = 0; y < h; y++) {
      let v = tmp[y * w + x]
      for (let k = Math.max(0, y - r); k <= Math.min(h - 1, y + r); k++) v = pick(v, tmp[k * w + x])
      out[y * w + x] = v
    }
  return out
}

/** Keep only connected regions that are a meaningful share of the largest one. */
function dropIslands(a: Uint8ClampedArray, w: number, h: number): Uint8ClampedArray {
  const label = new Int32Array(a.length).fill(-1)
  const sizes: number[] = []
  const stack: number[] = []
  for (let i = 0; i < a.length; i++) {
    if (a[i] < 128 || label[i] >= 0) continue
    const id = sizes.length
    let n = 0
    stack.push(i)
    label[i] = id
    while (stack.length) {
      const p = stack.pop()!
      n++
      const x = p % w
      const y = (p - x) / w
      const nb = [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, y > 0 ? p - w : -1, y < h - 1 ? p + w : -1]
      for (const q of nb)
        if (q >= 0 && label[q] < 0 && a[q] >= 128) {
          label[q] = id
          stack.push(q)
        }
    }
    sizes.push(n)
  }
  if (sizes.length <= 1) return a
  const biggest = Math.max(...sizes)
  const keep = sizes.map((s) => s >= biggest * 0.08)
  const out = new Uint8ClampedArray(a)
  for (let i = 0; i < a.length; i++) {
    const l = label[i]
    if (l >= 0 && !keep[l]) out[i] = 0
  }
  return out
}

export function cleanMask(
  alpha: Uint8ClampedArray,
  w: number,
  h: number,
  prev: Uint8ClampedArray | null,
): Uint8ClampedArray {
  let a: Uint8ClampedArray = new Uint8ClampedArray(alpha.length)
  for (let i = 0; i < a.length; i++) a[i] = Math.round(255 * smooth(alpha[i] / 255, 0.25, 0.75))
  // Closing fills small holes (glasses, shirt texture) inside the person.
  const r = Math.max(1, Math.round(w / 160))
  a = morph(morph(a, w, h, r, true), w, h, r, false)
  a = dropIslands(a, w, h)
  // Temporal smoothing reduces edge flicker between analysed frames.
  if (prev && prev.length === a.length)
    for (let i = 0; i < a.length; i++) a[i] = Math.round(a[i] * 0.7 + prev[i] * 0.3)
  return a
}
