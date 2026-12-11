package services

import (
	"bytes"
	"encoding/json"
	"fmt"
	"log/slog"
	"net/http"
	"time"
)

const (
	waTplNewMembership = "new_membership_welcome"
	waTplRenewal       = "membership_renewed"
	waAPIURL           = "https://graph.facebook.com/v21.0/%s/messages"
)

type WhatsAppService interface {
	SendNewMembership(phone, memberName, planName string, amount float64, expiryDate time.Time, invoiceURL string)
	SendRenewal(phone, memberName, planName string, amount float64, expiryDate time.Time, invoiceURL string)
}

type whatsAppService struct {
	phoneNumberID string
	accessToken   string
	baseURL       string
	logger        *slog.Logger
}

func NewWhatsAppService(phoneNumberID, accessToken, baseURL string, logger *slog.Logger) WhatsAppService {
	return &whatsAppService{
		phoneNumberID: phoneNumberID,
		accessToken:   accessToken,
		baseURL:       baseURL,
		logger:        logger,
	}
}

func (s *whatsAppService) SendNewMembership(phone, memberName, planName string, amount float64, expiryDate time.Time, invoiceURL string) {
	if s.phoneNumberID == "" || s.accessToken == "" {
		return
	}
	s.send(phone, waTplNewMembership, memberName, planName, amount, expiryDate, invoiceURL)
}

func (s *whatsAppService) SendRenewal(phone, memberName, planName string, amount float64, expiryDate time.Time, invoiceURL string) {
	if s.phoneNumberID == "" || s.accessToken == "" {
		return
	}
	s.send(phone, waTplRenewal, memberName, planName, amount, expiryDate, invoiceURL)
}

func (s *whatsAppService) send(phone, templateName, memberName, planName string, amount float64, expiryDate time.Time, invoiceURL string) {
	// Normalize phone: strip non-digits, ensure starts with country code
	normalized := normalizePhone(phone)
	if normalized == "" {
		s.logger.Warn("whatsapp: skipping send, invalid phone", "phone", phone)
		return
	}

	amountStr := fmt.Sprintf("%.0f", amount)
	expiryStr := expiryDate.Format("02 Jan 2006")

	payload := map[string]any{
		"messaging_product": "whatsapp",
		"to":                normalized,
		"type":              "template",
		"template": map[string]any{
			"name": templateName,
			"language": map[string]string{
				"code": "en_US",
			},
			"components": buildComponents(memberName, planName, amountStr, expiryStr, invoiceURL),
		},
	}

	body, _ := json.Marshal(payload)
	url := fmt.Sprintf(waAPIURL, s.phoneNumberID)

	req, err := http.NewRequest(http.MethodPost, url, bytes.NewReader(body))
	if err != nil {
		s.logger.Error("whatsapp: failed to build request", "err", err)
		return
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer "+s.accessToken)

	client := &http.Client{Timeout: 10 * time.Second}
	resp, err := client.Do(req)
	if err != nil {
		s.logger.Error("whatsapp: request failed", "template", templateName, "err", err)
		return
	}
	defer resp.Body.Close()

	if resp.StatusCode >= 300 {
		var errBody map[string]any
		_ = json.NewDecoder(resp.Body).Decode(&errBody)
		s.logger.Error("whatsapp: API error", "template", templateName, "status", resp.StatusCode, "body", errBody)
		return
	}

	s.logger.Info("whatsapp: message sent", "template", templateName, "to", normalized)
}

func buildComponents(memberName, planName, amount, expiry, invoiceURL string) []any {
	components := []any{
		map[string]any{
			"type": "body",
			"parameters": []any{
				map[string]string{"type": "text", "text": memberName},
				map[string]string{"type": "text", "text": planName},
				map[string]string{"type": "text", "text": amount},
				map[string]string{"type": "text", "text": expiry},
			},
		},
	}

	if invoiceURL != "" {
		components = append(components, map[string]any{
			"type":     "button",
			"sub_type": "url",
			"index":    "0",
			"parameters": []any{
				map[string]string{"type": "text", "text": invoiceURL},
			},
		})
	}

	return components
}

func normalizePhone(phone string) string {
	digits := make([]byte, 0, len(phone))
	for i := 0; i < len(phone); i++ {
		if phone[i] >= '0' && phone[i] <= '9' {
			digits = append(digits, phone[i])
		}
	}
	if len(digits) == 10 {
		// Indian number without country code
		return "91" + string(digits)
	}
	if len(digits) >= 11 {
		return string(digits)
	}
	return ""
}
