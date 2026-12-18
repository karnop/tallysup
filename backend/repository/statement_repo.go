package repository

import (
	"context"
	"errors"
	"time"

	"go.mongodb.org/mongo-driver/v2/bson"
	"go.mongodb.org/mongo-driver/v2/mongo"
	"go.mongodb.org/mongo-driver/v2/mongo/options"
)

var ErrStatementNotFound = errors.New("statement not found")

type StatementRow struct {
	ID            int    `bson:"id" json:"id"`
	Date          string `bson:"date" json:"date"`
	Narration     string `bson:"narration" json:"narration"`
	Withdrawal    string `bson:"withdrawal" json:"withdrawal"`
	Deposit       string `bson:"deposit" json:"deposit"`
	Balance       string `bson:"balance" json:"balance"`
	IsValid       bool   `bson:"is_valid" json:"is_valid"`
	BalanceDiff   string `bson:"balance_diff" json:"balance_diff"`
	VoucherType   string `bson:"voucher_type" json:"voucher_type"`
	CounterLedger string `bson:"counter_ledger" json:"counter_ledger"`
	Included      bool   `bson:"included" json:"included"`
}

type StatementSummary struct {
	TotalRows       int    `bson:"total_rows" json:"total_rows"`
	InvalidRows     int    `bson:"invalid_rows" json:"invalid_rows"`
	IsFullyVerified bool   `bson:"is_fully_verified" json:"is_fully_verified"`
	TotalWithdrawal string `bson:"total_withdrawal" json:"total_withdrawal"`
	TotalDeposit    string `bson:"total_deposit" json:"total_deposit"`
	OpeningBalance  string `bson:"opening_balance" json:"opening_balance"`
	ClosingBalance  string `bson:"closing_balance" json:"closing_balance"`
}

type Statement struct {
	ID             bson.ObjectID    `bson:"_id,omitempty"`
	UserID         string           `bson:"user_id"`
	Source         string           `bson:"source"`
	Filename       string           `bson:"filename"`
	BankLedgerName string           `bson:"bank_ledger_name"`
	Status         string           `bson:"status"`
	OpeningBalance string           `bson:"opening_balance"`
	Summary        StatementSummary `bson:"summary"`
	Rows           []StatementRow   `bson:"rows"`
	CreatedAt      time.Time        `bson:"created_at"`
	UpdatedAt      time.Time        `bson:"updated_at"`
}

type StatementRepository struct {
	col *mongo.Collection
}

func NewStatementRepository(db *DB) *StatementRepository {
	if db == nil || db.Database == nil {
		return &StatementRepository{col: nil}
	}
	return &StatementRepository{col: db.Database.Collection("statements")}
}

func (r *StatementRepository) EnsureIndexes(ctx context.Context) error {
	if r.col == nil {
		return nil
	}
	idxCtx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()

	_, err := r.col.Indexes().CreateOne(idxCtx, mongo.IndexModel{
		Keys: bson.D{
			{Key: "user_id", Value: 1},
			{Key: "created_at", Value: -1},
		},
	})
	return err
}

func (r *StatementRepository) Create(ctx context.Context, stmt *Statement) error {
	if r.col == nil {
		return ErrDBNotConfigured
	}
	now := time.Now().UTC()
	stmt.ID = bson.NewObjectID()
	stmt.CreatedAt = now
	stmt.UpdatedAt = now

	_, err := r.col.InsertOne(ctx, stmt)
	return err
}

