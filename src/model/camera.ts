import type { CameraSettings } from "./types"

/** Camera settings in effect at source time `t` (global + segment overrides). */
export function cameraAt(c: CameraSettings, t: number): CameraSettings {
  let hit: CameraSettings["segments"][number] | undefined
  for (const s of c.segments ?? []) if (t >= s.start && t < s.end) hit = s
  return hit ? { ...c, ...hit.overrides } : c
}
