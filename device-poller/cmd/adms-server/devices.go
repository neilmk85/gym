package main

import (
	"log"
	"net/http"
	"slices"
	"sync"
	"time"
)

// Anyone can reach this service over the internet, and a caller could record
// visits or collect the commands that block expired members. The machine sends
// its serial number (SN) with every request, so only the serials listed under
// device_serials in config.json are answered. This is not strong protection:
// whoever learns a serial can use it. The serial belongs in the config on the
// server, never in this public repository.

var (
	refusedMu   sync.Mutex
	refusedLast time.Time
)

// knownDevice answers a request only if it comes from a listed machine. With
// nothing listed every machine is accepted, so a release cannot cut one off.
func knownDevice(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		sn := r.URL.Query().Get("SN")
		if len(cfg.DeviceSerials) > 0 && !slices.Contains(cfg.DeviceSerials, sn) {
			logRefused(r, sn)
			http.Error(w, "unknown device", http.StatusForbidden)
			return
		}
		next(w, r)
	}
}

// logRefused writes at most one line a minute, so a stranger cannot fill the log.
func logRefused(r *http.Request, sn string) {
	refusedMu.Lock()
	defer refusedMu.Unlock()
	if time.Since(refusedLast) < time.Minute {
		return
	}
	refusedLast = time.Now()
	log.Printf("REFUSED %s from serial %.40q at %s (if this is your machine, add it to device_serials in config.json)",
		r.URL.Path, sn, r.Header.Get("X-Real-IP")+" "+r.RemoteAddr)
}
