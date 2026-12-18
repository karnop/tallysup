package resolver

import (
	"bytes"
	"context"
	"crypto/sha1"
	"encoding/json"
	"encoding/xml"
	"errors"
	"fmt"
	"io"
	"log"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"time"

	"tallysup-backend/repository"
)

// --- Domain Types ---

type AppError struct {
	Status  int
	Code    string
	Message string
	Debug   []string
}

func (e *AppError) Error() string {
	return fmt.Sprintf("%s: %s", e.Code, e.Message)
}

type TxRow = repository.StatementRow
type ParseSummary = repository.StatementSummary

type StatementDTO struct {
	ID             string       `json:"id"`
	Source         string       `json:"source"`
	Filename       string       `json:"filename"`
	BankLedgerName string       `json:"bank_ledger_name"`
	Status         string       `json:"status"`
	OpeningBalance string       `json:"opening_balance"`
	Summary        ParseSummary `json:"summary"`
	Rows           []TxRow      `json:"rows,omitempty"`
	CreatedAt      time.Time    `json:"created_at"`
	UpdatedAt      time.Time    `json:"updated_at"`
}

type StatementListResult struct {
	Statements []StatementDTO `json:"statements"`
	Total      int64          `json:"total"`
	Page       int64          `json:"page"`
	Limit      int64          `json:"limit"`
	TotalPages int64          `json:"total_pages"`
}

type UpdateStatementInput struct {
	BankLedgerName string       `json:"bank_ledger_name"`
	Summary        ParseSummary `json:"summary"`
	Rows           []TxRow      `json:"rows"`
}

type ExportInput struct {
	StatementID     string  `json:"statement_id"`
	BankLedgerName  string  `json:"bank_ledger_name"`
	EducationalMode bool    `json:"educational_mode"`
	Rows            []TxRow `json:"rows"`
}

// --- Internal Python Output & Tally XML Structs ---

type pyOutput struct {
	OpeningBalance string   `json:"opening_balance"`
	Rows           []pyRow  `json:"rows"`
	Error          string   `json:"error"`
	Message        string   `json:"message"`
	Debug          []string `json:"debug"`
}

type pyRow struct {
	Date       string `json:"date"`
	Narration  string `json:"narration"`
	Withdrawal string `json:"withdrawal"`
	Deposit    string `json:"deposit"`
	Balance    string `json:"balance"`
}

type tallyEnvelope struct {
	XMLName xml.Name  `xml:"ENVELOPE"`
	Header  tallyHead `xml:"HEADER"`
	Body    tallyBody `xml:"BODY"`
}

type tallyHead struct {
	TallyRequest string `xml:"TALLYREQUEST"`
}

type tallyBody struct {
	ImportData tallyImportData `xml:"IMPORTDATA"`
}

type tallyImportData struct {
	RequestDesc tallyRequestDesc `xml:"REQUESTDESC"`
	RequestData tallyRequestData `xml:"REQUESTDATA"`
}

type tallyRequestDesc struct {
	ReportName string `xml:"REPORTNAME"`
}

type tallyRequestData struct {
	Messages []tallyMessage `xml:"TALLYMESSAGE"`
}

type tallyMessage struct {
	XmlnsUDF string       `xml:"xmlns:UDF,attr"`
	Voucher  tallyVoucher `xml:"VOUCHER"`
}

type tallyVoucher struct {
	RemoteID        string             `xml:"REMOTEID,attr"`
	VchType         string             `xml:"VCHTYPE,attr"`
	Action          string             `xml:"ACTION,attr"`
	ObjView         string             `xml:"OBJVIEW,attr"`
	Date            string             `xml:"DATE"`
	EffectiveDate   string             `xml:"EFFECTIVEDATE"`
	GUID            string             `xml:"GUID"`
	VoucherTypeName string             `xml:"VOUCHERTYPENAME"`
	PartyLedgerName string             `xml:"PARTYLEDGERNAME"`
	Narration       string             `xml:"NARRATION"`
	PersistedView   string             `xml:"PERSISTEDVIEW"`
	IsInvoice       string             `xml:"ISINVOICE"`
	LedgerEntries   []tallyLedgerEntry `xml:"ALLLEDGERENTRIES.LIST"`
}

