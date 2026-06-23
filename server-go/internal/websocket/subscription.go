package websocket

func (h *Hub) subscribeRoom(roomID string) error {
	h.mu.Lock()
	sub, ok := h.subscriptions[roomID]
	if ok {
		h.mu.Unlock()
		<-sub.ready
		return sub.err
	}

	// Create pending subscription
	sub = &roomSubscription{
		ready: make(chan struct{}),
	}
	h.subscriptions[roomID] = sub
	h.mu.Unlock()

	// Perform the Redis subscription outside the global lock
	messages, cancel, err := h.pubsub.Subscribe(roomID)
	if err != nil {
		h.mu.Lock()
		if h.subscriptions[roomID] == sub {
			delete(h.subscriptions, roomID)
		}
		h.mu.Unlock()

		sub.err = err
		close(sub.ready)
		return err
	}

	sub.messages = messages
	sub.cancel = cancel
	close(sub.ready)

	// Start room message pump
	go func() {
		for msg := range messages {
			h.Broadcast(msg)
		}
	}()

	return nil
}
