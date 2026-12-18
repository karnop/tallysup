package api

import (
	"encoding/json"
	"log"
	"net/http"
	"strconv"
	"strings"

	"tallysup-backend/repository"
	"tallysup-backend/resolver"
)

type Server struct {
	db             *repository.DB
	authRes        *resolver.AuthResolver
	statementRes   *resolver.StatementResolver
	ruleRes        *resolver.RuleResolver
	waRes          *resolver.WhatsAppResolver
	ledgerRes      *resolver.LedgerResolver
	frontendOrigin string
}

func NewServer(
	db *repository.DB,
	authRes *resolver.AuthResolver,
	statementRes *resolver.StatementResolver,
	ruleRes *resolver.RuleResolver,
	waRes *resolver.WhatsAppResolver,
	ledgerRes *resolver.LedgerResolver,
	frontendOrigin string,
) *Server {
	if frontendOrigin == "" {
		frontendOrigin = "*"
	}
	return &Server{
		db:             db,
		authRes:        authRes,
		statementRes:   statementRes,
		ruleRes:        ruleRes,
		waRes:          waRes,
		ledgerRes:      ledgerRes,
		frontendOrigin: frontendOrigin,
	}
}

func (s *Server) Handler() http.Handler {
	mux := http.NewServeMux()
	// Public routes
	mux.HandleFunc("GET /health", s.handleHealth)
	mux.HandleFunc("POST /auth/signup", s.handleSignup)
	mux.HandleFunc("POST /auth/login", s.handleLogin)

	// Meta WhatsApp Cloud API Webhooks (verified via VerifyToken / HMAC-SHA256)
	mux.HandleFunc("GET /webhooks/whatsapp", s.handleWhatsAppVerify)
	mux.HandleFunc("POST /webhooks/whatsapp", s.handleWhatsAppWebhook)

	// Protected routes (JWT required; parse & export also require an active plan)
	mux.HandleFunc("GET /auth/me", s.requireAuth(s.handleMe))
	mux.HandleFunc("POST /parse", s.requireAuth(s.requireActivePlan(s.handleParse)))
	mux.HandleFunc("POST /export-xml", s.requireAuth(s.requireActivePlan(s.handleExportXML)))

	// Statements CRUD
	mux.HandleFunc("GET /statements", s.requireAuth(s.handleListStatements))
	mux.HandleFunc("GET /statements/{id}", s.requireAuth(s.handleGetStatement))
	mux.HandleFunc("PUT /statements/{id}", s.requireAuth(s.handleUpdateStatement))
	mux.HandleFunc("PATCH /statements/{id}/rename", s.requireAuth(s.handleRenameStatement))
	mux.HandleFunc("DELETE /statements/{id}", s.requireAuth(s.handleDeleteStatement))

	// Auto-Fill Ledger Rules CRUD
	mux.HandleFunc("GET /rules", s.requireAuth(s.handleListRules))
	mux.HandleFunc("POST /rules", s.requireAuth(s.handleSaveRule))
	mux.HandleFunc("DELETE /rules/{id}", s.requireAuth(s.handleDeleteRule))

	// WhatsApp Account Linking
	mux.HandleFunc("GET /whatsapp/status", s.requireAuth(s.handleWhatsAppStatus))
	mux.HandleFunc("POST /whatsapp/link-code", s.requireAuth(s.handleWhatsAppLinkCode))
	mux.HandleFunc("DELETE /whatsapp/unlink", s.requireAuth(s.handleWhatsAppUnlink))

	// Tally Master Ledgers Import & List
	mux.HandleFunc("GET /ledgers", s.requireAuth(s.handleGetLedgers))
	mux.HandleFunc("POST /ledgers/import", s.requireAuth(s.handleImportLedgers))

	return s.withCORS(mux)
}

func (s *Server) handleHealth(w http.ResponseWriter, r *http.Request) {
	dbStatus := "not_configured"
	if s.db != nil {
		if err := s.db.Ping(r.Context()); err != nil {
			dbStatus = "error"
		} else {
			dbStatus = "connected"
		}
	}
	writeJSON(w, http.StatusOK, map[string]string{
		"status": "ok",
		"db":     dbStatus,
	})
}

func (s *Server) handleParse(w http.ResponseWriter, r *http.Request) {
	if err := r.ParseMultipartForm(25 << 20); err != nil {
		log.Printf("[POST /parse] invalid multipart form: %v", err)
		writeJSON(w, http.StatusBadRequest, map[string]any{"error": "INVALID_REQUEST", "message": "Expected multipart form with PDF file."})
		return
	}
	file, hdr, err := r.FormFile("file")
	if err != nil {
		log.Printf("[POST /parse] missing file field: %v", err)
		writeJSON(w, http.StatusBadRequest, map[string]any{"error": "MISSING_FILE", "message": "Please upload a PDF file."})
		return
	}
	defer file.Close()

	userID := UserIDFromContext(r.Context())
	password := r.FormValue("password")
	log.Printf("[POST /parse] user=%s file=%q size=%d bytes has_password=%v", userID, hdr.Filename, hdr.Size, password != "")

	res, appErr := s.statementRes.ParsePDF(r.Context(), userID, "web", file, hdr.Filename, password)
	if appErr != nil {
		writeAppError(w, appErr)
		return
	}
	writeJSON(w, http.StatusOK, res)
}

