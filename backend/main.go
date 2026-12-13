package main

import (
	"context"
	"log"
	"net/http"
	"os"
	"strconv"

	"github.com/joho/godotenv"

	"tallysup-backend/api"
	"tallysup-backend/repository"
	"tallysup-backend/resolver"
)

func main() {
	_ = godotenv.Load()

	port := os.Getenv("PORT")
	if port == "" {
		port = "8080"
	}
	mongoURI := os.Getenv("MONGO_URI")
	mongoDB := os.Getenv("MONGO_DB")
	jwtSecret := os.Getenv("JWT_SECRET")
	frontendOrigin := os.Getenv("FRONTEND_ORIGIN")

	ctx := context.Background()
	db, err := repository.Connect(ctx, mongoURI, mongoDB)
	if err != nil {
		log.Fatalf("[main] MongoDB Atlas connection failed: %v", err)
	}
	defer db.Close(ctx)

	// Repositories
	userRepo := repository.NewUserRepository(db)
	if err := userRepo.EnsureIndexes(ctx); err != nil {
		log.Fatalf("[main] failed to ensure user indexes: %v", err)
	}
	stmtRepo := repository.NewStatementRepository(db)
	if err := stmtRepo.EnsureIndexes(ctx); err != nil {
		log.Fatalf("[main] failed to ensure statement indexes: %v", err)
	}
	ruleRepo := repository.NewRuleRepository(db)
	if err := ruleRepo.EnsureIndexes(ctx); err != nil {
		log.Fatalf("[main] failed to ensure rule indexes: %v", err)
	}
	waRepo := repository.NewWhatsAppRepository(db)
	if err := waRepo.EnsureIndexes(ctx); err != nil {
		log.Fatalf("[main] failed to ensure whatsapp indexes: %v", err)
	}
	ledgerRepo := repository.NewLedgerRepository(db)
	if err := ledgerRepo.EnsureIndexes(ctx); err != nil {
		log.Fatalf("[main] failed to ensure ledger indexes: %v", err)
	}

	trialDays := 14
	if rawDays := os.Getenv("DEFAULT_TRIAL_DAYS"); rawDays != "" {
		if parsed, err := strconv.Atoi(rawDays); err == nil && parsed > 0 {
			trialDays = parsed
		}
	}

	// Resolvers
	authRes := resolver.NewAuthResolver(userRepo, jwtSecret, trialDays)
	statementRes := resolver.NewStatementResolver(stmtRepo, ruleRepo)
	ruleRes := resolver.NewRuleResolver(ruleRepo)
	waCfg := resolver.WhatsAppConfig{
		VerifyToken:   os.Getenv("WA_VERIFY_TOKEN"),
		AccessToken:   os.Getenv("WA_ACCESS_TOKEN"),
		PhoneNumberID: os.Getenv("WA_PHONE_NUMBER_ID"),
		AppSecret:     os.Getenv("WA_APP_SECRET"),
		BotNumber:     os.Getenv("WA_BOT_NUMBER"),
		AppPublicURL:  os.Getenv("APP_PUBLIC_URL"),
	}
	if waCfg.AppSecret == "" {
		log.Println("[main] WA_APP_SECRET not set — WhatsApp webhook signature check disabled (local dev)")
	}
	waRes := resolver.NewWhatsAppResolver(waCfg, waRepo, authRes, statementRes)
	ledgerRes := resolver.NewLedgerResolver(ledgerRepo, ruleRepo)

	// API Server
	srv := api.NewServer(db, authRes, statementRes, ruleRes, waRes, ledgerRes, frontendOrigin)

	addr := ":" + port
	log.Printf("Lekha Desk Go backend listening on http://localhost%s", addr)
	if err := http.ListenAndServe(addr, srv.Handler()); err != nil {
		log.Fatal(err)
	}
}
