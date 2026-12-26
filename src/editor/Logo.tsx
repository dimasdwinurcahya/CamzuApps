import logoUrl from "../assets/camzu-logo.png"

export function Logo({ size = 32 }: { size?: number }) {
  return (
    <img
      src={logoUrl}
      width={size}
      height={size}
      alt="Camzu"
      className="shrink-0 rounded-[22%] dark:ring-1 dark:ring-white/15"
      draggable={false}
    />
  )
}