type tallyLedgerEntry struct {
	LedgerName       string `xml:"LEDGERNAME"`
	IsDeemedPositive string `xml:"ISDEEMEDPOSITIVE"`
	Amount           string `xml:"AMOUNT"`
}

// --- Resolver ---

type StatementResolver struct {
	stmtRepo *repository.StatementRepository
	ruleRepo *repository.RuleRepository
}

func NewStatementResolver(stmtRepo *repository.StatementRepository, ruleRepo *repository.RuleRepository) *StatementResolver {
	return &StatementResolver{stmtRepo: stmtRepo, ruleRepo: ruleRepo}
}

var (
	contraRe      = regexp.MustCompile(`\b(ATW|ATM|CASH\s+WDL|CASH\s+WITHDRAWAL|SELF)\b`)
	tallysupNS    = [16]byte{0x6b, 0xa7, 0xb8, 0x10, 0x9d, 0xad, 0x11, 0xd1, 0x80, 0xb4, 0x00, 0xc0, 0x4f, 0xd4, 0x30, 0xc8}
	nonAmountChar = regexp.MustCompile(`[^0-9.\-]`)
)

func (r *StatementResolver) ParsePDF(ctx context.Context, userID, source string, pdfReader io.Reader, filename, password string) (*StatementDTO, *AppError) {
	start := time.Now()
	if source == "" {
		source = "web"
	}

	tmpFile, err := os.CreateTemp("", "tallysup-*.pdf")
	if err != nil {
		log.Printf("[resolver] failed to create temp file: %v", err)
		return nil, &AppError{Status: http.StatusInternalServerError, Code: "TEMP_FILE_ERROR", Message: "Failed to store uploaded PDF."}
	}
	tmpPath := tmpFile.Name()
	defer os.Remove(tmpPath)

	if _, err := io.Copy(tmpFile, pdfReader); err != nil {
		tmpFile.Close()
		log.Printf("[resolver] failed to copy upload: %v", err)
		return nil, &AppError{Status: http.StatusInternalServerError, Code: "WRITE_ERROR", Message: "Failed to read uploaded PDF."}
	}
	tmpFile.Close()

	execCtx, cancel := context.WithTimeout(ctx, 30*time.Second)
	defer cancel()

	pyBin, scriptPath := findPythonAndScript()
	cmd := exec.CommandContext(execCtx, pyBin, scriptPath, tmpPath)
	cmd.Env = append(os.Environ(), "PDF_PASSWORD="+password)

	var stdout, stderr bytes.Buffer
	cmd.Stdout = &stdout
	cmd.Stderr = &stderr

	runErr := cmd.Run()
	if stderr.Len() > 0 {
		for _, ln := range strings.Split(strings.TrimSpace(stderr.String()), "\n") {
			log.Printf("  %s", ln)
		}
	}

	var parsed pyOutput
	if err := json.Unmarshal(stdout.Bytes(), &parsed); err != nil {
		log.Printf("[resolver] invalid JSON from python (file=%q err=%v): stdout=%q", filename, runErr, stdout.String())
		return nil, &AppError{
			Status:  http.StatusInternalServerError,
			Code:    "PARSE_ERROR",
			Message: "Parser failed to process the PDF.",
			Debug:   strings.Split(strings.TrimSpace(stderr.String()), "\n"),
		}
	}
	if runErr != nil || parsed.Error != "" {
		status := http.StatusUnprocessableEntity
		if parsed.Error == "PARSE_ERROR" {
			status = http.StatusInternalServerError
		}
		log.Printf("[resolver] parse failed file=%q code=%s msg=%q elapsed=%s", filename, parsed.Error, parsed.Message, time.Since(start).Round(time.Millisecond))
		return nil, &AppError{
			Status:  status,
			Code:    parsed.Error,
			Message: parsed.Message,
			Debug:   parsed.Debug,
		}
	}

	// Load user's saved auto-fill ledger rules (longest keyword wins)
	var userRules []repository.LedgerRule
	if r.ruleRepo != nil && userID != "" {
		if loaded, err := r.ruleRepo.ListByUser(ctx, userID); err == nil {
			userRules = loaded
			sort.Slice(userRules, func(i, j int) bool {
				return len(userRules[i].Keyword) > len(userRules[j].Keyword)
			})
		}
	}

	var (
		outRows      = make([]TxRow, 0, len(parsed.Rows))
		totalWdl     int64
		totalDep     int64
		invalidCount int
		prevBal      int64
		hasPrevBal   bool
		openingBal   int64
		closingBal   int64
	)

	if strings.TrimSpace(parsed.OpeningBalance) != "" {
		openingBal = parsePaise(parsed.OpeningBalance)
		prevBal = openingBal
		hasPrevBal = true
	}

	for i, row := range parsed.Rows {
		wdl := parsePaise(row.Withdrawal)
		if wdl < 0 {
			wdl = -wdl
		}
		dep := parsePaise(row.Deposit)
		if dep < 0 {
			dep = -dep
		}
		bal := parsePaise(row.Balance)

		totalWdl += wdl
		totalDep += dep
		closingBal = bal

		isValid := true
		var diff int64
		if !hasPrevBal {
			openingBal = bal + wdl - dep
			prevBal = bal
			hasPrevBal = true
		} else {
			expected := prevBal - wdl + dep
			diff = bal - expected
			isValid = (diff == 0)
			if !isValid {
				invalidCount++
			}
			prevBal = bal
		}

		vchType, ledger := classifyRow(row.Narration, wdl, dep)
		if len(userRules) > 0 {
			upperNarr := strings.ToUpper(row.Narration)
			for _, rule := range userRules {
				if strings.Contains(upperNarr, rule.Keyword) {
					ledger = rule.CounterLedger
					if rule.VoucherType != "" {
						vchType = rule.VoucherType
					}
					break
				}
			}
		}
		outRows = append(outRows, TxRow{
			ID:            i,
			Date:          normalizeDate(row.Date),
			Narration:     strings.TrimSpace(row.Narration),
			Withdrawal:    formatPaise(wdl),
			Deposit:       formatPaise(dep),
			Balance:       formatPaise(bal),
			IsValid:       isValid,
			BalanceDiff:   formatPaise(diff),
			VoucherType:   vchType,
			CounterLedger: ledger,
			Included:      true,
		})
	}

	summary := ParseSummary{
		TotalRows:       len(outRows),
		InvalidRows:     invalidCount,
		IsFullyVerified: invalidCount == 0 && len(outRows) > 0,
		TotalWithdrawal: formatPaise(totalWdl),
		TotalDeposit:    formatPaise(totalDep),
		OpeningBalance:  formatPaise(openingBal),
		ClosingBalance:  formatPaise(closingBal),
	}

	stmt := &repository.Statement{
		UserID:         userID,
		Source:         source,
		Filename:       filename,
		BankLedgerName: "HDFC Bank",
		Status:         "needs_review",
		OpeningBalance: formatPaise(openingBal),
		Summary:        summary,
		Rows:           outRows,
	}

	if r.stmtRepo != nil && userID != "" {
		if err := r.stmtRepo.Create(ctx, stmt); err != nil && !errors.Is(err, repository.ErrDBNotConfigured) {
			log.Printf("[resolver] failed to save statement to MongoDB: %v", err)
			return nil, &AppError{Status: http.StatusInternalServerError, Code: "SAVE_ERROR", Message: "Parsed PDF but failed to save statement."}
		}
	}

	log.Printf("[resolver] parsed & saved file=%q id=%s rows=%d invalid=%d elapsed=%s",
		filename, stmt.ID.Hex(), len(outRows), invalidCount, time.Since(start).Round(time.Millisecond))

	dto := toStatementDTO(stmt, true)
	return &dto, nil
}

