package handlers

import (
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"
	"time"
)

func unlockHandler(t *testing.T, wait time.Duration) *BiometricHandler {
	resetAccessState()
	old := unlockWait
	unlockWait = wait
	t.Cleanup(func() { unlockWait = old; resetAccessState() })
	return &BiometricHandler{logger: slog.New(slog.NewTextHandler(io.Discard, nil))}
}

// press clicks the button; the channel delivers the answer the user would see.
func press(h *BiometricHandler) <-chan *httptest.ResponseRecorder {
	out := make(chan *httptest.ResponseRecorder, 1)
	go func() {
		w := httptest.NewRecorder()
		h.RequestOpenDoor(w, httptest.NewRequest(http.MethodPost, "/api/v1/biometric/open-door", nil))
		out <- w
	}()
	return out
}

// collect is the machine service asking for its next command.
func collect(h *BiometricHandler) (id int, action string) {
	w := httptest.NewRecorder()
	h.AccessRequested(w, httptest.NewRequest(http.MethodGet, "/", nil))
	var c struct {
		ID     int    `json:"id"`
		Action string `json:"action"`
	}
	_ = json.Unmarshal(w.Body.Bytes(), &c)
	return c.ID, c.Action
}

func collectWhenQueued(t *testing.T, h *BiometricHandler) int {
	for i := 0; i < 200; i++ {
		if id, action := collect(h); action == "unlock" {
			return id
		}
		time.Sleep(5 * time.Millisecond)
	}
	t.Fatal("the unlock never reached the machine service")
	return 0
}

func reply(h *BiometricHandler, id, ret int) {
	body := `{"id":` + strconv.Itoa(id) + `,"return":` + strconv.Itoa(ret) + `}`
	h.AccessResult(httptest.NewRecorder(), httptest.NewRequest(http.MethodPost, "/", strings.NewReader(body)))
}

func TestUnlockOpensWhenMachineAgrees(t *testing.T) {
	h := unlockHandler(t, 2*time.Second)
	got := press(h)
	reply(h, collectWhenQueued(t, h), 0)
	if w := <-got; w.Code != http.StatusOK || !strings.Contains(w.Body.String(), `"opened":true`) {
		t.Fatalf("got %d %s", w.Code, w.Body)
	}
}

func TestUnlockReportsRefusal(t *testing.T) {
	h := unlockHandler(t, 2*time.Second)
	got := press(h)
	reply(h, collectWhenQueued(t, h), -1002)
	if w := <-got; w.Code != http.StatusBadGateway {
		t.Fatalf("got %d %s", w.Code, w.Body)
	}
}

// An unlock nobody collected must never run later, say when the machine comes
// back online in the middle of the night.
func TestUnlockIsDroppedWhenMachineIsAway(t *testing.T) {
	h := unlockHandler(t, 30*time.Millisecond)
	w := <-press(h)
	if w.Code != http.StatusGatewayTimeout || !strings.Contains(w.Body.String(), "was not opened") {
		t.Fatalf("got %d %s", w.Code, w.Body)
	}
	if id, action := collect(h); id != 0 {
		t.Fatalf("a stale %q command is still waiting", action)
	}
}

func TestUnlockWithoutReplyDoesNotClaimEitherWay(t *testing.T) {
	h := unlockHandler(t, 200*time.Millisecond)
	got := press(h)
	collectWhenQueued(t, h)
	if w := <-got; w.Code != http.StatusGatewayTimeout || !strings.Contains(w.Body.String(), "may not have opened") {
		t.Fatalf("got %d %s", w.Code, w.Body)
	}
}

func TestUnlockGoesAheadOfOtherCommands(t *testing.T) {
	h := unlockHandler(t, time.Second)
	enqueueAccess("7", "Someone", "block", "verify_kv", "auto", nil)
	got := press(h)
	time.Sleep(30 * time.Millisecond)
	id, action := collect(h)
	if action != "unlock" {
		t.Fatalf("machine was given %q first", action)
	}
	reply(h, id, 0)
	<-got
}
