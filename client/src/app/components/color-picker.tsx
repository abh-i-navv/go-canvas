"use client"

import { Ban } from "lucide-react"
import { useDrawingContext } from "../context/drawing-context"

const STROKE_PRESETS = ["#18181b", "#4f46e5", "#2563eb", "#059669", "#d97706", "#dc2626"]
const BG_PRESETS = ["#ffffff", "#fafafa", "#f4f4f5", "#fefce8", "#f0f9ff"]
const FILL_PRESETS = [
  "rgba(79, 70, 229, 0.16)",
  "rgba(37, 99, 235, 0.16)",
  "rgba(5, 150, 105, 0.16)",
  "rgba(217, 119, 6, 0.18)",
  "rgba(220, 38, 38, 0.16)",
]

export const ColorPicker = ({ type }: { type: "color" | "bg" | "fill" }) => {
  const {
    color,
    setColor,
    setBackgroundColor,
    backgroundColor,
    fillColor,
    setFillColor,
  } = useDrawingContext()

  const activeValue =
    type === "bg" ? backgroundColor : type === "fill" ? fillColor : color
  const presets =
    type === "bg" ? BG_PRESETS : type === "fill" ? FILL_PRESETS : STROKE_PRESETS

  const handleSelect = (val: string) => {
    if (type === "bg") {
      setBackgroundColor(val)
    } else if (type === "fill") {
      setFillColor(val)
    } else {
      setColor(val)
    }
  }

  return (
    <div className="flex items-center gap-1.5 flex-wrap">
      {type === "fill" && (
        <button
          type="button"
          onClick={() => handleSelect("transparent")}
          title="No fill"
          className={`w-5 h-5 rounded-full border flex items-center justify-center transition-colors cursor-pointer ${
            activeValue === "transparent"
              ? "ring-2 ring-indigo-500 ring-offset-1 border-zinc-300 bg-white"
              : "border-zinc-200 bg-white hover:bg-zinc-50"
          }`}
        >
          <Ban className="w-3 h-3 text-zinc-400" />
        </button>
      )}
      {presets.map((swatch) => {
        const isActive = activeValue.toLowerCase() === swatch.toLowerCase()
        return (
          <button
            key={swatch}
            type="button"
            onClick={() => handleSelect(swatch)}
            aria-label={`Select ${swatch}`}
            className={`w-5 h-5 rounded-full border transition-transform duration-150 hover:scale-110 cursor-pointer ${
              isActive
                ? "ring-2 ring-indigo-500 ring-offset-1 border-zinc-300"
                : "border-zinc-200"
            }`}
            style={{ backgroundColor: swatch }}
          />
        )
      })}
      <label
        title="Custom color"
        className="w-5 h-5 rounded-full border border-dashed border-zinc-300 flex items-center justify-center cursor-pointer overflow-hidden hover:border-zinc-400 transition-colors"
        style={{
          backgroundColor: activeValue === "transparent" ? "#ffffff" : activeValue,
        }}
      >
        <input
          type="color"
          value={activeValue.startsWith("#") ? activeValue : "#4f46e5"}
          onChange={(e) => handleSelect(e.target.value)}
          className="opacity-0 w-full h-full cursor-pointer"
        />
      </label>
    </div>
  )
}
