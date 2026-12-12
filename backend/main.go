package main

import (
	"bytes"
	"context"
	"crypto/sha1"
	"encoding/json"
	"encoding/xml"
	"fmt"
	"io"
	"log"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"time"
)

// --- Python Parser Output ---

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

// --- API DTOs ---

type TxRow struct {
	ID            int    `json:"id"`
	Date          string `json:"date"`
	Narration     string `json:"narration"`
	Withdrawal    string `json:"withdrawal"`
	Deposit       string `json:"deposit"`
	Balance       string `json:"balance"`
	IsValid       bool   `json:"is_valid"`
	BalanceDiff   string `json:"balance_diff"`
	VoucherType   string `json:"voucher_type"`
	CounterLedger string `json:"counter_ledger"`
}

type ParseSummary struct {
	TotalRows       int    `json:"total_rows"`
	InvalidRows     int    `json:"invalid_rows"`
	IsFullyVerified bool   `json:"is_fully_verified"`
	TotalWithdrawal string `json:"total_withdrawal"`
	TotalDeposit    string `json:"total_deposit"`
	OpeningBalance  string `json:"opening_balance"`
	ClosingBalance  string `json:"closing_balance"`
}

type ParseResponse struct {
	Summary ParseSummary `json:"summary"`
	Rows    []TxRow      `json:"rows"`
}

type ExportRequest struct {
	BankLedgerName  string  `json:"bank_ledger_name"`
	EducationalMode bool    `json:"educational_mode"`
	Rows            []TxRow `json:"rows"`
}

// --- TallyPrime XML Structs ---

type TallyEnvelope struct {
	XMLName xml.Name  `xml:"ENVELOPE"`
	Header  TallyHead `xml:"HEADER"`
	Body    TallyBody `xml:"BODY"`
}

type TallyHead struct {
	TallyRequest string `xml:"TALLYREQUEST"`
}

type TallyBody struct {
	ImportData TallyImportData `xml:"IMPORTDATA"`
}

type TallyImportData struct {
	RequestDesc TallyRequestDesc `xml:"REQUESTDESC"`
	RequestData TallyRequestData `xml:"REQUESTDATA"`
}

type TallyRequestDesc struct {
	ReportName string `xml:"REPORTNAME"`
}

type TallyRequestData struct {
	Messages []TallyMessage `xml:"TALLYMESSAGE"`
}

type TallyMessage struct {
	XmlnsUDF string       `xml:"xmlns:UDF,attr"`
	Voucher  TallyVoucher `xml:"VOUCHER"`
}

type TallyVoucher struct {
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
	LedgerEntries   []TallyLedgerEntry `xml:"ALLLEDGERENTRIES.LIST"`
}

type TallyLedgerEntry struct {
	LedgerName       string `xml:"LEDGERNAME"`
	IsDeemedPositive string `xml:"ISDEEMEDPOSITIVE"`
	Amount           string `xml:"AMOUNT"`
}

// --- Helpers ---

var (
	contraRe      = regexp.MustCompile(`\b(ATW|ATM|CASH\s+WDL|CASH\s+WITHDRAWAL|SELF)\b`)
	tallysupNS    = [16]byte{0x6b, 0xa7, 0xb8, 0x10, 0x9d, 0xad, 0x11, 0xd1, 0x80, 0xb4, 0x00, 0xc0, 0x4f, 0xd4, 0x30, 0xc8}
	nonAmountChar = regexp.MustCompile(`[^0-9.\-]`)
)

func parsePaise(raw string) int64 {
	s := strings.TrimSpace(raw)
	if s == "" || s == "-" || s == "--" {
		return 0
	}
	isDr := strings.Contains(strings.ToUpper(s), "DR")
	cleaned := nonAmountChar.ReplaceAllString(s, "")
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
	sum[6] = (sum[6] & 0x0f) | 0x50 // version 5
	sum[8] = (sum[8] & 0x3f) | 0x80 // RFC 4122 variant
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
	script := "parse_hdfc.py"
	if _, err := os.Stat(script); err != nil {
		if _, err2 := os.Stat(filepath.Join("backend", "parse_hdfc.py")); err2 == nil {
			script = filepath.Join("backend", "parse_hdfc.py")
		}
	}
	return py, script
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

func withCORS(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Access-Control-Allow-Origin", "*")
		w.Header().Set("Access-Control-Allow-Methods", "POST, GET, OPTIONS")
		w.Header().Set("Access-Control-Allow-Headers", "Content-Type")
		w.Header().Set("Access-Control-Expose-Headers", "Content-Disposition")
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		next.ServeHTTP(w, r)
	})
}

// --- Handlers ---

