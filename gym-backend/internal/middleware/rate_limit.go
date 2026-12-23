package middleware

import (
	"net"
	"net/http"
	"strings"
	"sync"
	"time"

	"gym-backend/internal/apperrors"
	"gym-backend/internal/response"
)

type rateLimitEntry struct {
	count    int
	windowAt time.Time
	mu       sync.Mutex
}

// pollPaths are read every second or two by the gym PC program, the device
// service and the check-in screens.
var pollPaths = map[string]bool{
	"/api/v1/biometric/access-requested":           true,
	"/api/v1/biometric/delete-requested":           true,
	"/api/v1/biometric/device-access/log":          true,
	"/api/v1/biometric/device-status":              true,
	"/api/v1/biometric/enroll-active":              true,
	"/api/v1/biometric/enroll-requested":           true,
	"/api/v1/biometric/enroll-status":              true,
	"/api/v1/biometric/last-scan":                  true,
	"/api/v1/biometric/local-enroll-pending":       true,
	"/api/v1/biometric/open-door-pending":          true,
	"/api/v1/biometric/scan-requested":             true,
	"/api/v1/biometric/sync-device-user-requested": true,
}

// pollLimitFactor is how much higher the limit for those reads is.
const pollLimitFactor = 4

// clientIP is the address a request is counted against. nginx runs on this
// machine and passes the caller's address in X-Real-IP. From anywhere else that
// header is whatever the caller typed, so it is ignored.
func clientIP(r *http.Request) string {
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		host = r.RemoteAddr
	}
	if ip := net.ParseIP(host); ip != nil && ip.IsLoopback() {
		if forwarded := net.ParseIP(strings.TrimSpace(r.Header.Get("X-Real-IP"))); forwarded != nil {
			return forwarded.String()
		}
	}
	return host
}

// RateLimit is a per-client fixed-window rate limiter (in-memory, no Redis).
// Polling reads are counted apart, so they cannot use up the limit for
// everything else.
// Phase 3 will replace this with Redis-backed limiting.
func RateLimit(requests int, window time.Duration) func(http.Handler) http.Handler {
	var mu sync.Mutex
	entries := make(map[string]*rateLimitEntry)

	// Prune old entries every 5 minutes.
	go func() {
		t := time.NewTicker(5 * time.Minute)
		for range t.C {
			mu.Lock()
			now := time.Now()
			for ip, e := range entries {
				e.mu.Lock()
				if now.Sub(e.windowAt) > window {
					delete(entries, ip)
				}
				e.mu.Unlock()
			}
			mu.Unlock()
		}
	}()

	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			key, limit := clientIP(r), requests
			if r.Method == http.MethodGet && pollPaths[r.URL.Path] {
				key, limit = "poll "+key, requests*pollLimitFactor
			}

			mu.Lock()
			entry, ok := entries[key]
			if !ok {
				entry = &rateLimitEntry{windowAt: time.Now()}
				entries[key] = entry
			}
			mu.Unlock()

			entry.mu.Lock()
			now := time.Now()
			if now.Sub(entry.windowAt) > window {
				entry.count = 0
				entry.windowAt = now
			}
			entry.count++
			count := entry.count
			entry.mu.Unlock()

			if count > limit {
				response.Error(w, r, apperrors.ErrRateLimit)
				return
			}
			next.ServeHTTP(w, r)
		})
	}
}
