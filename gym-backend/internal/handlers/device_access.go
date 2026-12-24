package handlers

import (
	"encoding/json"
	"net/http"
	"sort"
	"strings"
	"sync"
	"time"

	"gym-backend/internal/apperrors"
	"gym-backend/internal/middleware"
	"gym-backend/internal/models"
	"gym-backend/internal/repositories"
	"gym-backend/internal/response"
)

// Device access control: block expired members at the biometric device itself
// (non-destructive — fingerprints stay on the device) and re-allow on renewal.

const (
	settingEnforceAccess = "enforce_device_access"
	settingAccessMethod  = "device_access_method"
	settingBlockedIDs    = "device_blocked_ids"
	defaultAccessMethod  = "auth"
)

// Methods the ADMS server knows how to translate into device commands.
var validAccessMethods = map[string]bool{
	"auth":       true, // USERAUTHORIZE delete/add
	"verify_kv":  true, // USERINFO Verify=4 (card only) / 0 (any), key=value form
	"verify_tab": true, // same, Tab table form
	"info":       true, // read-only: ask the device to report its info
}

type accessCmd struct {
	ID           int
	DeviceUserID string
	Name         string
	Action       string // "block" | "allow" | "info"
	Method       string
	onDone       func(ok bool)
}

type AccessLogEntry struct {
	ID           int        `json:"id"`
	DeviceUserID string     `json:"device_user_id"`
	Action       string     `json:"action"`
	Method       string     `json:"method"`
	Source       string     `json:"source"` // "test" | "auto"
	QueuedAt     time.Time  `json:"queued_at"`
	SentAt       *time.Time `json:"sent_at,omitempty"`
	ResultAt     *time.Time `json:"result_at,omitempty"`
	Return       *int       `json:"return,omitempty"`
	Raw          string     `json:"raw,omitempty"`
}

var (
	accessMu       sync.Mutex
	accessSeq      int
	accessQueue    []*accessCmd
	accessInflight = map[int]*accessCmd{}
	accessLog      []*AccessLogEntry
	// deviceID → time queued/sent; prevents re-queueing while a command is outstanding.
	accessPending = map[string]time.Time{}
)

func logFind(id int) *AccessLogEntry {
	for _, e := range accessLog {
		if e.ID == id {
			return e
		}
	}
	return nil
}

// enqueueAccess adds a command and returns its id. Caller must NOT hold accessMu.
func enqueueAccess(deviceUserID, name, action, method, source string, onDone func(bool)) int {
	accessMu.Lock()
	defer accessMu.Unlock()
	accessSeq++
	c := &accessCmd{ID: accessSeq, DeviceUserID: deviceUserID, Name: name, Action: action, Method: method, onDone: onDone}
	if action == "unlock" {
		// Someone is waiting at the door: go ahead of any block/allow work.
		accessQueue = append([]*accessCmd{c}, accessQueue...)
	} else {
		accessQueue = append(accessQueue, c)
	}
	accessPending[deviceUserID] = time.Now()
	accessLog = append(accessLog, &AccessLogEntry{
		ID: c.ID, DeviceUserID: deviceUserID, Action: action, Method: method, Source: source, QueuedAt: time.Now(),
	})
	if len(accessLog) > 60 {
		accessLog = accessLog[len(accessLog)-60:]
	}
	return c.ID
}

// How long a door unlock waits for the machine before it is thrown away.
var unlockWait = 10 * time.Second

// cancelAccess drops a command the machine has not collected yet, and reports
// whether it was still waiting (and so will never run).
func cancelAccess(id int) bool {
	accessMu.Lock()
	defer accessMu.Unlock()
	delete(accessInflight, id)
	for i, c := range accessQueue {
		if c.ID == id {
			accessQueue = append(accessQueue[:i], accessQueue[i+1:]...)
			return true
		}
	}
	return false
}

