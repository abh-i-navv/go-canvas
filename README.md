# Go Canvas

Go Canvas is a collaborative whiteboard app with a Next.js frontend and a Go WebSocket backend.

Users can draw on a shared board, open board-specific routes, and see realtime cursor and drawing updates across connected clients.

## Project Structure

```text
.
+-- client/              # Next.js frontend
+-- server-go/           # Go WebSocket server
+-- docker-compose.yml   # Local multi-service Docker setup
```

## Tech Stack

- Next.js 16
- React 19
- TypeScript
- Tailwind CSS
- Go
- Gorilla WebSocket

## Features

- Freehand drawing
- Lines, rectangles, ellipses, and text tools
- Eraser and clear board actions
- Undo and redo controls
- Board-specific collaborative sessions
- Realtime cursor presence

## How It Works

- The frontend runs from `client/`
- The backend runs from `server-go/`
- The frontend connects to the WebSocket backend at `/ws`
- By default, the client uses `ws://localhost:5000/ws`
- You can override that with `NEXT_PUBLIC_WS_URL`

The WebSocket URL logic lives in [client/src/lib/realtime-client.ts](/d:/projects/go-canvas/client/src/lib/realtime-client.ts).

## Local Development

### Prerequisites

- Node.js 20+ or newer
- npm
- Go 1.26+

### 1. Start the Go backend

Open a terminal in `server-go/`:

```bash
go run main.go
```

The server starts on `http://localhost:5000` and exposes the WebSocket endpoint at `ws://localhost:5000/ws`.

### 2. Start the Next.js frontend

Open another terminal in `client/`:

```bash
npm install
npm run dev
```

Then open `http://localhost:3000`.

## Realtime Configuration

The frontend supports a custom WebSocket URL through:

```bash
NEXT_PUBLIC_WS_URL
```

Example:

```bash
NEXT_PUBLIC_WS_URL=ws://localhost:5000/ws
```

Because this variable is prefixed with `NEXT_PUBLIC_`, it is exposed to the browser and should point to a URL the browser can actually reach.

You can start from the example file in `client/.env.local.example` and create your own `client/.env.local`.

## Routes

- `/` renders the main canvas
- `/[boardId]` opens a collaborative board room

The board room page creates a socket connection and joins a room using the `boardId`.

## Docker

This project is already set up as two Docker services:

- `client` for the Next.js frontend
- `server-go` for the Go WebSocket backend

The current Docker setup includes:

- a `client/Dockerfile`
- a `server-go/Dockerfile`
- a root `docker-compose.yml`

When running in Docker locally, the browser should usually connect to:

```bash
ws://localhost:5000/ws
```

not a Docker-internal hostname such as `ws://server-go:5000/ws`, because the WebSocket connection is opened by the browser, not by the container network.


## Notes

- The frontend folder currently contains both `package-lock.json` and `yarn.lock`
- It is best to standardize on one package manager to avoid inconsistent installs
- The existing `client/README.md` is the default Next.js starter README

## Useful Commands

Frontend:

```bash
cd client
npm install
npm run dev
npm run build
npm run start
```

Backend:

```bash
cd server-go
go mod download
go run main.go
go build
```