func (s *Server) handleListStatements(w http.ResponseWriter, r *http.Request) {
	userID := UserIDFromContext(r.Context())
	page, _ := strconv.ParseInt(r.URL.Query().Get("page"), 10, 64)
	limit, _ := strconv.ParseInt(r.URL.Query().Get("limit"), 10, 64)
	if page < 1 {
		page = 1
	}
	if limit < 1 {
		limit = 20
	}
	res, appErr := s.statementRes.ListStatements(r.Context(), userID, page, limit)
	if appErr != nil {
		writeAppError(w, appErr)
		return
	}
	writeJSON(w, http.StatusOK, res)
}

func (s *Server) handleRenameStatement(w http.ResponseWriter, r *http.Request) {
	userID := UserIDFromContext(r.Context())
	id := r.PathValue("id")
	var req struct {
		Filename string `json:"filename"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]any{"error": "INVALID_JSON", "message": "Invalid JSON body."})
		return
	}
	if appErr := s.statementRes.RenameStatement(r.Context(), userID, id, req.Filename); appErr != nil {
		writeAppError(w, appErr)
		return
	}
	log.Printf("[PATCH /statements/%s/rename] user=%s filename=%q", id, userID, req.Filename)
	writeJSON(w, http.StatusOK, map[string]string{"status": "renamed", "filename": strings.TrimSpace(req.Filename)})
}

func (s *Server) handleGetStatement(w http.ResponseWriter, r *http.Request) {
	userID := UserIDFromContext(r.Context())
	id := r.PathValue("id")
	stmt, appErr := s.statementRes.GetStatement(r.Context(), userID, id)
	if appErr != nil {
		writeAppError(w, appErr)
		return
	}
	writeJSON(w, http.StatusOK, stmt)
}

func (s *Server) handleUpdateStatement(w http.ResponseWriter, r *http.Request) {
	userID := UserIDFromContext(r.Context())
	id := r.PathValue("id")
	var req resolver.UpdateStatementInput
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]any{"error": "INVALID_JSON", "message": "Invalid JSON body."})
		return
	}
	updated, appErr := s.statementRes.UpdateStatement(r.Context(), userID, id, req)
	if appErr != nil {
		writeAppError(w, appErr)
		return
	}
	log.Printf("[PUT /statements/%s] user=%s rows=%d", id, userID, len(updated.Rows))
	writeJSON(w, http.StatusOK, updated)
}

func (s *Server) handleDeleteStatement(w http.ResponseWriter, r *http.Request) {
	userID := UserIDFromContext(r.Context())
	id := r.PathValue("id")
	if appErr := s.statementRes.DeleteStatement(r.Context(), userID, id); appErr != nil {
		writeAppError(w, appErr)
		return
	}
	log.Printf("[DELETE /statements/%s] user=%s", id, userID)
	writeJSON(w, http.StatusOK, map[string]string{"status": "deleted"})
}

func (s *Server) handleExportXML(w http.ResponseWriter, r *http.Request) {
	var req resolver.ExportInput
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]any{"error": "INVALID_JSON", "message": "Invalid JSON body."})
		return
	}

	userID := UserIDFromContext(r.Context())
	xmlBytes, appErr := s.statementRes.ExportTallyXML(r.Context(), userID, req)
	if appErr != nil {
		writeAppError(w, appErr)
		return
	}

	w.Header().Set("Content-Type", "application/xml; charset=utf-8")
	w.Header().Set("Content-Disposition", `attachment; filename="tally_vouchers.xml"`)
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(xmlBytes)
}

func (s *Server) withCORS(next http.Handler) http.Handler {
	allowed := make([]string, 0)
	for _, o := range strings.Split(s.frontendOrigin, ",") {
		if trimmed := strings.TrimSpace(o); trimmed != "" {
			allowed = append(allowed, trimmed)
		}
	}

	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		origin := r.Header.Get("Origin")
		allowOrigin := ""
		for _, a := range allowed {
			if a == "*" {
				allowOrigin = "*"
				break
			}
			if origin != "" && a == origin {
				allowOrigin = origin
				break
			}
		}
		if allowOrigin == "" && len(allowed) > 0 {
			allowOrigin = allowed[0]
		}

		w.Header().Set("Access-Control-Allow-Origin", allowOrigin)
		w.Header().Set("Vary", "Origin")
		w.Header().Set("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS")
		w.Header().Set("Access-Control-Allow-Headers", "Content-Type, Authorization")
		w.Header().Set("Access-Control-Expose-Headers", "Content-Disposition")
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		next.ServeHTTP(w, r)
	})
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

func writeAppError(w http.ResponseWriter, err *resolver.AppError) {
	payload := map[string]any{
		"error":   err.Code,
		"message": err.Message,
	}
	if len(err.Debug) > 0 {
		payload["debug"] = err.Debug
	}
	writeJSON(w, err.Status, payload)
}
