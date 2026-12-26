import { useSyncExternalStore } from "react"

export type Theme = "light" | "dark"

const KEY = "camzu-theme"
const listeners = new Set<() => void>()

function initial(): Theme {
  try {
    const saved = localStorage.getItem(KEY)
    if (saved === "light" || saved === "dark") return saved
  } catch {}
  return typeof matchMedia !== "undefined" &&
    matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light"
}

let current: Theme = initial()

function apply(t: Theme) {
  if (typeof document === "undefined") return
  const root = document.documentElement
  root.classList.toggle("dark", t === "dark")
  root.style.colorScheme = t
}
apply(current)

export function setTheme(t: Theme) {
  current = t
  apply(t)
  try {
    localStorage.setItem(KEY, t)
  } catch {}
  listeners.forEach((l) => l())
}

export const toggleTheme = () => setTheme(current === "dark" ? "light" : "dark")

// Keep editor and popup in sync when the other changes the theme.
if (typeof window !== "undefined")
  window.addEventListener("storage", (e) => {
    if (e.key === KEY && (e.newValue === "light" || e.newValue === "dark")) {
      current = e.newValue
      apply(current)
      listeners.forEach((l) => l())
    }
  })

export function useTheme(): Theme {
  return useSyncExternalStore(
    (cb) => (listeners.add(cb), () => listeners.delete(cb)),
    () => current,
  )
}

/** Resolved value of a CSS custom property (for canvas drawing). */
export function cssVar(name: string) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim()
}