func (r *StatementResolver) ListStatements(ctx context.Context, userID string, page, limit int64) (*StatementListResult, *AppError) {
	if page < 1 {
		page = 1
	}
	if limit < 1 || limit > 100 {
		limit = 20
	}
	items, total, err := r.stmtRepo.ListByUser(ctx, userID, page, limit)
	if err != nil {
		if errors.Is(err, repository.ErrDBNotConfigured) {
			return &StatementListResult{
				Statements: []StatementDTO{},
				Total:      0,
				Page:       page,
				Limit:      limit,
				TotalPages: 1,
			}, nil
		}
		return nil, &AppError{Status: http.StatusInternalServerError, Code: "LIST_ERROR", Message: "Failed to load statements."}
	}
	out := make([]StatementDTO, 0, len(items))
	for i := range items {
		out = append(out, toStatementDTO(&items[i], false))
	}
	totalPages := (total + limit - 1) / limit
	if totalPages < 1 {
		totalPages = 1
	}
	return &StatementListResult{
		Statements: out,
		Total:      total,
		Page:       page,
		Limit:      limit,
		TotalPages: totalPages,
	}, nil
}

func (r *StatementResolver) RenameStatement(ctx context.Context, userID, id, filename string) *AppError {
	name := strings.TrimSpace(filename)
	if name == "" {
		return &AppError{Status: http.StatusBadRequest, Code: "INVALID_NAME", Message: "Statement name cannot be empty."}
	}
	if err := r.stmtRepo.Rename(ctx, id, userID, name); err != nil {
		if errors.Is(err, repository.ErrStatementNotFound) {
			return &AppError{Status: http.StatusNotFound, Code: "NOT_FOUND", Message: "Statement not found."}
		}
		return &AppError{Status: http.StatusInternalServerError, Code: "RENAME_ERROR", Message: "Failed to rename statement."}
	}
	return nil
}

