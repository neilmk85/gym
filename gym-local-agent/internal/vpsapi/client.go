// Package vpsapi communicates with the StayFit VPS backend.
package vpsapi

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"time"
)

type Client struct {
	baseURL  string
	email    string
	password string
	token    string
	http     *http.Client
}

type EnrollRequest struct {
	DeviceUserID string `json:"device_user_id"`
	SubjectName  string `json:"subject_name"`
	SubjectType  string `json:"subject_type"`
	SubjectID    uint   `json:"subject_id"`
}

func NewClient(baseURL, email, password string) *Client {
	return &Client{
		baseURL:  baseURL,
		email:    email,
		password: password,
		http:     &http.Client{Timeout: 10 * time.Second},
	}
}

// Login authenticates and stores the JWT token.
func (c *Client) Login() error {
	body, _ := json.Marshal(map[string]string{"email": c.email, "password": c.password})
	resp, err := c.http.Post(c.baseURL+"/api/v1/auth/login", "application/json", bytes.NewReader(body))
	if err != nil {
		return fmt.Errorf("login: %w", err)
	}
	defer resp.Body.Close()
	var result struct {
		Data struct {
			Tokens struct {
				AccessToken string `json:"access_token"`
			} `json:"tokens"`
		} `json:"data"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&result); err != nil || result.Data.Tokens.AccessToken == "" {
		return fmt.Errorf("login: could not get token (status %d)", resp.StatusCode)
	}
	c.token = result.Data.Tokens.AccessToken
	return nil
}

// PollEnroll checks if there is a pending enrollment request ready for local handling.
// Returns nil if nothing is pending.
func (c *Client) PollEnroll() (*EnrollRequest, error) {
	req, err := http.NewRequest("GET", c.baseURL+"/api/v1/biometric/local-enroll-pending", nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Authorization", "Bearer "+c.token)

	resp, err := c.http.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()

	if resp.StatusCode == 401 {
		return nil, fmt.Errorf("token expired")
	}

	var result struct {
		Pending      bool   `json:"pending"`
		DeviceUserID string `json:"device_user_id"`
		SubjectName  string `json:"subject_name"`
		SubjectType  string `json:"subject_type"`
		SubjectID    uint   `json:"subject_id"`
	}
	data, _ := io.ReadAll(resp.Body)
	if err := json.Unmarshal(data, &result); err != nil || !result.Pending {
		return nil, nil
	}
	return &EnrollRequest{
		DeviceUserID: result.DeviceUserID,
		SubjectName:  result.SubjectName,
		SubjectType:  result.SubjectType,
		SubjectID:    result.SubjectID,
	}, nil
}

// IsEnrollActive returns true if the given device_user_id is still the active
// pending enrollment on the backend. Returns false if it was cancelled.
func (c *Client) IsEnrollActive(deviceUserID string) bool {
	req, err := http.NewRequest("GET", c.baseURL+"/api/v1/biometric/enroll-active", nil)
	if err != nil {
		return true // assume still active on error
	}
	req.Header.Set("Authorization", "Bearer "+c.token)
	resp, err := c.http.Do(req)
	if err != nil {
		return true
	}
	defer resp.Body.Close()
	var result struct {
		Active       bool   `json:"active"`
		DeviceUserID string `json:"device_user_id"`
	}
	data, _ := io.ReadAll(resp.Body)
	if err := json.Unmarshal(data, &result); err != nil {
		return true
	}
	return result.Active && result.DeviceUserID == deviceUserID
}

// PollOpenDoor checks if there is a pending door-open request from the admin.
func (c *Client) PollOpenDoor() (bool, error) {
	req, err := http.NewRequest("GET", c.baseURL+"/api/v1/biometric/open-door-pending", nil)
	if err != nil {
		return false, err
	}
	req.Header.Set("Authorization", "Bearer "+c.token)
	resp, err := c.http.Do(req)
	if err != nil {
		return false, err
	}
	defer resp.Body.Close()
	if resp.StatusCode == 401 {
		return false, fmt.Errorf("token expired")
	}
	var result struct {
		Pending bool `json:"pending"`
	}
	data, _ := io.ReadAll(resp.Body)
	json.Unmarshal(data, &result) //nolint:errcheck
	return result.Pending, nil
}

// ReportComplete notifies the VPS that enrollment finished.
func (c *Client) ReportComplete(deviceUserID string, success bool) error {
	body, _ := json.Marshal(map[string]any{
		"device_user_id": deviceUserID,
		"success":        success,
	})
	req, err := http.NewRequest("POST", c.baseURL+"/api/v1/biometric/enroll-complete", bytes.NewReader(body))
	if err != nil {
		return err
	}
	req.Header.Set("Content-Type", "application/json")
	// enroll-complete is no-auth (same as ADMS server)
	resp, err := c.http.Do(req)
	if err != nil {
		return err
	}
	resp.Body.Close()
	return nil
}
