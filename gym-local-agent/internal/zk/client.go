package zk

import (
	"encoding/binary"
	"fmt"
	"log"
	"net"
	"strconv"
	"time"
)

func parseUint32(s string) (uint32, error) {
	v, err := strconv.ParseUint(s, 10, 32)
	return uint32(v), err
}

// Client is a ZKLib TCP client for ZKTeco/eSSL biometric devices.
type Client struct {
	addr      string
	password  string
	conn      net.Conn
	sessionID uint16
	replyID   uint16
}

// User holds a device user record.
type User struct {
	UID      uint16
	PIN      string // badge/card number shown on device
	Name     string
	Privilege byte
}

func NewClient(addr, password string) *Client {
	return &Client{addr: addr, password: password}
}

func (c *Client) nextReply() uint16 {
	c.replyID++
	return c.replyID
}

// commonPasswords are tried in order when the device sends an auth challenge.
// ZKTeco/eSSL devices ship with one of these; we try all so the agent works without manual config.
var commonPasswords = []uint32{0, 123456, 12345, 1234, 888888, 999999, 111111, 666666}

// cachedAuthPass/Variant remember the first successful auth so subsequent Connect() calls
// skip the failed-candidate loop, saving 2-5 seconds per enrollment.
var cachedAuthPass    uint32
var cachedAuthVariant string // "plain" | "xor-challenge" | "xor-session" | "" (not yet cached)

// Connect establishes a TCP connection and authenticates.
func (c *Client) Connect() error {
	conn, err := net.DialTimeout("tcp", c.addr, 5*time.Second)
	if err != nil {
		return fmt.Errorf("dial %s: %w", c.addr, err)
	}
	c.conn = conn
	c.replyID = 0

	if err := c.send(CmdConnect, nil); err != nil {
		conn.Close()
		return fmt.Errorf("send connect: %w", err)
	}

	cmd, sid, challengeData, ok := c.recv(5 * time.Second)
	if !ok {
		conn.Close()
		return fmt.Errorf("connect: no response")
	}

	if cmd == CmdAckOK || cmd == CmdAckOKAlt {
		// No auth required.
		c.sessionID = sid
		log.Printf("[zk] connected to %s (no auth), session=%d", c.addr, c.sessionID)
		return nil
	}

	if cmd != CmdAuth {
		conn.Close()
		return fmt.Errorf("connect rejected (cmd=%d)", cmd)
	}

	// Device sent CMD_AUTH (2005) — try configured password first, then common defaults.
	c.sessionID = sid
	log.Printf("[zk] device requires auth, challenge=%v", challengeData)

	candidates := commonPasswords
	if c.password != "" {
		if p, err2 := parseUint32(c.password); err2 == nil {
			candidates = append([]uint32{p}, commonPasswords...)
		}
	}
	// If a previous Connect() found the working credentials, prepend them so we
	// succeed on the first attempt instead of retrying all candidates.
	if cachedAuthVariant != "" {
		candidates = append([]uint32{cachedAuthPass}, candidates...)
	}

	tryAuth := func(passInt uint32, variant string) (connected bool) {
		c.conn.Close()
		conn2, err2 := net.DialTimeout("tcp", c.addr, 5*time.Second)
		if err2 != nil {
			return false
		}
		c.conn = conn2
		c.replyID = 0
		c.sessionID = 0

		if err2 := c.send(CmdConnect, nil); err2 != nil {
			conn2.Close()
			return false
		}
		cmd2, sid2, cd2, ok2 := c.recv(5 * time.Second)
		if !ok2 {
			conn2.Close()
			return false
		}
		if cmd2 == CmdAckOK || cmd2 == CmdAckOKAlt {
			c.sessionID = sid2
			log.Printf("[zk] connected (no auth), session=%d", sid2)
			return true
		}
		if cmd2 != CmdAuth {
			conn2.Close()
			return false
		}
		c.sessionID = sid2

		payload := make([]byte, 4)
		binary.LittleEndian.PutUint32(payload, passInt)
		switch variant {
		case "xor-challenge":
			for i := 0; i < 4 && i < len(cd2); i++ {
				payload[i] ^= cd2[i]
			}
		case "xor-session":
			sidBytes := make([]byte, 4)
			binary.LittleEndian.PutUint32(sidBytes, uint32(sid2))
			for i := 0; i < 4; i++ {
				payload[i] ^= sidBytes[i]
			}
		}

		if err2 := c.send(CmdAuth, payload); err2 != nil {
			conn2.Close()
			return false
		}
		cmd3, sid3, _, ok3 := c.recv(5 * time.Second)
		log.Printf("[zk] auth pass=%d variant=%s -> cmd=%d ok=%v sid=%d", passInt, variant, cmd3, ok3, sid2)
		if ok3 && (cmd3 == CmdAckOK || cmd3 == CmdAckOKAlt) {
			c.sessionID = sid3
			cachedAuthPass = passInt
			cachedAuthVariant = variant
			log.Printf("[zk] connected to %s with pass=%d variant=%s session=%d (cached)", c.addr, passInt, variant, c.sessionID)
			return true
		}
		conn2.Close()
		return false
	}

	// Try cached credentials first (single attempt), then full candidate loop.
	if cachedAuthVariant != "" {
		if tryAuth(cachedAuthPass, cachedAuthVariant) {
			return nil
		}
		log.Printf("[zk] cached auth failed, falling back to full scan")
		cachedAuthVariant = ""
	}

	for _, passInt := range candidates {
		// Three variants to try per password:
		// 1. plain uint32
		// 2. XOR with challenge data bytes
		// 3. XOR with session_id (some eSSL firmware uses this)
		for _, variant := range []string{"plain", "xor-challenge", "xor-session"} {
			if tryAuth(passInt, variant) {
				return nil
			}
		}
	}

	return fmt.Errorf("auth failed: no password worked (tried %d candidates x 3 variants)", len(candidates))
}

