// Gym Local Agent — connects to ZKTeco/eSSL biometric device on the local network
// and handles fingerprint enrollment triggered by the StayFit admin app.
//
// Run:
//   gym-local-agent.exe -device 192.168.1.100:4370 -vps https://stayfit.tvaksa.com -email admin@... -pass ...
//
// The agent polls the VPS every 1 second for pending enrollment requests.
// When one arrives it:
//   1. Connects to the device via ZKLib (TCP port 4370)
//   2. Creates the user record on the device
//   3. Triggers CMD_ENROLL_FP — the device shows "Please place finger" on screen
//   4. Waits up to 120s for the member to scan 3 times
//   5. Reports success/failure back to the VPS

package main

import (
	"flag"
	"log"
	"strconv"
	"strings"
	"time"

	"github.com/neilmk85/gym-local-agent/internal/vpsapi"
	"github.com/neilmk85/gym-local-agent/internal/zk"
)

func main() {
	deviceAddr := flag.String("device", "", "Device IP:port, e.g. 192.168.1.100:4370")
	devicePass := flag.String("device-pass", "", "Device password (leave blank if none)")
	vpsURL     := flag.String("vps", "https://stayfit.tvaksa.com", "VPS base URL")
	email      := flag.String("email", "", "Admin email for VPS login")
	password   := flag.String("pass", "", "Admin password for VPS login")
	pollSec    := flag.Int("poll", 1, "Poll interval in seconds")
	flag.Parse()

	if *deviceAddr == "" || *email == "" || *password == "" {
		log.Fatal("Usage: gym-local-agent -device <IP:4370> -email <admin@...> -pass <password>")
	}

	// Ensure port is present
	if !strings.Contains(*deviceAddr, ":") {
		*deviceAddr += ":4370"
	}

	log.Printf("StayFit Local Agent starting")
	log.Printf("  Device : %s", *deviceAddr)
	log.Printf("  VPS    : %s", *vpsURL)
	log.Printf("  Poll   : %ds", *pollSec)

	api := vpsapi.NewClient(*vpsURL, *email, *password)

	if err := api.Login(); err != nil {
		log.Fatalf("VPS login failed: %v", err)
	}
	log.Printf("VPS login OK")

	ticker := time.NewTicker(time.Duration(*pollSec) * time.Second)
	defer ticker.Stop()

	consecutiveErrors := 0
	for range ticker.C {
		func() {
			defer func() {
				if r := recover(); r != nil {
					log.Printf("poll panic recovered: %v", r)
				}
			}()
			if err := poll(api, *deviceAddr, *devicePass); err != nil {
				consecutiveErrors++
				log.Printf("poll error (%d): %v", consecutiveErrors, err)
				// Re-login with backoff (capped low so enrollment pickup stays responsive)
				backoff := time.Duration(consecutiveErrors) * 2 * time.Second
				if backoff > 5*time.Second {
					backoff = 5 * time.Second
				}
				time.Sleep(backoff)
				if err2 := api.Login(); err2 != nil {
					log.Printf("re-login failed: %v", err2)
				} else {
					log.Printf("re-login OK")
					consecutiveErrors = 0
				}
			} else {
				consecutiveErrors = 0
			}
		}()
	}
}

func poll(api *vpsapi.Client, deviceAddr, devicePass string) error {
	// Check for door-open request first (fast, no enrollment window needed).
	if pending, err := api.PollOpenDoor(); err != nil {
		return err
	} else if pending {
		log.Printf("Door-open request received — unlocking")
		openDoor(deviceAddr, devicePass)
		return nil
	}

	req, err := api.PollEnroll()
	if err != nil {
		return err
	}
	if req == nil {
		return nil // nothing pending
	}

	log.Printf("Enrollment request received: device_user_id=%s name=%q", req.DeviceUserID, req.SubjectName)
	success := enroll(api, deviceAddr, devicePass, req)
	if err := api.ReportComplete(req.DeviceUserID, success); err != nil {
		log.Printf("ReportComplete error: %v", err)
	}
	return nil
}

func openDoor(deviceAddr, devicePass string) {
	client := zk.NewClient(deviceAddr, devicePass)
	if err := client.Connect(); err != nil {
		log.Printf("[open-door] connect failed: %v", err)
		return
	}
	defer client.Disconnect()
	if err := client.UnlockDoor(5); err != nil {
		log.Printf("[open-door] UnlockDoor failed: %v", err)
		return
	}
	log.Printf("[open-door] door unlocked for 5s")
}

func enroll(api *vpsapi.Client, deviceAddr, devicePass string, req *vpsapi.EnrollRequest) bool {
	client := zk.NewClient(deviceAddr, devicePass)
	if err := client.Connect(); err != nil {
		log.Printf("[enroll] connect failed: %v", err)
		return false
	}
	defer client.Disconnect()

	// device_user_id is a numeric string like "50001"
	uidNum, err := strconv.ParseUint(req.DeviceUserID, 10, 16)
	if err != nil {
		log.Printf("[enroll] bad device_user_id %q: %v", req.DeviceUserID, err)
		return false
	}
	uid := uint16(uidNum)

	// Step 1: create/update the user record on the device
	name := req.SubjectName
	if len(name) > 23 {
		name = name[:23]
	}
	if err := client.SetUser(uid, req.DeviceUserID, name); err != nil {
		log.Printf("[enroll] SetUser failed: %v", err)
		return false
	}
	log.Printf("[enroll] user created on device uid=%d", uid)

	// Small delay so the device processes the user record before enrollment
	time.Sleep(300 * time.Millisecond)

	// Step 2: trigger fingerprint enrollment — device shows UI.
	// cancelCh is closed if the admin cancels the modal, ending the scan window early.
	cancelCh := make(chan struct{})
	go func() {
		ticker := time.NewTicker(3 * time.Second)
		defer ticker.Stop()
		for range ticker.C {
			if !api.IsEnrollActive(req.DeviceUserID) {
				log.Printf("[enroll] enroll cancelled by admin — ending scan window early")
				close(cancelCh)
				return
			}
		}
	}()

	log.Printf("[enroll] triggering enrollment — member should place finger on device")
	if err := client.EnrollFP(uid, 0, 30, cancelCh); err != nil {
		log.Printf("[enroll] EnrollFP failed: %v", err)
		return false
	}

	log.Printf("[enroll] enrollment completed for uid=%d", uid)
	return true
}
