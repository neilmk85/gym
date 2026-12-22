package handlers

import (
	"encoding/json"
	"fmt"
	"log/slog"
	"net/http"
	"strconv"
	"sync"
	"sync/atomic"
	"time"

	"gym-backend/internal/models"
	"gym-backend/internal/repositories"
	"gym-backend/internal/response"
)

type lastScanEntry struct {
	DeviceUserID     string     `json:"device_user_id"`
	Name             string     `json:"name"`
	ScannedAt        time.Time  `json:"scanned_at"`
	SubjectType      string     `json:"subject_type,omitempty"` // "member" | "trainer" | "staff"
	SubjectID        uint       `json:"subject_id,omitempty"`
	Role             string     `json:"role,omitempty"`         // trainer role / staff role
	MembershipStatus string     `json:"membership_status,omitempty"`
	PlanName         string     `json:"plan_name,omitempty"`
	MembershipEnd    *time.Time `json:"membership_end,omitempty"`
	Action           string     `json:"action,omitempty"` // "check_in" | "check_out"
}

// memberScanMu serialises concurrent persistScan calls for the same member,
// preventing race conditions when the device sends bursts of rapid scans.
var memberScanMu sync.Map // key: member ID (uint), value: *sync.Mutex

func getMemberScanMu(memberID uint) *sync.Mutex {
	v, _ := memberScanMu.LoadOrStore(memberID, &sync.Mutex{})
	return v.(*sync.Mutex)
}

var (
	lastScanMu  sync.RWMutex
	lastScanVal *lastScanEntry

	// Device heartbeat — updated every time the device polls getrequest
	deviceHeartbeatMu  sync.RWMutex
	deviceLastSeenAt   time.Time

	scanRequestedMu sync.Mutex
	scanRequested   bool

	// Enrollment state — start at 50026 (current device max); InitEnrollCounter
	// will raise this to max(DB) on startup so IDs are never reused after a restart.
	enrollIDCounter  uint32 = 50026
	enrollMu         sync.Mutex
	pendingEnrollVal *enrollReq
	lastEnrollResult *enrollRes

	// Delete state — two-phase: first wipe fingerprint templates, then user record
	deleteMu              sync.Mutex
	pendingDeleteDeviceID string
	deletePhase           int // 0=not started, 1=fp done, 2=complete

	// Sync state — queue a name update for a device_user_id
	syncMu          sync.Mutex
	pendingSyncVal  *syncReq

	// Door-open state — set by admin, consumed once by local agent
	openDoorMu      sync.Mutex
	pendingOpenDoor bool
)

type syncReq struct {
	DeviceUserID string
	Name         string
}

type enrollReq struct {
	DeviceUserID       string
	SubjectName        string // first + last name, used for C:DATA UPD USERINFO
	SubjectType        string // "member" | "staff" | "trainer"
	SubjectID          uint
	RequestedAt        time.Time
	UserInfoSentAt     time.Time // when we sent C:DATA UPD USERINFO to create the slot
	EnrollSentAt       time.Time // when we sent C:ENROLL_FP
	LocalAgentClaimed  bool      // local agent on gym PC has taken over via ZKLib
}

type enrollRes struct {
	DeviceUserID string
	Success      bool
	CompletedAt  time.Time
}

type BiometricHandler struct {
	memberRepo      repositories.MemberRepository
	attendanceRepo  repositories.AttendanceRepository
	trainerRepo     repositories.TrainerRepository
	staffRepo       repositories.StaffRepository
	settingRepo     repositories.GymSettingRepository
	logger          *slog.Logger
	onExpiredScan   func(member *models.Member) // set after construction to avoid circular dep
}

func NewBiometricHandler(
	memberRepo repositories.MemberRepository,
	attendanceRepo repositories.AttendanceRepository,
	trainerRepo repositories.TrainerRepository,
	staffRepo repositories.StaffRepository,
	logger *slog.Logger,
) *BiometricHandler {
	return &BiometricHandler{
		memberRepo:     memberRepo,
		attendanceRepo: attendanceRepo,
		trainerRepo:    trainerRepo,
		staffRepo:      staffRepo,
		logger:         logger,
	}
}

