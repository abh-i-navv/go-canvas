package main

import (
	"encoding/json"
	"log"
	"net/http"
	"sync"

	"github.com/gorilla/websocket"
)

type Message struct {
	Type    string          `json:"type"`
	BoardID string          `json:"boardId"`
	Data    json.RawMessage `json:"data"`
}

type Client struct {
	ID     string
	Conn   *websocket.Conn
	RoomID string
}

var (
	upgrader = websocket.Upgrader{
		CheckOrigin: func(r *http.Request) bool {
			return true
		},
	}
	clients   = make(map[*Client]bool)
	rooms     = make(map[string]map[*Client]bool)
	broadcast = make(chan Message)
	mutex     = sync.Mutex{}
)

func handleConnections(w http.ResponseWriter, r *http.Request) {
	conn, err := upgrader.Upgrade(w, r, nil)
	if err != nil {
		log.Println(err)
		return
	}

	client := &Client{
		ID:   conn.RemoteAddr().String(),
		Conn: conn,
	}

	mutex.Lock()
	clients[client] = true
	mutex.Unlock()

	log.Println("User connected", client.ID)

	for {
		var msg Message
		err := conn.ReadJSON(&msg)

		if err != nil {
			log.Println("Disconnectd:", client.ID)
			removeClient(client)
			return
		}

		handleEvent(client, msg)
	}
}

func handleEvent(client *Client, msg Message) {
	switch msg.Type {
	case "join-room":
		joinRoom(client, msg.BoardID)

	case "clear-board":
		broadcastToRoom(client, msg.BoardID, Message{
			Type: "board-data",
		})

	case "board-action":
		broadcastToRoom(client, msg.BoardID, Message{
			Type: "undo-redo",
			Data: msg.Data,
		})

	case "cursor-presence":
		broadcastToRoom(client, msg.BoardID, Message{
			Type: "cursor-data",
			Data: msg.Data,
		})

	case "cursor-leave":
		broadcastToRoom(client, msg.BoardID, Message{
			Type: "cursor-leave",
			Data: []byte(`{"id":"` + client.ID + `"}`),
		})

	case "draw":
		broadcastToRoom(client, msg.BoardID, Message{
			Type: "draw-data",
			Data: msg.Data,
		})

	case "update-board":
		broadcastToRoom(client, msg.BoardID, Message{
			Type: "update-data",
			Data: msg.Data,
		})
	}
}

func joinRoom(client *Client, roomID string) {
	mutex.Lock()
	defer mutex.Unlock()

	if rooms[roomID] == nil {
		rooms[roomID] = make(map[*Client]bool)
	}
	rooms[roomID][client] = true
	client.RoomID = roomID
}

func broadcastToRoom(sender *Client, roomID string, msg Message) {
	mutex.Lock()
	defer mutex.Unlock()

	for client := range rooms[roomID] {
		if client != sender {
			client.Conn.WriteJSON(msg)
		}
	}
}

func removeClient(client *Client) {
	mutex.Lock()
	defer mutex.Unlock()

	delete(clients, client)

	if client.RoomID != "" {
		delete(rooms[client.RoomID], client)
	}

	client.Conn.Close()
}

func main() {
	http.HandleFunc("/ws", handleConnections)

	log.Println("Server running at http://localhost:5000")
	log.Fatal(http.ListenAndServe(":5000", nil))
}
