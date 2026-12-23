package middleware

import (
	"net"
	"net/http"

	"gym-backend/internal/apperrors"
	"gym-backend/internal/response"
)

// fromThisServer reports whether a program on this server made the request.
// nginx runs here too and adds these headers to everything it passes on, so a
// request with either of them came from outside.
func fromThisServer(r *http.Request) bool {
	if r.Header.Get("X-Real-IP") != "" || r.Header.Get("X-Forwarded-For") != "" {
		return false
	}
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		host = r.RemoteAddr
	}
	ip := net.ParseIP(host)
	return ip != nil && ip.IsLoopback()
}

// LocalOnly is for the calls only the attendance machine service makes. It does
// not sign in, and nobody else has a reason to make them.
func LocalOnly(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !fromThisServer(r) {
			response.Error(w, r, apperrors.ErrPermissionDenied)
			return
		}
		next.ServeHTTP(w, r)
	})
}
