// TelaDesk desktop launcher + native remote-control helper.
//
// Serves the embedded TelaDesk page from a local server on 127.0.0.1 (random
// port) and opens it in the default browser as a top-level page, so the
// browser's screen picker works without the restrictions applied to embedded
// pages.
//
// Additionally, it listens on 127.0.0.1:47821 (loopback only, never
// 0.0.0.0) exposing:
//
//	GET  /health -> {"ok":true,"app":"teladesk-helper","platform":"windows"|"darwin"}
//	POST /input  -> injects mouse/keyboard events on the primary display.
//
// The host page must only call /input after the host explicitly approves
// remote control in the UI; this helper has no token and trusts loopback
// callers from the allowed CORS origins (see input.go).
//
// Build:
//
//	Windows:  GOOS=windows GOARCH=amd64 go build -ldflags "-s -w -H windowsgui" -o TelaDesk-Windows.exe .
//	macOS:    CGO_ENABLED=1 go build -ldflags "-s -w" -o TelaDesk .   (must run on a Mac; see README)
//	Linux:    go build -o teladesk-helper .   (input injection unsupported: /input answers 501)
package main

import (
	_ "embed"
	"fmt"
	"net"
	"net/http"
	"os"
	"os/exec"
	"runtime"
	"strconv"
	"strings"
	"time"
)

//go:embed page.html
var pageHTML string

// defaultHelperPort is the fixed loopback port the TelaDesk page talks to.
const defaultHelperPort = 47821

const quitScript = `<script>
(function(){
  var b = document.createElement("button");
  b.textContent = "Fechar o aplicativo TelaDesk";
  b.setAttribute("style", "position:fixed;right:14px;bottom:calc(14px + env(safe-area-inset-bottom, 0px));z-index:99;padding:10px 14px;border-radius:10px;border:1px solid #888;background:#10222e;color:#fff;font:600 13px system-ui;cursor:pointer;box-shadow:0 6px 18px rgba(0,0,0,.3)");
  b.addEventListener("click", function(){
    b.textContent = "Encerrando… pode fechar esta guia.";
    fetch("/__quit").catch(function(){});
  });
  document.body.appendChild(b);
})();
</script>`

func openBrowser(url string) {
	var cmd *exec.Cmd
	switch runtime.GOOS {
	case "windows":
		cmd = exec.Command("rundll32", "url.dll,FileProtocolHandler", url)
	case "darwin":
		cmd = exec.Command("open", url)
	default:
		cmd = exec.Command("xdg-open", url)
	}
	_ = cmd.Start()
}

// helperPort returns the fixed helper port, overridable for local tests via
// TELADESK_HELPER_PORT. Production pages always use 47821.
func helperPort() int {
	if v := os.Getenv("TELADESK_HELPER_PORT"); v != "" {
		if p, err := strconv.Atoi(v); err == nil && p > 0 && p < 65536 {
			return p
		}
	}
	return defaultHelperPort
}

// startHelperServer serves /health and /input on 127.0.0.1 only. If the port
// is already taken (another TelaDesk instance), the page server keeps
// working and the other instance answers the helper protocol.
func startHelperServer() {
	addr := fmt.Sprintf("127.0.0.1:%d", helperPort())
	ln, err := net.Listen("tcp", addr)
	if err != nil {
		fmt.Fprintf(os.Stderr, "teladesk-helper: %s unavailable: %v\n", addr, err)
		return
	}
	fmt.Fprintf(os.Stderr, "teladesk-helper: listening on http://%s (platform %s)\n", addr, runtime.GOOS)
	srv := &http.Server{
		Handler:           helperMux(),
		ReadHeaderTimeout: 5 * time.Second,
	}
	_ = srv.Serve(ln)
}

func main() {
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		return
	}
	port := ln.Addr().(*net.TCPAddr).Port

	mux := http.NewServeMux()
	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/" {
			http.NotFound(w, r)
			return
		}
		html := strings.Replace(pageHTML, "</body>", quitScript+"</body>", 1)
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.Header().Set("Cache-Control", "no-store")
		fmt.Fprint(w, html)
	})
	mux.HandleFunc("/__quit", func(w http.ResponseWriter, r *http.Request) {
		fmt.Fprint(w, "ok")
		go func() {
			time.Sleep(300 * time.Millisecond)
			os.Exit(0)
		}()
	})

	go startHelperServer()

	url := fmt.Sprintf("http://127.0.0.1:%d/", port)
	if os.Getenv("TELADESK_NO_BROWSER") != "1" {
		go openBrowser(url)
	} else {
		fmt.Fprintf(os.Stderr, "teladesk-helper: page at %s (browser not opened)\n", url)
	}
	_ = http.Serve(ln, mux)
}
