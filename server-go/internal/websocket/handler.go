package websocket

import (
	"canvas-backend/internal/models"
	redispkg "canvas-backend/internal/redis"
	"log"
	"net/http"

	"github.com/google/uuid"
	"github.com/gorilla/websocket"
)

type Handler struct {
	Hub    *Hub
	PubSub *redispkg.PubSub
}

func NewHandler(hub *Hub, pubsub *redispkg.PubSub) *Handler {
	return &Handler{
		Hub:    hub,
		PubSub: pubsub,
	}
}

var upgrader = websocket.Upgrader{
	CheckOrigin: func(r *http.Request) bool {
		return true
	},
}

func (h *Handler) HandleConnections(w http.ResponseWriter, r *http.Request) {
	conn, err := upgrader.Upgrade(w, r, nil)
	if err != nil {
		log.Println(err)
		return
	}

	client := &Client{
		ID:   uuid.NewString(),
		Conn: conn,
		Send: make(chan models.Message, 256),
		done: make(chan struct{}),
	}

	go client.WritePump()

	log.Println("User connected", client.ID)

	for {
		var msg models.Message
		err := conn.ReadJSON(&msg)

		if err != nil {
			log.Println("Disconnectd:", client.ID)
			h.Hub.RemoveClient(client)
			return
		}

		h.HandleEvent(client, msg)
	}
}
