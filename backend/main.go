package main

import (
	"context"
	"log"
	"net/http"
	"os"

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

	// Resolvers
	authRes := resolver.NewAuthResolver(userRepo, jwtSecret)
	statementRes := resolver.NewStatementResolver(stmtRepo, ruleRepo)
	ruleRes := resolver.NewRuleResolver(ruleRepo)

	// API Server
	srv := api.NewServer(db, authRes, statementRes, ruleRes, frontendOrigin)

	addr := ":" + port
	log.Printf("TallySup Go backend listening on http://localhost%s", addr)
	if err := http.ListenAndServe(addr, srv.Handler()); err != nil {
		log.Fatal(err)
	}
}
