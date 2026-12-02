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
	CmdAckError     uint16 = 2001
	CmdAckData      uint16 = 2002
	CmdData         uint16 = 1500
	CmdFreeData     uint16 = 1502
	CmdGetFreeSize  uint16 = 50
	CmdEnrollFP     uint16 = 110
	CmdGetAllUser   uint16 = 5
	CmdUserWrrq     uint16 = 100 // write user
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

// BuildPacket creates a ZKLib protocol packet.
func BuildPacket(cmd, sessionID, replyID uint16, data []byte) []byte {
	buf := make([]byte, 8+len(data))
	binary.LittleEndian.PutUint16(buf[0:2], cmd)
	binary.LittleEndian.PutUint16(buf[2:4], 0) // placeholder for checksum
	binary.LittleEndian.PutUint16(buf[4:6], sessionID)
	binary.LittleEndian.PutUint16(buf[6:8], replyID)
	copy(buf[8:], data)
	binary.LittleEndian.PutUint16(buf[2:4], checksum(buf))
	return buf
}

// ParseResponse parses the first packet from a response buffer.
func ParseResponse(buf []byte) (cmd, sessionID uint16, data []byte, ok bool) {
	if len(buf) < 8 {
		return 0, 0, nil, false
	}
	cmd = binary.LittleEndian.Uint16(buf[0:2])
	sessionID = binary.LittleEndian.Uint16(buf[4:6])
	data = buf[8:]
	return cmd, sessionID, data, true
}
