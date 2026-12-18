// Package zk implements the ZKTeco binary protocol (ZKLib) over TCP port 4370.
package zk

import "encoding/binary"

// Command codes
const (
	CmdConnect      uint16 = 1000
	CmdDisconnect   uint16 = 1001
	CmdEnableDevice uint16 = 1002
	CmdDisableDevice uint16 = 1003
	CmdAckOK        uint16 = 2000
	CmdAckOKAlt     uint16 = 0xFFFF // older eSSL/ZKTeco firmware uses 0xFFFF instead of 2000
	CmdAckError     uint16 = 2001
	CmdAckData      uint16 = 2002
	CmdData         uint16 = 1500
	CmdFreeData     uint16 = 1502
	CmdGetFreeSize  uint16 = 50
	CmdAuth         uint16 = 2005 // device sends this as auth challenge; client replies with same cmd + password
	CmdStartVerify  uint16 = 11   // set user context before enroll
	CmdStartEnroll  uint16 = 61   // triggers device-side enrollment UI (device shows "scan finger")
	CmdEnrollFP     uint16 = 110  // uploads fingerprint template from PC to device (not for device-side enrollment)
	CmdEnrollFPAck  uint16 = 4989 // eSSL X 2008 responds with this when enrollment starts
	CmdGetAllUser   uint16 = 5
	CmdUserWrrq     uint16 = 100 // write user
	CmdUnlock       uint16 = 31  // close door relay for N seconds
)

// checksum computes ZKTeco's one's-complement 16-bit checksum.
func checksum(data []byte) uint16 {
	var sum uint32
	for i := 0; i+1 < len(data); i += 2 {
		sum += uint32(binary.LittleEndian.Uint16(data[i:]))
	}
	if len(data)%2 == 1 {
		sum += uint32(data[len(data)-1])
	}
	sum = (sum >> 16) + (sum & 0xffff)
	sum += sum >> 16
	return uint16(^sum)
}

// ZKLib TCP magic header prefix — required by ZKTeco/eSSL firmware over TCP port 4370.
var tcpMagic = []byte{0x50, 0x50, 0x82, 0x7D}

// BuildPacket creates a ZKLib TCP packet (magic + length + payload).
func BuildPacket(cmd, sessionID, replyID uint16, data []byte) []byte {
	payload := make([]byte, 8+len(data))
	binary.LittleEndian.PutUint16(payload[0:2], cmd)
	binary.LittleEndian.PutUint16(payload[2:4], 0) // placeholder for checksum
	binary.LittleEndian.PutUint16(payload[4:6], sessionID)
	binary.LittleEndian.PutUint16(payload[6:8], replyID)
	copy(payload[8:], data)
	binary.LittleEndian.PutUint16(payload[2:4], checksum(payload))

	// Wrap in TCP header: magic(4) + length(4LE) + payload
	buf := make([]byte, 8+len(payload))
	copy(buf[0:4], tcpMagic)
	binary.LittleEndian.PutUint32(buf[4:8], uint32(len(payload)))
	copy(buf[8:], payload)
	return buf
}

// ParseResponse parses a ZKLib TCP response, stripping the 8-byte TCP header if present.
func ParseResponse(buf []byte) (cmd, sessionID uint16, data []byte, ok bool) {
	// Strip TCP wrapper if present (magic = 0x50 0x50 0x82 0x7D)
	if len(buf) >= 8 && buf[0] == 0x50 && buf[1] == 0x50 && buf[2] == 0x82 && buf[3] == 0x7D {
		buf = buf[8:]
	}
	if len(buf) < 8 {
		return 0, 0, nil, false
	}
	cmd = binary.LittleEndian.Uint16(buf[0:2])
	sessionID = binary.LittleEndian.Uint16(buf[4:6])
	data = buf[8:]
	return cmd, sessionID, data, true
}
