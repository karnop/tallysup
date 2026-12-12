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
	frontendOrigin := os.Getenv("FRONTEND_ORIGIN")

	ctx := context.Background()
	db, err := repository.Connect(ctx, mongoURI, mongoDB)
	if err != nil {
		log.Fatalf("[main] MongoDB Atlas connection failed: %v", err)
	}
	defer db.Close(ctx)

	statementRes := resolver.NewStatementResolver()
	srv := api.NewServer(db, statementRes, frontendOrigin)

	addr := ":" + port
	log.Printf("TallySup Go backend listening on http://localhost%s", addr)
	if err := http.ListenAndServe(addr, srv.Handler()); err != nil {
		log.Fatal(err)
	}
}
