package websocket

import (
	"canvas-backend/internal/models"
	"sync"

	"github.com/gorilla/websocket"
)

type Client struct {
	ID     string
	Conn   *websocket.Conn
	RoomID string
	Send   chan models.Message
	done   chan struct{}
	once   sync.Once
}

func (c *Client) Close() {
	c.once.Do(func() {
		close(c.done)
		c.Conn.Close()
	})
}

func (c *Client) WritePump() {
	defer c.Close()
	for {
		select {
		case msg := <-c.Send:
			err := c.Conn.WriteJSON(msg)
			if err != nil {
				return
			}
		case <-c.done:
			return
		}
	}
}
