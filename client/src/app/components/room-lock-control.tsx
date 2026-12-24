"use client"

import { Check, KeyRound, Link2, Lock, Share2, Unlock } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { RealtimeClient } from "@/lib/realtime-client";
import { cn } from "@/lib/utils";

export interface RoomMeta {
  readOnly: boolean;
  hasPasscode: boolean;
  isHost: boolean;
  hostToken?: string;
}

interface RoomLockControlProps {
  roomMeta: RoomMeta;
  socket?: RealtimeClient;
  boardId?: string;
}

const copyTextToClipboard = async (text: string): Promise<boolean> => {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }

  try {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.select();
    textarea.setSelectionRange(0, text.length);
    const ok = document.execCommand("copy");
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
};

export const RoomLockControl = ({
  roomMeta,
  socket,
  boardId,
}: RoomLockControlProps) => {
  const [open, setOpen] = useState(false);
  const [passcodeInput, setPasscodeInput] = useState("");
  const [copied, setCopied] = useState(false);
  const popoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onOutside = (e: PointerEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("pointerdown", onOutside);
    return () => document.removeEventListener("pointerdown", onOutside);
  }, [open]);

  if (!boardId || !socket) {
    return null;
  }

  const handleCopyLink = async () => {
    const ok = await copyTextToClipboard(window.location.href);
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const toggleReadOnly = () => {
    socket.emit("set-room-lock", {
      boardId,
      data: {
        hostToken: roomMeta.hostToken,
        readOnly: !roomMeta.readOnly,
      },
    });
  };

  const handleSetPasscode = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = passcodeInput.trim();
    if (!trimmed) return;
    socket.emit("set-room-lock", {
      boardId,
      data: {
        hostToken: roomMeta.hostToken,
        passcode: trimmed,
      },
    });
    setPasscodeInput("");
  };

  const handleClearPasscode = () => {
    socket.emit("set-room-lock", {
      boardId,
      data: {
        hostToken: roomMeta.hostToken,
        clearPasscode: true,
      },
    });
  };

  const isLocked = roomMeta.readOnly || roomMeta.hasPasscode;

  return (
    <div
      className="fixed top-3 left-24 z-20 flex items-center gap-2 select-none"
      style={{
        WebkitUserSelect: "none",
        WebkitTouchCallout: "none",
        touchAction: "manipulation",
      }}
      ref={popoverRef}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        title="Share & room settings"
        onClick={() => setOpen((prev) => !prev)}
        className={cn(
          "flex items-center gap-1.5 px-3 py-2.5 rounded-xl border text-xs font-medium shadow-[0_4px_20px_-4px_rgba(0,0,0,0.08)] transition-colors cursor-pointer select-none",
          isLocked
            ? "bg-indigo-50/95 border-indigo-200 text-indigo-700"
            : "bg-white/95 border-zinc-200/90 text-zinc-600 hover:text-zinc-900 hover:bg-white"
        )}
        style={{ WebkitUserSelect: "none", WebkitTouchCallout: "none" }}
      >
        {isLocked ? (
          <Lock className="w-4 h-4 lg:w-5 lg:h-5" />
        ) : roomMeta.isHost ? (
          <Unlock className="w-4 h-4 lg:w-5 lg:h-5" />
        ) : (
          <Share2 className="w-4 h-4 lg:w-5 lg:h-5" />
        )}
        <span className="hidden sm:inline select-none">
          {roomMeta.readOnly ? "Locked" : "Share"}
        </span>
      </button>

      {!roomMeta.isHost && roomMeta.readOnly && (
        <div className="flex items-center gap-1.5 px-2.5 py-2 rounded-xl bg-amber-50/95 border border-amber-200 text-amber-800 text-xs font-medium shadow-xs select-none">
          <Lock className="w-3.5 h-3.5" />
          <span>View only</span>
        </div>
      )}

      {open && (
        <div className="absolute left-0 top-full mt-2 w-64 max-w-[calc(100vw-2rem)] p-3.5 rounded-2xl bg-white/95 backdrop-blur-md border border-zinc-200/80 shadow-xl space-y-3">
          <div className="space-y-1.5">
            <div className="text-xs font-medium text-zinc-700">Share board</div>
            <button
              type="button"
              onClick={handleCopyLink}
              className="w-full flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium rounded-xl bg-zinc-100 hover:bg-zinc-200/80 text-zinc-800 transition-colors cursor-pointer select-none"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                  <span className="text-emerald-700">Link copied!</span>
                </>
              ) : (
                <>
                  <Link2 className="w-3.5 h-3.5" />
                  <span>Copy room link</span>
                </>
              )}
            </button>
          </div>

          {roomMeta.isHost && (
            <>
              <div className="h-px bg-zinc-100" />

              <div className="flex items-center justify-between">
                <div>
                  <div className="text-xs font-medium text-zinc-800">View-only lock</div>
                  <div className="text-[11px] text-zinc-500">Only host / passcode</div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={roomMeta.readOnly}
                  onClick={toggleReadOnly}
                  className={cn(
                    "relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full transition-colors",
                    roomMeta.readOnly ? "bg-indigo-500" : "bg-zinc-200"
                  )}
                >
                  <span
                    className={cn(
                      "inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow-xs transition-transform",
                      roomMeta.readOnly ? "translate-x-[18px]" : "translate-x-[3px]"
                    )}
                  />
                </button>
              </div>
            </>
          )}

          {(roomMeta.isHost || !roomMeta.hasPasscode) ? (
            <>
              <div className="h-px bg-zinc-100" />

              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs font-medium text-zinc-700">
                  <span className="flex items-center gap-1.5">
                    <KeyRound className="w-3.5 h-3.5 text-zinc-500" />
                    Room passcode
                  </span>
                  {roomMeta.isHost && roomMeta.hasPasscode && (
                    <button
                      type="button"
                      onClick={handleClearPasscode}
                      className="text-[11px] text-red-600 hover:underline cursor-pointer"
                    >
                      Remove
                    </button>
                  )}
                </div>
                <form onSubmit={handleSetPasscode} className="flex gap-1.5">
                  <input
                    type="password"
                    value={passcodeInput}
                    onChange={(e) => setPasscodeInput(e.target.value)}
                    placeholder={roomMeta.hasPasscode ? "Change passcode..." : "Set passcode..."}
                    className="flex-1 min-w-0 px-2.5 py-1.5 text-xs bg-zinc-100 border border-zinc-200 rounded-lg focus:outline-none focus:ring-1 focus:ring-indigo-400 select-text"
                  />
                  <button
                    type="submit"
                    className="px-2.5 py-1.5 text-xs font-medium bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition-colors cursor-pointer"
                  >
                    Save
                  </button>
                </form>
              </div>
            </>
          ) : (
            <p className="text-[11px] text-zinc-500">
              Only the room host or passcode holders can lock the board or change the passcode.
            </p>
          )}
        </div>
      )}
    </div>
  );
};
