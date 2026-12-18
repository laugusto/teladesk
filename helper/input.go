package main

// Remote-control input protocol served on 127.0.0.1:47821.
//
//   GET  /health -> {"ok":true,"app":"teladesk-helper","platform":"windows"|"darwin"}
//   POST /input  JSON {"type":"move"|"down"|"up"|"click"|"dblclick"|"wheel"|"key"|"text",
//                      "x":0..1,"y":0..1,"button":"left"|"right"|"middle",
//                      "deltaY":number,"key":"Enter"|"Backspace"|...,
//                      "text":"...","session":"<room code>"}
//
// Security model (honest limits):
//   - Loopback only: the listener binds 127.0.0.1, never 0.0.0.0.
//   - No token. The consent gate is the host page UI: it must only send
//     /input after the host explicitly approves control. Any local process
//     could call this endpoint; that is inherent to a token-less local
//     helper and is why the app should be closed when not in use.
//   - Browsers are constrained by CORS: only https://laugusto.github.io and
//     http://127.0.0.1:* / http://localhost:* origins are allowed, the Host
//     header must be loopback (DNS-rebinding guard), and /input requires
//     Content-Type: application/json (forces a CORS preflight).
//   - "session" must be present (room code) but is not an authentication
//     token; it only guards against accidental/empty calls.
//   - Rate limit: 300 events/second (mouse-move streams are ~60/s).

import (
	"encoding/json"
	"errors"
	"math"
	"net"
	"net/http"
	"net/url"
	"runtime"
	"strings"
	"sync"
	"time"
	"unicode/utf8"
)

var (
	// ErrUnsupported is returned by platforms without input injection (Linux).
	ErrUnsupported = errors.New("input injection not supported on this platform")
	// ErrAccessibility is returned on macOS when the Accessibility
	// permission has not been granted yet.
	ErrAccessibility = errors.New("accessibility permission not granted")
	// ErrUnknownKey is returned for key names we cannot map.
	ErrUnknownKey = errors.New("unknown key")
)

type inputEvent struct {
	Type    string   `json:"type"`
	X       *float64 `json:"x"`
	Y       *float64 `json:"y"`
	Button  string   `json:"button"`
	DeltaY  float64  `json:"deltaY"`
	Key     string   `json:"key"`
	Text    string   `json:"text"`
	Session string   `json:"session"`
}

// Platform primitives, implemented in input_windows.go / input_darwin.go /
// input_other.go. Coordinates are normalized 0..1 over the primary display.
var (
	platMove   func(x, y float64, pressedButton string) error
	platButton func(x, y float64, button string, down bool, clickState int) error
	platWheel  func(x, y, deltaY float64) error
	platKey    func(parts []string) error // canonical key parts, modifiers first
	platText   func(text string) error
)

// --- CORS / host guards -----------------------------------------------------

func allowedOrigin(origin string) bool {
	if origin == "https://laugusto.github.io" {
		return true
	}
	u, err := url.Parse(origin)
	if err != nil || u.Scheme != "http" {
		return false
	}
	host := u.Hostname()
	return host == "127.0.0.1" || host == "localhost"
}

func loopbackHost(hostport string) bool {
	host, _, err := net.SplitHostPort(hostport)
	if err != nil {
		host = hostport
	}
	return host == "127.0.0.1" || host == "localhost" || host == "::1"
}