func (r *StatementRepository) ListByUser(ctx context.Context, userID string, page, limit int64) ([]Statement, int64, error) {
	if r.col == nil {
		return nil, 0, ErrDBNotConfigured
	}
	if page < 1 {
		page = 1
	}
	if limit < 1 || limit > 100 {
		limit = 20
	}

	filter := bson.M{"user_id": userID}
	total, err := r.col.CountDocuments(ctx, filter)
	if err != nil {
		return nil, 0, err
	}

	opts := options.Find().
		SetSort(bson.D{{Key: "created_at", Value: -1}}).
		SetProjection(bson.M{"rows": 0}).
		SetSkip((page - 1) * limit).
		SetLimit(limit)

	cur, err := r.col.Find(ctx, filter, opts)
	if err != nil {
		return nil, 0, err
	}
	defer cur.Close(ctx)

	var out []Statement
	if err := cur.All(ctx, &out); err != nil {
		return nil, 0, err
	}
	return out, total, nil
}

func (r *StatementRepository) FindByID(ctx context.Context, hexID, userID string) (*Statement, error) {
	if r.col == nil {
		return nil, ErrDBNotConfigured
	}
	oid, err := bson.ObjectIDFromHex(hexID)
	if err != nil {
		return nil, ErrStatementNotFound
	}
	var stmt Statement
	err = r.col.FindOne(ctx, bson.M{"_id": oid, "user_id": userID}).Decode(&stmt)
	if err != nil {
		if errors.Is(err, mongo.ErrNoDocuments) {
			return nil, ErrStatementNotFound
		}
		return nil, err
	}
	return &stmt, nil
}

func (r *StatementRepository) Update(ctx context.Context, hexID, userID, bankLedger string, summary StatementSummary, rows []StatementRow) (*Statement, error) {
	if r.col == nil {
		return nil, ErrDBNotConfigured
	}
	oid, err := bson.ObjectIDFromHex(hexID)
	if err != nil {
		return nil, ErrStatementNotFound
	}
	update := bson.M{
		"$set": bson.M{
			"bank_ledger_name": bankLedger,
			"summary":          summary,
			"rows":             rows,
			"updated_at":       time.Now().UTC(),
		},
	}
	opts := options.FindOneAndUpdate().SetReturnDocument(options.After)
	var updated Statement
	err = r.col.FindOneAndUpdate(ctx, bson.M{"_id": oid, "user_id": userID}, update, opts).Decode(&updated)
	if err != nil {
		if errors.Is(err, mongo.ErrNoDocuments) {
			return nil, ErrStatementNotFound
		}
		return nil, err
	}
	return &updated, nil
}

func (r *StatementRepository) Rename(ctx context.Context, hexID, userID, filename string) error {
	if r.col == nil {
		return ErrDBNotConfigured
	}
	oid, err := bson.ObjectIDFromHex(hexID)
	if err != nil {
		return ErrStatementNotFound
	}
	res, err := r.col.UpdateOne(ctx, bson.M{"_id": oid, "user_id": userID}, bson.M{
		"$set": bson.M{
			"filename":   filename,
			"updated_at": time.Now().UTC(),
		},
	})
	if err != nil {
		return err
	}
	if res.MatchedCount == 0 {
		return ErrStatementNotFound
	}
	return nil
}

func (r *StatementRepository) MarkExported(ctx context.Context, hexID, userID string) error {
	if r.col == nil || hexID == "" {
		return nil
	}
	oid, err := bson.ObjectIDFromHex(hexID)
	if err != nil {
		return nil
	}
	_, err = r.col.UpdateOne(ctx, bson.M{"_id": oid, "user_id": userID}, bson.M{
		"$set": bson.M{
			"status":     "exported",
			"updated_at": time.Now().UTC(),
		},
	})
	return err
}

func (r *StatementRepository) Delete(ctx context.Context, hexID, userID string) error {
	if r.col == nil {
		return ErrDBNotConfigured
	}
	oid, err := bson.ObjectIDFromHex(hexID)
	if err != nil {
		return ErrStatementNotFound
	}
	res, err := r.col.DeleteOne(ctx, bson.M{"_id": oid, "user_id": userID})
	if err != nil {
		return err
	}
	if res.DeletedCount == 0 {
		return ErrStatementNotFound
	}
	return nil
}
