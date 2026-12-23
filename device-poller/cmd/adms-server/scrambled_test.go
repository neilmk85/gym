package main

import (
	"reflect"
	"testing"
)

func TestUnscrambleAttLog(t *testing.T) {
	const rest = "\t2026-12-23 14:58:36\t0\t1\t0\t0\n"
	cases := []struct {
		name, in, want string
		ids            []string
	}{
		{"scrambled id", "\x10\xc4" + rest, "50192" + rest, []string{"50192"}},
		{"newline byte in id", "10031" + rest + "\x0a\xc4" + rest, "10031" + rest + "50186" + rest, []string{"50186"}},
		{"tab byte in id", "\x09\xc4" + rest, "50185" + rest, []string{"50185"}},
		{"space byte in id", "\x20\xc4" + rest, "50208" + rest, []string{"50208"}},
		{"text ids untouched", "50192" + rest + "12" + rest + "5" + rest, "50192" + rest + "12" + rest + "5" + rest, nil},
		{"other binary untouched", "\x01\x02garbage", "\x01\x02garbage", nil},
	}
	for _, c := range cases {
		got, ids := unscrambleAttLog([]byte(c.in))
		if string(got) != c.want || !reflect.DeepEqual(ids, c.ids) {
			t.Errorf("%s: got %q %v, want %q %v", c.name, got, ids, c.want, c.ids)
		}
	}
}

func TestBlockUsesTheFormTheDeviceScanned(t *testing.T) {
	old, oldFile := state, cfg.StateFile
	defer func() { state, cfg.StateFile = old, oldFile }()
	state, cfg.StateFile = State{}, t.TempDir()+"/state.json"

	cmd := &accessCommand{ID: 1, DeviceUserID: "50192", Name: "Temp", Action: "block", Method: "auth"}
	const textCmd = "C:ACC1:DATA DELETE USERAUTHORIZE Pin=50192\r\n"
	const rawCmd = "C:ACC1:DATA DELETE USERAUTHORIZE Pin=\x10\xc4\r\n"
	if got := buildAccessCmd(cmd); got != rawCmd {
		t.Fatalf("enrol-button ID not scanned yet: %q", got)
	}

	rememberIDForm("50192\t2026-12-23 14:58:36\t0\n", []string{"50192"})
	if got := buildAccessCmd(cmd); got != rawCmd {
		t.Fatalf("after a scrambled scan: %q", got)
	}

	rememberIDForm("50192\t2026-12-23 15:10:00\t0\n", nil)
	if got := buildAccessCmd(cmd); got != textCmd {
		t.Fatalf("after a proper scan: %q", got)
	}
}
