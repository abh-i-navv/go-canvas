"use client"
import { useEffect, useState } from "react";
import { Canvas } from "../components/canvas";
import { MousePointer2 } from "lucide-react";
import { useParams } from "next/navigation";
import { RealtimeClient } from "@/lib/realtime-client";

export default function Home() {
  const {boardId} = useParams()
  const normalizedBoardId = Array.isArray(boardId) ? boardId[0] : boardId
  const [socket, setSocket] = useState<RealtimeClient | null>(null)
  const [cursorPositions, setCursorPositions] = useState<Map<string, any>>(new Map())

  useEffect(() => {
    if (!normalizedBoardId) {
      return
    }

    const client = new RealtimeClient()
    client.emit("join-room", normalizedBoardId)
    setSocket(client)

    return () => {
      client.close()
      setSocket(null)
    }
  }, [normalizedBoardId])

  useEffect(() => {
    if (!socket) {
      return
    }

    const handleCursorData = (data: any) => {
      setCursorPositions((prev) => {
        const next = new Map(prev)
        next.set(data.id, data)
        return next
      })
    }

    const handleCursorLeave = (data: any) => {
      setCursorPositions((prev) => {
        const next = new Map(prev)
        next.delete(data.id)
        return next
      })
    }

    socket.on('cursor-data', handleCursorData);
    socket.on('cursor-leave', handleCursorLeave);

    return () => {
      socket.off('cursor-data', handleCursorData);
      socket.off('cursor-leave', handleCursorLeave);
    };
  }, [socket]);

  const onMouseMove = (e:any) => {
    if (!socket || !normalizedBoardId) {
      return
    }

    const data = { x: e.clientX, y: e.clientY, id: socket.id };
    socket.emit('cursor-presence', {data, boardId: normalizedBoardId});
  };

  const onMouseLeave = () => {
    if (!socket || !normalizedBoardId) {
      return
    }

    socket.emit('cursor-leave', {boardId: normalizedBoardId});
  };

  return (
    <main>
      <div className="h-full w-full flex justify-center items-center overflow-y-scroll no-scrollbar overflow-hidden" onMouseMove={onMouseMove} onMouseLeave={onMouseLeave}>
        <Canvas socket={socket ?? undefined} boardId={normalizedBoardId}/>

        {Array.from(cursorPositions.values()).map((cursor) => (
            <div
              key={cursor.id}
              style={{
                position: 'absolute',
                top: cursor.y,
                left: cursor.x,
                pointerEvents: 'none'
            }}
            >
              {socket && cursor.id !== socket.id &&
                <MousePointer2 className=" text-purple-500"/>}
            </div>
          ))
        }
      </div>
    </main>
  );
}
