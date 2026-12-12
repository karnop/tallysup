package resolver

import (
	"context"
	"errors"
	"net/http"
	"strings"
	"time"

	"tallysup-backend/repository"
)

type RuleInput struct {
	Keyword       string `json:"keyword"`
	VoucherType   string `json:"voucher_type"`
	CounterLedger string `json:"counter_ledger"`
}

type RuleDTO struct {
	ID            string    `json:"id"`
	Keyword       string    `json:"keyword"`
	VoucherType   string    `json:"voucher_type"`
	CounterLedger string    `json:"counter_ledger"`
	CreatedAt     time.Time `json:"created_at"`
}

type RuleResolver struct {
	ruleRepo *repository.RuleRepository
}

func NewRuleResolver(ruleRepo *repository.RuleRepository) *RuleResolver {
	return &RuleResolver{ruleRepo: ruleRepo}
}

func (r *RuleResolver) ListRules(ctx context.Context, userID string) ([]RuleDTO, *AppError) {
	rules, err := r.ruleRepo.ListByUser(ctx, userID)
	if err != nil {
		if errors.Is(err, repository.ErrDBNotConfigured) {
			return []RuleDTO{}, nil
		}
		return nil, &AppError{Status: http.StatusInternalServerError, Code: "LIST_RULES_ERROR", Message: "Failed to load ledger rules."}
	}
	out := make([]RuleDTO, 0, len(rules))
	for i := range rules {
		out = append(out, toRuleDTO(&rules[i]))
	}
	return out, nil
}

func (r *RuleResolver) SaveRule(ctx context.Context, userID string, input RuleInput) (*RuleDTO, *AppError) {
	kw := strings.ToUpper(strings.TrimSpace(input.Keyword))
	ledger := strings.TrimSpace(input.CounterLedger)
	vType := strings.TrimSpace(input.VoucherType)

	if len(kw) < 2 {
		return nil, &AppError{Status: http.StatusBadRequest, Code: "INVALID_KEYWORD", Message: "Keyword must be at least 2 characters."}
	}
	if ledger == "" {
		return nil, &AppError{Status: http.StatusBadRequest, Code: "INVALID_LEDGER", Message: "Counter-ledger name is required."}
	}
	if vType != "" && vType != "Payment" && vType != "Receipt" && vType != "Contra" {
		return nil, &AppError{Status: http.StatusBadRequest, Code: "INVALID_VOUCHER_TYPE", Message: "Voucher type must be Payment, Receipt, or Contra."}
	}

	saved, err := r.ruleRepo.Upsert(ctx, &repository.LedgerRule{
		UserID:        userID,
		Keyword:       kw,
		VoucherType:   vType,
		CounterLedger: ledger,
	})
	if err != nil {
		if errors.Is(err, repository.ErrDBNotConfigured) {
			return nil, &AppError{Status: http.StatusServiceUnavailable, Code: "DB_UNAVAILABLE", Message: "Database is not connected."}
		}
		return nil, &AppError{Status: http.StatusInternalServerError, Code: "SAVE_RULE_ERROR", Message: "Failed to save ledger rule."}
	}
	dto := toRuleDTO(saved)
	return &dto, nil
}

func (r *RuleResolver) DeleteRule(ctx context.Context, userID, id string) *AppError {
	if err := r.ruleRepo.Delete(ctx, id, userID); err != nil {
		if errors.Is(err, repository.ErrRuleNotFound) {
			return &AppError{Status: http.StatusNotFound, Code: "NOT_FOUND", Message: "Rule not found."}
		}
		return &AppError{Status: http.StatusInternalServerError, Code: "DELETE_RULE_ERROR", Message: "Failed to delete rule."}
	}
	return nil
}

func toRuleDTO(r *repository.LedgerRule) RuleDTO {
	return RuleDTO{
		ID:            r.ID.Hex(),
		Keyword:       r.Keyword,
		VoucherType:   r.VoucherType,
		CounterLedger: r.CounterLedger,
		CreatedAt:     r.CreatedAt,
	}
}
