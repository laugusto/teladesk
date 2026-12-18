//go:build windows

package main

// Windows input injection via user32 SendInput / SetCursorPos, pure Go
// (syscall, no cgo), so it cross-compiles from Linux:
//   GOOS=windows GOARCH=amd64 go build -ldflags "-s -w -H windowsgui" -o TelaDesk-Windows.exe .
//
// Coordinates: normalized 0..1 over the PRIMARY display. Absolute mouse
// events without MOUSEEVENTF_VIRTUALDESK map onto the primary monitor.

import (
	"encoding/binary"
	"syscall"
	"unicode/utf16"
	"unsafe"
)

var (
	user32                        = syscall.NewLazyDLL("user32.dll")
	procSendInput                 = user32.NewProc("SendInput")
	procSetCursorPos              = user32.NewProc("SetCursorPos")
	procGetSystemMetrics          = user32.NewProc("GetSystemMetrics")
	procSetProcessDPIAware        = user32.NewProc("SetProcessDPIAware")
	procSetProcessDpiAwarenessCtx = user32.NewProc("SetProcessDpiAwarenessContext")
)

const (
	mouseEventMove       = 0x0001
	mouseEventLeftDown   = 0x0002
	mouseEventLeftUp     = 0x0004
	mouseEventRightDown  = 0x0008
	mouseEventRightUp    = 0x0010
	mouseEventMiddleDown = 0x0020
	mouseEventMiddleUp   = 0x0040
	mouseEventWheel      = 0x0800
	mouseEventAbsolute   = 0x8000

	keyEventExtended = 0x0001
	keyEventUp       = 0x0002
	keyEventUnicode  = 0x0004

	inputMouse    = 0
	inputKeyboard = 1

	smCxScreen = 0
	smCyScreen = 1
)

func init() {
	// Per-monitor DPI awareness v2 (-4) so GetSystemMetrics/SetCursorPos
	// use physical pixels; fall back to system DPI aware on old Windows.
	if procSetProcessDpiAwarenessCtx.Find() == nil {
		procSetProcessDpiAwarenessCtx.Call(^uintptr(3)) // -4 as uintptr
	} else {
		procSetProcessDPIAware.Call()
	}
	platMove = winMove
	platButton = winButton
	platWheel = winWheel
	platKey = winKey
	platText = winText
}

func screenSize() (int, int) {
	w, _, _ := procGetSystemMetrics.Call(smCxScreen)
	h, _, _ := procGetSystemMetrics.Call(smCyScreen)
	if w == 0 {
		w = 1920
	}
	if h == 0 {
		h = 1080
	}
	return int(w), int(h)
}

// absCoord converts normalized 0..1 to the 0..65535 absolute space SendInput
// expects for the primary display.
func absCoord(v float64) int32 {
	if v < 0 {
		v = 0
	}
	if v > 1 {
		v = 1
	}
	return int32(v * 65535)
}

// inputEventSize is sizeof(INPUT) on 64-bit Windows (and 32-bit with the
// same layout used here: type + padding + 32-byte union = 40). Building the
// struct as raw bytes avoids Go alignment surprises.
const inputEventSize = 40

func mouseInput(x, y float64, flags uint32, data int32) []byte {
	b := make([]byte, inputEventSize)
	binary.LittleEndian.PutUint32(b[0:], inputMouse)
	binary.LittleEndian.PutUint32(b[8:], uint32(absCoord(x)))  // dx
	binary.LittleEndian.PutUint32(b[12:], uint32(absCoord(y))) // dy
	binary.LittleEndian.PutUint32(b[16:], uint32(data))        // mouseData
	binary.LittleEndian.PutUint32(b[20:], flags|mouseEventAbsolute)
	// time (24) and dwExtraInfo (32) stay zero.
	return b
}

func keyInput(vk, scan uint16, flags uint32) []byte {
	b := make([]byte, inputEventSize)
	binary.LittleEndian.PutUint32(b[0:], inputKeyboard)
	binary.LittleEndian.PutUint16(b[8:], vk)    // wVk
	binary.LittleEndian.PutUint16(b[10:], scan) // wScan
	binary.LittleEndian.PutUint32(b[12:], flags)
	return b
}

func sendInputs(inputs ...[]byte) error {
	if len(inputs) == 0 {
		return nil
	}
	buf := make([]byte, 0, len(inputs)*inputEventSize)
	for _, in := range inputs {
		buf = append(buf, in...)
	}
	n, _, errno := procSendInput.Call(
		uintptr(len(inputs)),
		uintptr(unsafe.Pointer(&buf[0])),
		uintptr(inputEventSize),
	)
	if int(n) != len(inputs) {
		if errno != nil && errno != syscall.Errno(0) {
			return errno
		}
		return syscall.Errno(5) // ERROR_ACCESS_DENIED (e.g. UIPI/elevated window)
	}
	return nil
}

