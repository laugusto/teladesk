# TelaDesk — ajudante nativo de controle remoto (helper)

Aplicativo desktop do TelaDesk (Windows/macOS) com o ajudante de controle
remoto: além de servir a página embutida em `127.0.0.1` (porta aleatória) e
abri-la no navegador padrão, ele escuta em **`127.0.0.1:47821`** (somente
loopback, nunca `0.0.0.0`) e injeta mouse/teclado na **tela principal**
quando o anfitrião aprova o controle na interface da página.

## Arquivos

| Arquivo | O que é |
|---|---|
| `main.go` | Launcher: serve `page.html` embutida, abre o navegador, sobe o helper na 47821 |
| `input.go` | Protocolo HTTP (`/health`, `/input`), CORS, validação, rate limit, dispatch |
| `input_windows.go` | Windows: `SendInput`/`SetCursorPos` via syscall (Go puro, sem cgo) |
| `input_darwin.go` | macOS: `CGEvent` via cgo (build tag `darwin`) |
| `input_other.go` | Linux/outros: stub honesto, `/input` responde `501` |
| `page.html` | Página embutida no binário — **sincronizar com a página vigente do site antes de gerar release** |
| `go.mod` | Módulo Go (somente biblioteca padrão, sem dependências) |

## Protocolo

```
GET  http://127.0.0.1:47821/health
     -> {"ok":true,"app":"teladesk-helper","platform":"windows"|"darwin"}

POST http://127.0.0.1:47821/input
     Content-Type: application/json
     {"type":"move"|"down"|"up"|"click"|"dblclick"|"wheel"|"key"|"text",
      "x":0..1, "y":0..1,                 // normalizado sobre a tela principal
      "button":"left"|"right"|"middle",    // padrão: left
      "deltaY":120,                        // wheel: positivo = rolar para baixo (convenção do navegador)
      "key":"Enter",                       // ou "Backspace", "ArrowUp", "F5", "a", "A", "ctrl+c", "cmd+v"...
      "text":"texto a digitar",            // Unicode, até 1000 caracteres
      "session":"<código da sala>"}        // obrigatório, mas NÃO é token de autenticação
     -> {"ok":true}
```

Erros: `400` (JSON/coordenada/sessão/tecla inválidos), `403`
(`forbidden_origin`, `forbidden_host` ou, no macOS,
`accessibility_required`), `415` (sem `Content-Type: application/json`),
`429` (rate limit de 300 eventos/s), `501` (`unsupported_platform`, Linux).

`down`/`up` + `move` no meio = arrastar (drag). `dblclick` envia dois
cliques com `clickState` 1 e 2 (macOS) / dois cliques rápidos (Windows).

## Segurança — modelo e limites honestos

- **Sem token no código.** O portão de consentimento é a UI da página do
  anfitrião: ela só deve enviar `/input` depois da aprovação explícita do
  controle. Qualquer processo local poderia chamar o endpoint; por isso o
  aplicativo deve ser fechado quando não estiver em uso (botão "Fechar o
  aplicativo TelaDesk" na página encerra o processo inteiro, helper junto).
- Navegadores são limitados por CORS: só as origens
  `https://laugusto.github.io` e `http://127.0.0.1:*` / `http://localhost:*`
  são aceitas, o `Host` precisa ser loopback (proteção contra DNS
  rebinding) e `/input` exige `application/json` (força preflight). A
  resposta inclui `Access-Control-Allow-Private-Network: true`, necessário
  para o Chrome permitir que a página HTTPS chame `127.0.0.1`.
- Somente a **tela principal** é controlada (coordenadas 0–1 sobre ela);
  monitores secundários não são alcançáveis nesta versão.
- Windows: janelas elevadas (executando como administrador) não recebem
  entrada de um processo não elevado (UIPI) — limitação do sistema.
- Binários **não assinados**: no Windows o SmartScreen pede confirmação na
  primeira execução; no macOS a primeira abertura é botão direito → Abrir
  (Gatekeeper). Assinatura/notarização ficam fora desta entrega.

## Build

Requer Go 1.21+ (https://go.dev/dl). Sem dependências externas.

```bash
# Windows (pode cross-compilar de Linux/macOS — Go puro, sem cgo)
GOOS=windows GOARCH=amd64 CGO_ENABLED=0 go build -trimpath -ldflags "-s -w -H windowsgui" -o TelaDesk-Windows.exe .

# macOS — TEM que compilar num Mac (cgo + SDK do macOS, Xcode CLT instalado).
# Não cross-compila de Linux sem o SDK/osxcross.
CGO_ENABLED=1 go build -trimpath -ldflags "-s -w" -o TelaDesk .          # arquitetura do Mac
# Para o outro Mac: GOARCH=amd64 (Intel) ou GOARCH=arm64 (Apple Silicon),
# sempre rodando num Mac.

# Linux (só valida o protocolo; /input responde 501)
go build -trimpath -ldflags "-s -w" -o teladesk-helper .
```

Variáveis só para teste local: `TELADESK_NO_BROWSER=1` (não abre o
navegador) e `TELADESK_HELPER_PORT=<porta>` (troca a 47821; a página de
produção sempre usa 47821).

## macOS — permissão de Acessibilidade (obrigatória)

Sem a permissão de **Acessibilidade**, o macOS descarta silenciosamente os
eventos `CGEvent` para outros aplicativos. O helper detecta isso
(`AXIsProcessTrusted`), mostra o prompt do sistema uma vez e responde
`403 {"error":"accessibility_required"}` em vez de fingir sucesso.

Para conceder: **Ajustes do Sistema → Privacidade e Segurança →
Acessibilidade → ativar o TelaDesk** (adicione o `.app`/binário com o botão
`+` se ele não aparecer). Depois de conceder, pode ser preciso fechar e
reabrir o TelaDesk. Como o binário não é assinado/notarizado, cada nova
build pode pedir a permissão de novo (o macOS identifica o app pelo
binário).

## Teste rápido (curl)

```bash
curl http://127.0.0.1:47821/health
curl -X POST -H "Content-Type: application/json" \
  -d '{"type":"move","x":0.5,"y":0.5,"session":"TESTE"}' \
  http://127.0.0.1:47821/input
```
