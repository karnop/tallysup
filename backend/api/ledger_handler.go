package api

import (
	"log"
	"net/http"
)

func (s *Server) handleGetLedgers(w http.ResponseWriter, r *http.Request) {
	userID := UserIDFromContext(r.Context())
	ledgers, appErr := s.ledgerRes.GetLedgers(r.Context(), userID)
	if appErr != nil {
		writeAppError(w, appErr)
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ledgers": ledgers})
}

func (s *Server) handleImportLedgers(w http.ResponseWriter, r *http.Request) {
	if err := r.ParseMultipartForm(20 << 20); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]any{"error": "INVALID_REQUEST", "message": "Expected multipart form with Tally Master.xml file."})
		return
	}
	file, hdr, err := r.FormFile("file")
	if err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]any{"error": "MISSING_FILE", "message": "Please select a Tally Masters XML file."})
		return
	}
	defer file.Close()

	userID := UserIDFromContext(r.Context())
	ledgers, appErr := s.ledgerRes.ImportTallyMastersXML(r.Context(), userID, file)
	if appErr != nil {
		writeAppError(w, appErr)
		return
	}
	log.Printf("[POST /ledgers/import] user=%s file=%q total_ledgers=%d", userID, hdr.Filename, len(ledgers))
	writeJSON(w, http.StatusOK, map[string]any{
		"ledgers": ledgers,
		"count":   len(ledgers),
	})
}
