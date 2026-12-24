package database

import (
	"context"
	"errors"
	"time"

	"go.mongodb.org/mongo-driver/bson"
	"go.mongodb.org/mongo-driver/mongo"
	"go.mongodb.org/mongo-driver/mongo/options"
)

type BoardDoc struct {
	ID           string    `bson:"_id"`
	Elements     []string  `bson:"elements"`
	ReadOnly     bool      `bson:"readOnly"`
	HostToken    string    `bson:"hostToken,omitempty"`
	PasscodeHash string    `bson:"passcodeHash,omitempty"`
	UpdatedAt    time.Time `bson:"updatedAt"`
}

type Store struct {
	client     *mongo.Client
	collection *mongo.Collection
}

func Connect(uri, dbName string) (*Store, error) {
	if uri == "" {
		return nil, errors.New("MONGODB_URI is empty")
	}
	if dbName == "" {
		dbName = "go-canvas"
	}

	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()

	client, err := mongo.Connect(ctx, options.Client().ApplyURI(uri))
	if err != nil {
		return nil, err
	}

	if err := client.Ping(ctx, nil); err != nil {
		_ = client.Disconnect(context.Background())
		return nil, err
	}

	collection := client.Database(dbName).Collection("boards")
	return &Store{
		client:     client,
		collection: collection,
	}, nil
}

func (s *Store) LoadBoard(ctx context.Context, boardID string) (*BoardDoc, error) {
	if s == nil {
		return nil, nil
	}

	var doc BoardDoc
	err := s.collection.FindOne(ctx, bson.M{"_id": boardID}).Decode(&doc)
	if errors.Is(err, mongo.ErrNoDocuments) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &doc, nil
}

func (s *Store) SaveBoard(ctx context.Context, doc *BoardDoc) error {
	if s == nil || doc == nil || doc.ID == "" {
		return nil
	}

	doc.UpdatedAt = time.Now().UTC()
	update := bson.M{
		"$set": bson.M{
			"elements":     doc.Elements,
			"readOnly":     doc.ReadOnly,
			"hostToken":    doc.HostToken,
			"passcodeHash": doc.PasscodeHash,
			"updatedAt":    doc.UpdatedAt,
		},
	}

	opts := options.Update().SetUpsert(true)
	_, err := s.collection.UpdateOne(ctx, bson.M{"_id": doc.ID}, update, opts)
	return err
}

func (s *Store) Ping(ctx context.Context) error {
	if s == nil || s.client == nil {
		return errors.New("not connected")
	}
	return s.client.Ping(ctx, nil)
}

func (s *Store) Close(ctx context.Context) error {
	if s == nil || s.client == nil {
		return nil
	}
	return s.client.Disconnect(ctx)
}
