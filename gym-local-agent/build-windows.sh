#!/bin/bash
cd "$(dirname "$0")"
GOOS=windows GOARCH=amd64 go build -o ~/Downloads/gym-local-agent.exe ./cmd/agent/
echo "Done → ~/Downloads/gym-local-agent.exe"
