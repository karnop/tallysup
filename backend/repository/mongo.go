package repository

import (
	"context"
	"fmt"
	"log"
	"time"

	"go.mongodb.org/mongo-driver/v2/mongo"
	"go.mongodb.org/mongo-driver/v2/mongo/options"
	"go.mongodb.org/mongo-driver/v2/mongo/readpref"
)

type DB struct {
	Client   *mongo.Client
	Database *mongo.Database
}

// Connect initializes a MongoDB Atlas client and verifies connectivity via Ping.
func Connect(ctx context.Context, uri, dbName string) (*DB, error) {
	if uri == "" {
		log.Println("[repository] MONGO_URI not set — running without database connection")
		return nil, nil
	}
	if dbName == "" {
		dbName = "tallysup"
	}

	client, err := mongo.Connect(options.Client().ApplyURI(uri))
	if err != nil {
		return nil, fmt.Errorf("mongo connect: %w", err)
	}

	pingCtx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()

	if err := client.Ping(pingCtx, readpref.Primary()); err != nil {
		_ = client.Disconnect(ctx)
		return nil, fmt.Errorf("mongo ping: %w", err)
	}

	log.Printf("[repository] Connected to MongoDB Atlas (db=%s)", dbName)
	return &DB{
		Client:   client,
		Database: client.Database(dbName),
	}, nil
}

func (db *DB) Ping(ctx context.Context) error {
	if db == nil || db.Client == nil {
		return fmt.Errorf("database not connected")
	}
	pingCtx, cancel := context.WithTimeout(ctx, 3*time.Second)
	defer cancel()
	return db.Client.Ping(pingCtx, readpref.Primary())
}

func (db *DB) Close(ctx context.Context) {
	if db == nil || db.Client == nil {
		return
	}
	if err := db.Client.Disconnect(ctx); err != nil {
		log.Printf("[repository] disconnect error: %v", err)
	}
}
