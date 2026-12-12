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
	ErrWhatsAppNotLinked = errors.New("whatsapp number not linked")
	ErrLinkCodeNotFound  = errors.New("link code invalid or expired")
	ErrPendingNotFound   = errors.New("no pending password-protected pdf")
)

type WhatsAppLink struct {
	ID         bson.ObjectID `bson:"_id,omitempty"`
	PhoneE164  string        `bson:"phone_e164"`
	UserID     string        `bson:"user_id"`
	VerifiedAt time.Time     `bson:"verified_at"`
}

type WhatsAppLinkCode struct {
	ID        bson.ObjectID `bson:"_id,omitempty"`
	Code      string        `bson:"code"`
	UserID    string        `bson:"user_id"`
	ExpiresAt time.Time     `bson:"expires_at"`
}

type WhatsAppPending struct {
	ID        bson.ObjectID `bson:"_id,omitempty"`
	PhoneE164 string        `bson:"phone_e164"`
	UserID    string        `bson:"user_id"`
	MediaID   string        `bson:"media_id"`
	Filename  string        `bson:"filename"`
	ExpiresAt time.Time     `bson:"expires_at"`
}

type WhatsAppEvent struct {
	ID        string    `bson:"_id"`
	CreatedAt time.Time `bson:"created_at"`
}

type WhatsAppRepository struct {
	links   *mongo.Collection
	codes   *mongo.Collection
	pending *mongo.Collection
	events  *mongo.Collection
}

func NewWhatsAppRepository(db *DB) *WhatsAppRepository {
	if db == nil || db.Database == nil {
		return &WhatsAppRepository{}
	}
	return &WhatsAppRepository{
		links:   db.Database.Collection("whatsapp_links"),
		codes:   db.Database.Collection("whatsapp_link_codes"),
		pending: db.Database.Collection("whatsapp_pending"),
		events:  db.Database.Collection("whatsapp_events"),
	}
}

func (r *WhatsAppRepository) EnsureIndexes(ctx context.Context) error {
	if r.links == nil {
		return nil
	}
	idxCtx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()

	// whatsapp_links: unique phone_e164 and unique user_id
	if _, err := r.links.Indexes().CreateMany(idxCtx, []mongo.IndexModel{
		{Keys: bson.D{{Key: "phone_e164", Value: 1}}, Options: options.Index().SetUnique(true)},
		{Keys: bson.D{{Key: "user_id", Value: 1}}, Options: options.Index().SetUnique(true)},
	}); err != nil {
		return err
	}

	// whatsapp_link_codes: unique code + TTL on expires_at
	if _, err := r.codes.Indexes().CreateMany(idxCtx, []mongo.IndexModel{
		{Keys: bson.D{{Key: "code", Value: 1}}, Options: options.Index().SetUnique(true)},
		{Keys: bson.D{{Key: "expires_at", Value: 1}}, Options: options.Index().SetExpireAfterSeconds(0)},
	}); err != nil {
		return err
	}

	// whatsapp_pending: unique phone_e164 + TTL on expires_at
	if _, err := r.pending.Indexes().CreateMany(idxCtx, []mongo.IndexModel{
		{Keys: bson.D{{Key: "phone_e164", Value: 1}}, Options: options.Index().SetUnique(true)},
		{Keys: bson.D{{Key: "expires_at", Value: 1}}, Options: options.Index().SetExpireAfterSeconds(0)},
	}); err != nil {
		return err
	}

	// whatsapp_events: 24h TTL on created_at for wamid deduplication
	if _, err := r.events.Indexes().CreateOne(idxCtx, mongo.IndexModel{
		Keys:    bson.D{{Key: "created_at", Value: 1}},
		Options: options.Index().SetExpireAfterSeconds(86400),
	}); err != nil {
		return err
	}

	return nil
}

// MarkEventProcessed inserts wamid; returns true if already processed (duplicate webhook retry).
func (r *WhatsAppRepository) MarkEventProcessed(ctx context.Context, wamid string) (bool, error) {
	if r.events == nil || wamid == "" {
		return false, nil
	}
	_, err := r.events.InsertOne(ctx, WhatsAppEvent{
		ID:        wamid,
		CreatedAt: time.Now().UTC(),
	})
	if err != nil {
		if mongo.IsDuplicateKeyError(err) {
			return true, nil
		}
		return false, err
	}
	return false, nil
}

// SaveLinkCode replaces any previous code for this user with a new 10-minute code.
func (r *WhatsAppRepository) SaveLinkCode(ctx context.Context, userID, code string, ttl time.Duration) error {
	if r.codes == nil {
		return ErrDBNotConfigured
	}
	_, _ = r.codes.DeleteMany(ctx, bson.M{"user_id": userID})
	_, err := r.codes.InsertOne(ctx, WhatsAppLinkCode{
		ID:        bson.NewObjectID(),
		Code:      code,
		UserID:    userID,
		ExpiresAt: time.Now().UTC().Add(ttl),
	})
	return err
}

