package main

import "testing"

func TestUnlockCommand(t *testing.T) {
	got := buildAccessCmd(&accessCommand{ID: 3, DeviceUserID: "-", Action: "unlock", Method: "unlock"})
	if want := "C:ACC3:AC_UNLOCK\r\n"; got != want {
		t.Fatalf("got %q, want %q", got, want)
	}
}
