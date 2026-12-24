"use client"
import { Share2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { Canvas } from "./components/canvas";
import { useDrawingContext } from "./context/drawing-context";
import { serializeMap } from "@/lib/utils";

export default function Home() {
  const router = useRouter();
  const { elements } = useDrawingContext();

  const handleStartRoom = async () => {
    const newBoardId = crypto.randomUUID().slice(0, 8);
    if (elements.size > 0) {
      localStorage.setItem(`seed-board:${newBoardId}`, serializeMap(elements));
    }
    const shareUrl = `${window.location.origin}/${newBoardId}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
    } catch {
      // Ignore clipboard errors if denied
    }
    router.push(`/${newBoardId}`);
  };

  return (
    <main>
      <div className="h-full w-full flex justify-center items-center overflow-hidden">
        <button
          type="button"
          onClick={handleStartRoom}
          title="Start collaborative room & copy link"
          style={{
            WebkitUserSelect: "none",
            WebkitTouchCallout: "none",
            touchAction: "manipulation",
          }}
          className="fixed top-3 left-24 z-20 flex items-center gap-1.5 px-3 py-2.5 rounded-xl bg-white/95 border border-zinc-200/90 text-xs font-medium text-zinc-700 hover:text-zinc-900 hover:bg-white shadow-[0_4px_20px_-4px_rgba(0,0,0,0.08)] transition-colors cursor-pointer select-none"
        >
          <Share2 className="w-4 h-4 lg:w-5 lg:h-5" />
          <span className="hidden sm:inline select-none">Share</span>
        </button>
        <Canvas />
      </div>
    </main>
  );
}