func (r *StatementResolver) GetStatement(ctx context.Context, userID, id string) (*StatementDTO, *AppError) {
	stmt, err := r.stmtRepo.FindByID(ctx, id, userID)
	if err != nil {
		if errors.Is(err, repository.ErrStatementNotFound) {
			return nil, &AppError{Status: http.StatusNotFound, Code: "NOT_FOUND", Message: "Statement not found."}
		}
		return nil, &AppError{Status: http.StatusInternalServerError, Code: "GET_ERROR", Message: "Failed to load statement."}
	}
	dto := toStatementDTO(stmt, true)
	return &dto, nil
}

func (r *StatementResolver) UpdateStatement(ctx context.Context, userID, id string, input UpdateStatementInput) (*StatementDTO, *AppError) {
	bankLedger := strings.TrimSpace(input.BankLedgerName)
	if bankLedger == "" {
		bankLedger = "HDFC Bank"
	}
	updated, err := r.stmtRepo.Update(ctx, id, userID, bankLedger, input.Summary, input.Rows)
	if err != nil {
		if errors.Is(err, repository.ErrStatementNotFound) {
			return nil, &AppError{Status: http.StatusNotFound, Code: "NOT_FOUND", Message: "Statement not found."}
		}
		return nil, &AppError{Status: http.StatusInternalServerError, Code: "UPDATE_ERROR", Message: "Failed to save statement changes."}
	}
	dto := toStatementDTO(updated, true)
	return &dto, nil
}

func (r *StatementResolver) DeleteStatement(ctx context.Context, userID, id string) *AppError {
	if err := r.stmtRepo.Delete(ctx, id, userID); err != nil {
		if errors.Is(err, repository.ErrStatementNotFound) {
			return &AppError{Status: http.StatusNotFound, Code: "NOT_FOUND", Message: "Statement not found."}
		}
		return &AppError{Status: http.StatusInternalServerError, Code: "DELETE_ERROR", Message: "Failed to delete statement."}
	}
	return nil
}

