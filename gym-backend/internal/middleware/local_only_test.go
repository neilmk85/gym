package middleware

// middleware_test.go does not compile at present, so run this with:
//   go test ./internal/middleware/local_only.go ./internal/middleware/local_only_test.go

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestLocalOnly(t *testing.T) {
	h := LocalOnly(http.HandlerFunc(func(http.ResponseWriter, *http.Request) {}))
	for _, c := range []struct {
		what, from, header string
		want               int
	}{
		{"program on this server", "127.0.0.1:5000", "", 200},
		{"program on this server, IPv6", "[::1]:5000", "", 200},
		{"passed on by nginx", "127.0.0.1:5000", "X-Real-IP", 403},
		{"passed on by a proxy", "127.0.0.1:5000", "X-Forwarded-For", 403},
		{"straight to the port from outside", "198.51.100.9:5000", "", 403},
	} {
		req := httptest.NewRequest("GET", "/", nil)
		req.RemoteAddr = c.from
		if c.header != "" {
			req.Header.Set(c.header, "203.0.113.1")
		}
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		if rec.Code != c.want {
			t.Errorf("%s: got %d, want %d", c.what, rec.Code, c.want)
		}
	}
}
