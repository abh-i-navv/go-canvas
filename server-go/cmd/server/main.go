package main

import (
	"canvas-backend/internal/redis"
	"canvas-backend/internal/websocket"
	"log"
	"net/http"
)

func main() {
	pubsub := redis.NewPubSub("localhost:6379", "")
	hub := websocket.NewHub(pubsub)

	if err := pubsub.Ping(); err != nil {
		log.Fatal("Failed to connect to Redis:", err)
	}

	log.Println("Connected to Redis")

	handler := websocket.NewHandler(hub, pubsub)

	http.HandleFunc("/ws", handler.HandleConnections)
	log.Println("Server running at :5000")

	log.Fatal(http.ListenAndServe(":5000", nil))

}