// corsGuard applies CORS + host checks. Returns false when the request was
// already answered (preflight or rejection).
func corsGuard(w http.ResponseWriter, r *http.Request) bool {
	if !loopbackHost(r.Host) {
		writeJSON(w, http.StatusForbidden, map[string]any{"ok": false, "error": "forbidden_host"})
		return false
	}
	origin := r.Header.Get("Origin")
	if origin != "" {
		if !allowedOrigin(origin) {
			writeJSON(w, http.StatusForbidden, map[string]any{"ok": false, "error": "forbidden_origin"})
			return false
		}
		h := w.Header()
		h.Set("Access-Control-Allow-Origin", origin)
		h.Set("Vary", "Origin")
		h.Set("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
		h.Set("Access-Control-Allow-Headers", "Content-Type")
		h.Set("Access-Control-Max-Age", "600")
		// Chrome Private Network Access: an https page calling 127.0.0.1
		// sends a preflight with Access-Control-Request-Private-Network;
		// without this response header the browser blocks the request.
		h.Set("Access-Control-Allow-Private-Network", "true")
	}
	if r.Method == http.MethodOptions {
		w.WriteHeader(http.StatusNoContent)
		return false
	}
	return true
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

// --- Rate limit -------------------------------------------------------------

type rateLimiter struct {
	mu     sync.Mutex
	tokens float64
	last   time.Time
}

const (
	ratePerSecond = 300.0
	rateBurst     = 300.0
)

func (rl *rateLimiter) allow() bool {
	rl.mu.Lock()
	defer rl.mu.Unlock()
	now := time.Now()
	rl.tokens = math.Min(rateBurst, rl.tokens+now.Sub(rl.last).Seconds()*ratePerSecond)
	rl.last = now
	if rl.tokens < 1 {
		return false
	}
	rl.tokens--
	return true
}

var limiter = &rateLimiter{tokens: rateBurst, last: time.Now()}

// --- Handlers ---------------------------------------------------------------

func helperMux() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("/health", handleHealth)
	mux.HandleFunc("/input", handleInput)
	return mux
}

func handleHealth(w http.ResponseWriter, r *http.Request) {
	if !corsGuard(w, r) {
		return
	}
	if r.Method != http.MethodGet {
		writeJSON(w, http.StatusMethodNotAllowed, map[string]any{"ok": false, "error": "method_not_allowed"})
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"ok":       true,
		"app":      "teladesk-helper",
		"platform": runtime.GOOS, // "windows" | "darwin" | "linux"
	})
}

func handleInput(w http.ResponseWriter, r *http.Request) {
	if !corsGuard(w, r) {
		return
	}
	if r.Method != http.MethodPost {
		writeJSON(w, http.StatusMethodNotAllowed, map[string]any{"ok": false, "error": "method_not_allowed"})
		return
	}
	if ct := r.Header.Get("Content-Type"); !strings.HasPrefix(strings.ToLower(ct), "application/json") {
		writeJSON(w, http.StatusUnsupportedMediaType, map[string]any{"ok": false, "error": "expected_application_json"})
		return
	}
	if !limiter.allow() {
		writeJSON(w, http.StatusTooManyRequests, map[string]any{"ok": false, "error": "rate_limited"})
		return
	}
	var ev inputEvent
	dec := json.NewDecoder(http.MaxBytesReader(w, r.Body, 16<<10))
	if err := dec.Decode(&ev); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]any{"ok": false, "error": "invalid_json"})
		return
	}
	if err := validateEvent(&ev); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]any{"ok": false, "error": err.Error()})
		return
	}
	if err := dispatchEvent(&ev); err != nil {
		switch {
		case errors.Is(err, ErrUnsupported):
			writeJSON(w, http.StatusNotImplemented, map[string]any{"ok": false, "error": "unsupported_platform", "platform": runtime.GOOS})
		case errors.Is(err, ErrAccessibility):
			writeJSON(w, http.StatusForbidden, map[string]any{"ok": false, "error": "accessibility_required"})
		case errors.Is(err, ErrUnknownKey):
			writeJSON(w, http.StatusBadRequest, map[string]any{"ok": false, "error": "unknown_key"})
		default:
			writeJSON(w, http.StatusInternalServerError, map[string]any{"ok": false, "error": "input_failed"})
		}
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true})
}

func validateEvent(ev *inputEvent) error {
	session := strings.TrimSpace(ev.Session)
	if session == "" || len(session) > 64 {
		return errors.New("session_required")
	}
	switch ev.Type {
	case "move", "down", "up", "click", "dblclick", "wheel":
		if ev.X == nil || ev.Y == nil || *ev.X < 0 || *ev.X > 1 || *ev.Y < 0 || *ev.Y > 1 ||
			math.IsNaN(*ev.X) || math.IsNaN(*ev.Y) {
			return errors.New("invalid_coordinates")
		}
		if ev.Button == "" {
			ev.Button = "left"
		}
		if ev.Button != "left" && ev.Button != "right" && ev.Button != "middle" {
			return errors.New("invalid_button")
		}
		if math.IsNaN(ev.DeltaY) || math.IsInf(ev.DeltaY, 0) {
			return errors.New("invalid_delta")
		}
		ev.DeltaY = math.Max(-10000, math.Min(10000, ev.DeltaY))
	case "key":
		if strings.TrimSpace(ev.Key) == "" || len(ev.Key) > 64 {
			return errors.New("key_required")
		}
	case "text":
		if ev.Text == "" || utf8.RuneCountInString(ev.Text) > 1000 {
			return errors.New("invalid_text")
		}
	default:
		return errors.New("invalid_type")
	}
	return nil
}