func winMove(x, y float64, _ string) error {
	w, h := screenSize()
	px := int(x * float64(w-1))
	py := int(y * float64(h-1))
	r, _, errno := procSetCursorPos.Call(uintptr(px), uintptr(py))
	if r == 0 {
		// Fall back to an absolute SendInput move.
		if err := sendInputs(mouseInput(x, y, mouseEventMove, 0)); err != nil {
			return err
		}
		_ = errno
	}
	return nil
}

func buttonFlags(button string, down bool) uint32 {
	switch button {
	case "right":
		if down {
			return mouseEventRightDown
		}
		return mouseEventRightUp
	case "middle":
		if down {
			return mouseEventMiddleDown
		}
		return mouseEventMiddleUp
	default:
		if down {
			return mouseEventLeftDown
		}
		return mouseEventLeftUp
	}
}

func winButton(x, y float64, button string, down bool, _ int) error {
	return sendInputs(mouseInput(x, y, mouseEventMove|buttonFlags(button, down), 0))
}

func winWheel(x, y, deltaY float64) error {
	// Browser deltaY > 0 means scroll down; Windows wheel delta > 0 means
	// scroll up, in units of 120 per notch. ~100px of browser delta ≈ 1 notch.
	delta := int32(-deltaY * 1.2)
	if delta == 0 {
		if deltaY > 0 {
			delta = -1
		} else {
			delta = 1
		}
	}
	return sendInputs(mouseInput(x, y, mouseEventMove|mouseEventWheel, delta))
}

var vkMap = map[string]uint16{
	"Enter": 0x0D, "Backspace": 0x08, "Tab": 0x09, "Escape": 0x1B,
	"Delete": 0x2E, "Insert": 0x2D, "Home": 0x24, "End": 0x23,
	"PageUp": 0x21, "PageDown": 0x22,
	"ArrowLeft": 0x25, "ArrowUp": 0x26, "ArrowRight": 0x27, "ArrowDown": 0x28,
	"Space": 0x20, "CapsLock": 0x14,
	"Shift": 0x10, "Control": 0x11, "Alt": 0x12, "Meta": 0x5B,
	"F1": 0x70, "F2": 0x71, "F3": 0x72, "F4": 0x73, "F5": 0x74, "F6": 0x75,
	"F7": 0x76, "F8": 0x77, "F9": 0x78, "F10": 0x79, "F11": 0x7A, "F12": 0x7B,
	"-": 0xBD, "=": 0xBB, "[": 0xDB, "]": 0xDD, "\\": 0xDC,
	";": 0xBA, "'": 0xDE, ",": 0xBC, ".": 0xBE, "/": 0xBF, "`": 0xC0,
}

var extendedKeys = map[string]bool{
	"Delete": true, "Insert": true, "Home": true, "End": true,
	"PageUp": true, "PageDown": true,
	"ArrowLeft": true, "ArrowUp": true, "ArrowRight": true, "ArrowDown": true,
	"Meta": true,
}

func vkFor(part string) (uint16, bool) {
	if vk, ok := vkMap[part]; ok {
		return vk, true
	}
	if len(part) == 1 {
		c := part[0]
		switch {
		case c >= 'a' && c <= 'z':
			return uint16(c - 'a' + 'A'), true
		case c >= 'A' && c <= 'Z':
			return uint16(c), true
		case c >= '0' && c <= '9':
			return uint16(c), true
		}
	}
	return 0, false
}

func winKey(parts []string) error {
	// Uppercase letter without explicit Shift: add Shift so "A" types "A".
	if len(parts) == 1 && len(parts[0]) == 1 && parts[0][0] >= 'A' && parts[0][0] <= 'Z' {
		parts = []string{"Shift", parts[0]}
	}
	var downs, ups [][]byte
	for _, part := range parts {
		vk, ok := vkFor(part)
		if !ok {
			// Unmapped single character (e.g. "ç"): type it as Unicode,
			// but only when it is not part of a shortcut combo.
			if len(parts) == 1 {
				return winText(part)
			}
			return ErrUnknownKey
		}
		var flags uint32
		if extendedKeys[part] {
			flags |= keyEventExtended
		}
		downs = append(downs, keyInput(vk, 0, flags))
		ups = append([][]byte{keyInput(vk, 0, flags|keyEventUp)}, ups...)
	}
	return sendInputs(append(downs, ups...)...)
}

func winText(text string) error {
	var inputs [][]byte
	for _, unit := range utf16.Encode([]rune(text)) {
		if unit == '\n' {
			inputs = append(inputs,
				keyInput(0x0D, 0, 0),
				keyInput(0x0D, 0, keyEventUp))
			continue
		}
		inputs = append(inputs,
			keyInput(0, unit, keyEventUnicode),
			keyInput(0, unit, keyEventUnicode|keyEventUp))
	}
	// Send in chunks so a long text does not build one huge call.
	for i := 0; i < len(inputs); i += 200 {
		end := i + 200
		if end > len(inputs) {
			end = len(inputs)
		}
		if err := sendInputs(inputs[i:end]...); err != nil {
			return err
		}
	}
	return nil
}
