package main

import (
	"bytes"
	"regexp"
	"strconv"
)

// Fingerprints enrolled through StayFit's enrol button were stored on the device
// with the user ID as two raw bytes (the number, little-endian) instead of text.
// The device reports those bytes in every scan, and a command aimed at that
// fingerprint has to use the same bytes.

const (
	enrollIDMin = 50000
	enrollIDMax = 59999
)

var attTimeAfterID = regexp.MustCompile(`^\t\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}\t`)

// unscrambleAttLog rewrites records that start with a two-byte ID to the decimal
// form and returns the IDs it rewrote. It runs before the body is split into
// lines, because either the tab or the newline byte can be part of an ID.
// Text IDs can never match: two ASCII digits are far below enrollIDMin.
func unscrambleAttLog(body []byte) ([]byte, []string) {
	out := make([]byte, 0, len(body))
	var ids []string
	lineStart := true
	for i := 0; i < len(body); {
		if lineStart && i+2 < len(body) {
			n := int(body[i]) | int(body[i+1])<<8
			if n >= enrollIDMin && n <= enrollIDMax && attTimeAfterID.Match(body[i+2:]) {
				id := strconv.Itoa(n)
				out = append(out, id...)
				ids = append(ids, id)
				i += 2
				lineStart = false
				continue
			}
		}
		lineStart = body[i] == '\n'
		out = append(out, body[i])
		i++
	}
	return out, ids
}

// rememberIDForm records which form the device used for each scanned ID.
func rememberIDForm(scanned string, scrambled []string) {
	isScrambled := map[string]bool{}
	for _, id := range scrambled {
		isScrambled[id] = true
	}

	mu.Lock()
	defer mu.Unlock()
	changed := false
	for _, line := range bytes.Split([]byte(scanned), []byte("\n")) {
		idBytes, _, found := bytes.Cut(bytes.TrimSpace(line), []byte("\t"))
		id := string(idBytes)
		n, err := strconv.Atoi(id)
		if !found || err != nil || n < enrollIDMin || n > enrollIDMax {
			continue
		}
		if known, seen := state.Scrambled[id]; seen && known == isScrambled[id] {
			continue
		}
		if state.Scrambled == nil {
			state.Scrambled = map[string]bool{}
		}
		state.Scrambled[id] = isScrambled[id] // false: re-enrolled properly
		changed = true
	}
	if changed {
		saveState()
	}
}

// devicePIN returns the form of the ID the device holds the fingerprint under.
// Every ID in the enrol button's range is taken to be scrambled, including ones
// not scanned yet, until a scan shows it as text.
func devicePIN(id string) string {
	n, err := strconv.Atoi(id)
	if err != nil || n < enrollIDMin || n > enrollIDMax {
		return id
	}
	mu.Lock()
	scrambled, seen := state.Scrambled[id]
	mu.Unlock()
	if seen && !scrambled {
		return id
	}
	raw := []byte{byte(n), byte(n >> 8)}
	if bytes.ContainsAny(raw, "\x00\t\r\n") {
		return id // would break the command text
	}
	return string(raw)
}
