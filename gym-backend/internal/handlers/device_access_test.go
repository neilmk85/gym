package handlers

import (
	"bytes"
	"encoding/json"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"gym-backend/internal/models"
	"gym-backend/internal/repositories"
)

type fakeMemberRepo struct {
	repositories.MemberRepository
	members []*models.Member
}

func (f *fakeMemberRepo) FindAllWithDeviceUserID() ([]*models.Member, error) { return f.members, nil }
func (f *fakeMemberRepo) FindByDeviceUserID(id string) (*models.Member, error) {
	for _, m := range f.members {
		if m.DeviceUserID != nil && *m.DeviceUserID == id {
			return m, nil
		}
	}
	return nil, nil
}

type fakeSettings struct{ m map[string]string }

func (f *fakeSettings) Get(k string) (string, error) { return f.m[k], nil }
func (f *fakeSettings) Set(k, v string) error        { f.m[k] = v; return nil }

func resetAccessState() {
	accessMu.Lock()
	accessSeq, accessQueue = 0, nil
	accessInflight = map[int]*accessCmd{}
	accessLog = nil
	accessPending = map[string]time.Time{}
	accessMu.Unlock()
}

func member(id uint, devID, first, status string) *models.Member {
	m := &models.Member{MembershipStatus: models.MemberStatusActive}
	m.ID = id
	m.DeviceUserID = &devID
	m.User.FirstName = first
	m.MembershipStatus = status
	return m
}

func post(t *testing.T, h http.HandlerFunc, body string) *httptest.ResponseRecorder {
	t.Helper()
	rec := httptest.NewRecorder()
	h(rec, httptest.NewRequest("POST", "/", bytes.NewBufferString(body)))
	return rec
}

func pop(t *testing.T, h *BiometricHandler) map[string]any {
	t.Helper()
	rec := httptest.NewRecorder()
	h.AccessRequested(rec, httptest.NewRequest("GET", "/", nil))
	var out map[string]any
	json.Unmarshal(rec.Body.Bytes(), &out)
	return out
}

func TestAccessQueueFlow(t *testing.T) {
	resetAccessState()
	repo := &fakeMemberRepo{members: []*models.Member{member(1, "50027", "Dummy", models.MemberStatusActive)}}
	h := &BiometricHandler{memberRepo: repo, logger: slog.Default(), settingRepo: &fakeSettings{m: map[string]string{}}}

	if got := pop(t, h); got["requested"] != false {
		t.Fatalf("empty queue should return requested=false, got %v", got)
	}

	// invalid input is rejected
	if rec := post(t, h.QueueDeviceAccess, `{"device_user_id":"12ab","action":"block","method":"auth"}`); rec.Code != 400 {
		t.Errorf("non-numeric id: want 400, got %d", rec.Code)
	}
	if rec := post(t, h.QueueDeviceAccess, `{"device_user_id":"50027","action":"delete","method":"auth"}`); rec.Code != 400 {
		t.Errorf("bad action: want 400, got %d", rec.Code)
	}
	if rec := post(t, h.QueueDeviceAccess, `{"device_user_id":"50027","action":"block","method":"wipe"}`); rec.Code != 400 {
		t.Errorf("unknown method: want 400, got %d", rec.Code)
	}
	if rec := post(t, h.QueueDeviceAccess, `{"device_user_id":"99999","action":"block","method":"auth"}`); rec.Code != 404 {
		t.Errorf("unlinked id: want 404, got %d", rec.Code)
	}

	// valid block → popped once with the member's name → result recorded
	if rec := post(t, h.QueueDeviceAccess, `{"device_user_id":"50027","action":"block","method":"auth"}`); rec.Code != 200 {
		t.Fatalf("valid block: want 200, got %d (%s)", rec.Code, rec.Body.String())
	}
	cmd := pop(t, h)
	if cmd["requested"] != true || cmd["device_user_id"] != "50027" || cmd["action"] != "block" || cmd["name"] != "Dummy" {
		t.Fatalf("unexpected command: %v", cmd)
	}
	if got := pop(t, h); got["requested"] != false {
		t.Fatalf("command must be delivered only once, got %v", got)
	}
	id := int(cmd["id"].(float64))
	post(t, h.AccessResult, `{"id":`+itoa(id)+`,"return":0,"raw":"ID=ACC1&Return=0"}`)

	rec := httptest.NewRecorder()
	h.AccessLog(rec, httptest.NewRequest("GET", "/", nil))
	if !strings.Contains(rec.Body.String(), `"return":0`) {
		t.Errorf("log should show Return=0: %s", rec.Body.String())
	}

	// info needs no member
	if rec := post(t, h.QueueDeviceAccess, `{"method":"info"}`); rec.Code != 200 {
		t.Errorf("info: want 200, got %d", rec.Code)
	}
}