// SetExpiredScanCallback registers a function called whenever an expired member scans.
func (h *BiometricHandler) SetExpiredScanCallback(fn func(member *models.Member)) {
	h.onExpiredScan = fn
}

// InitEnrollCounter sets enrollIDCounter to one above the highest device_user_id
// currently in the database, so IDs are never reused after a backend restart.
func (h *BiometricHandler) InitEnrollCounter() {
	maxID, err := h.memberRepo.GetMaxNumericDeviceUserID()
	if err != nil {
		h.logger.Warn("InitEnrollCounter: DB query failed", "err", err)
		return
	}
	h.logger.Info("InitEnrollCounter", "max_device_user_id_in_db", maxID, "current_counter", atomic.LoadUint32(&enrollIDCounter))
	if maxID > atomic.LoadUint32(&enrollIDCounter) {
		atomic.StoreUint32(&enrollIDCounter, maxID)
	}
	h.logger.Info("enroll counter ready", "next_id", atomic.LoadUint32(&enrollIDCounter)+1)
}

func parseUint32DeviceID(s string) (uint32, error) {
	v, err := strconv.ParseUint(s, 10, 32)
	return uint32(v), err
}

// POST /api/v1/biometric/device-heartbeat  (no auth — ADMS internal)
// Called by ADMS every time the device polls, so we can track online/offline status.
func (h *BiometricHandler) DeviceHeartbeat(w http.ResponseWriter, r *http.Request) {
	deviceHeartbeatMu.Lock()
	deviceLastSeenAt = time.Now()
	deviceHeartbeatMu.Unlock()
	w.WriteHeader(http.StatusNoContent)
}

// GET /api/v1/biometric/device-status  (auth required)
// Returns whether the device is online (polled within last 3 minutes).
func (h *BiometricHandler) DeviceStatus(w http.ResponseWriter, r *http.Request) {
	deviceHeartbeatMu.RLock()
	lastSeen := deviceLastSeenAt
	deviceHeartbeatMu.RUnlock()

	online := !lastSeen.IsZero() && time.Since(lastSeen) < 3*time.Minute
	response.JSON(w, r, http.StatusOK, map[string]any{
		"online":        online,
		"last_seen_at":  lastSeen,
	})
}

