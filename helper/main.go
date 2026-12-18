// TelaDesk desktop launcher + native remote-control helper.
//
// Starts the native helper on 127.0.0.1:47821 (loopback only, never
// 0.0.0.0) and opens a small local launcher page in the default browser.
// The launcher links to the official TelaDesk site, so the page the host
// uses is always the current published version (login, password recovery,
// remote pointer and control approval), while this process provides the
// native input injection the browser cannot do on its own:
//
//	GET  /health -> {"ok":true,"app":"teladesk-helper","platform":"windows"|"darwin"}
//	POST /input  -> injects mouse/keyboard events on the primary display.
//
// The host page must only call /input after the host explicitly approves
// remote control in the UI; this helper has no token and trusts loopback
// callers from the allowed CORS origins (see input.go). Close the app
// (button on the launcher page) when not in use.
//
// Build:
//
//	Windows:  GOOS=windows GOARCH=amd64 CGO_ENABLED=0 go build -trimpath -ldflags "-s -w -H windowsgui" -o TelaDesk-Windows.exe .
//	macOS:    CGO_ENABLED=1 go build -trimpath -ldflags "-s -w" -o TelaDesk .   (must run on a Mac; see README)
//	Linux:    go build -o teladesk-helper .   (input injection unsupported: /input answers 501)
package main

import (
	"fmt"
	"net"
	"net/http"
	"os"
	"os/exec"
	"runtime"
	"strconv"
	"time"
)

// defaultHelperPort is the fixed loopback port the TelaDesk page talks to.
const defaultHelperPort = 47821

const officialSite = "https://laugusto.github.io/teladesk/"

const launcherHTML = `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>TelaDesk — aplicativo com controle</title>
<style>
  body{font-family:system-ui,-apple-system,"Segoe UI",sans-serif;background:#0a151d;color:#e9f2f4;
       display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:20px;box-sizing:border-box}
  main{max-width:520px;background:#12222f;border:1px solid #24404f;border-radius:18px;padding:28px}
  h1{font-size:24px;margin:0 0 8px}
  p{color:#93aab6;line-height:1.55}
  .ok{color:#2fbf9f;font-weight:700}
  a.btn{display:block;text-align:center;background:#0b7a67;color:#fff;text-decoration:none;font-weight:800;
        padding:14px 18px;border-radius:12px;margin:18px 0 10px}
  button{display:block;width:100%;background:transparent;color:#e9f2f4;border:1px solid #24404f;
         padding:12px 18px;border-radius:12px;font-weight:700;cursor:pointer}
  ol{color:#93aab6;line-height:1.6;padding-left:20px}
</style>
</head>
<body>
<main>
  <h1>TelaDesk</h1>
  <p class="ok">● Ajudante de controle ativo neste computador.</p>
  <p>Para compartilhar sua tela permitindo que a outra pessoa assuma o controle
     (só depois da sua aprovação), abra o TelaDesk no site oficial e entre na sua conta:</p>
  <a class="btn" href="` + officialSite + `" target="_blank" rel="noopener">Abrir o TelaDesk</a>
  <ol>
    <li>Faça login e clique em <strong>Compartilhar minha tela</strong>.</li>
    <li>Passe o código da sessão para quem vai assistir.</li>
    <li>Quando pedirem controle, clique em <strong>Permitir controle</strong> só se confiar.
        Você pode <strong>Revogar controle</strong> a qualquer momento.</li>
    <li>Ao terminar, volte a esta guia e feche o aplicativo.</li>
  </ol>
  <button id="quit">Fechar o aplicativo TelaDesk</button>
</main>
<script>
  document.getElementById("quit").addEventListener("click", function(){
    this.textContent = "Encerrando… pode fechar esta guia.";
    fetch("/__quit").catch(function(){});
  });
</script>
</body>
</html>`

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
// is already taken (another TelaDesk instance), the launcher keeps working
// and the other instance answers the helper protocol.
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
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.Header().Set("Cache-Control", "no-store")
		fmt.Fprint(w, launcherHTML)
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