// Disconnect sends a disconnect packet and closes the connection.
func (c *Client) Disconnect() {
	if c.conn == nil {
		return
	}
	c.send(CmdDisconnect, nil) //nolint:errcheck
	c.conn.Close()
	c.conn = nil
	log.Printf("[zk] disconnected")
}

// GetUsers retrieves all user records from the device.
func (c *Client) GetUsers() ([]User, error) {
	if err := c.send(CmdGetAllUser, nil); err != nil {
		return nil, err
	}

	// First response may be CmdData with size info, or CmdAckOK with inline data.
	cmd, _, data, ok := c.recv(5 * time.Second)
	if !ok {
		return nil, fmt.Errorf("get users: no response")
	}
	if cmd == CmdAckError {
		return nil, fmt.Errorf("get users: device error")
	}

	var allData []byte

	if cmd == CmdData {
		// Multi-packet: first packet contains total size in first 4 bytes, then data.
		if len(data) >= 4 {
			allData = append(allData, data[4:]...)
		}
		// Read remaining packets until CmdAckOK.
		for {
			cmd2, _, chunk, ok2 := c.recv(5 * time.Second)
			if !ok2 {
				break
			}
			if cmd2 == CmdAckOK {
				break
			}
			allData = append(allData, chunk...)
		}
		// Acknowledge receipt.
		c.send(CmdFreeData, nil) //nolint:errcheck
	} else if cmd == CmdAckOK {
		allData = data
	}

	return parseUsers(allData), nil
}

// SetUser creates or updates a user record on the device.
// uid is the internal device UID (uint16); pin is the alphanumeric badge ID (shown on device menu).
func (c *Client) SetUser(uid uint16, pin, name string) error {
	// 72-byte new-firmware record layout.
	rec := make([]byte, 72)
	binary.LittleEndian.PutUint16(rec[0:2], uid)
	rec[2] = 0 // privilege: normal user
	// rec[3:11] password (leave zero)
	copyStr(rec[11:35], name)
	// rec[35:45] card (leave zero)
	// rec[45] group, rec[46:48] timezone (leave zero)
	copyStr(rec[48:57], pin)

	log.Printf("[zk] SetUser uid=%d pin=%s name=%q", uid, pin, name)
	if err := c.send(CmdUserWrrq, rec); err != nil {
		return fmt.Errorf("set_user send: %w", err)
	}
	cmd, _, data2, ok := c.recv(5 * time.Second)
	log.Printf("[zk] SetUser response: cmd=%d ok=%v data=%v", cmd, ok, data2)
	if !ok || (cmd != CmdAckOK && cmd != CmdAckOKAlt && cmd != CmdAckData) {
		return fmt.Errorf("set_user: rejected (cmd=%d)", cmd)
	}
	return nil
}

