package websocket

import (
	"canvas-backend/internal/models"
	"canvas-backend/internal/redis"
	"sync"
)

type roomSubscription struct {
	messages <-chan models.Message
	cancel   func() error
	ready    chan struct{}
	err      error
}

type Hub struct {
	rooms map[string]map[*Client]bool

	subscriptions map[string]*roomSubscription

	pubsub *redis.PubSub

	mu sync.RWMutex
}

func NewHub(pubsub *redis.PubSub) *Hub {
	return &Hub{
		rooms:         make(map[string]map[*Client]bool),
		subscriptions: make(map[string]*roomSubscription),
		pubsub:        pubsub,
	}
}

func (h *Hub) JoinRoom(client *Client, roomID string) error {
	// 1. Ensure the new room is subscribed to Redis
	err := h.subscribeRoom(roomID)
	if err != nil {
		return err
	}

	h.mu.Lock()

	// 2. If client is already in a different room, leave it
	var oldSub *roomSubscription
	if client.RoomID != "" && client.RoomID != roomID {
		oldRoom := client.RoomID
		delete(h.rooms[oldRoom], client)
		if len(h.rooms[oldRoom]) == 0 {
			delete(h.rooms, oldRoom)
			if s, ok := h.subscriptions[oldRoom]; ok {
				oldSub = s
				delete(h.subscriptions, oldRoom)
			}
		}
	}

	// 3. Join the new room
	if h.rooms[roomID] == nil {
		h.rooms[roomID] = make(map[*Client]bool)
	}
	h.rooms[roomID][client] = true
	client.RoomID = roomID

	h.mu.Unlock()

	// 4. Cancel the old subscription outside the lock asynchronously
	if oldSub != nil {
		go func(s *roomSubscription) {
			<-s.ready
			if s.err == nil && s.cancel != nil {
				s.cancel()
			}
		}(oldSub)
	}

	return nil
}

func (h *Hub) Broadcast(msg models.Message) {
	h.mu.RLock()

	room := h.rooms[msg.BoardID]
	if room == nil {
		h.mu.RUnlock()
		return
	}

	clients := make([]*Client, 0, len(room))

	for client := range room {
		clients = append(clients, client)
	}

	h.mu.RUnlock()

	for _, client := range clients {
		if client.ID == msg.Meta.ClientID {
			continue
		}

		select {
		case client.Send <- msg:
		default:
		}
	}
}

func (h *Hub) RemoveClient(client *Client) {
	h.mu.Lock()
	var sub *roomSubscription

	if client.RoomID != "" {
		roomID := client.RoomID
		delete(h.rooms[roomID], client)

		if len(h.rooms[roomID]) == 0 {
			delete(h.rooms, roomID)
			if s, ok := h.subscriptions[roomID]; ok {
				sub = s
				delete(h.subscriptions, roomID)
			}
		}
	}
	h.mu.Unlock()

	if sub != nil {
		go func(s *roomSubscription) {
			<-s.ready
			if s.err == nil && s.cancel != nil {
				s.cancel()
			}
		}(sub)
	}

	client.Close()
}
