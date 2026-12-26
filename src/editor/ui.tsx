import { useEditor } from "../model/store"
import type { ReactNode } from "react"
import { ChevronDown } from "lucide-react"

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(" ")
}

export function Section({
  title,
  children,
  action,
}: {
  title: string
  children: ReactNode
  action?: ReactNode
}) {
  return (
    <section className="border-b border-line px-6 py-5 last:border-b-0">
      <div className="mb-3.5 flex items-center justify-between">
        <h3 className="text-[11px] font-bold uppercase tracking-[0.08em] text-ink-faint">
          {title}
        </h3>
        {action}
      </div>
      <div className="flex flex-col gap-3.5">{children}</div>
    </section>
  )
}

export function Row({
  label,
  children,
  hint,
}: {
  label: string
  children: ReactNode
  hint?: string
}) {
  return (
    <div className="flex min-h-8 items-center justify-between gap-3">
      <div className="flex flex-col">
        <span className="text-[14px] text-ink">{label}</span>
        {hint && <span className="text-xs text-ink-faint">{hint}</span>}
      </div>
      <div className="flex items-center gap-2">{children}</div>
    </div>
  )
}

export function Toggle({
  checked,
  onChange,
  label,
  disabled,
  hint,
}: {
  checked: boolean
  onChange: (v: boolean) => void
  label: string
  disabled?: boolean
  hint?: string
}) {
  return (
    <label
      className={cx(
        "flex cursor-pointer items-center gap-3 select-none",
        disabled && "cursor-not-allowed opacity-50",
      )}
    >
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cx(
          "relative h-[22px] w-[38px] shrink-0 rounded-full transition-colors duration-200 focus-visible:ring-4 focus-visible:ring-brand/30 focus-visible:outline-none",
          checked ? "bg-brand" : "bg-fill-hover",
        )}
      >
        <span
          className={cx(
            "absolute top-[3px] left-[3px] h-4 w-4 rounded-full shadow-[0_1px_2px_rgba(0,0,0,0.2)] transition-transform duration-200",
            checked ? "translate-x-4 bg-on-brand" : "bg-white dark:bg-ink-soft",
          )}
        />
      </button>
      <span className="flex flex-col">
        <span className="text-[14px] text-ink">{label}</span>
        {hint && <span className="text-xs text-ink-faint">{hint}</span>}
      </span>
    </label>
  )
}

export function Select<T extends string | number>({
  value,
  options,
  onChange,
  className,
  ariaLabel,
}: {
  value: T
  options: { value: T; label: string }[]
  onChange: (v: T) => void
  className?: string
  ariaLabel?: string
}) {
  return (
    <div className={cx("relative", className)}>
      <select
        aria-label={ariaLabel}
        value={String(value)}
        onChange={(e) => {
          const o = options.find((o) => String(o.value) === e.target.value)
          if (o) onChange(o.value)
        }}
        className="h-8 w-full cursor-pointer appearance-none rounded-lg bg-fill pr-8 pl-3 text-[14px] font-semibold text-ink outline-none hover:bg-fill-hover focus-visible:ring-4 focus-visible:ring-brand/30"
      >
        {options.map((o) => (
          <option key={String(o.value)} value={String(o.value)}>
            {o.label}
          </option>
        ))}
      </select>
      <ChevronDown
        size={14}
        className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-ink-soft"
      />
    </div>
  )
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  size = "md",
}: {
  value: T
  options: { value: T; label: string; disabled?: boolean; title?: string }[]
  onChange: (v: T) => void
  size?: "sm" | "md"
}) {
  return (
    <div className="flex rounded-xl bg-fill p-1" role="tablist">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="tab"
          title={o.title}
          aria-selected={value === o.value}
          disabled={o.disabled}
          onClick={() => onChange(o.value)}
          className={cx(
            "flex-1 rounded-lg px-2 font-semibold transition-all duration-150 disabled:cursor-not-allowed disabled:opacity-40",
            size === "sm" ? "h-7 text-[13px]" : "h-8 text-[14px]",
            value === o.value
              ? "bg-surface text-ink shadow-[0_1px_2px_rgba(15,23,42,0.12)] dark:bg-fill-hover"
              : "text-ink-soft hover:text-ink",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

/** Range input that coalesces a drag into a single undo step. */
export function Slider({
  value,
  min,
  max,
  step = 0.01,
  onChange,
  ariaLabel,
  className,
}: {
  value: number
  min: number
  max: number
  step?: number
  onChange: (v: number) => void
  ariaLabel?: string
  className?: string
}) {
  const { beginGesture, endGesture } = useEditor.getState()
  const pct = ((value - min) / (max - min)) * 100
  return (
    <input
      type="range"
      aria-label={ariaLabel}
      className={cx("range w-full", className)}
      style={{ ["--pct" as string]: `${pct}%` }}
      min={min}
      max={max}
      step={step}
      value={value}
      onPointerDown={beginGesture}
      onPointerUp={endGesture}
      onPointerCancel={endGesture}
      onChange={(e) => onChange(Number(e.target.value))}
    />
  )
}

export function LabeledSlider(props: {
  label: string
  value: number
  min: number
  max: number
  step?: number
  format?: (v: number) => string
  onChange: (v: number) => void
  left?: string
  right?: string
}) {
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center justify-between">
        <span className="text-[14px] text-ink">{props.label}</span>
        <span className="font-mono text-xs text-ink-soft tabular-nums">
          {props.format ? props.format(props.value) : props.value}
        </span>
      </div>
      <Slider {...props} ariaLabel={props.label} />
      {(props.left || props.right) && (
        <div className="flex justify-between text-xs text-ink-faint">
          <span>{props.left}</span>
          <span>{props.right}</span>
        </div>
      )}
    </div>
  )
}

export function IconButton({
  children,
  onClick,
  title,
  disabled,
  active,
  className,
}: {
  children: ReactNode
  onClick?: () => void
  title: string
  disabled?: boolean
  active?: boolean
  className?: string
}) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      disabled={disabled}
      onClick={onClick}
      className={cx(
        "grid h-8 w-8 place-items-center rounded-lg text-ink-soft transition-colors hover:bg-fill hover:text-ink disabled:pointer-events-none disabled:opacity-35 focus-visible:ring-4 focus-visible:ring-brand/30 focus-visible:outline-none",
        active &&
          "bg-brand-soft text-brand-ink hover:bg-brand-soft hover:text-brand-ink",
        className,
      )}
    >
      {children}
    </button>
  )
}

export function Badge({
  children,
  tone = "amber",
}: {
  children: ReactNode
  tone?: "amber" | "green" | "gray"
}) {
  const tones = {
    amber: "bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-200",
    green: "bg-brand-soft text-brand-ink",
    gray: "bg-fill text-ink-soft",
  }
  return (
    <span
      className={cx(
        "rounded-md px-1.5 py-0.5 text-[11px] font-semibold",
        tones[tone],
      )}
    >
      {children}
    </span>
  )
}

export function EmptyNote({
  icon,
  title,
  children,
}: {
  icon: ReactNode
  title: string
  children: ReactNode
}) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-line bg-canvas px-5 py-8 text-center">
      <div className="grid h-10 w-10 place-items-center rounded-xl bg-surface text-ink-soft shadow-sm">
        {icon}
      </div>
      <p className="text-[14px] font-semibold text-ink">{title}</p>
      <p className="text-[13px] leading-relaxed text-ink-soft">{children}</p>
    </div>
  )
}
