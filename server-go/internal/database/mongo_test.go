package database

import (
	"context"
	"os"
	"testing"
	"time"

	"github.com/joho/godotenv"
)

func TestMongoConnection(t *testing.T) {
	_ = godotenv.Load("../../.env")
	uri := os.Getenv("MONGODB_URI")
	if uri == "" {
		t.Skip("MONGODB_URI is empty")
	}
	store, err := Connect(uri, os.Getenv("MONGODB_DB"))
	if err != nil {
		t.Fatalf("Connect failed: %v", err)
	}
	defer store.Close(context.Background())

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	doc := &BoardDoc{
		ID:       "__diag_test__",
		Elements: []string{`{"id":"test1","type":"rectangle"}`},
	}
	if err := store.SaveBoard(ctx, doc); err != nil {
		t.Fatalf("SaveBoard failed: %v", err)
	}
	loaded, err := store.LoadBoard(ctx, "__diag_test__")
	if err != nil || loaded == nil || len(loaded.Elements) != 1 {
		t.Fatalf("LoadBoard failed: loaded=%v err=%v", loaded, err)
	}
	_, _ = store.collection.DeleteOne(ctx, map[string]string{"_id": "__diag_test__"})
	t.Log("MongoDB Connect + SaveBoard + LoadBoard OK")
}
