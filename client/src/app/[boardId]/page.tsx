"use client"
import { useEffect, useState } from "react";
import { Canvas } from "../components/canvas";
import { Lock, MousePointer2 } from "lucide-react";
import { useParams } from "next/navigation";
import { RealtimeClient } from "@/lib/realtime-client";
import { RoomLockControl, RoomMeta } from "../components/room-lock-control";

const CURSOR_COLORS = [
  "#6366f1",
  "#ec4899",
  "#10b981",
  "#f59e0b",
  "#3b82f6",
  "#ef4444",
  "#8b5cf6",
];

const getCursorColor = (id: string) => {
  let hash = 0;
  for (let i = 0; i < id.length; i++) {
    hash = (hash * 31 + id.charCodeAt(i)) | 0;
  }
  return CURSOR_COLORS[Math.abs(hash) % CURSOR_COLORS.length];
};

export default function Home() {
  const { boardId } = useParams();
  const normalizedBoardId = Array.isArray(boardId) ? boardId[0] : boardId;
  const [socket, setSocket] = useState<RealtimeClient | null>(null);
  const [cursorPositions, setCursorPositions] = useState<Map<string, any>>(new Map());
  const [roomMeta, setRoomMeta] = useState<RoomMeta>({
    readOnly: false,
    hasPasscode: false,
    isHost: false,
  });
  const [authRequired, setAuthRequired] = useState(false);
  const [authError, setAuthError] = useState("");
  const [passcode, setPasscode] = useState("");

  useEffect(() => {
    if (!normalizedBoardId) {
      return;
    }

    const savedHostToken =
      typeof window !== "undefined"
        ? localStorage.getItem(`hostToken:${normalizedBoardId}`) || ""
        : "";

    const client = new RealtimeClient();
    client.emit("join-room", {
      boardId: normalizedBoardId,
      data: { hostToken: savedHostToken },
    });
    setSocket(client);

    return () => {
      client.close();
      setSocket(null);
    };
  }, [normalizedBoardId]);

  useEffect(() => {
    if (!socket || !normalizedBoardId) {
      return;
    }

    const handleCursorData = (data: any) => {
      setCursorPositions((prev) => {
        const next = new Map(prev);
        next.set(data.id, data);
        return next;
      });
    };

    const handleCursorLeave = (data: any) => {
      setCursorPositions((prev) => {
        const next = new Map(prev);
        next.delete(data.id);
        return next;
      });
    };

    const handleAuthRequired = (data: any) => {
      setAuthRequired(true);
      setAuthError(data?.error || "");
    };

    const handleRoomMeta = (data: any) => {
      setAuthRequired(false);
      setAuthError("");
      if (data?.hostToken && typeof window !== "undefined") {
        localStorage.setItem(`hostToken:${normalizedBoardId}`, data.hostToken);
      }
      setRoomMeta({
        readOnly: Boolean(data?.readOnly),
        hasPasscode: Boolean(data?.hasPasscode),
        isHost: Boolean(data?.isHost),
        hostToken: data?.hostToken,
      });
    };

    const handleRoomLockUpdated = (data: any) => {
      setRoomMeta((prev) => ({
        ...prev,
        readOnly: Boolean(data?.readOnly),
        hasPasscode: Boolean(data?.hasPasscode),
      }));
    };

    socket.on("cursor-data", handleCursorData);
    socket.on("cursor-leave", handleCursorLeave);
    socket.on("room-auth-required", handleAuthRequired);
    socket.on("room-meta", handleRoomMeta);
    socket.on("room-lock-updated", handleRoomLockUpdated);

    return () => {
      socket.off("cursor-data", handleCursorData);
      socket.off("cursor-leave", handleCursorLeave);
      socket.off("room-auth-required", handleAuthRequired);
      socket.off("room-meta", handleRoomMeta);
      socket.off("room-lock-updated", handleRoomLockUpdated);
    };
  }, [socket, normalizedBoardId]);

  const handlePasscodeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!socket || !normalizedBoardId || !passcode.trim()) {
      return;
    }
    const savedHostToken =
      typeof window !== "undefined"
        ? localStorage.getItem(`hostToken:${normalizedBoardId}`) || ""
        : "";
    socket.emit("join-room", {
      boardId: normalizedBoardId,
      data: { passcode: passcode.trim(), hostToken: savedHostToken },
    });
  };

  const onMouseMove = (e: any) => {
    if (!socket || !normalizedBoardId || authRequired) {
      return;
    }

    const data = { x: e.clientX, y: e.clientY, id: socket.id };
    socket.emit("cursor-presence", { data, boardId: normalizedBoardId });
  };

  const onMouseLeave = () => {
    if (!socket || !normalizedBoardId || authRequired) {
      return;
    }

    socket.emit("cursor-leave", { boardId: normalizedBoardId });
  };

  const isReadOnly = roomMeta.readOnly && !roomMeta.isHost;

  return (
    <main>
      <div
        className="h-full w-full flex justify-center items-center overflow-hidden"
        onMouseMove={onMouseMove}
        onMouseLeave={onMouseLeave}
      >
        <RoomLockControl
          roomMeta={roomMeta}
          socket={socket ?? undefined}
          boardId={normalizedBoardId}
        />
        <Canvas
          socket={socket ?? undefined}
          boardId={normalizedBoardId}
          isReadOnly={isReadOnly}
        />

        {authRequired && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/30 backdrop-blur-sm p-4">
            <form
              onSubmit={handlePasscodeSubmit}
              className="w-full max-w-xs p-5 rounded-2xl bg-white border border-zinc-200 shadow-xl space-y-3"
            >
              <div className="flex items-center gap-2 text-sm font-semibold text-zinc-900">
                <Lock className="w-4 h-4 text-indigo-600" />
                <span>This room is locked</span>
              </div>
              <p className="text-xs text-zinc-500">
                Enter the room passcode to view and collaborate on this board.
              </p>
              <input
                type="password"
                autoFocus
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                placeholder="Enter passcode"
                className="w-full px-3 py-2 text-sm bg-zinc-50 border border-zinc-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
              {authError && (
                <p className="text-xs text-red-600">{authError}</p>
              )}
              <button
                type="submit"
                className="w-full py-2 text-sm font-medium bg-indigo-600 text-white rounded-xl hover:bg-indigo-700 transition-colors cursor-pointer"
              >
                Unlock Room
              </button>
            </form>
          </div>
        )}

        {Array.from(cursorPositions.values()).map((cursor) => (
          <div
            key={cursor.id}
            style={{
              position: "absolute",
              top: cursor.y,
              left: cursor.x,
              pointerEvents: "none",
            }}
          >
            {socket && cursor.id !== socket.id && (
              <MousePointer2
                className="w-4 h-4 drop-shadow-xs"
                style={{
                  color: getCursorColor(cursor.id),
                  fill: getCursorColor(cursor.id),
                }}
              />
            )}
          </div>
        ))}
      </div>
    </main>
  );
}
