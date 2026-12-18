//go:build darwin

package main

// macOS input injection via CGEvent (CoreGraphics) through cgo.
//
// Build MUST run on a Mac (CGO_ENABLED=1, Xcode command line tools):
//   CGO_ENABLED=1 go build -ldflags "-s -w" -o TelaDesk .
// It cannot be cross-compiled from Linux without the macOS SDK.
//
// Permission: macOS requires the Accessibility permission for CGEventPost
// to affect other apps (System Settings > Privacy & Security >
// Accessibility). Without it, events are silently dropped by the system;
// this helper checks AXIsProcessTrusted and answers
// 403 {"error":"accessibility_required"} instead of pretending success,
// prompting once via AXIsProcessTrustedWithOptions.
//
// Coordinates: normalized 0..1 over the PRIMARY display
// (CGMainDisplayID / CGDisplayPixelsWide/High).

/*
#cgo LDFLAGS: -framework ApplicationServices
#include <ApplicationServices/ApplicationServices.h>
#include <stdbool.h>
#include <stdint.h>
#include <stdlib.h>

// Returns 1 when this process is trusted for Accessibility. When prompt is
// non-zero and not trusted, macOS shows the system prompt guiding the user
// to System Settings.
static int td_trusted(int prompt) {
	if (prompt) {
		const void *keys[] = { kAXTrustedCheckOptionPrompt };
		const void *vals[] = { kCFBooleanTrue };
		CFDictionaryRef opts = CFDictionaryCreate(NULL, keys, vals, 1,
			&kCFTypeDictionaryKeyCallBacks, &kCFTypeDictionaryValueCallBacks);
		int ok = AXIsProcessTrustedWithOptions(opts) ? 1 : 0;
		CFRelease(opts);
		return ok;
	}
	return AXIsProcessTrusted() ? 1 : 0;
}

static void td_screen(double *w, double *h) {
	CGDirectDisplayID main = CGMainDisplayID();
	*w = (double)CGDisplayPixelsWide(main);
	*h = (double)CGDisplayPixelsHigh(main);
}

// kind: 0=move 1=down 2=up 3=wheel. button: 0=left 1=right 2=middle.
// pressed: button held during a move (-1 none) for drag events.
static void td_mouse(int kind, double x, double y, int button, int pressed,
                     int clickState, double deltaY) {
	CGPoint p = CGPointMake(x, y);
	CGEventType type;
	CGMouseButton btn = kCGMouseButtonLeft;
	if (button == 1) btn = kCGMouseButtonRight;
	if (button == 2) btn = kCGMouseButtonCenter;

	switch (kind) {
	case 1:
		type = (button == 1) ? kCGEventRightMouseDown
		     : (button == 2) ? kCGEventOtherMouseDown : kCGEventLeftMouseDown;
		break;
	case 2:
		type = (button == 1) ? kCGEventRightMouseUp
		     : (button == 2) ? kCGEventOtherMouseUp : kCGEventLeftMouseUp;
		break;
	case 3: {
		// Browser deltaY > 0 = scroll down; CG wheel delta > 0 = scroll up.
		CGEventRef ev = CGEventCreateScrollWheelEvent(NULL,
			kCGScrollEventUnitPixel, 1, (int32_t)(-deltaY));
		CGEventSetLocation(ev, p);
		CGEventPost(kCGHIDEventTap, ev);
		CFRelease(ev);
		return;
	}
	default: // move
		if (pressed == 0)      { type = kCGEventLeftMouseDragged;  btn = kCGMouseButtonLeft; }
		else if (pressed == 1) { type = kCGEventRightMouseDragged; btn = kCGMouseButtonRight; }
		else if (pressed == 2) { type = kCGEventOtherMouseDragged; btn = kCGMouseButtonCenter; }
		else                   { type = kCGEventMouseMoved; }
		break;
	}
	CGEventRef ev = CGEventCreateMouseEvent(NULL, type, p, btn);
	if (clickState > 1) {
		CGEventSetIntegerValueField(ev, kCGMouseEventClickState, clickState);
	}
	CGEventPost(kCGHIDEventTap, ev);
	CFRelease(ev);
}

// Key tap (down+up) with modifier flags (CGEventFlags bits).
static void td_key(uint16_t keycode, uint64_t flags) {
	CGEventRef down = CGEventCreateKeyboardEvent(NULL, keycode, true);
	CGEventSetFlags(down, (CGEventFlags)flags);
	CGEventPost(kCGHIDEventTap, down);
	CFRelease(down);
	CGEventRef up = CGEventCreateKeyboardEvent(NULL, keycode, false);
	CGEventSetFlags(up, (CGEventFlags)flags);
	CGEventPost(kCGHIDEventTap, up);
	CFRelease(up);
}

// Types a UTF-16 string via CGEventKeyboardSetUnicodeString (layout-proof).
static void td_text(const uint16_t *units, int len) {
	int i = 0;
	while (i < len) {
		int chunk = len - i;
		if (chunk > 20) chunk = 20;
		CGEventRef down = CGEventCreateKeyboardEvent(NULL, 0, true);
		CGEventKeyboardSetUnicodeString(down, chunk, units + i);
		CGEventPost(kCGHIDEventTap, down);
		CFRelease(down);
		CGEventRef up = CGEventCreateKeyboardEvent(NULL, 0, false);
		CGEventKeyboardSetUnicodeString(up, chunk, units + i);
		CGEventPost(kCGHIDEventTap, up);
		CFRelease(up);
		i += chunk;
	}
}
*/
import "C"

