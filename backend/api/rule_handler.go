package api

import (
	"encoding/json"
	"log"
	"net/http"

	"tallysup-backend/resolver"
)

func (s *Server) handleListRules(w http.ResponseWriter, r *http.Request) {
	userID := UserIDFromContext(r.Context())
	rules, appErr := s.ruleRes.ListRules(r.Context(), userID)
	if appErr != nil {
		writeAppError(w, appErr)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"rules": rules})
}

func (s *Server) handleSaveRule(w http.ResponseWriter, r *http.Request) {
	userID := UserIDFromContext(r.Context())
	var req resolver.RuleInput
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]any{"error": "INVALID_JSON", "message": "Invalid JSON body."})
		return
	}
	rule, appErr := s.ruleRes.SaveRule(r.Context(), userID, req)
	if appErr != nil {
		writeAppError(w, appErr)
		return
	}
	log.Printf("[POST /rules] user=%s keyword=%q -> ledger=%q vch=%q", userID, rule.Keyword, rule.CounterLedger, rule.VoucherType)
	writeJSON(w, http.StatusOK, rule)
}

func (s *Server) handleDeleteRule(w http.ResponseWriter, r *http.Request) {
	userID := UserIDFromContext(r.Context())
	id := r.PathValue("id")
	if appErr := s.ruleRes.DeleteRule(r.Context(), userID, id); appErr != nil {
		writeAppError(w, appErr)
		return
	}
	log.Printf("[DELETE /rules/%s] user=%s", id, userID)
	writeJSON(w, http.StatusOK, map[string]string{"status": "deleted"})
}
