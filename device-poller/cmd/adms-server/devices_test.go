package main

import (
	"io"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"sync/atomic"
	"testing"
	"time"
)

func TestOnlyListedMachineIsAnswered(t *testing.T) {
	var backendCalls atomic.Int32
	backend := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		backendCalls.Add(1)
		io.WriteString(w, `{}`)
	}))
	defer backend.Close()

	loc = time.UTC // main sets this from the config
	cfg.APIURL = backend.URL
	cfg.StateFile = filepath.Join(t.TempDir(), "state.json")
	cfg.DeviceSerials = []string{"MACHINE1"}
	defer func() { cfg.DeviceSerials = nil }()

	mux := newMux()
	send := func(method, path string) (int, string) {
		rec := httptest.NewRecorder()
		body := strings.NewReader("7\t2026-01-01 10:00:00\t0\t1\n")
		mux.ServeHTTP(rec, httptest.NewRequest(method, path, body))
		return rec.Code, rec.Body.String()
	}

	strangers := []string{"SN=SOMEONE&table=ATTLOG", "table=ATTLOG", "SN=&table=ATTLOG", "SN=machine1", "SN=SOMEONE&SN=MACHINE1"}
	for _, path := range []string{"/iclock/cdata.aspx", "/iclock/getrequest.aspx", "/iclock/devicecmd.aspx"} {
		for _, q := range strangers {
			for _, method := range []string{"GET", "POST"} {
				if code, body := send(method, path+"?"+q); code != http.StatusForbidden || strings.Contains(body, "C:") {
					t.Errorf("%s %s?%s: got %d %q, want refused", method, path, q, code, body)
				}
			}
		}
	}
	time.Sleep(200 * time.Millisecond)
	if n := backendCalls.Load(); n != 0 {
		t.Errorf("refused requests reached the backend %d times", n)
	}

	for _, path := range []string{"/iclock/cdata.aspx", "/iclock/getrequest.aspx"} {
		if code, _ := send("GET", path+"?SN=MACHINE1"); code != http.StatusOK {
			t.Errorf("the listed machine on %s: got %d", path, code)
		}
	}

	cfg.DeviceSerials = nil
	if code, _ := send("GET", "/iclock/cdata.aspx?SN=SOMEONE"); code != http.StatusOK {
		t.Errorf("with nothing listed every machine is accepted: got %d", code)
	}
	time.Sleep(200 * time.Millisecond) // let the heartbeat finish
}
