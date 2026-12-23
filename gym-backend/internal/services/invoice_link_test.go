package services

// Other test files here do not compile at present, so run this with:
//   go test ./internal/services/invoice_link.go ./internal/services/invoice_link_test.go

import (
	"strings"
	"testing"
)

func TestInvoiceLinks(t *testing.T) {
	ConfigureInvoiceLinks("a secret", "https://gym.example/")

	ref := InvoiceLinkRef(42)
	if id, ok := InvoiceIDFromLinkRef(ref); !ok || id != 42 {
		t.Fatalf("own link refused: %q", ref)
	}
	if got := InvoiceLinkURL(42); got != "https://gym.example/invoice/"+ref {
		t.Errorf("link: %s", got)
	}
	_, code, _ := strings.Cut(ref, ".")
	for _, bad := range []string{"", "42", "42.", "43." + code, "042." + code, ref[:len(ref)-1], ref + "x", "INV-0042"} {
		if _, ok := InvoiceIDFromLinkRef(bad); ok {
			t.Errorf("accepted %q", bad)
		}
	}

	ConfigureInvoiceLinks("another secret", "")
	if _, ok := InvoiceIDFromLinkRef(ref); ok {
		t.Error("a link made with another secret was accepted")
	}
}
