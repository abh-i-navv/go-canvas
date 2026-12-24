package main

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"os"
	"os/signal"
	"strings"
	"sync"
	"syscall"
	"time"

	"canvas-backend/internal/database"

	"github.com/gorilla/websocket"
	"github.com/joho/godotenv"
	"golang.org/x/crypto/bcrypt"
)

const (
	idleFlushDelay = 2 * time.Second
	maxFlushWait   = 12 * time.Second
	pongWait       = 60 * time.Second
	pingPeriod     = 25 * time.Second
	maxMessageSize = 16 * 1024 * 1024 // 16 MB
)

type Message struct {
	Type    string          `json:"type"`
	BoardID string          `json:"boardId"`
	Data    json.RawMessage `json:"data"`
}

type Client struct {
	ID         string
	Conn       *websocket.Conn
	RoomID     string
	Authorized bool
	IsHost     bool
	writeMu    sync.Mutex
}

func (c *Client) SendJSON(v any) error {
	c.writeMu.Lock()
	defer c.writeMu.Unlock()
	return c.Conn.WriteJSON(v)
}

type BoardState struct {
	Elements     map[string]json.RawMessage
	Order        []string
	ReadOnly     bool
	HostToken    string
	PasscodeHash string
	Dirty        bool
	FirstDirtyAt time.Time
	IdleTimer    *time.Timer
}

func newBoardState(hostToken string) *BoardState {
	return &BoardState{
		Elements:  make(map[string]json.RawMessage),
		Order:     make([]string, 0),
		HostToken: hostToken,
	}
}

func generateToken() string {
	b := make([]byte, 16)
	if _, err := rand.Read(b); err != nil {
		return time.Now().Format("20060102150405.000000")
	}
	return hex.EncodeToString(b)
}

type elementIDPayload struct {
	ID string `json:"id"`
}

type deletePayload struct {
	ID  string   `json:"id"`
	IDs []string `json:"ids"`
}

type joinPayload struct {
	HostToken string `json:"hostToken"`
	Passcode  string `json:"passcode"`
}

type setRoomLockPayload struct {
	HostToken     string `json:"hostToken"`
	ReadOnly      *bool  `json:"readOnly"`
	Passcode      string `json:"passcode"`
	ClearPasscode bool   `json:"clearPasscode"`
}

type reorderPayload struct {
	Order []string `json:"order"`
}

var (
	allowedOrigins = parseAllowedOrigins()
	upgrader       = websocket.Upgrader{
		CheckOrigin: func(r *http.Request) bool {
			if len(allowedOrigins) == 0 {
				return true
			}
			origin := r.Header.Get("Origin")
			return allowedOrigins[origin]
		},
	}
	clients = make(map[*Client]bool)
	rooms   = make(map[string]map[*Client]bool)
	boards  = make(map[string]*BoardState)
	mutex   = sync.Mutex{}
	store   *database.Store
)

func parseAllowedOrigins() map[string]bool {
	raw := strings.TrimSpace(os.Getenv("ALLOWED_ORIGINS"))
	if raw == "" {
		return nil
	}
	res := make(map[string]bool)
	for _, part := range strings.Split(raw, ",") {
		trimmed := strings.TrimSpace(part)
		if trimmed != "" {
			res[trimmed] = true
		}
	}
	return res
}

func handleHealth(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/json")
	mongoStatus := "disabled"
	if store != nil {
		ctx, cancel := context.WithTimeout(r.Context(), 2*time.Second)
		defer cancel()
		if err := store.Ping(ctx); err != nil {
			mongoStatus = "error"
		} else {
			mongoStatus = "ok"
		}
	}
	w.WriteHeader(http.StatusOK)
	_ = json.NewEncoder(w).Encode(map[string]string{
		"status": "ok",
		"mongo":  mongoStatus,
	})
}

