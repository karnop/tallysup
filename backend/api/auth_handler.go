package api

import (
	"encoding/json"
	"log"
	"net/http"

	"tallysup-backend/resolver"
)

func (s *Server) handleSignup(w http.ResponseWriter, r *http.Request) {
	var req resolver.SignupInput
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]any{"error": "INVALID_JSON", "message": "Invalid JSON body."})
		return
	}
	res, appErr := s.authRes.Signup(r.Context(), req)
	if appErr != nil {
		writeAppError(w, appErr)
		return
	}
	log.Printf("[POST /auth/signup] created user email=%q id=%s", res.User.Email, res.User.ID)
	writeJSON(w, http.StatusCreated, res)
}

func (s *Server) handleLogin(w http.ResponseWriter, r *http.Request) {
	var req resolver.LoginInput
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]any{"error": "INVALID_JSON", "message": "Invalid JSON body."})
		return
	}
	res, appErr := s.authRes.Login(r.Context(), req)
	if appErr != nil {
		writeAppError(w, appErr)
		return
	}
	log.Printf("[POST /auth/login] signed in email=%q id=%s", res.User.Email, res.User.ID)
	writeJSON(w, http.StatusOK, res)
}

func (s *Server) handleMe(w http.ResponseWriter, r *http.Request) {
	userID := UserIDFromContext(r.Context())
	user, appErr := s.authRes.GetMe(r.Context(), userID)
	if appErr != nil {
		writeAppError(w, appErr)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"user": user})
}