func (r *StatementResolver) ExportTallyXML(ctx context.Context, userID string, req ExportInput) ([]byte, *AppError) {
	bankLedger := sanitizeXMLText(req.BankLedgerName)
	if bankLedger == "" {
		bankLedger = "HDFC Bank"
	}

	messages := make([]tallyMessage, 0, len(req.Rows))
	for _, row := range req.Rows {
		wdl := parsePaise(row.Withdrawal)
		dep := parsePaise(row.Deposit)
		if wdl <= 0 && dep <= 0 {
			continue
		}

		isoDate := normalizeDate(row.Date)
		tallyDate := strings.ReplaceAll(isoDate, "-", "")
		narration := sanitizeXMLText(row.Narration)

		if req.EducationalMode && len(tallyDate) == 8 {
			day := tallyDate[6:8]
			if day != "01" && day != "02" && day != "31" {
				tallyDate = tallyDate[:6] + "02"
				narration = strings.TrimSpace(narration + " [Orig Date: " + isoDate + "]")
			}
		}

		vchType := sanitizeXMLText(row.VoucherType)
		if vchType == "" {
			if wdl > 0 {
				vchType = "Payment"
			} else {
				vchType = "Receipt"
			}
		}
		counterLedger := sanitizeXMLText(row.CounterLedger)
		if counterLedger == "" {
			if vchType == "Contra" {
				counterLedger = "Cash"
			} else {
				counterLedger = "Suspense A/c"
			}
		}

		amt := wdl
		if amt <= 0 {
			amt = dep
		}
		guid := uuidV5(fmt.Sprintf("%d|%s|%s|%d|%s", row.ID, tallyDate, vchType, amt, narration))

		var entries []tallyLedgerEntry
		if wdl > 0 {
			entries = []tallyLedgerEntry{
				{LedgerName: counterLedger, IsDeemedPositive: "Yes", Amount: formatPaise(-wdl)},
				{LedgerName: bankLedger, IsDeemedPositive: "No", Amount: formatPaise(wdl)},
			}
		} else {
			entries = []tallyLedgerEntry{
				{LedgerName: bankLedger, IsDeemedPositive: "Yes", Amount: formatPaise(-dep)},
				{LedgerName: counterLedger, IsDeemedPositive: "No", Amount: formatPaise(dep)},
			}
		}

		messages = append(messages, tallyMessage{
			XmlnsUDF: "TallyUDF",
			Voucher: tallyVoucher{
				RemoteID:        guid,
				VchType:         vchType,
				Action:          "Create",
				ObjView:         "Accounting Voucher View",
				Date:            tallyDate,
				EffectiveDate:   tallyDate,
				GUID:            guid,
				VoucherTypeName: vchType,
				PartyLedgerName: bankLedger,
				Narration:       narration,
				PersistedView:   "Accounting Voucher View",
				IsInvoice:       "No",
				LedgerEntries:   entries,
			},
		})
	}

	env := tallyEnvelope{
		Header: tallyHead{TallyRequest: "Import Data"},
		Body: tallyBody{
			ImportData: tallyImportData{
				RequestDesc: tallyRequestDesc{ReportName: "Vouchers"},
				RequestData: tallyRequestData{Messages: messages},
			},
		},
	}

	xmlBytes, err := xml.MarshalIndent(env, "", "  ")
	if err != nil {
		return nil, &AppError{Status: http.StatusInternalServerError, Code: "XML_ERROR", Message: "Failed to generate Tally XML."}
	}

	if r.stmtRepo != nil && req.StatementID != "" && userID != "" {
		if err := r.stmtRepo.MarkExported(ctx, req.StatementID, userID); err != nil {
			log.Printf("[resolver] warn: failed to mark statement %s exported: %v", req.StatementID, err)
		}
	}

	log.Printf("[resolver] exported XML bank=%q vouchers=%d edu_mode=%v", bankLedger, len(messages), req.EducationalMode)
	return append([]byte(xml.Header), xmlBytes...), nil
}

func toStatementDTO(s *repository.Statement, includeRows bool) StatementDTO {
	dto := StatementDTO{
		ID:             s.ID.Hex(),
		Source:         s.Source,
		Filename:       s.Filename,
		BankLedgerName: s.BankLedgerName,
		Status:         s.Status,
		OpeningBalance: s.OpeningBalance,
		Summary:        s.Summary,
		CreatedAt:      s.CreatedAt,
		UpdatedAt:      s.UpdatedAt,
	}
	if includeRows {
		dto.Rows = s.Rows
	}
	return dto
}

