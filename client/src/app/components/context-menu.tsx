import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Slider } from "@/components/ui/slider"
import { Download, LucideIcon } from "lucide-react"
import { useDrawingContext } from "../context/drawing-context"
import { SliderRange, SliderThumb, SliderTrack } from "@radix-ui/react-slider"
import { ColorPicker } from "./color-picker"

export const ContextMenu = ({ Icon }: { Icon: LucideIcon }) => {
  const { strokeWidth, setStrokeWidth, color, showGrid, setShowGrid } = useDrawingContext()

  const handleSliderChange = (value: number[]) => {
    setStrokeWidth(value[0])
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          title="Canvas & stroke settings"
          className="flex items-center gap-2 px-3 py-2.5 rounded-xl bg-white/95 border border-zinc-200/90 shadow-[0_4px_20px_-4px_rgba(0,0,0,0.08)] text-zinc-600 hover:text-zinc-900 hover:bg-white transition-all duration-150 outline-none"
        >
          <Icon className="w-4 h-4 lg:w-5 lg:h-5" />
          <span
            className="w-3 h-3 lg:w-3.5 lg:h-3.5 rounded-full border border-zinc-300"
            style={{ backgroundColor: color }}
          />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        sideOffset={8}
        className="w-56 max-w-[calc(100vw-2rem)] p-3.5 rounded-2xl bg-white/95 backdrop-blur-md border border-zinc-200/80 shadow-lg space-y-3.5"
      >
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs font-medium text-zinc-500">
            <span>Stroke width</span>
            <span className="tabular-nums text-zinc-800 bg-zinc-100 px-1.5 py-0.5 rounded-md">
              {strokeWidth}px
            </span>
          </div>
          <Slider
            value={[strokeWidth]}
            onValueChange={handleSliderChange}
            min={1}
            max={24}
            step={0.5}
            aria-label="Stroke Width"
            className="relative flex items-center select-none touch-none w-full h-5"
          >
            <SliderTrack className="bg-zinc-200 relative grow rounded-full h-1.5">
              <SliderRange className="absolute bg-indigo-500 rounded-full h-full" />
            </SliderTrack>
            <SliderThumb className="block w-4 h-4 bg-white border-2 border-indigo-500 rounded-full shadow-sm hover:scale-110 transition-transform focus:outline-none" />
          </Slider>
        </div>

        <div className="h-px bg-zinc-100" />

        <div className="space-y-2">
          <div className="text-xs font-medium text-zinc-500">Stroke color</div>
          <ColorPicker type="color" />
        </div>

        <div className="h-px bg-zinc-100" />

        <div className="space-y-2">
          <div className="text-xs font-medium text-zinc-500">Shape fill</div>
          <ColorPicker type="fill" />
        </div>

        <div className="h-px bg-zinc-100" />

        <div className="space-y-2">
          <div className="text-xs font-medium text-zinc-500">Canvas background</div>
          <ColorPicker type="bg" />
        </div>

        <div className="h-px bg-zinc-100" />

        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-zinc-500">Dot grid</span>
          <button
            type="button"
            role="switch"
            aria-checked={showGrid}
            onClick={() => setShowGrid(!showGrid)}
            className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full transition-colors ${
              showGrid ? "bg-indigo-500" : "bg-zinc-200"
            }`}
          >
            <span
              className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow-xs transition-transform ${
                showGrid ? "translate-x-[18px]" : "translate-x-[3px]"
              }`}
            />
          </button>
        </div>

        <div className="h-px bg-zinc-100" />

        <button
          type="button"
          onClick={() => window.dispatchEvent(new Event("export-canvas-png"))}
          className="w-full flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-xl bg-zinc-100 hover:bg-zinc-200/80 text-zinc-800 transition-colors cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Export as PNG</span>
        </button>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
