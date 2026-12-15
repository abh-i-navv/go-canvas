"use client"

import { useDrawingContext } from "../context/drawing-context"

const STROKE_PRESETS = ["#18181b", "#4f46e5", "#2563eb", "#059669", "#d97706", "#dc2626"]
const BG_PRESETS = ["#ffffff", "#fafafa", "#f4f4f5", "#fefce8", "#f0f9ff"]

export const ColorPicker = ({ type }: { type: "color" | "bg" }) => {
  const { color, setColor, setBackgroundColor, backgroundColor } = useDrawingContext()
  const activeValue = type === "bg" ? backgroundColor : color
  const presets = type === "bg" ? BG_PRESETS : STROKE_PRESETS

  const handleSelect = (val: string) => {
    if (type === "bg") {
      setBackgroundColor(val)
    } else {
      setColor(val)
    }
  }

  return (
    <div className="flex items-center gap-1.5 flex-wrap">
      {presets.map((swatch) => {
        const isActive = activeValue.toLowerCase() === swatch.toLowerCase()
        return (
          <button
            key={swatch}
            type="button"
            onClick={() => handleSelect(swatch)}
            aria-label={`Select ${swatch}`}
            className={`w-5 h-5 rounded-full border transition-transform duration-150 hover:scale-110 ${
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
        style={{ backgroundColor: activeValue }}
      >
        <input
          type="color"
          value={activeValue}
          onChange={(e) => handleSelect(e.target.value)}
          className="opacity-0 w-full h-full cursor-pointer"
        />
      </label>
    </div>
  )
}
