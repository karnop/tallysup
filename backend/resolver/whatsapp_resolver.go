package resolver

import (
	"bytes"
	"context"
	"crypto/rand"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"math/big"
	"net/http"
	"net/url"
	"regexp"
	"strings"
	"time"

	"tallysup-backend/repository"
)

type WhatsAppConfig struct {
	VerifyToken   string
	AccessToken   string
	PhoneNumberID string
	AppSecret     string
	BotNumber     string
	AppPublicURL  string
}

type WhatsAppStatusDTO struct {
	Linked    bool   `json:"linked"`
	PhoneE164 string `json:"phone_e164,omitempty"`
	BotNumber string `json:"bot_number,omitempty"`
}

type LinkCodeDTO struct {
	Code      string `json:"code"`
	BotNumber string `json:"bot_number"`
	WALink    string `json:"wa_link"`
	ExpiresIn int    `json:"expires_in_seconds"`
}

type IncomingWAMessage struct {
	ID       string
	From     string
	Type     string
	TextBody string
	MediaID  string
	MimeType string
	Filename string
}

type WhatsAppResolver struct {
	cfg          WhatsAppConfig
	waRepo       *repository.WhatsAppRepository
	authRes      *AuthResolver
	statementRes *StatementResolver
	httpClient   *http.Client
}

var linkCodeRe = regexp.MustCompile(`(?i)^link\s+(\d{6})$`)

func NewWhatsAppResolver(cfg WhatsAppConfig, waRepo *repository.WhatsAppRepository, authRes *AuthResolver, statementRes *StatementResolver) *WhatsAppResolver {
	if cfg.AppPublicURL == "" {
		cfg.AppPublicURL = "http://localhost:3000"
	}
	return &WhatsAppResolver{
		cfg:          cfg,
		waRepo:       waRepo,
		authRes:      authRes,
		statementRes: statementRes,
		httpClient:   &http.Client{Timeout: 30 * time.Second},
	}
}

func (r *WhatsAppResolver) Config() WhatsAppConfig {
	return r.cfg
}

func (r *WhatsAppResolver) GetStatus(ctx context.Context, userID string) (*WhatsAppStatusDTO, *AppError) {
	link, err := r.waRepo.FindLinkByUser(ctx, userID)
	if err != nil {
		if errors.Is(err, repository.ErrWhatsAppNotLinked) || errors.Is(err, repository.ErrDBNotConfigured) {
			return &WhatsAppStatusDTO{Linked: false, BotNumber: r.cfg.BotNumber}, nil
		}
		return nil, &AppError{Status: http.StatusInternalServerError, Code: "WA_STATUS_ERROR", Message: "Failed to check WhatsApp status."}
	}
	return &WhatsAppStatusDTO{
		Linked:    true,
		PhoneE164: link.PhoneE164,
		BotNumber: r.cfg.BotNumber,
	}, nil
}

func (r *WhatsAppResolver) GenerateLinkCode(ctx context.Context, userID string) (*LinkCodeDTO, *AppError) {
	n, err := rand.Int(rand.Reader, big.NewInt(900000))
	if err != nil {
		return nil, &AppError{Status: http.StatusInternalServerError, Code: "CODE_GEN_ERROR", Message: "Failed to generate link code."}
	}
	code := fmt.Sprintf("%06d", n.Int64()+100000)

	if err := r.waRepo.SaveLinkCode(ctx, userID, code, 10*time.Minute); err != nil {
		if errors.Is(err, repository.ErrDBNotConfigured) {
			return nil, &AppError{Status: http.StatusServiceUnavailable, Code: "DB_UNAVAILABLE", Message: "Database is not connected."}
		}
		return nil, &AppError{Status: http.StatusInternalServerError, Code: "CODE_SAVE_ERROR", Message: "Failed to save link code."}
	}

	waLink := ""
	botDigits := regexp.MustCompile(`\D`).ReplaceAllString(r.cfg.BotNumber, "")
	if botDigits != "" {
		waLink = fmt.Sprintf("https://wa.me/%s?text=%s", botDigits, url.QueryEscape("LINK "+code))
	}

	return &LinkCodeDTO{
		Code:      code,
		BotNumber: r.cfg.BotNumber,
		WALink:    waLink,
		ExpiresIn: 600,
	}, nil
}

func (r *WhatsAppResolver) Unlink(ctx context.Context, userID string) *AppError {
	if err := r.waRepo.DeleteLinkByUser(ctx, userID); err != nil && !errors.Is(err, repository.ErrDBNotConfigured) {
		return &AppError{Status: http.StatusInternalServerError, Code: "UNLINK_ERROR", Message: "Failed to unlink WhatsApp."}
	}
	return nil
}