// POST /api/v1/biometric/notify-scan  (no auth — internal ADMS call on same VPS)
// Receives a biometric scan event and persists it as an attendance check-in or check-out.
// Logic: if the member has an open check-in → check out; otherwise → check in.
func (h *BiometricHandler) NotifyScan(w http.ResponseWriter, r *http.Request) {
	var req struct {
		DeviceUserID string `json:"device_user_id"`
		Name         string `json:"name"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil || !isNumericDeviceID(req.DeviceUserID) {
		http.Error(w, "bad request", http.StatusBadRequest)
		return
	}

	// Quick synchronous lookup (member → trainer → staff) so the display screen
	// gets the person's name and details immediately.
	entry := &lastScanEntry{
		DeviceUserID: req.DeviceUserID,
		Name:         req.Name,
		ScannedAt:    time.Now(),
	}
	if member, err := h.memberRepo.FindByDeviceUserID(req.DeviceUserID); err == nil && member != nil {
		if member.User.FirstName != "" || member.User.LastName != "" {
			entry.Name = member.User.FirstName + " " + member.User.LastName
		}
		entry.SubjectType = "member"
		entry.SubjectID = member.ID
		entry.MembershipStatus = string(member.MembershipStatus)
		if member.CurrentSubscription != nil {
			entry.PlanName = member.CurrentSubscription.Plan.Name
			endDate := member.CurrentSubscription.EndDate
			entry.MembershipEnd = &endDate
		}
	} else if trainer, err := h.trainerRepo.FindByDeviceUserID(req.DeviceUserID); err == nil && trainer != nil {
		entry.Name = trainer.User.FirstName + " " + trainer.User.LastName
		entry.SubjectType = "trainer"
		entry.SubjectID = trainer.ID
		entry.Role = "Trainer"
		entry.MembershipStatus = "active"
	} else if staff, err := h.staffRepo.FindByDeviceUserID(req.DeviceUserID); err == nil && staff != nil {
		entry.Name = staff.FirstName + " " + staff.LastName
		entry.SubjectType = "staff"
		entry.SubjectID = staff.ID
		entry.Role = staff.Role
		entry.MembershipStatus = "active"
	}

	lastScanMu.Lock()
	lastScanVal = entry
	lastScanMu.Unlock()

	// Persist the attendance record asynchronously so the ADMS device gets
	// an immediate response without waiting on DB writes.
	go h.persistScan(req.DeviceUserID)

	w.WriteHeader(http.StatusNoContent)
}

func isNumericDeviceID(s string) bool {
	if s == "" {
		return false
	}
	for _, c := range s {
		if c < '0' || c > '9' {
			return false
		}
	}
	return true
}

func (h *BiometricHandler) persistScan(deviceUserID string) {
	member, err := h.memberRepo.FindByDeviceUserID(deviceUserID)
	if err != nil || member == nil {
		h.logger.Warn("biometric scan: member not found", "device_user_id", deviceUserID)
		return
	}

	// Enrich the in-memory last-scan entry with membership details now that we have them.
	enrichLastScan := func(action string) {
		lastScanMu.Lock()
		if lastScanVal != nil && lastScanVal.DeviceUserID == deviceUserID {
			lastScanVal.SubjectID = member.ID
			lastScanVal.SubjectType = "member"
			lastScanVal.MembershipStatus = string(member.MembershipStatus)
			lastScanVal.Action = action
			if member.User.FirstName != "" || member.User.LastName != "" {
				lastScanVal.Name = member.User.FirstName + " " + member.User.LastName
			}
			if member.CurrentSubscription != nil {
				lastScanVal.PlanName = member.CurrentSubscription.Plan.Name
				endDate := member.CurrentSubscription.EndDate
				lastScanVal.MembershipEnd = &endDate
			}
		}
		lastScanMu.Unlock()
	}

	// Serialise concurrent scans for the same member so rapid bursts from the
	// device don't create duplicate open check-ins via a race on FindOpenCheckIn.
	mu := getMemberScanMu(member.ID)
	mu.Lock()
	defer mu.Unlock()

	// Skip if membership is expired or cancelled; log the attempt for Super Admin.
	if member.MembershipStatus == models.MemberStatusExpired ||
		member.MembershipStatus == models.MemberStatusCancelled {
		h.logger.Info("biometric scan: member not active, skipping attendance", "member_id", member.ID)
		enrichLastScan("check_in")
		if h.onExpiredScan != nil && member.DeviceUserID != nil {
			h.onExpiredScan(member)
		}
		return
	}

	open, err := h.attendanceRepo.FindOpenCheckIn(member.ID)
	if err != nil {
		h.logger.Error("biometric scan: FindOpenCheckIn error", "member_id", member.ID, "err", err)
		return
	}

	now := time.Now()

	if open != nil {
		// Second scan on same day = check-out.
		open.CheckOutAt = &now
		durMins := int(now.Sub(open.CheckInAt).Minutes())
		open.DurationMins = &durMins
		if err := h.attendanceRepo.Update(open); err != nil {
			h.logger.Error("biometric scan: check-out failed", "attendance_id", open.ID, "err", err)
		} else {
			h.logger.Info("biometric scan: checked out", "member_id", member.ID, "duration_mins", durMins)
			enrichLastScan("check_out")
		}
		return
	}

	// No open check-in → create one.
	attendance := &models.Attendance{
		MemberID:   member.ID,
		FacilityID: member.FacilityID,
		CheckInAt:  now,
		Method:     models.CheckInMethodCard,
	}
	if err := h.attendanceRepo.Create(attendance); err != nil {
		h.logger.Error("biometric scan: check-in failed", "member_id", member.ID, "err", err)
	} else {
		h.logger.Info("biometric scan: checked in", "member_id", member.ID)
		enrichLastScan("check_in")
	}
}

// GET /api/v1/biometric/last-scan  (auth required)
func (h *BiometricHandler) GetLastScan(w http.ResponseWriter, r *http.Request) {
	lastScanMu.RLock()
	scan := lastScanVal
	lastScanMu.RUnlock()
	response.JSON(w, r, http.StatusOK, scan)
}

// POST /api/v1/biometric/request-scan  (auth required)
func (h *BiometricHandler) RequestScan(w http.ResponseWriter, r *http.Request) {
	scanRequestedMu.Lock()
	scanRequested = true
	scanRequestedMu.Unlock()
	w.WriteHeader(http.StatusNoContent)
}

// GET /api/v1/biometric/scan-requested  (no auth — internal ADMS call)
func (h *BiometricHandler) ScanRequested(w http.ResponseWriter, r *http.Request) {
	scanRequestedMu.Lock()
	val := scanRequested
	scanRequested = false
	scanRequestedMu.Unlock()
	w.Header().Set("Content-Type", "application/json")
	if val {
		w.Write([]byte(`{"requested":true}`))
	} else {
		w.Write([]byte(`{"requested":false}`))
	}
}

// POST /api/v1/biometric/enroll  (auth required)
// Frontend calls this when admin wants to enroll a new member/staff fingerprint.
// Returns the device_user_id that will be used for enrollment.
func (h *BiometricHandler) RequestEnroll(w http.ResponseWriter, r *http.Request) {
	var req struct {
		SubjectType string `json:"subject_type"` // "member" | "staff" | "trainer"
		SubjectID   uint   `json:"subject_id"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil || req.SubjectID == 0 || req.SubjectType == "" {
		http.Error(w, "bad request", http.StatusBadRequest)
		return
	}

	// Look up the subject's name so ADMS can create the user slot on the device.
	subjectName := ""
	if req.SubjectType == "member" {
		if m, err := h.memberRepo.FindByID(req.SubjectID); err == nil && m != nil {
			subjectName = fmt.Sprintf("%s %s", m.User.FirstName, m.User.LastName)
		}
	}

	deviceUserID := fmt.Sprintf("%d", atomic.AddUint32(&enrollIDCounter, 1))

	enrollMu.Lock()
	pendingEnrollVal = &enrollReq{
		DeviceUserID: deviceUserID,
		SubjectName:  subjectName,
		SubjectType:  req.SubjectType,
		SubjectID:    req.SubjectID,
		RequestedAt:  time.Now(),
	}
	lastEnrollResult = nil
	enrollMu.Unlock()

	response.JSON(w, r, http.StatusOK, map[string]string{
		"device_user_id": deviceUserID,
		"status":         "pending",
	})
}

// GET /api/v1/biometric/enroll-requested  (no auth — ADMS internal)
// Two-phase: first create_user (C:DATA UPD USERINFO), then 3s later enroll_fp (C:ENROLL_FP).
// Creating the user slot first ensures C:ENROLL_FP works for brand-new members.
func (h *BiometricHandler) EnrollRequested(w http.ResponseWriter, r *http.Request) {
	enrollMu.Lock()
	req := pendingEnrollVal
	var phase string
	if req != nil && !req.LocalAgentClaimed {
		if req.UserInfoSentAt.IsZero() {
			req.UserInfoSentAt = time.Now()
			phase = "create_user"
		} else if req.EnrollSentAt.IsZero() && time.Since(req.UserInfoSentAt) >= 3*time.Second {
			req.EnrollSentAt = time.Now()
			phase = "enroll_fp"
		} else if !req.EnrollSentAt.IsZero() && time.Since(req.EnrollSentAt) >= 60*time.Second {
			req.EnrollSentAt = time.Now()
			phase = "enroll_fp"
		}
	}
	var snap *enrollReq
	if req != nil {
		cp := *req
		snap = &cp
	}
	enrollMu.Unlock()

	w.Header().Set("Content-Type", "application/json")
	if snap == nil || phase == "" {
		w.Write([]byte(`{"requested":false}`))
		return
	}
	json.NewEncoder(w).Encode(map[string]any{
		"requested":      true,
		"phase":          phase,
		"device_user_id": snap.DeviceUserID,
		"subject_name":   snap.SubjectName,
		"finger":         0,
	})
}

// POST /api/v1/biometric/enroll-complete  (no auth — ADMS internal)
// ADMS calls this when the device reports enrollment done or failed.
func (h *BiometricHandler) EnrollComplete(w http.ResponseWriter, r *http.Request) {
	var req struct {
		DeviceUserID string `json:"device_user_id"`
		Success      bool   `json:"success"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, "bad request", http.StatusBadRequest)
		return
	}

	enrollMu.Lock()
	pending := pendingEnrollVal
	matched := pending != nil && pending.DeviceUserID == req.DeviceUserID
	if matched {
		pendingEnrollVal = nil
		lastEnrollResult = &enrollRes{
			DeviceUserID: req.DeviceUserID,
			Success:      req.Success,
			CompletedAt:  time.Now(),
		}
	}
	enrollMu.Unlock()

	// Ignore stale ENROLL_FP results from the device for previous enrollments.
	if !matched {
		h.logger.Warn("enroll-complete: ignoring stale result", "device_user_id", req.DeviceUserID)
		w.WriteHeader(http.StatusNoContent)
		return
	}

	if req.Success && pending != nil {
		go h.persistEnroll(pending.SubjectType, pending.SubjectID, req.DeviceUserID)
	}
	w.WriteHeader(http.StatusNoContent)
}

// GET /api/v1/biometric/enroll-status  (auth required)
// Frontend polls this to know when enrollment is complete.
func (h *BiometricHandler) EnrollStatus(w http.ResponseWriter, r *http.Request) {
	enrollMu.Lock()
	pending := pendingEnrollVal
	result := lastEnrollResult
	enrollMu.Unlock()

	if result != nil && time.Since(result.CompletedAt) < 10*time.Minute {
		response.JSON(w, r, http.StatusOK, map[string]any{
			"status":         "done",
			"success":        result.Success,
			"device_user_id": result.DeviceUserID,
		})
		return
	}
	if pending != nil {
		status := "pending"
		if !pending.EnrollSentAt.IsZero() {
			status = "enroll_sent"
		} else if !pending.UserInfoSentAt.IsZero() {
			status = "user_created"
		}
		response.JSON(w, r, http.StatusOK, map[string]any{
			"status":         status,
			"device_user_id": pending.DeviceUserID,
		})
		return
	}
	response.JSON(w, r, http.StatusOK, map[string]any{"status": "none"})
}

// POST /api/v1/biometric/delete-device-user  (auth required)
// Frontend calls this when unlinking. Queues a two-phase device delete:
// phase 1 = C:DATA DEL FINGERTMP (wipe fingerprint templates)
// phase 2 = C:DATA DEL USERINFO  (wipe user record)
func (h *BiometricHandler) QueueDeleteDeviceUser(w http.ResponseWriter, r *http.Request) {
	var req struct {
		DeviceUserID string `json:"device_user_id"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil || req.DeviceUserID == "" {
		http.Error(w, "bad request", http.StatusBadRequest)
		return
	}
	deleteMu.Lock()
	pendingDeleteDeviceID = req.DeviceUserID
	deletePhase = 0
	deleteMu.Unlock()
	h.logger.Info("device delete queued (two-phase)", "device_user_id", req.DeviceUserID)
	w.WriteHeader(http.StatusNoContent)
}

// queueDelete is the internal helper used by auto-unlink.
func (h *BiometricHandler) queueDelete(deviceUserID string) {
	deleteMu.Lock()
	pendingDeleteDeviceID = deviceUserID
	deletePhase = 0
	deleteMu.Unlock()
	h.logger.Info("device delete queued (auto-unlink)", "device_user_id", deviceUserID)
}

// GET /api/v1/biometric/delete-requested  (no auth — ADMS internal)
// Returns one phase at a time:
//   phase=1 → delete fingerprint templates (C:DATA DEL FINGERTMP)
//   phase=2 → delete user record (C:DATA DEL USERINFO)
func (h *BiometricHandler) DeleteRequested(w http.ResponseWriter, r *http.Request) {
	deleteMu.Lock()
	id := pendingDeleteDeviceID
	phase := deletePhase
	if id != "" {
		if phase == 0 {
			deletePhase = 1 // ADMS will send FINGERTMP delete; next poll gets USERINFO delete
		} else if phase == 1 {
			deletePhase = 2
		} else {
			// Both phases done — clear queue
			pendingDeleteDeviceID = ""
			deletePhase = 0
			id = ""
		}
	}
	deleteMu.Unlock()

	w.Header().Set("Content-Type", "application/json")
	if id == "" {
		w.Write([]byte(`{"requested":false}`))
		return
	}
	json.NewEncoder(w).Encode(map[string]any{
		"requested":      true,
		"device_user_id": id,
		"phase":          phase + 1, // 1=fingertmp, 2=userinfo
	})
}

// POST /api/v1/biometric/sync-device-user  (no auth — internal or admin)
// Queues a C:DATA UPD USERINFO command so the device shows the correct name.
func (h *BiometricHandler) QueueSyncDeviceUser(w http.ResponseWriter, r *http.Request) {
	var req struct {
		DeviceUserID string `json:"device_user_id"`
		Name         string `json:"name"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil || req.DeviceUserID == "" || req.Name == "" {
		http.Error(w, "bad request", http.StatusBadRequest)
		return
	}
	syncMu.Lock()
	pendingSyncVal = &syncReq{DeviceUserID: req.DeviceUserID, Name: req.Name}
	syncMu.Unlock()
	h.logger.Info("device sync queued", "device_user_id", req.DeviceUserID, "name", req.Name)
	w.WriteHeader(http.StatusNoContent)
}

// GET /api/v1/biometric/sync-device-user-requested  (no auth — ADMS internal)
func (h *BiometricHandler) SyncDeviceUserRequested(w http.ResponseWriter, r *http.Request) {
	syncMu.Lock()
	val := pendingSyncVal
	pendingSyncVal = nil
	syncMu.Unlock()

	w.Header().Set("Content-Type", "application/json")
	if val == nil {
		w.Write([]byte(`{"requested":false}`))
		return
	}
	json.NewEncoder(w).Encode(map[string]any{
		"requested":      true,
		"device_user_id": val.DeviceUserID,
		"name":           val.Name,
	})
}

// GET /api/v1/biometric/local-enroll-pending  (auth required)
// Local agent on the gym PC polls this to claim enrollment jobs via ZKLib.
// Once claimed, the ADMS path is bypassed entirely.
func (h *BiometricHandler) LocalEnrollPending(w http.ResponseWriter, r *http.Request) {
	enrollMu.Lock()
	req := pendingEnrollVal
	if req != nil && !req.LocalAgentClaimed {
		req.LocalAgentClaimed = true
	} else {
		req = nil
	}
	var snap *enrollReq
	if req != nil {
		cp := *req
		snap = &cp
	}
	enrollMu.Unlock()

	w.Header().Set("Content-Type", "application/json")
	if snap == nil {
		w.Write([]byte(`{"pending":false}`))
		return
	}
	json.NewEncoder(w).Encode(map[string]any{
		"pending":        true,
		"device_user_id": snap.DeviceUserID,
		"subject_name":   snap.SubjectName,
		"subject_type":   snap.SubjectType,
		"subject_id":     snap.SubjectID,
	})
}

// POST /api/v1/biometric/cancel-enroll  (auth required)
// Frontend calls this when the admin closes the modal mid-enrollment,
// so the local agent can bail out of its scan window early.
func (h *BiometricHandler) CancelEnroll(w http.ResponseWriter, r *http.Request) {
	enrollMu.Lock()
	pendingEnrollVal = nil
	lastEnrollResult = nil
	enrollMu.Unlock()
	w.WriteHeader(http.StatusNoContent)
}

// POST /api/v1/biometric/confirm-enroll  (auth required)
// Admin clicks "Member finished scanning" once the device shows success.
// Immediately marks the enrollment done without waiting for the agent's 30s timeout.
// The agent sees IsEnrollActive=false on its next 3s poll and closes the scan window.
func (h *BiometricHandler) ConfirmEnrollDone(w http.ResponseWriter, r *http.Request) {
	enrollMu.Lock()
	pending := pendingEnrollVal
	if pending != nil {
		pendingEnrollVal = nil // agent will see active=false → closes scan window
		lastEnrollResult = &enrollRes{
			DeviceUserID: pending.DeviceUserID,
			Success:      true,
			CompletedAt:  time.Now(),
		}
	}
	enrollMu.Unlock()

	if pending != nil {
		go h.persistEnroll(pending.SubjectType, pending.SubjectID, pending.DeviceUserID)
	}
	w.WriteHeader(http.StatusNoContent)
}

// GET /api/v1/biometric/enroll-active  (auth required)
// Local agent polls this during its scan window to detect early cancellation.
// Returns the device_user_id that is still active, or active=false if cancelled.
func (h *BiometricHandler) EnrollActive(w http.ResponseWriter, r *http.Request) {
	enrollMu.Lock()
	req := pendingEnrollVal
	enrollMu.Unlock()

	w.Header().Set("Content-Type", "application/json")
	if req == nil {
		w.Write([]byte(`{"active":false}`))
		return
	}
	json.NewEncoder(w).Encode(map[string]any{
		"active":         true,
		"device_user_id": req.DeviceUserID,
	})
}

// RequestOpenDoor is called by admin UI to queue a door-open.
// POST /api/v1/biometric/open-door  (authenticated)
func (h *BiometricHandler) RequestOpenDoor(w http.ResponseWriter, r *http.Request) {
	openDoorMu.Lock()
	pendingOpenDoor = true
	openDoorMu.Unlock()

	w.Header().Set("Content-Type", "application/json")
	w.Write([]byte(`{"status":"queued"}`))
}

// OpenDoorPending is polled by the local agent every second.
// GET /api/v1/biometric/open-door-pending  (authenticated)
// Returns {"pending":true} once and clears the flag so it fires only once per click.
func (h *BiometricHandler) OpenDoorPending(w http.ResponseWriter, r *http.Request) {
	openDoorMu.Lock()
	pending := pendingOpenDoor
	if pending {
		pendingOpenDoor = false
	}
	openDoorMu.Unlock()

	w.Header().Set("Content-Type", "application/json")
	if pending {
		w.Write([]byte(`{"pending":true}`))
	} else {
		w.Write([]byte(`{"pending":false}`))
	}
}

func (h *BiometricHandler) persistEnroll(subjectType string, subjectID uint, deviceUserID string) {
	switch subjectType {
	case "member":
		if err := h.memberRepo.UpdateDeviceUserID(subjectID, &deviceUserID); err != nil {
			h.logger.Error("enroll: link member failed", "member_id", subjectID, "err", err)
		} else {
			h.logger.Info("enroll: member linked", "member_id", subjectID, "device_user_id", deviceUserID)
		}
	default:
		h.logger.Warn("enroll: unhandled subject type", "type", subjectType, "id", subjectID)
	}
}