// POST /api/v1/biometric/open-door  (staff)
// Unlocks the gym door through the attendance machine and answers only once the
// machine has replied. A command it does not collect in time is removed, so the
// door can never open later on its own.
func (h *BiometricHandler) RequestOpenDoor(w http.ResponseWriter, r *http.Request) {
	var userID uint
	if claims := middleware.ClaimsFromContext(r.Context()); claims != nil {
		userID = claims.UserID
	}
	done := make(chan bool, 1)
	id := enqueueAccess("-", "", "unlock", "unlock", "door", func(ok bool) { done <- ok })
	h.logger.Info("door unlock requested", "id", id, "user_id", userID)

	select {
	case ok := <-done:
		if !ok {
			response.Error(w, r, apperrors.New(http.StatusBadGateway, "DOOR_001", "The attendance machine refused to open the door", ""))
			return
		}
		response.JSON(w, r, http.StatusOK, map[string]any{"opened": true})
	case <-time.After(unlockWait):
		msg := "The attendance machine did not reply, so the door may not have opened"
		if cancelAccess(id) {
			msg = "The door was not opened: the attendance machine is not connected"
		}
		response.Error(w, r, apperrors.New(http.StatusGatewayTimeout, "DOOR_002", msg, ""))
	case <-r.Context().Done():
		cancelAccess(id)
	}
}

// GET /api/v1/biometric/open-door-pending  (staff)
// The gym PC program used to open the door itself and may still ask. The
// attendance machine now does it, so there is never anything for it to do.
func (h *BiometricHandler) OpenDoorPending(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/json")
	w.Write([]byte(`{"pending":false}`))
}

// POST /api/v1/biometric/device-access  (super admin)
// Queue a block / allow / info command for one device user.
func (h *BiometricHandler) QueueDeviceAccess(w http.ResponseWriter, r *http.Request) {
	var req struct {
		DeviceUserID string `json:"device_user_id"`
		Action       string `json:"action"`
		Method       string `json:"method"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "bad request", http.StatusBadRequest)
		return
	}
	if req.Method == "" {
		req.Method = h.accessMethod()
	}
	if !validAccessMethods[req.Method] {
		http.Error(w, "unknown method", http.StatusBadRequest)
		return
	}
	if req.Method == "info" {
		req.Action = "info"
		req.DeviceUserID = "-"
	} else {
		if req.Action != "block" && req.Action != "allow" {
			http.Error(w, "action must be block or allow", http.StatusBadRequest)
			return
		}
		if !isNumericDeviceID(req.DeviceUserID) {
			http.Error(w, "invalid device_user_id", http.StatusBadRequest)
			return
		}
	}

	name := ""
	if req.Method != "info" {
		member, err := h.memberRepo.FindByDeviceUserID(req.DeviceUserID)
		if err != nil || member == nil {
			http.Error(w, "no member linked to that device_user_id", http.StatusNotFound)
			return
		}
		name = strings.TrimSpace(member.User.FirstName + " " + member.User.LastName)
	}
	id := enqueueAccess(req.DeviceUserID, name, req.Action, req.Method, "test", nil)
	h.logger.Info("device access queued", "id", id, "device_user_id", req.DeviceUserID, "action", req.Action, "method", req.Method)
	response.JSON(w, r, http.StatusOK, map[string]any{"id": id})
}

// GET /api/v1/biometric/access-requested  (no auth — ADMS internal)
func (h *BiometricHandler) AccessRequested(w http.ResponseWriter, r *http.Request) {
	accessMu.Lock()
	var c *accessCmd
	if len(accessQueue) > 0 {
		c = accessQueue[0]
		accessQueue = accessQueue[1:]
		accessInflight[c.ID] = c
		if e := logFind(c.ID); e != nil {
			now := time.Now()
			e.SentAt = &now
		}
	}
	accessMu.Unlock()

	w.Header().Set("Content-Type", "application/json")
	if c == nil {
		w.Write([]byte(`{"requested":false}`))
		return
	}
	json.NewEncoder(w).Encode(map[string]any{
		"requested":      true,
		"id":             c.ID,
		"device_user_id": c.DeviceUserID,
		"name":           c.Name,
		"action":         c.Action,
		"method":         c.Method,
	})
}

// POST /api/v1/biometric/access-result  (no auth — ADMS internal)
func (h *BiometricHandler) AccessResult(w http.ResponseWriter, r *http.Request) {
	var req struct {
		ID     int    `json:"id"`
		Return int    `json:"return"`
		Raw    string `json:"raw"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "bad request", http.StatusBadRequest)
		return
	}
	if len(req.Raw) > 1500 {
		req.Raw = req.Raw[:1500]
	}
	accessMu.Lock()
	c := accessInflight[req.ID]
	delete(accessInflight, req.ID)
	if c != nil {
		delete(accessPending, c.DeviceUserID)
	}
	if e := logFind(req.ID); e != nil {
		now := time.Now()
		e.ResultAt = &now
		ret := req.Return
		e.Return = &ret
		e.Raw = req.Raw
	}
	accessMu.Unlock()

	h.logger.Info("device access result", "id", req.ID, "return", req.Return)
	if c != nil && c.onDone != nil {
		c.onDone(req.Return == 0)
	}
	w.WriteHeader(http.StatusNoContent)
}