import (
	"sync"
	"unicode/utf16"
	"unsafe"
)

var (
	promptOnce sync.Once
	prompted   bool
)

func init() {
	platMove = macMove
	platButton = macButton
	platWheel = macWheel
	platKey = macKey
	platText = macText
}

func ensureTrusted() error {
	if C.td_trusted(0) == 1 {
		return nil
	}
	// Prompt once per process so the user gets the system dialog; after
	// that, answer honestly until the permission is granted (granting it
	// may require restarting the app).
	promptOnce.Do(func() {
		prompted = true
		C.td_trusted(1)
	})
	_ = prompted
	if C.td_trusted(0) == 1 {
		return nil
	}
	return ErrAccessibility
}

func toPixels(x, y float64) (float64, float64) {
	var w, h C.double
	C.td_screen(&w, &h)
	if w == 0 {
		w = 1920
	}
	if h == 0 {
		h = 1080
	}
	return x * (float64(w) - 1), y * (float64(h) - 1)
}

func buttonIndex(button string) int {
	switch button {
	case "right":
		return 1
	case "middle":
		return 2
	default:
		return 0
	}
}

func macMove(x, y float64, pressedButton string) error {
	if err := ensureTrusted(); err != nil {
		return err
	}
	px, py := toPixels(x, y)
	pressed := -1
	if pressedButton != "" {
		pressed = buttonIndex(pressedButton)
	}
	C.td_mouse(0, C.double(px), C.double(py), 0, C.int(pressed), 1, 0)
	return nil
}

func macButton(x, y float64, button string, down bool, clickState int) error {
	if err := ensureTrusted(); err != nil {
		return err
	}
	px, py := toPixels(x, y)
	kind := 2
	if down {
		kind = 1
	}
	C.td_mouse(C.int(kind), C.double(px), C.double(py),
		C.int(buttonIndex(button)), -1, C.int(clickState), 0)
	return nil
}

func macWheel(x, y, deltaY float64) error {
	if err := ensureTrusted(); err != nil {
		return err
	}
	px, py := toPixels(x, y)
	C.td_mouse(3, C.double(px), C.double(py), 0, -1, 1, C.double(deltaY))
	return nil
}

// CGEventFlags bits.
const (
	flagShift   = 0x00020000
	flagControl = 0x00040000
	flagAlt     = 0x00080000 // Option
	flagMeta    = 0x00100000 // Command
)

// ANSI layout keycodes (kVK_*).
var macKeycodes = map[string]uint16{
	"Enter": 36, "Tab": 48, "Space": 49, "Backspace": 51, "Escape": 53,
	"Delete": 117, "Insert": 114, "Home": 115, "End": 119,
	"PageUp": 116, "PageDown": 121,
	"ArrowLeft": 123, "ArrowRight": 124, "ArrowDown": 125, "ArrowUp": 126,
	"CapsLock": 57, "Shift": 56, "Control": 59, "Alt": 58, "Meta": 55,
	"F1": 122, "F2": 120, "F3": 99, "F4": 118, "F5": 96, "F6": 97,
	"F7": 98, "F8": 100, "F9": 101, "F10": 109, "F11": 103, "F12": 111,
	"a": 0, "s": 1, "d": 2, "f": 3, "h": 4, "g": 5, "z": 6, "x": 7, "c": 8,
	"v": 9, "b": 11, "q": 12, "w": 13, "e": 14, "r": 15, "y": 16, "t": 17,
	"1": 18, "2": 19, "3": 20, "4": 21, "6": 22, "5": 23, "=": 24, "9": 25,
	"7": 26, "-": 27, "8": 28, "0": 29, "]": 30, "o": 31, "u": 32, "[": 33,
	"i": 34, "p": 35, "l": 37, "j": 38, "'": 39, "k": 40, ";": 41, "\\": 42,
	",": 43, "/": 44, "n": 45, "m": 46, ".": 47, "`": 50,
}

func macKey(parts []string) error {
	if err := ensureTrusted(); err != nil {
		return err
	}
	var flags uint64
	var final string
	for _, part := range parts {
		switch part {
		case "Shift":
			flags |= flagShift
		case "Control":
			flags |= flagControl
		case "Alt":
			flags |= flagAlt
		case "Meta":
			flags |= flagMeta
		default:
			final = part
		}
	}
	if final == "" {
		// Modifier-only tap.
		code, ok := macKeycodes[parts[0]]
		if !ok {
			return ErrUnknownKey
		}
		C.td_key(C.uint16_t(code), C.uint64_t(flags))
		return nil
	}
	lookup := final
	if len(final) == 1 && final[0] >= 'A' && final[0] <= 'Z' {
		flags |= flagShift
		lookup = string(final[0] - 'A' + 'a')
	}
	code, ok := macKeycodes[lookup]
	if !ok {
		if len(parts) == 1 {
			return macText(final) // e.g. "ç": type as Unicode
		}
		return ErrUnknownKey
	}
	C.td_key(C.uint16_t(code), C.uint64_t(flags))
	return nil
}

func macText(text string) error {
	if err := ensureTrusted(); err != nil {
		return err
	}
	units := utf16.Encode([]rune(text))
	if len(units) == 0 {
		return nil
	}
	C.td_text((*C.uint16_t)(unsafe.Pointer(&units[0])), C.int(len(units)))
	return nil
}
