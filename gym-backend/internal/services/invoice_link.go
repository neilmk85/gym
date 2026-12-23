package services

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"strconv"
	"strings"
)

// An invoice link opens without signing in, so the link is the key to it.
// Invoice numbers run in sequence, so a link carries the invoice's id and a
// code that only this server can work out: "<id>.<code>".

var (
	invoiceLinkKey  []byte
	invoiceLinkSite string
)

// ConfigureInvoiceLinks sets the secret the codes are made from and the public
// address of the site. Call it once at startup.
func ConfigureInvoiceLinks(secret, siteURL string) {
	mac := hmac.New(sha256.New, []byte(secret))
	mac.Write([]byte("invoice links"))
	invoiceLinkKey = mac.Sum(nil)
	invoiceLinkSite = strings.TrimRight(siteURL, "/")
}

// InvoiceLinkRef is the last part of the link to one invoice.
func InvoiceLinkRef(id uint) string {
	n := strconv.FormatUint(uint64(id), 10)
	mac := hmac.New(sha256.New, invoiceLinkKey)
	mac.Write([]byte(n))
	return n + "." + base64.RawURLEncoding.EncodeToString(mac.Sum(nil)[:16])
}

// InvoiceLinkURL is the whole link to one invoice.
func InvoiceLinkURL(id uint) string {
	return invoiceLinkSite + "/invoice/" + InvoiceLinkRef(id)
}

// InvoiceIDFromLinkRef returns the invoice a link is for, if its code is right.
func InvoiceIDFromLinkRef(ref string) (uint, bool) {
	n, _, _ := strings.Cut(ref, ".")
	id, err := strconv.ParseUint(n, 10, 64)
	if err != nil || invoiceLinkKey == nil || !hmac.Equal([]byte(ref), []byte(InvoiceLinkRef(uint(id)))) {
		return 0, false
	}
	return uint(id), true
}