func handleConnections(w http.ResponseWriter, r *http.Request) {
	conn, err := upgrader.Upgrade(w, r, nil)
	if err != nil {
		log.Println(err)
		return
	}

	conn.SetReadLimit(maxMessageSize)
	_ = conn.SetReadDeadline(time.Now().Add(pongWait))
	conn.SetPongHandler(func(string) error {
		_ = conn.SetReadDeadline(time.Now().Add(pongWait))
		return nil
	})

	client := &Client{
		ID:   conn.RemoteAddr().String(),
		Conn: conn,
	}

	mutex.Lock()
	clients[client] = true
	mutex.Unlock()

	log.Println("User connected", client.ID)

	done := make(chan struct{})
	go func() {
		ticker := time.NewTicker(pingPeriod)
		defer ticker.Stop()
		for {
			select {
			case <-ticker.C:
				client.writeMu.Lock()
				_ = conn.SetWriteDeadline(time.Now().Add(10 * time.Second))
				err := conn.WriteMessage(websocket.PingMessage, nil)
				_ = conn.SetWriteDeadline(time.Time{})
				client.writeMu.Unlock()
				if err != nil {
					return
				}
			case <-done:
				return
			}
		}
	}()

	defer close(done)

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
		joinRoom(client, msg.BoardID, msg.Data)

	case "set-room-lock":
		handleSetRoomLock(client, msg.BoardID, msg.Data)

	case "clear-board":
		if !canClientMutate(client, msg.BoardID) {
			return
		}
		clearBoard(msg.BoardID)
		broadcastToRoom(client, msg.BoardID, Message{
			Type:    "clear-board",
			BoardID: msg.BoardID,
		})

	case "reorder-board":
		if !canClientMutate(client, msg.BoardID) {
			return
		}
		var rp reorderPayload
		if err := json.Unmarshal(msg.Data, &rp); err != nil || len(rp.Order) == 0 {
			return
		}
		reorderBoard(msg.BoardID, rp.Order)
		broadcastToRoom(client, msg.BoardID, Message{
			Type:    "board-reordered",
			BoardID: msg.BoardID,
			Data:    msg.Data,
		})

	case "board-action":
		if !canClientMutate(client, msg.BoardID) {
			return
		}
		broadcastToRoom(client, msg.BoardID, Message{
			Type:    "undo-redo",
			BoardID: msg.BoardID,
			Data:    msg.Data,
		})

	case "cursor-presence":
		if !client.Authorized {
			return
		}
		broadcastToRoom(client, msg.BoardID, Message{
			Type:    "cursor-data",
			BoardID: msg.BoardID,
			Data:    msg.Data,
		})

	case "cursor-leave":
		if !client.Authorized {
			return
		}
		broadcastToRoom(client, msg.BoardID, Message{
			Type:    "cursor-leave",
			BoardID: msg.BoardID,
			Data:    []byte(`{"id":"` + client.ID + `"}`),
		})

	case "draw":
		if !canClientMutate(client, msg.BoardID) {
			return
		}
		upsertBoardElement(msg.BoardID, msg.Data)
		broadcastToRoom(client, msg.BoardID, Message{
			Type:    "draw-data",
			BoardID: msg.BoardID,
			Data:    msg.Data,
		})

	case "update-board":
		if !canClientMutate(client, msg.BoardID) {
			return
		}
		upsertBoardElement(msg.BoardID, msg.Data)
		broadcastToRoom(client, msg.BoardID, Message{
			Type:    "update-data",
			BoardID: msg.BoardID,
			Data:    msg.Data,
		})

	case "delete-element", "delete-elements":
		if !canClientMutate(client, msg.BoardID) {
			return
		}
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

func canClientMutate(client *Client, roomID string) bool {
	if !client.Authorized || roomID == "" || client.RoomID != roomID {
		return false
	}
	mutex.Lock()
	board := boards[roomID]
	readOnly := board != nil && board.ReadOnly
	mutex.Unlock()

	if readOnly && !client.IsHost {
		_ = client.SendJSON(Message{
			Type:    "room-locked",
			BoardID: roomID,
		})
		return false
	}
	return true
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

func loadOrCreateBoard(roomID string) (*BoardState, bool, error) {
	mutex.Lock()
	if b, ok := boards[roomID]; ok {
		mutex.Unlock()
		return b, false, nil
	}
	mutex.Unlock()

	var doc *database.BoardDoc
	if store != nil {
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		loaded, err := store.LoadBoard(ctx, roomID)
		cancel()
		if err != nil {
			return nil, false, err
		}
		doc = loaded
	}

	mutex.Lock()
	defer mutex.Unlock()

	// Re-check after DB call in case another goroutine loaded it concurrently
	if b, ok := boards[roomID]; ok {
		return b, false, nil
	}

	if doc != nil {
		b := newBoardState(doc.HostToken)
		b.ReadOnly = doc.ReadOnly
		b.PasscodeHash = doc.PasscodeHash
		for _, rawStr := range doc.Elements {
			raw := json.RawMessage(rawStr)
			var idHolder elementIDPayload
			if err := json.Unmarshal(raw, &idHolder); err == nil && idHolder.ID != "" {
				b.Elements[idHolder.ID] = raw
				b.Order = append(b.Order, idHolder.ID)
			}
		}
		boards[roomID] = b
		return b, false, nil
	}

	b := newBoardState(generateToken())
	boards[roomID] = b
	return b, true, nil
}

func markBoardDirtyLocked(roomID string, board *BoardState) {
	now := time.Now()
	if !board.Dirty {
		board.Dirty = true
		board.FirstDirtyAt = now
	}

	if board.IdleTimer != nil {
		board.IdleTimer.Stop()
	}

	if now.Sub(board.FirstDirtyAt) >= maxFlushWait {
		doc := snapshotBoardDocLocked(roomID, board)
		board.Dirty = false
		go persistBoardDoc(doc)
		return
	}

	board.IdleTimer = time.AfterFunc(idleFlushDelay, func() {
		flushBoard(roomID, false)
	})
}

func snapshotBoardDocLocked(roomID string, board *BoardState) *database.BoardDoc {
	elements := make([]string, 0, len(board.Order))
	for _, id := range board.Order {
		if raw, ok := board.Elements[id]; ok {
			elements = append(elements, string(raw))
		}
	}
	return &database.BoardDoc{
		ID:           roomID,
		Elements:     elements,
		ReadOnly:     board.ReadOnly,
		HostToken:    board.HostToken,
		PasscodeHash: board.PasscodeHash,
	}
}

func persistBoardDoc(doc *database.BoardDoc) bool {
	if store == nil || doc == nil {
		return false
	}
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	if err := store.SaveBoard(ctx, doc); err != nil {
		log.Println("Failed to persist board", doc.ID, ":", err)
		return false
	}
	return true
}

func flushBoard(roomID string, evictIfEmpty bool) {
	mutex.Lock()
	board, ok := boards[roomID]
	if !ok {
		mutex.Unlock()
		return
	}

	var doc *database.BoardDoc
	if board.Dirty {
		if board.IdleTimer != nil {
			board.IdleTimer.Stop()
			board.IdleTimer = nil
		}
		doc = snapshotBoardDocLocked(roomID, board)
		board.Dirty = false
	}
	mutex.Unlock()

	persisted := true
	if doc != nil {
		persisted = persistBoardDoc(doc)
	}

	// Only evict from memory if MongoDB is connected and persistence succeeded
	if evictIfEmpty && store != nil && persisted {
		mutex.Lock()
		if b, exists := boards[roomID]; exists && !b.Dirty && len(rooms[roomID]) == 0 {
			if b.IdleTimer != nil {
				b.IdleTimer.Stop()
			}
			delete(boards, roomID)
			delete(rooms, roomID)
		}
		mutex.Unlock()
	} else if !persisted && doc != nil {
		mutex.Lock()
		if b, exists := boards[roomID]; exists {
			b.Dirty = true
		}
		mutex.Unlock()
	}
}

func flushAllBoards() {
	mutex.Lock()
	docs := make([]*database.BoardDoc, 0)
	for roomID, board := range boards {
		if board.IdleTimer != nil {
			board.IdleTimer.Stop()
			board.IdleTimer = nil
		}
		if board.Dirty {
			docs = append(docs, snapshotBoardDocLocked(roomID, board))
			board.Dirty = false
		}
	}
	mutex.Unlock()

	for _, doc := range docs {
		persistBoardDoc(doc)
	}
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

	board, exists := boards[roomID]
	if !exists {
		board = newBoardState(generateToken())
		boards[roomID] = board
	}
	if _, ok := board.Elements[idHolder.ID]; !ok {
		board.Order = append(board.Order, idHolder.ID)
	}
	board.Elements[idHolder.ID] = append(json.RawMessage(nil), raw...)
	markBoardDirtyLocked(roomID, board)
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

	changed := false
	for id := range toDelete {
		if _, ok := board.Elements[id]; ok {
			delete(board.Elements, id)
			changed = true
		}
	}

	if !changed {
		return
	}

	filtered := board.Order[:0]
	for _, id := range board.Order {
		if !toDelete[id] {
			filtered = append(filtered, id)
		}
	}
	board.Order = filtered
	markBoardDirtyLocked(roomID, board)
}

func clearBoard(roomID string) {
	if roomID == "" {
		return
	}

	mutex.Lock()
	defer mutex.Unlock()

	board, exists := boards[roomID]
	if !exists {
		return
	}
	board.Elements = make(map[string]json.RawMessage)
	board.Order = make([]string, 0)
	markBoardDirtyLocked(roomID, board)
}

func reorderBoard(roomID string, newOrder []string) {
	if roomID == "" || len(newOrder) == 0 {
		return
	}

	mutex.Lock()
	defer mutex.Unlock()

	board, exists := boards[roomID]
	if !exists {
		return
	}

	seen := make(map[string]bool, len(newOrder))
	ordered := make([]string, 0, len(board.Order))
	for _, id := range newOrder {
		if _, existsInBoard := board.Elements[id]; existsInBoard && !seen[id] {
			seen[id] = true
			ordered = append(ordered, id)
		}
	}
	for _, id := range board.Order {
		if _, existsInBoard := board.Elements[id]; existsInBoard && !seen[id] {
			seen[id] = true
			ordered = append(ordered, id)
		}
	}
	board.Order = ordered
	markBoardDirtyLocked(roomID, board)
}

func joinRoom(client *Client, roomID string, raw json.RawMessage) {
	if roomID == "" {
		return
	}

	var jp joinPayload
	if len(raw) > 0 {
		_ = json.Unmarshal(raw, &jp)
	}

	board, isNewBoard, err := loadOrCreateBoard(roomID)
	if err != nil {
		log.Println("Failed to load board", roomID, ":", err)
		return
	}

	mutex.Lock()
	isHost := jp.HostToken != "" && jp.HostToken == board.HostToken
	if isNewBoard || board.HostToken == "" {
		if board.HostToken == "" {
			board.HostToken = generateToken()
		}
		isHost = true
		markBoardDirtyLocked(roomID, board)
	}

	// Verify passcode if room is passcode-protected and caller is not already host
	if board.PasscodeHash != "" && !isHost {
		if jp.Passcode == "" || bcrypt.CompareHashAndPassword([]byte(board.PasscodeHash), []byte(jp.Passcode)) != nil {
			mutex.Unlock()
			errMsg := ""
			if jp.Passcode != "" {
				errMsg = "Incorrect passcode"
			}
			authPayload, _ := json.Marshal(map[string]string{"error": errMsg})
			_ = client.SendJSON(Message{
				Type:    "room-auth-required",
				BoardID: roomID,
				Data:    authPayload,
			})
			return
		}
		// Anyone who authenticates with the valid passcode can manage room lock/passcode
		isHost = true
	}

	if rooms[roomID] == nil {
		rooms[roomID] = make(map[*Client]bool)
	}
	rooms[roomID][client] = true
	client.RoomID = roomID
	client.Authorized = true
	client.IsHost = isHost

	snapshot := make([]json.RawMessage, 0, len(board.Order))
	for _, id := range board.Order {
		if el, ok := board.Elements[id]; ok {
			snapshot = append(snapshot, el)
		}
	}
	readOnly := board.ReadOnly
	hasPasscode := board.PasscodeHash != ""
	hostTokenToSend := ""
	if isHost {
		hostTokenToSend = board.HostToken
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

	metaPayload, _ := json.Marshal(map[string]any{
		"readOnly":    readOnly,
		"hasPasscode": hasPasscode,
		"isHost":      isHost,
		"hostToken":   hostTokenToSend,
	})
	if err := client.SendJSON(Message{
		Type:    "room-meta",
		BoardID: roomID,
		Data:    metaPayload,
	}); err != nil {
		log.Println("Failed to send room meta:", err)
	}

	broadcastRoomPresence(roomID)
}

func broadcastRoomPresence(roomID string) {
	if roomID == "" {
		return
	}
	mutex.Lock()
	count := len(rooms[roomID])
	mutex.Unlock()
	payload, _ := json.Marshal(map[string]int{"count": count})
	broadcastToAllInRoom(roomID, Message{
		Type:    "room-presence",
		BoardID: roomID,
		Data:    payload,
	})
}

func handleSetRoomLock(client *Client, roomID string, raw json.RawMessage) {
	if !client.Authorized || roomID == "" || client.RoomID != roomID {
		return
	}

	var p setRoomLockPayload
	if err := json.Unmarshal(raw, &p); err != nil {
		return
	}

	mutex.Lock()
	board, exists := boards[roomID]
	if !exists {
		mutex.Unlock()
		return
	}

	isAuthorizedHost := client.IsHost || (p.HostToken != "" && p.HostToken == board.HostToken)
	canClaimPasscode := board.PasscodeHash == "" && p.Passcode != "" && p.ReadOnly == nil && !p.ClearPasscode

	if !isAuthorizedHost && !canClaimPasscode {
		mutex.Unlock()
		return
	}
	if isAuthorizedHost || canClaimPasscode {
		client.IsHost = true
	}

	if p.ReadOnly != nil && isAuthorizedHost {
		board.ReadOnly = *p.ReadOnly
	}
	if p.ClearPasscode && isAuthorizedHost {
		board.PasscodeHash = ""
	} else if p.Passcode != "" {
		hash, err := bcrypt.GenerateFromPassword([]byte(p.Passcode), bcrypt.DefaultCost)
		if err != nil {
			mutex.Unlock()
			log.Println("Failed to hash passcode:", err)
			return
		}
		board.PasscodeHash = string(hash)
	}

	markBoardDirtyLocked(roomID, board)
	readOnly := board.ReadOnly
	hasPasscode := board.PasscodeHash != ""
	hostTokenToSend := board.HostToken
	mutex.Unlock()

	if canClaimPasscode && !isAuthorizedHost {
		metaPayload, _ := json.Marshal(map[string]any{
			"readOnly":    readOnly,
			"hasPasscode": hasPasscode,
			"isHost":      true,
			"hostToken":   hostTokenToSend,
		})
		_ = client.SendJSON(Message{
			Type:    "room-meta",
			BoardID: roomID,
			Data:    metaPayload,
		})
	}

	payload, _ := json.Marshal(map[string]bool{
		"readOnly":    readOnly,
		"hasPasscode": hasPasscode,
	})
	broadcastToAllInRoom(roomID, Message{
		Type:    "room-lock-updated",
		BoardID: roomID,
		Data:    payload,
	})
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

func broadcastToAllInRoom(roomID string, msg Message) {
	if roomID == "" {
		return
	}

	mutex.Lock()
	roomClients := make([]*Client, 0, len(rooms[roomID]))
	for client := range rooms[roomID] {
		roomClients = append(roomClients, client)
	}
	mutex.Unlock()

	for _, client := range roomClients {
		if err := client.SendJSON(msg); err != nil {
			log.Println("Failed to broadcast to client:", client.ID, err)
		}
	}
}

func removeClient(client *Client) {
	var emptyRoomID string
	var leftRoomID string

	mutex.Lock()
	delete(clients, client)

	if client.RoomID != "" && rooms[client.RoomID] != nil {
		leftRoomID = client.RoomID
		delete(rooms[client.RoomID], client)
		if len(rooms[client.RoomID]) == 0 {
			emptyRoomID = client.RoomID
			leftRoomID = ""
		}
	}
	mutex.Unlock()

	if leftRoomID != "" {
		broadcastRoomPresence(leftRoomID)
	}
	if emptyRoomID != "" {
		go flushBoard(emptyRoomID, true)
	}

	client.Conn.Close()
}

func main() {
	_ = godotenv.Load(".env", "server-go/.env")

	mongoURI := os.Getenv("MONGODB_URI")
	mongoDB := os.Getenv("MONGODB_DB")
	if mongoURI != "" {
		s, err := database.Connect(mongoURI, mongoDB)
		if err != nil {
			log.Println("Warning: MongoDB connection failed, running in memory-only mode:", err)
		} else {
			store = s
			log.Println("Connected to MongoDB")
		}
	} else {
		log.Println("Warning: MONGODB_URI not set, running in memory-only mode")
	}

	port := os.Getenv("PORT")
	if port == "" {
		port = "5000"
	}

	mux := http.NewServeMux()
	mux.HandleFunc("/ws", handleConnections)
	mux.HandleFunc("/health", handleHealth)

	srv := &http.Server{
		Addr:    ":" + port,
		Handler: mux,
	}

	go func() {
		log.Println("Server running at http://localhost:" + port)
		if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			log.Fatal(err)
		}
	}()

	stop := make(chan os.Signal, 1)
	signal.Notify(stop, syscall.SIGINT, syscall.SIGTERM)
	<-stop

	log.Println("Shutting down server and flushing dirty boards...")
	flushAllBoards()

	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	_ = srv.Shutdown(ctx)
	if store != nil {
		_ = store.Close(ctx)
	}
}
