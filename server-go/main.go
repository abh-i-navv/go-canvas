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
	ID      string
	Conn    *websocket.Conn
	RoomID  string
	writeMu sync.Mutex
}

func (c *Client) SendJSON(v any) error {
	c.writeMu.Lock()
	defer c.writeMu.Unlock()
	return c.Conn.WriteJSON(v)
}

type BoardState struct {
	Elements map[string]json.RawMessage
	Order    []string
}

func newBoardState() *BoardState {
	return &BoardState{
		Elements: make(map[string]json.RawMessage),
		Order:    make([]string, 0),
	}
}

type elementIDPayload struct {
	ID string `json:"id"`
}

type deletePayload struct {
	ID  string   `json:"id"`
	IDs []string `json:"ids"`
}

var (
	upgrader = websocket.Upgrader{
		CheckOrigin: func(r *http.Request) bool {
			return true
		},
	}
	clients = make(map[*Client]bool)
	rooms   = make(map[string]map[*Client]bool)
	boards  = make(map[string]*BoardState)
	mutex   = sync.Mutex{}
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
			log.Println("Disconnected:", client.ID)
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
		clearBoard(msg.BoardID)
		broadcastToRoom(client, msg.BoardID, Message{
			Type:    "clear-board",
			BoardID: msg.BoardID,
		})

	case "board-action":
		broadcastToRoom(client, msg.BoardID, Message{
			Type:    "undo-redo",
			BoardID: msg.BoardID,
			Data:    msg.Data,
		})

	case "cursor-presence":
		broadcastToRoom(client, msg.BoardID, Message{
			Type:    "cursor-data",
			BoardID: msg.BoardID,
			Data:    msg.Data,
		})

	case "cursor-leave":
		broadcastToRoom(client, msg.BoardID, Message{
			Type:    "cursor-leave",
			BoardID: msg.BoardID,
			Data:    []byte(`{"id":"` + client.ID + `"}`),
		})

	case "draw":
		upsertBoardElement(msg.BoardID, msg.Data)
		broadcastToRoom(client, msg.BoardID, Message{
			Type:    "draw-data",
			BoardID: msg.BoardID,
			Data:    msg.Data,
		})

	case "update-board":
		upsertBoardElement(msg.BoardID, msg.Data)
		broadcastToRoom(client, msg.BoardID, Message{
			Type:    "update-data",
			BoardID: msg.BoardID,
			Data:    msg.Data,
		})

	case "delete-element", "delete-elements":
		ids := extractDeleteIDs(msg.Data)
		if len(ids) == 0 {
			return
		}
		deleteBoardElements(msg.BoardID, ids)
		payload, err := json.Marshal(map[string][]string{"ids": ids})
		if err != nil {
			log.Println("Failed to marshal delete payload:", err)
			return
		}
		broadcastToRoom(client, msg.BoardID, Message{
			Type:    "delete-elements",
			BoardID: msg.BoardID,
			Data:    payload,
		})
	}
}

func extractDeleteIDs(raw json.RawMessage) []string {
	var p deletePayload
	if err := json.Unmarshal(raw, &p); err != nil {
		return nil
	}
	if len(p.IDs) > 0 {
		return p.IDs
	}
	if p.ID != "" {
		return []string{p.ID}
	}
	return nil
}

func getOrCreateBoardLocked(roomID string) *BoardState {
	board, exists := boards[roomID]
	if !exists {
		board = newBoardState()
		boards[roomID] = board
	}
	return board
}

func upsertBoardElement(roomID string, raw json.RawMessage) {
	if roomID == "" || len(raw) == 0 {
		return
	}
	var idHolder elementIDPayload
	if err := json.Unmarshal(raw, &idHolder); err != nil || idHolder.ID == "" {
		return
	}

	mutex.Lock()
	defer mutex.Unlock()

	board := getOrCreateBoardLocked(roomID)
	if _, exists := board.Elements[idHolder.ID]; !exists {
		board.Order = append(board.Order, idHolder.ID)
	}
	board.Elements[idHolder.ID] = append(json.RawMessage(nil), raw...)
}

func deleteBoardElements(roomID string, ids []string) {
	if roomID == "" || len(ids) == 0 {
		return
	}

	toDelete := make(map[string]bool, len(ids))
	for _, id := range ids {
		toDelete[id] = true
	}

	mutex.Lock()
	defer mutex.Unlock()

	board, exists := boards[roomID]
	if !exists {
		return
	}

	for id := range toDelete {
		delete(board.Elements, id)
	}

	filtered := board.Order[:0]
	for _, id := range board.Order {
		if !toDelete[id] {
			filtered = append(filtered, id)
		}
	}
	board.Order = filtered
}

func clearBoard(roomID string) {
	if roomID == "" {
		return
	}

	mutex.Lock()
	defer mutex.Unlock()

	boards[roomID] = newBoardState()
}

func joinRoom(client *Client, roomID string) {
	if roomID == "" {
		return
	}

	mutex.Lock()
	if rooms[roomID] == nil {
		rooms[roomID] = make(map[*Client]bool)
	}
	rooms[roomID][client] = true
	client.RoomID = roomID

	board := getOrCreateBoardLocked(roomID)
	snapshot := make([]json.RawMessage, 0, len(board.Order))
	for _, id := range board.Order {
		if el, ok := board.Elements[id]; ok {
			snapshot = append(snapshot, el)
		}
	}
	mutex.Unlock()

	data, err := json.Marshal(snapshot)
	if err != nil {
		log.Println("Failed to marshal board state:", err)
		return
	}

	if err := client.SendJSON(Message{
		Type:    "board-state",
		BoardID: roomID,
		Data:    data,
	}); err != nil {
		log.Println("Failed to send board state:", err)
	}
}

func broadcastToRoom(sender *Client, roomID string, msg Message) {
	if roomID == "" {
		return
	}

	mutex.Lock()
	roomClients := make([]*Client, 0, len(rooms[roomID]))
	for client := range rooms[roomID] {
		if client != sender {
			roomClients = append(roomClients, client)
		}
	}
	mutex.Unlock()

	for _, client := range roomClients {
		if err := client.SendJSON(msg); err != nil {
			log.Println("Failed to broadcast to client:", client.ID, err)
		}
	}
}

func removeClient(client *Client) {
	mutex.Lock()
	delete(clients, client)

	if client.RoomID != "" && rooms[client.RoomID] != nil {
		delete(rooms[client.RoomID], client)
	}
	mutex.Unlock()

	client.Conn.Close()
}

func main() {
	http.HandleFunc("/ws", handleConnections)

	log.Println("Server running at http://localhost:5000")
	log.Fatal(http.ListenAndServe(":5000", nil))
}