// EnrollFP triggers fingerprint enrollment on the device for the given UID.
// The device shows its 3-scan enrollment UI and manages the scan sequence internally.
// cancelCh: if closed early, the scan window ends immediately (admin cancelled).
// The eSSL X 2008 does not send a TCP completion packet after enrollment,
// so a timeout is treated as success (enrollment completed on-screen).
func (c *Client) EnrollFP(uid uint16, fingerIndex byte, timeoutSec int, cancelCh <-chan struct{}) error {
	data := make([]byte, 6)
	binary.LittleEndian.PutUint16(data[0:2], uid)
	binary.LittleEndian.PutUint16(data[2:4], uint16(fingerIndex))
	binary.LittleEndian.PutUint16(data[4:6], 1)

	log.Printf("[zk] sending CMD_DISABLE_DEVICE")
	if err := c.send(CmdDisableDevice, nil); err != nil {
		return fmt.Errorf("send disable_device: %w", err)
	}
	dcmd, _, _, _ := c.recv(3 * time.Second)
	log.Printf("[zk] CMD_DISABLE_DEVICE response: cmd=%d", dcmd)

	log.Printf("[zk] sending CMD_STARTENROLL uid=%d finger=%d data=%v", uid, fingerIndex, data)
	if err := c.send(CmdStartEnroll, data); err != nil {
		return fmt.Errorf("send start_enroll: %w", err)
	}

	cmd, _, ackData, ok := c.recv(5 * time.Second)
	log.Printf("[zk] start_enroll ack: cmd=%d ok=%v data=%v", cmd, ok, ackData)
	if !ok {
		return fmt.Errorf("start_enroll: no ack (device did not respond within 5s)")
	}
	if cmd != CmdAckOK && cmd != CmdAckOKAlt && cmd != CmdEnrollFPAck {
		return fmt.Errorf("start_enroll: rejected (cmd=%d)", cmd)
	}
	log.Printf("[zk] enroll started (ack cmd=%d) — waiting up to %ds for member to scan…", cmd, timeoutSec)

	select {
	case <-time.After(time.Duration(timeoutSec) * time.Second):
		log.Printf("[zk] enroll window closed (timeout)")
	case <-cancelCh:
		log.Printf("[zk] enroll window closed (cancelled by admin)")
	}

	log.Printf("[zk] sending CMD_ENABLE_DEVICE")
	c.send(CmdEnableDevice, nil) //nolint:errcheck
	ecmd, _, _, _ := c.recv(3 * time.Second)
	log.Printf("[zk] CMD_ENABLE_DEVICE response: cmd=%d", ecmd)

	return nil
}

// UnlockDoor sends CMD_UNLOCK to close the door relay for the given number of seconds.
func (c *Client) UnlockDoor(seconds int) error {
	data := make([]byte, 4)
	binary.LittleEndian.PutUint32(data, uint32(seconds))
	log.Printf("[zk] sending CMD_UNLOCK duration=%ds", seconds)
	if err := c.send(CmdUnlock, data); err != nil {
		return fmt.Errorf("unlock_door send: %w", err)
	}
	cmd, _, _, ok := c.recv(5 * time.Second)
	log.Printf("[zk] CMD_UNLOCK response: cmd=%d ok=%v", cmd, ok)
	if !ok || (cmd != CmdAckOK && cmd != CmdAckOKAlt) {
		return fmt.Errorf("unlock_door: rejected (cmd=%d)", cmd)
	}
	return nil
}

func (c *Client) send(cmd uint16, data []byte) error {
	pkt := BuildPacket(cmd, c.sessionID, c.nextReply(), data)
	c.conn.SetWriteDeadline(time.Now().Add(5 * time.Second))
	_, err := c.conn.Write(pkt)
	return err
}

func (c *Client) recv(timeout time.Duration) (cmd, sessionID uint16, data []byte, ok bool) {
	c.conn.SetReadDeadline(time.Now().Add(timeout))
	buf := make([]byte, 65536)
	n, err := c.conn.Read(buf)
	if err != nil || n < 8 {
		return 0, 0, nil, false
	}
	cmd, sid, d, parsed := ParseResponse(buf[:n])
	if !parsed {
		return 0, 0, nil, false
	}
	return cmd, sid, d, true
}

// parseUsers decodes raw user data into User records.
// ZKTeco devices use two record formats; we try 72-byte (new) first then 28-byte (old).
func parseUsers(data []byte) []User {
	var users []User

	// New firmware: 72-byte records.
	if len(data)%72 == 0 && len(data) > 0 {
		for i := 0; i+72 <= len(data); i += 72 {
			rec := data[i : i+72]
			uid := binary.LittleEndian.Uint16(rec[0:2])
			privilege := rec[2]
			name := cstr(rec[11:35])
			pin := cstr(rec[35:46])
			if uid == 0 {
				continue
			}
			users = append(users, User{UID: uid, PIN: pin, Name: name, Privilege: privilege})
		}
		if len(users) > 0 {
			return users
		}
	}

	// Old firmware: 28-byte records.
	for i := 0; i+28 <= len(data); i += 28 {
		rec := data[i : i+28]
		uid := binary.LittleEndian.Uint16(rec[0:2])
		privilege := rec[2]
		name := cstr(rec[8:28])
		pin := fmt.Sprintf("%d", uid) // old format: pin == uid
		if uid == 0 {
			continue
		}
		users = append(users, User{UID: uid, PIN: pin, Name: name, Privilege: privilege})
	}
	return users
}

func copyStr(dst []byte, s string) {
	copy(dst, []byte(s))
}

func cstr(b []byte) string {
	for i, c := range b {
		if c == 0 {
			return string(b[:i])
		}
	}
	return string(b)
}
