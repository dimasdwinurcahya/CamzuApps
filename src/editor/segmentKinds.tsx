import {
  AudioLines,
  Crop,
  EyeOff,
  Scissors,
  Timer,
  Type,
  Webcam,
  ZoomIn,
  type LucideIcon,
} from "lucide-react"
import type { ItemKind } from "../model/segments"

/** Label, icon and colours for each timeline segment type. */
export const KIND_META: Record<
  ItemKind | "trim",
  { label: string; icon: LucideIcon; idle: string; active: string; handle: string }
> = {
  zoom: {
    label: "Zoom",
    icon: ZoomIn,
    idle: "border-line-strong bg-fill text-brand hover:bg-line",
    active: "border-brand bg-brand text-on-brand shadow-[0_0_0_3px_rgba(24,24,27,0.18)] dark:shadow-[0_0_0_3px_rgba(250,250,250,0.18)]",
    handle: "bg-ink-faint",
  },
  trim: {
    label: "Trim",
    icon: Scissors,
    idle: "",
    active: "",
    handle: "bg-red-400",
  },
  crop: {
    label: "Crop",
    icon: Crop,
    idle: "border-[#bfdbfe] bg-[#dbeafe] text-[#1e40af] hover:bg-[#cfe1fd] dark:border-[#1e3a8a] dark:bg-[#172554] dark:text-[#bfdbfe] dark:hover:bg-[#1e3a8a]",
    active: "border-[#3b82f6] bg-[#93c5fd] text-[#172554] shadow-[0_0_0_3px_rgba(59,130,246,0.25)]",
    handle: "bg-[#2563eb]",
  },
  speed: {
    label: "Speed",
    icon: Timer,
    idle: "border-[#fde3a7] bg-[#fef3c7] text-[#92400e] hover:bg-[#fdecb5] dark:border-[#78350f] dark:bg-[#451a03] dark:text-[#fde68a] dark:hover:bg-[#78350f]",
    active: "border-[#f59e0b] bg-[#fcd34d] text-[#451a03] shadow-[0_0_0_3px_rgba(245,158,11,0.25)]",
    handle: "bg-[#d97706]",
  },
  camera: {
    label: "Camera",
    icon: Webcam,
    idle: "border-[#a5e9e1] bg-[#ccfbf1] text-[#115e59] hover:bg-[#b9f6ea] dark:border-[#134e4a] dark:bg-[#042f2e] dark:text-[#99f6e4] dark:hover:bg-[#134e4a]",
    active: "border-[#14b8a6] bg-[#5eead4] text-[#042f2e] shadow-[0_0_0_3px_rgba(20,184,166,0.25)]",
    handle: "bg-[#0d9488]",
  },
  audio: {
    label: "Audio",
    icon: AudioLines,
    idle: "border-[#fbcfe8] bg-[#fce7f3] text-[#9d174d] hover:bg-[#fbd9ec] dark:border-[#831843] dark:bg-[#500724] dark:text-[#fbcfe8] dark:hover:bg-[#831843]",
    active: "border-[#ec4899] bg-[#f9a8d4] text-[#500724] shadow-[0_0_0_3px_rgba(236,72,153,0.25)]",
    handle: "bg-[#db2777]",
  },
  text: {
    label: "Text",
    icon: Type,
    idle: "border-[#ddd6fe] bg-[#ede9fe] text-[#5b21b6] hover:bg-[#e3dcfd] dark:border-[#4c1d95] dark:bg-[#2e1065] dark:text-[#ddd6fe] dark:hover:bg-[#4c1d95]",
    active: "border-[#8b5cf6] bg-[#c4b5fd] text-[#2e1065] shadow-[0_0_0_3px_rgba(139,92,246,0.25)]",
    handle: "bg-[#7c3aed]",
  },
  blur: {
    label: "Blur",
    icon: EyeOff,
    idle: "border-[#e9d5ff] bg-[#f3e8ff] text-[#6b21a8] hover:bg-[#ecdcff] dark:border-[#581c87] dark:bg-[#3b0764] dark:text-[#e9d5ff] dark:hover:bg-[#581c87]",
    active: "border-[#a855f7] bg-[#d8b4fe] text-[#3b0764] shadow-[0_0_0_3px_rgba(168,85,247,0.25)]",
    handle: "bg-[#9333ea]",
  },
}

/** Order shown in the "Add to timeline" menu. */
export const ADD_MENU: (ItemKind | "trim")[] = [
  "zoom",
  "trim",
  "crop",
  "speed",
  "camera",
  "audio",
  "text",
  "blur",
]
