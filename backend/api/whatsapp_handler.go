package api

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"io"
	"log"
	"net/http"
	"strings"
	"time"

	"tallysup-backend/resolver"
)

type metaWebhookPayload struct {
	Entry []struct {
		Changes []struct {
			Value struct {
				Messages []struct {
					ID   string `json:"id"`
					From string `json:"from"`
					Type string `json:"type"`
					Text *struct {
						Body string `json:"body"`
					} `json:"text"`
					Document *struct {
						ID       string `json:"id"`
						MimeType string `json:"mime_type"`
						Filename string `json:"filename"`
					} `json:"document"`
				} `json:"messages"`
			} `json:"value"`
		} `json:"changes"`
	} `json:"entry"`
}

func (s *Server) handleWhatsAppVerify(w http.ResponseWriter, r *http.Request) {
	mode := r.URL.Query().Get("hub.mode")
	token := r.URL.Query().Get("hub.verify_token")
	challenge := r.URL.Query().Get("hub.challenge")

	cfg := s.waRes.Config()
	if mode == "subscribe" && cfg.VerifyToken != "" && token == cfg.VerifyToken {
		log.Println("[GET /webhooks/whatsapp] Meta webhook verified successfully")
		w.Header().Set("Content-Type", "text/plain")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(challenge))
		return
	}
	log.Printf("[GET /webhooks/whatsapp] verification failed mode=%q has_env_token=%v token_match=%v",
		mode, cfg.VerifyToken != "", token == cfg.VerifyToken)
	w.WriteHeader(http.StatusForbidden)
}

func (s *Server) handleWhatsAppWebhook(w http.ResponseWriter, r *http.Request) {
	rawBody, err := io.ReadAll(io.LimitReader(r.Body, 5<<20))
	if err != nil {
		w.WriteHeader(http.StatusBadRequest)
		return
	}
	log.Printf("[POST /webhooks/whatsapp] received %d bytes", len(rawBody))

	// Verify X-Hub-Signature-256 HMAC if WA_APP_SECRET is configured
	if secret := s.waRes.Config().AppSecret; secret != "" {
		sigHeader := r.Header.Get("X-Hub-Signature-256")
		if !verifyMetaSignature(rawBody, sigHeader, secret) {
			log.Println("[POST /webhooks/whatsapp] invalid X-Hub-Signature-256")
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
	}

	var payload metaWebhookPayload
	if err := json.Unmarshal(rawBody, &payload); err != nil {
		log.Printf("[POST /webhooks/whatsapp] invalid JSON: %v", err)
		w.WriteHeader(http.StatusBadRequest)
		return
	}

	// Process every incoming message asynchronously so Meta gets 200 OK immediately (<5s)
	for _, entry := range payload.Entry {
		for _, change := range entry.Changes {
			for _, m := range change.Value.Messages {
				msg := resolver.IncomingWAMessage{
					ID:   m.ID,
					From: m.From,
					Type: m.Type,
				}
				if m.Text != nil {
					msg.TextBody = m.Text.Body
				}
				if m.Document != nil {
					msg.MediaID = m.Document.ID
					msg.MimeType = m.Document.MimeType
					msg.Filename = m.Document.Filename
				}
				go func(im resolver.IncomingWAMessage) {
					bgCtx, cancel := context.WithTimeout(context.Background(), 45*time.Second)
					defer cancel()
					s.waRes.HandleIncomingMessage(bgCtx, im)
				}(msg)
			}
		}
	}

	w.WriteHeader(http.StatusOK)
	_, _ = w.Write([]byte("EVENT_RECEIVED"))
}

func verifyMetaSignature(body []byte, sigHeader, appSecret string) bool {
	if !strings.HasPrefix(sigHeader, "sha256=") {
		return false
	}
	providedHex := strings.TrimPrefix(sigHeader, "sha256=")
	provided, err := hex.DecodeString(providedHex)
	if err != nil {
		return false
	}
	mac := hmac.New(sha256.New, []byte(appSecret))
	mac.Write(body)
	expected := mac.Sum(nil)
	return hmac.Equal(provided, expected)
}

// --- Protected Web Account-Linking Endpoints ---

func (s *Server) handleWhatsAppStatus(w http.ResponseWriter, r *http.Request) {
	userID := UserIDFromContext(r.Context())
	status, appErr := s.waRes.GetStatus(r.Context(), userID)
	if appErr != nil {
		writeAppError(w, appErr)
		return
	}
	writeJSON(w, http.StatusOK, status)
}

func (s *Server) handleWhatsAppLinkCode(w http.ResponseWriter, r *http.Request) {
	userID := UserIDFromContext(r.Context())
	codeDTO, appErr := s.waRes.GenerateLinkCode(r.Context(), userID)
	if appErr != nil {
		writeAppError(w, appErr)
		return
	}
	log.Printf("[POST /whatsapp/link-code] user=%s code generated", userID)
	writeJSON(w, http.StatusOK, codeDTO)
}

func (s *Server) handleWhatsAppUnlink(w http.ResponseWriter, r *http.Request) {
	userID := UserIDFromContext(r.Context())
	if appErr := s.waRes.Unlink(r.Context(), userID); appErr != nil {
		writeAppError(w, appErr)
		return
	}
	log.Printf("[DELETE /whatsapp/unlink] user=%s", userID)
	writeJSON(w, http.StatusOK, map[string]string{"status": "unlinked"})
}