func handleParse(w http.ResponseWriter, r *http.Request) {
	start := time.Now()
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

	tmpFile, err := os.CreateTemp("", "hdfc-*.pdf")
	if err != nil {
		log.Printf("[POST /parse] failed to create temp file: %v", err)
		writeJSON(w, http.StatusInternalServerError, map[string]any{"error": "TEMP_FILE_ERROR", "message": "Failed to store uploaded PDF."})
		return
	}
	tmpPath := tmpFile.Name()
	defer os.Remove(tmpPath)

	if _, err := io.Copy(tmpFile, file); err != nil {
		tmpFile.Close()
		log.Printf("[POST /parse] failed to copy upload: %v", err)
		writeJSON(w, http.StatusInternalServerError, map[string]any{"error": "WRITE_ERROR", "message": "Failed to read uploaded PDF."})
		return
	}
	tmpFile.Close()

	ctx, cancel := context.WithTimeout(r.Context(), 30*time.Second)
	defer cancel()

	pyBin, scriptPath := findPythonAndScript()
	cmd := exec.CommandContext(ctx, pyBin, scriptPath, tmpPath)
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
		log.Printf("[POST /parse] invalid JSON from python (err=%v): stdout=%q", runErr, stdout.String())
		writeJSON(w, http.StatusInternalServerError, map[string]any{
			"error":   "PARSE_ERROR",
			"message": "Parser failed to process the PDF.",
			"debug":   strings.Split(strings.TrimSpace(stderr.String()), "\n"),
		})
		return
	}
	if runErr != nil || parsed.Error != "" {
		status := http.StatusUnprocessableEntity
		if parsed.Error == "PARSE_ERROR" {
			status = http.StatusInternalServerError
		}
		log.Printf("[POST /parse] failed code=%s msg=%q elapsed=%s", parsed.Error, parsed.Message, time.Since(start).Round(time.Millisecond))
		writeJSON(w, status, map[string]any{
			"error":   parsed.Error,
			"message": parsed.Message,
			"debug":   parsed.Debug,
		})
		return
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
			// Derive opening balance from row 0 when PDF has no explicit opening balance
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
		})
	}

	log.Printf("[POST /parse] ok rows=%d invalid=%d wdl=%s dep=%s elapsed=%s",
		len(outRows), invalidCount, formatPaise(totalWdl), formatPaise(totalDep), time.Since(start).Round(time.Millisecond))

	writeJSON(w, http.StatusOK, ParseResponse{
		Summary: ParseSummary{
			TotalRows:       len(outRows),
			InvalidRows:     invalidCount,
			IsFullyVerified: invalidCount == 0 && len(outRows) > 0,
			TotalWithdrawal: formatPaise(totalWdl),
			TotalDeposit:    formatPaise(totalDep),
			OpeningBalance:  formatPaise(openingBal),
			ClosingBalance:  formatPaise(closingBal),
		},
		Rows: outRows,
	})
}

func handleExportXML(w http.ResponseWriter, r *http.Request) {
	var req ExportRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "INVALID_JSON", "message": "Invalid JSON body."})
		return
	}
	bankLedger := sanitizeXMLText(req.BankLedgerName)
	if bankLedger == "" {
		bankLedger = "HDFC Bank"
	}

	messages := make([]TallyMessage, 0, len(req.Rows))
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

		// Bank Statement Mirror Rule:
		// Withdrawal -> Debit Counter-Ledger (-amt, Yes), Credit Bank Ledger (+amt, No)
		// Deposit    -> Debit Bank Ledger (-amt, Yes), Credit Counter-Ledger (+amt, No)
		var entries []TallyLedgerEntry
		if wdl > 0 {
			entries = []TallyLedgerEntry{
				{LedgerName: counterLedger, IsDeemedPositive: "Yes", Amount: formatPaise(-wdl)},
				{LedgerName: bankLedger, IsDeemedPositive: "No", Amount: formatPaise(wdl)},
			}
		} else {
			entries = []TallyLedgerEntry{
				{LedgerName: bankLedger, IsDeemedPositive: "Yes", Amount: formatPaise(-dep)},
				{LedgerName: counterLedger, IsDeemedPositive: "No", Amount: formatPaise(dep)},
			}
		}

		messages = append(messages, TallyMessage{
			XmlnsUDF: "TallyUDF",
			Voucher: TallyVoucher{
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

	env := TallyEnvelope{
		Header: TallyHead{TallyRequest: "Import Data"},
		Body: TallyBody{
			ImportData: TallyImportData{
				RequestDesc: TallyRequestDesc{ReportName: "Vouchers"},
				RequestData: TallyRequestData{Messages: messages},
			},
		},
	}

	xmlBytes, err := xml.MarshalIndent(env, "", "  ")
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "XML_ERROR", "message": "Failed to generate Tally XML."})
		return
	}

	log.Printf("[POST /export-xml] bank=%q vouchers=%d edu_mode=%v", bankLedger, len(messages), req.EducationalMode)

	w.Header().Set("Content-Type", "application/xml; charset=utf-8")
	w.Header().Set("Content-Disposition", `attachment; filename="hdfc_tally.xml"`)
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write([]byte(xml.Header))
	_, _ = w.Write(xmlBytes)
}

func main() {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /health", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
	})
	mux.HandleFunc("POST /parse", handleParse)
	mux.HandleFunc("POST /export-xml", handleExportXML)

	addr := ":8080"
	log.Printf("TallySup Go backend listening on http://localhost%s", addr)
	if err := http.ListenAndServe(addr, withCORS(mux)); err != nil {
		log.Fatal(err)
	}
}