// --- Pure Accounting & Parser Helpers ---

func parsePaise(raw string) int64 {
	s := strings.TrimSpace(raw)
	if s == "" || s == "-" || s == "--" {
		return 0
	}
	isDr := strings.Contains(strings.ToUpper(s), "DR")
	s = strings.TrimPrefix(strings.TrimPrefix(strings.TrimPrefix(s, "Rs."), "RS."), "rs.")
	cleaned := nonAmountChar.ReplaceAllString(s, "")
	cleaned = strings.TrimLeft(cleaned, ".")
	if cleaned == "" || cleaned == "-" || cleaned == "." {
		return 0
	}
	neg := strings.HasPrefix(cleaned, "-")
	cleaned = strings.TrimPrefix(cleaned, "-")
	parts := strings.SplitN(cleaned, ".", 2)
	rupees, err := strconv.ParseInt(parts[0], 10, 64)
	if err != nil {
		return 0
	}
	var paise int64
	if len(parts) == 2 {
		pStr := parts[1]
		if len(pStr) == 1 {
			pStr += "0"
		} else if len(pStr) > 2 {
			pStr = pStr[:2]
		}
		paise, _ = strconv.ParseInt(pStr, 10, 64)
	}
	total := rupees*100 + paise
	if neg || isDr {
		total = -total
	}
	return total
}

func formatPaise(p int64) string {
	sign := ""
	if p < 0 {
		sign = "-"
		p = -p
	}
	return fmt.Sprintf("%s%d.%02d", sign, p/100, p%100)
}

func normalizeDate(raw string) string {
	s := strings.TrimSpace(raw)
	layouts := []string{
		"02/01/06", "02/01/2006",
		"02-01-06", "02-01-2006",
		"2/01/06", "2/01/2006",
		"02 Jan 06", "02 Jan 2006",
		"2 Jan 06", "2 Jan 2006",
		"02-Jan-06", "02-Jan-2006",
		"2-Jan-06", "2-Jan-2006",
		"2006-01-02",
	}
	for _, layout := range layouts {
		if t, err := time.Parse(layout, s); err == nil {
			return t.Format("2006-01-02")
		}
	}
	return s
}

func classifyRow(narration string, wdlPaise, depPaise int64) (string, string) {
	if contraRe.MatchString(strings.ToUpper(narration)) {
		return "Contra", "Cash"
	}
	if wdlPaise > 0 {
		return "Payment", "Suspense A/c"
	}
	if depPaise > 0 {
		return "Receipt", "Suspense A/c"
	}
	return "Payment", "Suspense A/c"
}

func uuidV5(name string) string {
	h := sha1.New()
	h.Write(tallysupNS[:])
	h.Write([]byte(name))
	sum := h.Sum(nil)
	sum[6] = (sum[6] & 0x0f) | 0x50
	sum[8] = (sum[8] & 0x3f) | 0x80
	return fmt.Sprintf("%08x-%04x-%04x-%04x-%012x", sum[0:4], sum[4:6], sum[6:8], sum[8:10], sum[10:16])
}

func sanitizeXMLText(s string) string {
	var b strings.Builder
	for _, r := range s {
		if r == 0x09 || r == 0x0A || r == 0x0D || (r >= 0x20 && r <= 0xD7FF) || (r >= 0xE000 && r <= 0xFFFD) {
			b.WriteRune(r)
		}
	}
	return strings.TrimSpace(b.String())
}

func findPythonAndScript() (string, string) {
	py := "python3"
	for _, cand := range []string{".venv/bin/python3", "backend/.venv/bin/python3"} {
		if _, err := os.Stat(cand); err == nil {
			py = cand
			break
		}
	}
	script := "parse_statement.py"
	if _, err := os.Stat(script); err != nil {
		if _, err2 := os.Stat(filepath.Join("backend", "parse_statement.py")); err2 == nil {
			script = filepath.Join("backend", "parse_statement.py")
		}
	}
	return py, script
}