// HandleIncomingMessage runs asynchronously per incoming WhatsApp message.
func (r *WhatsAppResolver) HandleIncomingMessage(ctx context.Context, msg IncomingWAMessage) {
	if msg.From == "" {
		return
	}

	// 1. Deduplicate webhook retries via Meta's wamid
	alreadyProcessed, err := r.waRepo.MarkEventProcessed(ctx, msg.ID)
	if err != nil {
		log.Printf("[whatsapp] dedupe error wamid=%s: %v", msg.ID, err)
	}
	if alreadyProcessed {
		log.Printf("[whatsapp] skipping duplicate wamid=%s", msg.ID)
		return
	}

	log.Printf("[whatsapp] incoming from=%s type=%s wamid=%s", msg.From, msg.Type, msg.ID)

	// 2. Check for "LINK 123456" command (works even if phone isn't linked yet)
	if msg.Type == "text" {
		if m := linkCodeRe.FindStringSubmatch(strings.TrimSpace(msg.TextBody)); len(m) == 2 {
			r.handleLinkCommand(ctx, msg.From, m[1])
			return
		}
	}

	// 3. Look up linked Lekha Desk user
	link, err := r.waRepo.FindLinkByPhone(ctx, msg.From)
	if err != nil {
		r.sendText(ctx, msg.From, fmt.Sprintf(
			"Welcome to Lekha Desk! Please link your WhatsApp number first:\n1. Open %s\n2. Click 'Connect WhatsApp'\n3. Send the 6-digit LINK code here.",
			r.cfg.AppPublicURL,
		))
		return
	}

	// 4. Handle PDF Document upload
	if msg.Type == "document" {
		r.handleDocument(ctx, msg.From, link.UserID, msg.MediaID, msg.MimeType, msg.Filename)
		return
	}

	// 5. Handle password reply if a password-protected PDF is pending
	if msg.Type == "text" {
		pending, err := r.waRepo.FindPendingByPhone(ctx, msg.From)
		if err == nil && pending != nil {
			password := strings.TrimSpace(msg.TextBody)
			r.processMediaPDF(ctx, msg.From, link.UserID, pending.MediaID, pending.Filename, password, true)
			return
		}
		r.sendText(ctx, msg.From, fmt.Sprintf(
			"Forward any digital bank statement PDF here to parse it into TallyPrime XML. View your statements: %s",
			r.cfg.AppPublicURL,
		))
		return
	}

	// 6. Any other media type (image/audio/video)
	r.sendText(ctx, msg.From, "Please forward a digital PDF bank statement (photos/scanned images are not supported yet).")
}

func (r *WhatsAppResolver) handleLinkCommand(ctx context.Context, phone, code string) {
	userID, err := r.waRepo.ConsumeLinkCode(ctx, code)
	if err != nil {
		r.sendText(ctx, phone, "Invalid or expired link code. Please generate a new code from Lekha Desk web and try again.")
		return
	}
	if err := r.waRepo.UpsertLink(ctx, phone, userID); err != nil {
		log.Printf("[whatsapp] upsert link error phone=%s: %v", phone, err)
		r.sendText(ctx, phone, "Failed to link your WhatsApp number. Please try again.")
		return
	}
	log.Printf("[whatsapp] linked phone=%s to user=%s", phone, userID)
	r.sendText(ctx, phone, fmt.Sprintf(
		"WhatsApp linked to your Lekha Desk account! Forward any digital bank statement PDF here and it will appear in your inbox at %s.",
		r.cfg.AppPublicURL,
	))
}

func (r *WhatsAppResolver) handleDocument(ctx context.Context, phone, userID, mediaID, mimeType, filename string) {
	if filename == "" {
		filename = "statement.pdf"
	}
	isPDF := strings.Contains(strings.ToLower(mimeType), "pdf") || strings.HasSuffix(strings.ToLower(filename), ".pdf")
	if !isPDF {
		r.sendText(ctx, phone, fmt.Sprintf("'%s' is not a PDF. Please send a digital PDF bank statement.", filename))
		return
	}
	r.processMediaPDF(ctx, phone, userID, mediaID, filename, "", false)
}