// --- Dispatch ---------------------------------------------------------------

var (
	dispatchMu    sync.Mutex
	pressedButton string // button currently held via down/up (for drags)
)

func dispatchEvent(ev *inputEvent) error {
	dispatchMu.Lock()
	defer dispatchMu.Unlock()

	switch ev.Type {
	case "move":
		return platMove(*ev.X, *ev.Y, pressedButton)
	case "down":
		if err := platButton(*ev.X, *ev.Y, ev.Button, true, 1); err != nil {
			return err
		}
		pressedButton = ev.Button
		return nil
	case "up":
		err := platButton(*ev.X, *ev.Y, ev.Button, false, 1)
		if pressedButton == ev.Button {
			pressedButton = ""
		}
		return err
	case "click":
		return clickAt(*ev.X, *ev.Y, ev.Button, 1)
	case "dblclick":
		if err := clickAt(*ev.X, *ev.Y, ev.Button, 1); err != nil {
			return err
		}
		time.Sleep(60 * time.Millisecond)
		return clickAt(*ev.X, *ev.Y, ev.Button, 2)
	case "wheel":
		if ev.DeltaY == 0 {
			return nil
		}
		return platWheel(*ev.X, *ev.Y, ev.DeltaY)
	case "key":
		parts, err := parseKey(ev.Key)
		if err != nil {
			return err
		}
		return platKey(parts)
	case "text":
		return platText(ev.Text)
	}
	return errors.New("invalid_type")
}

func clickAt(x, y float64, button string, clickState int) error {
	if err := platButton(x, y, button, true, clickState); err != nil {
		return err
	}
	time.Sleep(30 * time.Millisecond)
	return platButton(x, y, button, false, clickState)
}

// parseKey canonicalizes a key name or combo ("ctrl+c", "Enter", "A") into
// parts with modifiers first: Control, Alt, Shift, Meta, then the final key.
func parseKey(key string) ([]string, error) {
	key = strings.TrimSpace(key)
	if key == " " {
		return []string{"Space"}, nil
	}
	raw := strings.Split(key, "+")
	var mods []string
	var final string
	for i, p := range raw {
		p = strings.TrimSpace(p)
		if p == "" {
			// A literal "+" key arrives as "++" or trailing "+".
			if i == len(raw)-1 && final == "" {
				final = "+"
				continue
			}
			return nil, ErrUnknownKey
		}
		switch strings.ToLower(p) {
		case "ctrl", "control":
			mods = appendUnique(mods, "Control")
		case "alt", "option":
			mods = appendUnique(mods, "Alt")
		case "shift":
			mods = appendUnique(mods, "Shift")
		case "meta", "cmd", "command", "win", "super":
			mods = appendUnique(mods, "Meta")
		default:
			if final != "" {
				return nil, ErrUnknownKey
			}
			final = canonicalKeyName(p)
		}
	}
	if final == "" {
		// Modifier-only tap, e.g. key:"Shift".
		if len(mods) == 1 {
			return mods, nil
		}
		return nil, ErrUnknownKey
	}
	return append(mods, final), nil
}

func appendUnique(s []string, v string) []string {
	for _, e := range s {
		if e == v {
			return s
		}
	}
	return append(s, v)
}

func canonicalKeyName(p string) string {
	switch strings.ToLower(p) {
	case "enter", "return":
		return "Enter"
	case "backspace":
		return "Backspace"
	case "tab":
		return "Tab"
	case "escape", "esc":
		return "Escape"
	case "delete", "del":
		return "Delete"
	case "insert", "ins":
		return "Insert"
	case "home":
		return "Home"
	case "end":
		return "End"
	case "pageup", "pgup":
		return "PageUp"
	case "pagedown", "pgdn":
		return "PageDown"
	case "arrowup", "up":
		return "ArrowUp"
	case "arrowdown", "down":
		return "ArrowDown"
	case "arrowleft", "left":
		return "ArrowLeft"
	case "arrowright", "right":
		return "ArrowRight"
	case "space", "spacebar":
		return "Space"
	case "capslock":
		return "CapsLock"
	}
	if len(p) >= 2 && (p[0] == 'f' || p[0] == 'F') {
		// F1..F12 (validated by the platform maps).
		return "F" + p[1:]
	}
	return p // single character or platform-specific name
}
