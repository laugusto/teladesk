//go:build !windows && !darwin

package main

// Linux (and any other platform): no input injection. /health still
// answers honestly with the real platform and /input returns
// 501 {"ok":false,"error":"unsupported_platform"} instead of faking success.
// The page-serving behavior of the launcher still works.

func init() {
	unsupported := func() error { return ErrUnsupported }
	platMove = func(x, y float64, pressedButton string) error { return unsupported() }
	platButton = func(x, y float64, button string, down bool, clickState int) error { return unsupported() }
	platWheel = func(x, y, deltaY float64) error { return unsupported() }
	platKey = func(parts []string) error { return unsupported() }
	platText = func(text string) error { return unsupported() }
}
