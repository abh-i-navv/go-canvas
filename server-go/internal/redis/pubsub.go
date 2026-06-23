package redis

import (
	"canvas-backend/internal/models"
	"context"
	"encoding/json"
	"fmt"

	"github.com/google/uuid"
	"github.com/redis/go-redis/v9"
)

type PubSub struct {
	client   *redis.Client
	ctx      context.Context
	serverID string
}

var ctx = context.Background()

func NewPubSub(addr, password string) *PubSub {

	// for tcp
	opts, _ := redis.ParseURL(addr)
	client := redis.NewClient(opts)

	// for local redis server

	// client := redis.NewClient(&redis.Options{
	// 	Addr:      addr,
	// 	Password:  password,
	// 	DB:        0,
	// 	TLSConfig: &tls.Config{},
	// })

	return &PubSub{
		client:   client,
		ctx:      context.Background(),
		serverID: uuid.NewString(),
	}
}

func (p *PubSub) Ping() error {
	return p.client.Ping(p.ctx).Err()
}

func channelName(boardID string) string {
	return fmt.Sprintf("board:%s", boardID)
}

func (p *PubSub) Publish(clientID string, msg models.Message) error {
	msg.Meta.ClientID = clientID
	msg.Meta.ServerID = p.serverID

	payload, err := json.Marshal(msg)

	if err != nil {
		return err
	}

	return p.client.Publish(
		p.ctx,
		channelName(msg.BoardID),
		payload,
	).Err()
}

func (p *PubSub) Subscribe(roomID string) (<-chan models.Message, func() error, error) {
	sub := p.client.Subscribe(p.ctx, channelName(roomID))

	_, err := sub.Receive(p.ctx)
	if err != nil {
		return nil, nil, err
	}

	messages := make(chan models.Message, 100)

	go func() {
		defer close(messages)

		ch := sub.Channel()

		for msg := range ch {
			var event models.Message

			err := json.Unmarshal([]byte(msg.Payload), &event)
			if err != nil {
				continue
			}

			messages <- event
		}

	}()

	cleanup := func() error {
		return sub.Close()
	}

	return messages, cleanup, nil
}
