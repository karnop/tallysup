package repository

import (
	"context"
	"errors"
	"time"

	"go.mongodb.org/mongo-driver/v2/bson"
	"go.mongodb.org/mongo-driver/v2/mongo"
	"go.mongodb.org/mongo-driver/v2/mongo/options"
)

var ErrRuleNotFound = errors.New("rule not found")

type LedgerRule struct {
	ID            bson.ObjectID `bson:"_id,omitempty"`
	UserID        string        `bson:"user_id"`
	Keyword       string        `bson:"keyword"`
	VoucherType   string        `bson:"voucher_type"`
	CounterLedger string        `bson:"counter_ledger"`
	CreatedAt     time.Time     `bson:"created_at"`
}

type RuleRepository struct {
	col *mongo.Collection
}

func NewRuleRepository(db *DB) *RuleRepository {
	if db == nil || db.Database == nil {
		return &RuleRepository{col: nil}
	}
	return &RuleRepository{col: db.Database.Collection("ledger_rules")}
}

func (r *RuleRepository) EnsureIndexes(ctx context.Context) error {
	if r.col == nil {
		return nil
	}
	idxCtx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()

	_, err := r.col.Indexes().CreateOne(idxCtx, mongo.IndexModel{
		Keys: bson.D{
			{Key: "user_id", Value: 1},
			{Key: "keyword", Value: 1},
		},
		Options: options.Index().SetUnique(true),
	})
	return err
}

func (r *RuleRepository) Upsert(ctx context.Context, rule *LedgerRule) (*LedgerRule, error) {
	if r.col == nil {
		return nil, ErrDBNotConfigured
	}
	now := time.Now().UTC()
	filter := bson.M{"user_id": rule.UserID, "keyword": rule.Keyword}
	update := bson.M{
		"$set": bson.M{
			"voucher_type":   rule.VoucherType,
			"counter_ledger": rule.CounterLedger,
		},
		"$setOnInsert": bson.M{
			"_id":        bson.NewObjectID(),
			"user_id":    rule.UserID,
			"keyword":    rule.Keyword,
			"created_at": now,
		},
	}
	opts := options.FindOneAndUpdate().SetUpsert(true).SetReturnDocument(options.After)
	var saved LedgerRule
	if err := r.col.FindOneAndUpdate(ctx, filter, update, opts).Decode(&saved); err != nil {
		return nil, err
	}
	return &saved, nil
}

func (r *RuleRepository) ListByUser(ctx context.Context, userID string) ([]LedgerRule, error) {
	if r.col == nil {
		return nil, ErrDBNotConfigured
	}
	opts := options.Find().SetSort(bson.D{{Key: "created_at", Value: -1}})
	cur, err := r.col.Find(ctx, bson.M{"user_id": userID}, opts)
	if err != nil {
		return nil, err
	}
	defer cur.Close(ctx)

	var rules []LedgerRule
	if err := cur.All(ctx, &rules); err != nil {
		return nil, err
	}
	return rules, nil
}

func (r *RuleRepository) Delete(ctx context.Context, hexID, userID string) error {
	if r.col == nil {
		return ErrDBNotConfigured
	}
	oid, err := bson.ObjectIDFromHex(hexID)
	if err != nil {
		return ErrRuleNotFound
	}
	res, err := r.col.DeleteOne(ctx, bson.M{"_id": oid, "user_id": userID})
	if err != nil {
		return err
	}
	if res.DeletedCount == 0 {
		return ErrRuleNotFound
	}
	return nil
}