// ConsumeLinkCode looks up and deletes a valid non-expired code, returning its userID.
func (r *WhatsAppRepository) ConsumeLinkCode(ctx context.Context, code string) (string, error) {
	if r.codes == nil {
		return "", ErrDBNotConfigured
	}
	var doc WhatsAppLinkCode
	err := r.codes.FindOneAndDelete(ctx, bson.M{
		"code":       code,
		"expires_at": bson.M{"$gt": time.Now().UTC()},
	}).Decode(&doc)
	if err != nil {
		if errors.Is(err, mongo.ErrNoDocuments) {
			return "", ErrLinkCodeNotFound
		}
		return "", err
	}
	return doc.UserID, nil
}

// UpsertLink binds phone_e164 <-> user_id (replacing any previous link for that user or phone).
func (r *WhatsAppRepository) UpsertLink(ctx context.Context, phoneE164, userID string) error {
	if r.links == nil {
		return ErrDBNotConfigured
	}
	_, _ = r.links.DeleteMany(ctx, bson.M{
		"$or": []bson.M{
			{"phone_e164": phoneE164},
			{"user_id": userID},
		},
	})
	_, err := r.links.InsertOne(ctx, WhatsAppLink{
		ID:         bson.NewObjectID(),
		PhoneE164:  phoneE164,
		UserID:     userID,
		VerifiedAt: time.Now().UTC(),
	})
	return err
}

func (r *WhatsAppRepository) FindLinkByPhone(ctx context.Context, phoneE164 string) (*WhatsAppLink, error) {
	if r.links == nil {
		return nil, ErrDBNotConfigured
	}
	var link WhatsAppLink
	err := r.links.FindOne(ctx, bson.M{"phone_e164": phoneE164}).Decode(&link)
	if err != nil {
		if errors.Is(err, mongo.ErrNoDocuments) {
			return nil, ErrWhatsAppNotLinked
		}
		return nil, err
	}
	return &link, nil
}

func (r *WhatsAppRepository) FindLinkByUser(ctx context.Context, userID string) (*WhatsAppLink, error) {
	if r.links == nil {
		return nil, ErrDBNotConfigured
	}
	var link WhatsAppLink
	err := r.links.FindOne(ctx, bson.M{"user_id": userID}).Decode(&link)
	if err != nil {
		if errors.Is(err, mongo.ErrNoDocuments) {
			return nil, ErrWhatsAppNotLinked
		}
		return nil, err
	}
	return &link, nil
}

func (r *WhatsAppRepository) DeleteLinkByUser(ctx context.Context, userID string) error {
	if r.links == nil {
		return ErrDBNotConfigured
	}
	_, err := r.links.DeleteOne(ctx, bson.M{"user_id": userID})
	return err
}

// SavePending stores a password-protected PDF's Meta media_id for 15 minutes.
func (r *WhatsAppRepository) SavePending(ctx context.Context, phoneE164, userID, mediaID, filename string, ttl time.Duration) error {
	if r.pending == nil {
		return ErrDBNotConfigured
	}
	filter := bson.M{"phone_e164": phoneE164}
	update := bson.M{
		"$set": bson.M{
			"user_id":    userID,
			"media_id":   mediaID,
			"filename":   filename,
			"expires_at": time.Now().UTC().Add(ttl),
		},
		"$setOnInsert": bson.M{
			"_id":        bson.NewObjectID(),
			"phone_e164": phoneE164,
		},
	}
	_, err := r.pending.UpdateOne(ctx, filter, update, options.UpdateOne().SetUpsert(true))
	return err
}

func (r *WhatsAppRepository) FindPendingByPhone(ctx context.Context, phoneE164 string) (*WhatsAppPending, error) {
	if r.pending == nil {
		return nil, ErrDBNotConfigured
	}
	var doc WhatsAppPending
	err := r.pending.FindOne(ctx, bson.M{
		"phone_e164": phoneE164,
		"expires_at": bson.M{"$gt": time.Now().UTC()},
	}).Decode(&doc)
	if err != nil {
		if errors.Is(err, mongo.ErrNoDocuments) {
			return nil, ErrPendingNotFound
		}
		return nil, err
	}
	return &doc, nil
}

func (r *WhatsAppRepository) DeletePendingByPhone(ctx context.Context, phoneE164 string) {
	if r.pending == nil {
		return
	}
	_, _ = r.pending.DeleteOne(ctx, bson.M{"phone_e164": phoneE164})
}
