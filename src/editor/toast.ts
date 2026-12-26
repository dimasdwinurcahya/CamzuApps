import { create } from "zustand"

interface ToastState {
  message: string | null
  tone: "info" | "error"
  show: (message: string, tone?: "info" | "error") => void
  clear: () => void
}

let timer: ReturnType<typeof setTimeout> | undefined

export const useToast = create<ToastState>((set) => ({
  message: null,
  tone: "info",
  show: (message, tone = "info") => {
    clearTimeout(timer)
    set({ message, tone })
    timer = setTimeout(
      () => set({ message: null }),
      tone === "error" ? 6000 : 3000,
    )
  },
  clear: () => set({ message: null }),
}))

export const toast = (m: string, tone: "info" | "error" = "info") =>
  useToast.getState().show(m, tone)
