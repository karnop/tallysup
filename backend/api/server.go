package api

import (
	"encoding/json"
	"log"
	"net/http"

	"tallysup-backend/repository"
	"tallysup-backend/resolver"
)

type Server struct {
	db             *repository.DB
	authRes        *resolver.AuthResolver
	statementRes   *resolver.StatementResolver
	frontendOrigin string
}

func NewServer(db *repository.DB, authRes *resolver.AuthResolver, statementRes *resolver.StatementResolver, frontendOrigin string) *Server {
	if frontendOrigin == "" {
		frontendOrigin = "*"
	}
	return &Server{
		db:             db,
		authRes:        authRes,
		statementRes:   statementRes,
		frontendOrigin: frontendOrigin,
	}
}

func (s *Server) Handler() http.Handler {
	mux := http.NewServeMux()
	// Public routes
	mux.HandleFunc("GET /health", s.handleHealth)
	mux.HandleFunc("POST /auth/signup", s.handleSignup)
	mux.HandleFunc("POST /auth/login", s.handleLogin)

	// Protected routes (JWT required)
	mux.HandleFunc("GET /auth/me", s.requireAuth(s.handleMe))
	mux.HandleFunc("POST /parse", s.requireAuth(s.handleParse))
	mux.HandleFunc("POST /export-xml", s.requireAuth(s.handleExportXML))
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

	password := r.FormValue("password")
	log.Printf("[POST /parse] file=%q size=%d bytes has_password=%v", hdr.Filename, hdr.Size, password != "")

	res, appErr := s.statementRes.ParsePDF(r.Context(), file, hdr.Filename, password)
	if appErr != nil {
		writeAppError(w, appErr)
		return
	}
	writeJSON(w, http.StatusOK, res)
}

func (s *Server) handleExportXML(w http.ResponseWriter, r *http.Request) {
	var req resolver.ExportInput
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]any{"error": "INVALID_JSON", "message": "Invalid JSON body."})
		return
	}

	xmlBytes, appErr := s.statementRes.ExportTallyXML(req)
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
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Access-Control-Allow-Origin", s.frontendOrigin)
		w.Header().Set("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS")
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
