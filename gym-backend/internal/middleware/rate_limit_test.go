package middleware

// Kept apart from middleware_test.go, which does not compile at present:
//   go test ./internal/middleware/rate_limit.go ./internal/middleware/rate_limit_test.go

import (
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

func limited(n int) func(method, path, from, realIP string) int {
	h := RateLimit(n, time.Minute)(http.HandlerFunc(func(http.ResponseWriter, *http.Request) {}))
	return func(method, path, from, realIP string) int {
		req := httptest.NewRequest(method, path, nil)
		req.RemoteAddr = from
		if realIP != "" {
			req.Header.Set("X-Real-IP", realIP)
		}
		rec := httptest.NewRecorder()
		h.ServeHTTP(rec, req)
		return rec.Code
	}
}

const (
	proxy   = "127.0.0.1:50000"
	members = "/api/v1/members"
	poll    = "/api/v1/biometric/last-scan"
)

func expect(t *testing.T, what string, got, want int) {
	t.Helper()
	if got != want {
		t.Errorf("%s: got %d, want %d", what, got, want)
	}
}

func TestClientsBehindTheProxyHaveTheirOwnLimit(t *testing.T) {
	send := limited(2)
	for i := 0; i < 2; i++ {
		expect(t, "first client", send("GET", members, proxy, "203.0.113.1"), 200)
	}
	expect(t, "first client over the limit", send("GET", members, proxy, "203.0.113.1"), 429)
	expect(t, "second client", send("GET", members, proxy, "203.0.113.2"), 200)
	expect(t, "service on this machine", send("GET", members, proxy, ""), 200)
}

func TestHeaderFromOutsideIsIgnored(t *testing.T) {
	send := limited(2)
	send("POST", "/api/v1/auth/login", "198.51.100.9:4000", "203.0.113.1")
	send("POST", "/api/v1/auth/login", "198.51.100.9:4001", "203.0.113.2")
	expect(t, "made-up header", send("POST", "/api/v1/auth/login", "198.51.100.9:4002", "203.0.113.3"), 429)
}

func TestPollingDoesNotUseUpTheLimit(t *testing.T) {
	send := limited(2)
	for i := 0; i < 2*pollLimitFactor; i++ {
		expect(t, "poll", send("GET", poll, proxy, "203.0.113.1"), 200)
	}
	expect(t, "poll over its own limit", send("GET", poll, proxy, "203.0.113.1"), 429)
	expect(t, "staff request after heavy polling", send("GET", members, proxy, "203.0.113.1"), 200)
	expect(t, "other request", send("POST", poll, proxy, "203.0.113.1"), 200)
	expect(t, "only GET counts as polling", send("POST", poll, proxy, "203.0.113.1"), 429)
}