func itoa(n int) string { b, _ := json.Marshal(n); return string(b) }

func TestReconcileBlocksExpiredAndRetriesUntilAcknowledged(t *testing.T) {
	resetAccessState()
	settings := &fakeSettings{m: map[string]string{settingEnforceAccess: "true"}}
	repo := &fakeMemberRepo{members: []*models.Member{
		member(1, "101", "Active", models.MemberStatusActive),
		member(2, "102", "Expired", models.MemberStatusExpired),
		member(3, "103", "Cancelled", models.MemberStatusCancelled),
		member(4, "104", "Paused", models.MemberStatusPaused),
	}}
	h := &BiometricHandler{memberRepo: repo, logger: slog.Default(), settingRepo: settings}

	// Disabled switch → nothing happens.
	settings.m[settingEnforceAccess] = "false"
	h.reconcileDeviceAccess()
	if got := pop(t, h); got["requested"] != false {
		t.Fatalf("enforcement off must queue nothing, got %v", got)
	}

	settings.m[settingEnforceAccess] = "true"
	h.reconcileDeviceAccess()
	blocked := map[string]bool{}
	var ids []int
	for {
		c := pop(t, h)
		if c["requested"] != true {
			break
		}
		if c["action"] != "block" {
			t.Fatalf("only block expected for first sync, got %v", c)
		}
		blocked[c["device_user_id"].(string)] = true
		ids = append(ids, int(c["id"].(float64)))
	}
	if len(blocked) != 3 || blocked["101"] {
		t.Fatalf("want 102,103,104 blocked and 101 untouched, got %v", blocked)
	}

	// A second run while commands are outstanding must not duplicate them.
	h.reconcileDeviceAccess()
	if got := pop(t, h); got["requested"] != false {
		t.Fatalf("outstanding commands must not be re-queued, got %v", got)
	}

	// Device rejects 102 (Return=-1002), accepts 103 and 104.
	post(t, h.AccessResult, `{"id":`+itoa(ids[0])+`,"return":-1002}`)
	post(t, h.AccessResult, `{"id":`+itoa(ids[1])+`,"return":0}`)
	post(t, h.AccessResult, `{"id":`+itoa(ids[2])+`,"return":0}`)
	if got := settings.m[settingBlockedIDs]; got != "103,104" {
		t.Fatalf("only acknowledged blocks should be recorded, got %q", got)
	}

	// Next sync retries just the rejected one.
	h.reconcileDeviceAccess()
	c := pop(t, h)
	if c["device_user_id"] != "102" || c["action"] != "block" {
		t.Fatalf("expected retry of 102, got %v", c)
	}
	post(t, h.AccessResult, `{"id":`+itoa(int(c["id"].(float64)))+`,"return":0}`)

	// Renewal: member 103 becomes active → must be allowed again, others stay blocked.
	repo.members[2].MembershipStatus = models.MemberStatusActive
	h.reconcileDeviceAccess()
	c = pop(t, h)
	if c["device_user_id"] != "103" || c["action"] != "allow" {
		t.Fatalf("expected allow for renewed member 103, got %v", c)
	}
	if got := pop(t, h); got["requested"] != false {
		t.Fatalf("nothing else should change, got %v", got)
	}
	post(t, h.AccessResult, `{"id":`+itoa(int(c["id"].(float64)))+`,"return":0}`)
	if got := settings.m[settingBlockedIDs]; got != "102,104" {
		t.Fatalf("after renewal want 102,104 blocked, got %q", got)
	}
}