func (r *WhatsAppResolver) processMediaPDF(ctx context.Context, phone, userID, mediaID, filename, password string, isRetry bool) {
	// Check plan validity before downloading or parsing PDF
	if r.authRes != nil {
		if planErr := r.authRes.CheckActivePlan(ctx, userID); planErr != nil && planErr.Code == "PLAN_EXPIRED" {
			if isRetry {
				r.waRepo.DeletePendingByPhone(ctx, phone)
			}
			r.sendText(ctx, phone, fmt.Sprintf(
				"Your plan is expired, please contact sales to renew (₹1,999/year): %s/contact",
				strings.TrimRight(r.cfg.AppPublicURL, "/"),
			))
			return
		}
	}

	pdfBytes, err := r.downloadMedia(ctx, mediaID)
	if err != nil {
		log.Printf("[whatsapp] download media=%s failed: %v", mediaID, err)
		r.sendText(ctx, phone, fmt.Sprintf("Could not download '%s' from WhatsApp. Please forward the PDF again.", filename))
		return
	}

	stmt, appErr := r.statementRes.ParsePDF(ctx, userID, "whatsapp", bytes.NewReader(pdfBytes), filename, password)
	if appErr != nil {
		switch appErr.Code {
		case "PASSWORD_REQUIRED":
			_ = r.waRepo.SavePending(ctx, phone, userID, mediaID, filename, 15*time.Minute)
			r.sendText(ctx, phone, fmt.Sprintf("'%s' is password-protected. Please reply with the PDF password to unlock and parse it.", filename))
		case "INVALID_PASSWORD":
			r.sendText(ctx, phone, fmt.Sprintf("Incorrect password for '%s'. Please reply with the right password (or send a new PDF).", filename))
		case "SCANNED_PDF_UNSUPPORTED":
			if isRetry {
				r.waRepo.DeletePendingByPhone(ctx, phone)
			}
			r.sendText(ctx, phone, fmt.Sprintf("'%s' looks like a scanned image PDF. Please send the digital PDF downloaded from netbanking.", filename))
		default:
			if isRetry {
				r.waRepo.DeletePendingByPhone(ctx, phone)
			}
			r.sendText(ctx, phone, fmt.Sprintf("Could not parse '%s': %s", filename, appErr.Message))
		}
		return
	}

	if isRetry {
		r.waRepo.DeletePendingByPhone(ctx, phone)
	}

	if stmt.Summary.IsFullyVerified {
		r.sendText(ctx, phone, fmt.Sprintf(
			"Parsed '%s' — %d rows (100%% Balance Verified).\nReview & export Tally XML: %s",
			filename, stmt.Summary.TotalRows, r.cfg.AppPublicURL,
		))
	} else {
		r.sendText(ctx, phone, fmt.Sprintf(
			"Parsed '%s' — %d rows (%d balance mismatches flagged).\nReview & fix here: %s",
			filename, stmt.Summary.TotalRows, stmt.Summary.InvalidRows, r.cfg.AppPublicURL,
		))
	}
}

// --- Meta Cloud API HTTP Calls (Pure Go net/http) ---

func (r *WhatsAppResolver) downloadMedia(ctx context.Context, mediaID string) ([]byte, error) {
	if r.cfg.AccessToken == "" {
		return nil, errors.New("WA_ACCESS_TOKEN not configured")
	}

	// Step 1: Fetch temporary download URL from Meta Graph API
	metaURL := fmt.Sprintf("https://graph.facebook.com/v21.0/%s", url.PathEscape(mediaID))
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, metaURL, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Authorization", "Bearer "+r.cfg.AccessToken)

	resp, err := r.httpClient.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()

	if resp.StatusCode != http.StatusOK {
		body, _ := io.ReadAll(io.LimitReader(resp.Body, 1024))
		return nil, fmt.Errorf("meta media lookup status=%d body=%s", resp.StatusCode, string(body))
	}

	var metaResp struct {
		URL string `json:"url"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&metaResp); err != nil || metaResp.URL == "" {
		return nil, errors.New("missing media download URL in Meta response")
	}

	// Step 2: Download PDF binary (capped at 25 MB)
	dlReq, err := http.NewRequestWithContext(ctx, http.MethodGet, metaResp.URL, nil)
	if err != nil {
		return nil, err
	}
	dlReq.Header.Set("Authorization", "Bearer "+r.cfg.AccessToken)

	dlResp, err := r.httpClient.Do(dlReq)
	if err != nil {
		return nil, err
	}
	defer dlResp.Body.Close()

	if dlResp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("meta media download status=%d", dlResp.StatusCode)
	}
	return io.ReadAll(io.LimitReader(dlResp.Body, 25<<20))
}

func (r *WhatsAppResolver) sendText(ctx context.Context, toPhone, text string) {
	if r.cfg.AccessToken == "" || r.cfg.PhoneNumberID == "" {
		log.Printf("[whatsapp] (dry-run reply to %s): %s", toPhone, text)
		return
	}

	endpoint := fmt.Sprintf("https://graph.facebook.com/v21.0/%s/messages", url.PathEscape(r.cfg.PhoneNumberID))
	payload := map[string]any{
		"messaging_product": "whatsapp",
		"to":                toPhone,
		"type":              "text",
		"text":              map[string]string{"body": text},
	}
	raw, _ := json.Marshal(payload)

	req, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, bytes.NewReader(raw))
	if err != nil {
		log.Printf("[whatsapp] build sendText request failed: %v", err)
		return
	}
	req.Header.Set("Authorization", "Bearer "+r.cfg.AccessToken)
	req.Header.Set("Content-Type", "application/json")

	resp, err := r.httpClient.Do(req)
	if err != nil {
		log.Printf("[whatsapp] sendText failed to=%s: %v", toPhone, err)
		return
	}
	defer resp.Body.Close()

	if resp.StatusCode >= 300 {
		body, _ := io.ReadAll(io.LimitReader(resp.Body, 1024))
		log.Printf("[whatsapp] sendText error status=%d body=%s", resp.StatusCode, string(body))
		return
	}
	log.Printf("[whatsapp] sendText ok to=%s status=%d", toPhone, resp.StatusCode)
}
