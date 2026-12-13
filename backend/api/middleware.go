package api

import (
	"context"
	"net/http"
	"strings"
)

type ctxKey string

const userIDCtxKey ctxKey = "user_id"

func UserIDFromContext(ctx context.Context) string {
	val, _ := ctx.Value(userIDCtxKey).(string)
	return val
}

func (s *Server) requireAuth(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		authHeader := strings.TrimSpace(r.Header.Get("Authorization"))
		if !strings.HasPrefix(authHeader, "Bearer ") {
			writeJSON(w, http.StatusUnauthorized, map[string]any{
				"error":   "UNAUTHORIZED",
				"message": "Missing or invalid Authorization header.",
			})
			return
		}
		tokenStr := strings.TrimSpace(strings.TrimPrefix(authHeader, "Bearer "))
		userID, err := s.authRes.VerifyToken(tokenStr)
		if err != nil {
			writeJSON(w, http.StatusUnauthorized, map[string]any{
				"error":   "UNAUTHORIZED",
				"message": "Invalid or expired session token. Please sign in again.",
			})
			return
		}
		ctx := context.WithValue(r.Context(), userIDCtxKey, userID)
		next(w, r.WithContext(ctx))
	}
}

func (s *Server) requireActivePlan(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		userID := UserIDFromContext(r.Context())
		if appErr := s.authRes.CheckActivePlan(r.Context(), userID); appErr != nil {
			writeAppError(w, appErr)
			return
		}
		next(w, r)
	}
}
