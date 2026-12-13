package resolver

import (
	"bytes"
	"context"
	"encoding/binary"
	"encoding/xml"
	"errors"
	"io"
	"log"
	"net/http"
	"regexp"
	"sort"
	"strings"
	"unicode/utf16"

	"tallysup-backend/repository"
)

type LedgerResolver struct {
	ledgerRepo *repository.LedgerRepository
	ruleRepo   *repository.RuleRepository
}

func NewLedgerResolver(ledgerRepo *repository.LedgerRepository, ruleRepo *repository.RuleRepository) *LedgerResolver {
	return &LedgerResolver{
		ledgerRepo: ledgerRepo,
		ruleRepo:   ruleRepo,
	}
}

var tallyControlEntityRe = regexp.MustCompile(`&#(?:0?[0-8]|1[124-9]|2\d|3[01]|x0?[0-8BbCc]|x1[0-9A-Fa-f]);`)

// GetLedgers returns user's imported Tally ledgers merged with defaults & saved rule ledgers.
func (r *LedgerResolver) GetLedgers(ctx context.Context, userID string) ([]repository.TallyLedger, *AppError) {
	var imported []repository.TallyLedger
	if r.ledgerRepo != nil {
		list, err := r.ledgerRepo.GetByUser(ctx, userID)
		if err != nil && !errors.Is(err, repository.ErrDBNotConfigured) {
			return nil, &AppError{Status: http.StatusInternalServerError, Code: "LEDGER_FETCH_ERROR", Message: "Failed to load ledgers."}
		}
		imported = list
	}

	seen := make(map[string]bool, len(imported)+10)
	out := make([]repository.TallyLedger, 0, len(imported)+10)

	add := func(name, parent string) {
		n := strings.TrimSpace(name)
		if n == "" {
			return
		}
		key := strings.ToLower(n)
		if seen[key] {
			return
		}
		seen[key] = true
		out = append(out, repository.TallyLedger{Name: n, Parent: strings.TrimSpace(parent)})
	}

	for _, l := range imported {
		add(l.Name, l.Parent)
	}
	// Always ensure core defaults exist
	add("Suspense A/c", "Suspense A/c")
	add("Cash", "Cash-in-Hand")

	// Also merge any counter-ledgers already saved in user's Auto-Fill Rules
	if r.ruleRepo != nil {
		if rules, err := r.ruleRepo.ListByUser(ctx, userID); err == nil {
			for _, rule := range rules {
				add(rule.CounterLedger, "")
			}
		}
	}

	sort.Slice(out, func(i, j int) bool {
		return strings.ToLower(out[i].Name) < strings.ToLower(out[j].Name)
	})
	return out, nil
}

// ImportTallyMastersXML parses TallyPrime's exported Master.xml (UTF-8 or UTF-16LE/BE) and saves ledger names.
func (r *LedgerResolver) ImportTallyMastersXML(ctx context.Context, userID string, reader io.Reader) ([]repository.TallyLedger, *AppError) {
	raw, err := io.ReadAll(io.LimitReader(reader, 20<<20))
	if err != nil {
		return nil, &AppError{Status: http.StatusBadRequest, Code: "READ_ERROR", Message: "Failed to read uploaded XML file."}
	}

	utf8Bytes := decodeUTF16IfNeeded(raw)
	// Strip Tally's illegal XML 1.0 control entities like &#4; (Primary marker) & invalid control bytes
	utf8Bytes = tallyControlEntityRe.ReplaceAll(utf8Bytes, nil)
	utf8Bytes = stripIllegalXMLBytes(utf8Bytes)
	// Strip UTF-16 encoding declaration if present so Go's xml.Decoder treats it as UTF-8
	utf8Bytes = bytes.Replace(utf8Bytes, []byte(`encoding="UTF-16"`), []byte(`encoding="UTF-8"`), 1)
	utf8Bytes = bytes.Replace(utf8Bytes, []byte(`encoding="utf-16"`), []byte(`encoding="UTF-8"`), 1)

	dec := xml.NewDecoder(bytes.NewReader(utf8Bytes))
	dec.Strict = false

	seen := make(map[string]bool)
	ledgers := make([]repository.TallyLedger, 0, 128)

	for {
		tok, err := dec.Token()
		if err != nil {
			if errors.Is(err, io.EOF) {
				break
			}
			log.Printf("[ledger_resolver] XML parse error: %v", err)
			return nil, &AppError{Status: http.StatusBadRequest, Code: "INVALID_XML", Message: "Could not parse Tally Masters XML. Export Masters in XML format from TallyPrime (Alt + E)."}
		}

		start, ok := tok.(xml.StartElement)
		if !ok || !strings.EqualFold(start.Name.Local, "LEDGER") {
			continue
		}

		var node struct {
			NameAttr string `xml:"NAME,attr"`
			Parent   string `xml:"PARENT"`
			LangName struct {
				Names []string `xml:"NAME.LIST>NAME"`
			} `xml:"LANGUAGENAME.LIST"`
		}
		if err := dec.DecodeElement(&node, &start); err != nil {
			continue
		}

		name := strings.TrimSpace(node.NameAttr)
		if name == "" && len(node.LangName.Names) > 0 {
			name = strings.TrimSpace(node.LangName.Names[0])
		}
		if name == "" {
			continue
		}
		key := strings.ToLower(name)
		if seen[key] {
			continue
		}
		seen[key] = true
		ledgers = append(ledgers, repository.TallyLedger{
			Name:   name,
			Parent: strings.TrimSpace(node.Parent),
		})
	}

	if len(ledgers) == 0 {
		return nil, &AppError{
			Status:  http.StatusUnprocessableEntity,
			Code:    "NO_LEDGERS_FOUND",
			Message: "No <LEDGER> entries found in this XML. In TallyPrime, press Alt + E → Masters → Format: XML.",
		}
	}

	sort.Slice(ledgers, func(i, j int) bool {
		return strings.ToLower(ledgers[i].Name) < strings.ToLower(ledgers[j].Name)
	})

	if r.ledgerRepo != nil {
		if err := r.ledgerRepo.Upsert(ctx, userID, ledgers); err != nil && !errors.Is(err, repository.ErrDBNotConfigured) {
			return nil, &AppError{Status: http.StatusInternalServerError, Code: "SAVE_LEDGERS_ERROR", Message: "Failed to save imported ledgers."}
		}
	}

	log.Printf("[ledger_resolver] imported %d Tally ledgers for user=%s", len(ledgers), userID)
	return r.GetLedgers(ctx, userID)
}

func decodeUTF16IfNeeded(b []byte) []byte {
	if len(b) < 2 {
		return b
	}
	// UTF-8 BOM
	if len(b) >= 3 && b[0] == 0xEF && b[1] == 0xBB && b[2] == 0xBF {
		return b[3:]
	}
	var order binary.ByteOrder
	start := 0
	if b[0] == 0xFF && b[1] == 0xFE {
		order = binary.LittleEndian
		start = 2
	} else if b[0] == 0xFE && b[1] == 0xFF {
		order = binary.BigEndian
		start = 2
	} else {
		return b
	}

	data := b[start:]
	u16 := make([]uint16, len(data)/2)
	for i := 0; i < len(u16); i++ {
		u16[i] = order.Uint16(data[i*2 : i*2+2])
	}
	return []byte(string(utf16.Decode(u16)))
}

func stripIllegalXMLBytes(b []byte) []byte {
	out := make([]byte, 0, len(b))
	for _, c := range b {
		if c == 0x09 || c == 0x0A || c == 0x0D || c >= 0x20 {
			out = append(out, c)
		}
	}
	return out
}
