import { Moon, Sun } from "lucide-react"
import { toggleTheme, useTheme } from "./theme"
import { cx } from "./ui"

/** Sun/moon switch between light and dark mode. */
export function ThemeToggle({ className }: { className?: string }) {
  const dark = useTheme() === "dark"
  const label = dark ? "Switch to light mode" : "Switch to dark mode"
  return (
    <button
      type="button"
      onClick={toggleTheme}
      title={label}
      aria-label={label}
      className={cx(
        "relative grid h-9 w-9 shrink-0 place-items-center overflow-hidden rounded-xl text-ink-soft transition-colors hover:bg-fill hover:text-ink focus-visible:ring-4 focus-visible:ring-brand/30 focus-visible:outline-none",
        className,
      )}
    >
      <Sun
        size={17}
        className={cx(
          "absolute transition-all duration-300",
          dark ? "rotate-90 scale-50 opacity-0" : "rotate-0 scale-100 opacity-100",
        )}
      />
      <Moon
        size={17}
        className={cx(
          "absolute transition-all duration-300",
          dark ? "rotate-0 scale-100 opacity-100" : "-rotate-90 scale-50 opacity-0",
        )}
      />
    </button>
  )
}
