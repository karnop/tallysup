package repository

import (
	"context"
	"errors"
	"time"

	"go.mongodb.org/mongo-driver/v2/bson"
	"go.mongodb.org/mongo-driver/v2/mongo"
	"go.mongodb.org/mongo-driver/v2/mongo/options"
)

type TallyLedger struct {
	Name   string `bson:"name" json:"name"`
	Parent string `bson:"parent" json:"parent"`
}

type UserLedgers struct {
	ID        bson.ObjectID `bson:"_id,omitempty"`
	UserID    string        `bson:"user_id"`
	Ledgers   []TallyLedger `bson:"ledgers"`
	UpdatedAt time.Time     `bson:"updated_at"`
}

type LedgerRepository struct {
	col *mongo.Collection
}

func NewLedgerRepository(db *DB) *LedgerRepository {
	if db == nil || db.Database == nil {
		return &LedgerRepository{col: nil}
	}
	return &LedgerRepository{col: db.Database.Collection("user_ledgers")}
}

func (r *LedgerRepository) EnsureIndexes(ctx context.Context) error {
	if r.col == nil {
		return nil
	}
	idxCtx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()

	_, err := r.col.Indexes().CreateOne(idxCtx, mongo.IndexModel{
		Keys:    bson.D{{Key: "user_id", Value: 1}},
		Options: options.Index().SetUnique(true),
	})
	return err
}

func (r *LedgerRepository) Upsert(ctx context.Context, userID string, ledgers []TallyLedger) error {
	if r.col == nil {
		return ErrDBNotConfigured
	}
	filter := bson.M{"user_id": userID}
	update := bson.M{
		"$set": bson.M{
			"ledgers":    ledgers,
			"updated_at": time.Now().UTC(),
		},
		"$setOnInsert": bson.M{
			"_id":     bson.NewObjectID(),
			"user_id": userID,
		},
	}
	_, err := r.col.UpdateOne(ctx, filter, update, options.UpdateOne().SetUpsert(true))
	return err
}

func (r *LedgerRepository) GetByUser(ctx context.Context, userID string) ([]TallyLedger, error) {
	if r.col == nil {
		return nil, ErrDBNotConfigured
	}
	var doc UserLedgers
	err := r.col.FindOne(ctx, bson.M{"user_id": userID}).Decode(&doc)
	if err != nil {
		if errors.Is(err, mongo.ErrNoDocuments) {
			return []TallyLedger{}, nil
		}
		return nil, err
	}
	return doc.Ledgers, nil
}
