package repository

import (
	"context"
	"errors"
	"time"

	"go.mongodb.org/mongo-driver/v2/bson"
	"go.mongodb.org/mongo-driver/v2/mongo"
	"go.mongodb.org/mongo-driver/v2/mongo/options"
)

var (
	ErrUserNotFound      = errors.New("user not found")
	ErrEmailAlreadyInUse = errors.New("email already in use")
	ErrDBNotConfigured   = errors.New("database not configured")
)

type User struct {
	ID            bson.ObjectID `bson:"_id,omitempty"`
	Email         string        `bson:"email"`
	PasswordHash  string        `bson:"password_hash"`
	Name          string        `bson:"name"`
	Plan          string        `bson:"plan"`
	PlanExpiresAt time.Time     `bson:"plan_expires_at"`
	CreatedAt     time.Time     `bson:"created_at"`
}

func (u *User) IsPlanActive() bool {
	if u == nil {
		return false
	}
	if u.Plan == "free" {
		return true
	}
	return !u.PlanExpiresAt.IsZero() && u.PlanExpiresAt.After(time.Now().UTC())
}

type UserRepository struct {
	col *mongo.Collection
}

func NewUserRepository(db *DB) *UserRepository {
	if db == nil || db.Database == nil {
		return &UserRepository{col: nil}
	}
	return &UserRepository{col: db.Database.Collection("users")}
}

func (r *UserRepository) EnsureIndexes(ctx context.Context) error {
	if r.col == nil {
		return nil
	}
	idxCtx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()

	_, err := r.col.Indexes().CreateOne(idxCtx, mongo.IndexModel{
		Keys:    bson.D{{Key: "email", Value: 1}},
		Options: options.Index().SetUnique(true),
	})
	return err
}

func (r *UserRepository) Create(ctx context.Context, user *User) error {
	if r.col == nil {
		return ErrDBNotConfigured
	}
	user.ID = bson.NewObjectID()
	user.CreatedAt = time.Now().UTC()

	_, err := r.col.InsertOne(ctx, user)
	if err != nil {
		if mongo.IsDuplicateKeyError(err) {
			return ErrEmailAlreadyInUse
		}
		return err
	}
	return nil
}

func (r *UserRepository) FindByEmail(ctx context.Context, email string) (*User, error) {
	if r.col == nil {
		return nil, ErrDBNotConfigured
	}
	var user User
	err := r.col.FindOne(ctx, bson.M{"email": email}).Decode(&user)
	if err != nil {
		if errors.Is(err, mongo.ErrNoDocuments) {
			return nil, ErrUserNotFound
		}
		return nil, err
	}
	return &user, nil
}

func (r *UserRepository) FindByID(ctx context.Context, hexID string) (*User, error) {
	if r.col == nil {
		return nil, ErrDBNotConfigured
	}
	oid, err := bson.ObjectIDFromHex(hexID)
	if err != nil {
		return nil, ErrUserNotFound
	}
	var user User
	err = r.col.FindOne(ctx, bson.M{"_id": oid}).Decode(&user)
	if err != nil {
		if errors.Is(err, mongo.ErrNoDocuments) {
			return nil, ErrUserNotFound
		}
		return nil, err
	}
	return &user, nil
}
