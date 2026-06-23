package main

import (
	"canvas-backend/internal/redis"
	"canvas-backend/internal/websocket"
	"log"
	"net/http"
	"os"

	"github.com/joho/godotenv"
)

func main() {
	err := godotenv.Load()
	if err != nil {
		log.Fatal("Error loading env file")
	}

	redisUrl := os.Getenv("REDIS_URL")

	pubsub := redis.NewPubSub(redisUrl, "")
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
