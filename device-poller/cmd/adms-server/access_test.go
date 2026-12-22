package main

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestBuildAccessCmd(t *testing.T) {
	cases := []struct {
		name string
		cmd  accessCommand
		want string
	}{
		{"auth block", accessCommand{ID: 7, DeviceUserID: "50027", Action: "block", Method: "auth"},
			"C:ACC7:DATA DELETE USERAUTHORIZE Pin=50027\r\n"},
		{"auth allow", accessCommand{ID: 8, DeviceUserID: "50027", Action: "allow", Method: "auth"},
			"C:ACC8:DATA UPDATE USERAUTHORIZE Pin=50027\tAuthorizeTimezoneId=1\tAuthorizeDoorId=1\r\n"},
		{"verify_kv block", accessCommand{ID: 9, DeviceUserID: "12", Name: "Asha Rao", Action: "block", Method: "verify_kv"},
			"C:ACC9:DATA UPDATE USERINFO PIN=12\tName=Asha Rao\tPasswd=\tCard=\tGrp=1\tTZ=0000000000000000\tPri=0\tVerify=4\r\n"},
		{"verify_kv allow", accessCommand{ID: 10, DeviceUserID: "12", Name: "Asha Rao", Action: "allow", Method: "verify_kv"},
			"C:ACC10:DATA UPDATE USERINFO PIN=12\tName=Asha Rao\tPasswd=\tCard=\tGrp=1\tTZ=0000000000000000\tPri=0\tVerify=0\r\n"},
		{"verify_tab block", accessCommand{ID: 11, DeviceUserID: "12", Name: "Asha Rao", Action: "block", Method: "verify_tab"},
			"C:ACC11:DATA UPD USERINFO\r\nTab\tPIN\tName\tPassword\tCard\tRole\tVerify\t\r\n12\tAsha Rao\t\t\t0\t4\t\r\n"},
		{"info", accessCommand{ID: 12, Action: "info", Method: "info"}, "C:ACC12:INFO\r\n"},
		{"unknown method does nothing", accessCommand{ID: 13, DeviceUserID: "1", Action: "block", Method: "wipe"}, "OK"},
		{"empty name falls back", accessCommand{ID: 14, DeviceUserID: "5", Action: "allow", Method: "verify_kv"},
			"C:ACC14:DATA UPDATE USERINFO PIN=5\tName=Member\tPasswd=\tCard=\tGrp=1\tTZ=0000000000000000\tPri=0\tVerify=0\r\n"},
	}
	for _, c := range cases {
		c := c
		if got := buildAccessCmd(&c.cmd); got != c.want {
			t.Errorf("%s:\n got  %q\n want %q", c.name, got, c.want)
		}
	}
}

func TestHandleAccessReply(t *testing.T) {
	var got map[string]any
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/api/v1/biometric/access-result" {
			t.Errorf("unexpected path %s", r.URL.Path)
		}
		b, _ := io.ReadAll(r.Body)
		json.Unmarshal(b, &got)
		w.WriteHeader(204)
	}))
	defer srv.Close()
	cfg.APIURL = srv.URL

	handleAccessReply("SN1", "ID=ACC42&Return=-1002&CMD=DATA\n")
	if got["id"] != float64(42) || got["return"] != float64(-1002) {
		t.Fatalf("rejected reply parsed wrong: %v", got)
	}

	got = nil
	handleAccessReply("SN1", "ID=ACC43&Return=0&CMD=INFO\nFirmVer=Ver 6.60\nUserCount=84\n")
	if got["id"] != float64(43) || got["return"] != float64(0) || !strings.Contains(got["raw"].(string), "UserCount=84") {
		t.Fatalf("info reply parsed wrong: %v", got)
	}

	got = nil
	handleAccessReply("SN1", "ID=ACCxyz&Return=0")
	if got != nil {
		t.Fatalf("garbage id must be ignored, got %v", got)
	}
}
