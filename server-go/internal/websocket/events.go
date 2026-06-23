package websocket

import (
	"canvas-backend/internal/models"
	"log"
)

func (h *Handler) publish(client *Client, msg models.Message) {
	err := h.PubSub.Publish(client.ID, msg)
	if err != nil {
		log.Println("publish failed", err)
	}
}

func (h *Handler) HandleEvent(client *Client, msg models.Message) {
	switch msg.Type {
	case "join-room":
		if err := h.Hub.JoinRoom(client, msg.BoardID); err != nil {
			log.Println("failed to join room:", err)
			return
		}

	case "clear-board":
		h.publish(client, models.Message{
			Type:    "board-data",
			BoardID: msg.BoardID,
		})

	case "board-action":
		h.publish(client, models.Message{
			Type:    "undo-redo",
			Data:    msg.Data,
			BoardID: msg.BoardID,
		})

	case "cursor-presence":
		h.publish(client, models.Message{
			Type:    "cursor-data",
			Data:    msg.Data,
			BoardID: msg.BoardID,
		})

	case "cursor-leave":
		h.publish(client, models.Message{
			Type:    "cursor-leave",
			Data:    []byte(`{"id":"` + client.ID + `"}`),
			BoardID: msg.BoardID,
		})

	case "draw":
		h.publish(client, models.Message{
			Type:    "draw-data",
			BoardID: msg.BoardID,
			Data:    msg.Data,
		})

	case "update-board":
		h.publish(client, models.Message{
			Type:    "update-data",
			Data:    msg.Data,
			BoardID: msg.BoardID,
		})
	}
}