// GET /api/v1/biometric/device-access/log  (super admin)
func (h *BiometricHandler) AccessLog(w http.ResponseWriter, r *http.Request) {
	accessMu.Lock()
	out := make([]*AccessLogEntry, len(accessLog))
	copy(out, accessLog)
	accessMu.Unlock()
	sort.Slice(out, func(i, j int) bool { return out[i].ID > out[j].ID })
	response.JSON(w, r, http.StatusOK, map[string]any{"data": out})
}

func (h *BiometricHandler) SetSettingRepo(repo repositories.GymSettingRepository) {
	h.settingRepo = repo
}

func (h *BiometricHandler) accessMethod() string {
	if h.settingRepo != nil {
		if m, _ := h.settingRepo.Get(settingAccessMethod); validAccessMethods[m] && m != "info" {
			return m
		}
	}
	return defaultAccessMethod
}

// RunDeviceAccessSync keeps the device in step with membership status:
// expired/cancelled/paused members are blocked, active members allowed.
// Only runs when enforce_device_access=true. A change is recorded as applied
// only after the device acknowledges it (Return=0), so failures are retried.
func (h *BiometricHandler) RunDeviceAccessSync() {
	time.Sleep(30 * time.Second)
	ticker := time.NewTicker(5 * time.Minute)
	defer ticker.Stop()
	for {
		h.reconcileDeviceAccess()
		<-ticker.C
	}
}

func (h *BiometricHandler) reconcileDeviceAccess() {
	if h.settingRepo == nil {
		return
	}
	if on, _ := h.settingRepo.Get(settingEnforceAccess); on != "true" {
		return
	}
	method := h.accessMethod()

	members, err := h.memberRepo.FindAllWithDeviceUserID()
	if err != nil {
		h.logger.Error("device-access sync: load members failed", "err", err)
		return
	}

	stored, _ := h.settingRepo.Get(settingBlockedIDs)
	applied := map[string]bool{}
	for _, id := range strings.Split(stored, ",") {
		if id = strings.TrimSpace(id); id != "" {
			applied[id] = true
		}
	}
	var appliedMu sync.Mutex
	persist := func() {
		ids := make([]string, 0, len(applied))
		for id := range applied {
			ids = append(ids, id)
		}
		sort.Strings(ids)
		_ = h.settingRepo.Set(settingBlockedIDs, strings.Join(ids, ","))
	}

	queued := 0
	for _, m := range members {
		if m.DeviceUserID == nil || !isNumericDeviceID(*m.DeviceUserID) {
			continue
		}
		devID := *m.DeviceUserID
		shouldBlock := m.MembershipStatus != models.MemberStatusActive
		if shouldBlock == applied[devID] {
			continue
		}

		accessMu.Lock()
		since, busy := accessPending[devID]
		if busy && time.Since(since) > 10*time.Minute {
			busy = false // stale — device never answered, retry
		}
		accessMu.Unlock()
		if busy {
			continue
		}

		action := "allow"
		if shouldBlock {
			action = "block"
		}
		name := ""
		if full, err := h.memberRepo.FindByDeviceUserID(devID); err == nil && full != nil {
			name = strings.TrimSpace(full.User.FirstName + " " + full.User.LastName)
		}
		blockNow := shouldBlock
		enqueueAccess(devID, name, action, method, "auto", func(ok bool) {
			if !ok {
				return
			}
			appliedMu.Lock()
			defer appliedMu.Unlock()
			if blockNow {
				applied[devID] = true
			} else {
				delete(applied, devID)
			}
			persist()
		})
		queued++
	}
	if queued > 0 {
		h.logger.Info("device-access sync: queued changes", "count", queued, "method", method)
	}
}

// Helper used by the settings handler to validate a method name.
func IsValidAccessMethod(m string) bool { return validAccessMethods[m] && m != "info" }
