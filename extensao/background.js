"use strict";
/* TelaDesk — conector de controle no navegador (Manifest V3).
 *
 * Recebe eventos SOMENTE da página oficial do TelaDesk
 * (externally_connectable: https://laugusto.github.io/*) e somente depois
 * que o dono da tela aprovou na sessão e a página chamou td-ext-start.
 * Injeta mouse/teclado na aba escolhida via chrome.debugger
 * (Input.dispatchMouseEvent / dispatchKeyEvent / insertText).
 *
 * Limite honesto: controla apenas dentro daquela aba do navegador.
 * Não controla o sistema operacional nem outros programas, e não usa
 * executável nem host nativo. Revogar = td-ext-stop = detach imediato.
 * Enquanto o debugger está anexado, o próprio Chrome mostra o aviso de
 * depuração na aba, e o ícone da extensão fica com selo ON. */

var ALLOWED_ORIGIN = "https://laugusto.github.io";
var state = { controlling: false, tabId: null, session: "", viewport: null, viewportAt: 0, pressed: "" };

/* ---------- mapeamento puro (testável sem Chrome) ---------- */
function clamp01(v) { return Math.max(0, Math.min(1, Number(v) || 0)); }
function toViewport(ev, viewport) {
  var w = (viewport && viewport.width) || 1280, h = (viewport && viewport.height) || 720;
  return { x: Math.round(clamp01(ev.x) * w), y: Math.round(clamp01(ev.y) * h) };
}
var BUTTONS = { left: 1, right: 2, middle: 4 };
function mouseParams(type, ev, viewport, pressed) {
  var p = toViewport(ev, viewport);
  var button = ev.button || "left";
  var params = { type: type, x: p.x, y: p.y, modifiers: 0 };
  if (type === "mouseMoved") params.buttons = pressed ? (BUTTONS[pressed] || 0) : 0;
  if (type === "mousePressed" || type === "mouseReleased") {
    params.button = button;
    params.buttons = type === "mousePressed" ? (BUTTONS[button] || 1) : 0;
    params.clickCount = ev.double ? 2 : 1;
  }
  if (type === "mouseWheel") {
    params.deltaX = Number(ev.deltaX) || 0;
    params.deltaY = Number(ev.deltaY) || 0;
  }
  return params;
}
var VK = { Enter: 13, Backspace: 8, Tab: 9, Escape: 27, Delete: 46, Insert: 45,
  Home: 36, End: 35, PageUp: 33, PageDown: 34, ArrowUp: 38, ArrowDown: 40,
  ArrowLeft: 37, ArrowRight: 39, " ": 32, Space: 32, CapsLock: 20,
  Shift: 16, Control: 17, Alt: 18, Meta: 91,
  F1: 112, F2: 113, F3: 114, F4: 115, F5: 116, F6: 117, F7: 118, F8: 119,
  F9: 120, F10: 121, F11: 122, F12: 123 };
function parseKeyCombo(key) {
  var raw = String(key || "").split("+"), mods = 0, final = "";
  raw.forEach(function (part, i) {
    var p = part.trim();
    if (!p) { if (i === raw.length - 1 && !final) final = "+"; return; }
    var low = p.toLowerCase();
    if (low === "ctrl" || low === "control") mods |= 2;
    else if (low === "alt") mods |= 1;
    else if (low === "shift") mods |= 8;
    else if (low === "meta" || low === "cmd" || low === "command" || low === "win") mods |= 4;
    else final = p;
  });
  return { modifiers: mods, key: final };
}
function keyCommands(key) {
  var combo = parseKeyCombo(key);
  if (!combo.key) return [];
  var k = combo.key === "Space" ? " " : combo.key;
  var code = k.length === 1 ? (/[a-zA-Z]/.test(k) ? "Key" + k.toUpperCase() : (/[0-9]/.test(k) ? "Digit" + k : ""))
    : (k === " " ? "Space" : k);
  var vk = VK[k] || (k.length === 1 ? k.toUpperCase().charCodeAt(0) : 0);
  var base = { key: k, code: code, modifiers: combo.modifiers,
    windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk };
  var down = Object.assign({ type: "keyDown" }, base);
  /* Texto só para caractere simples sem Ctrl/Meta (senão viraria digitação). */
  if (k.length === 1 && !(combo.modifiers & 2) && !(combo.modifiers & 4)) down.text = k;
  var up = Object.assign({ type: "keyUp" }, base);
  return [
    { method: "Input.dispatchKeyEvent", params: down },
    { method: "Input.dispatchKeyEvent", params: up }
  ];
}
/* ev -> lista de comandos CDP. pressed = botão segurado (arrastar). */
function mapEvent(ev, viewport, pressed) {
  if (!ev || typeof ev.type !== "string") return [];
  switch (ev.type) {
    case "move":
      return [{ method: "Input.dispatchMouseEvent", params: mouseParams("mouseMoved", ev, viewport, pressed) }];
    case "down":
      return [{ method: "Input.dispatchMouseEvent", params: mouseParams("mousePressed", ev, viewport, pressed) }];
    case "up":
      return [{ method: "Input.dispatchMouseEvent", params: mouseParams("mouseReleased", ev, viewport, pressed) }];
    case "click":
      return [
        { method: "Input.dispatchMouseEvent", params: mouseParams("mousePressed", ev, viewport, pressed) },
        { method: "Input.dispatchMouseEvent", params: mouseParams("mouseReleased", ev, viewport, pressed) }
      ];
    case "dblclick": {
      var e2 = Object.assign({}, ev, { double: true });
      return [
        { method: "Input.dispatchMouseEvent", params: mouseParams("mousePressed", ev, viewport, pressed) },
        { method: "Input.dispatchMouseEvent", params: mouseParams("mouseReleased", ev, viewport, pressed) },
        { method: "Input.dispatchMouseEvent", params: mouseParams("mousePressed", e2, viewport, pressed) },
        { method: "Input.dispatchMouseEvent", params: mouseParams("mouseReleased", e2, viewport, pressed) }
      ];
    }
    case "wheel":
      return [{ method: "Input.dispatchMouseEvent", params: mouseParams("mouseWheel", ev, viewport, pressed) }];
    case "key":
      return keyCommands(ev.key);
    case "text":
      return ev.text ? [{ method: "Input.insertText", params: { text: String(ev.text).slice(0, 1000) } }] : [];
    default:
      return [];
  }
}
if (typeof module !== "undefined" && module.exports) {
  module.exports = { mapEvent: mapEvent, parseKeyCombo: parseKeyCombo, toViewport: toViewport };
}

/* ---------- cola com o Chrome (só roda na extensão) ---------- */
if (typeof chrome !== "undefined" && chrome.runtime && chrome.debugger) {
  function saveState() {
    try { chrome.storage.session.set({ tdState: { controlling: state.controlling, tabId: state.tabId, session: state.session } }); } catch (e) {}
  }
  function restoreState() {
    return chrome.storage.session.get("tdState").then(function (d) {
      if (d && d.tdState && d.tdState.controlling && !state.controlling) {
        state.controlling = true; state.tabId = d.tdState.tabId; state.session = d.tdState.session || "";
      }
    }).catch(function () {});
  }
  function setBadge() {
    try {
      chrome.action.setBadgeText({ text: state.controlling ? "ON" : "" });
      chrome.action.setBadgeBackgroundColor({ color: "#dc2626" });
      chrome.action.setTitle({ title: state.controlling
        ? "TelaDesk: controle no navegador ATIVO nesta aba — clique para encerrar"
        : "TelaDesk — controle no navegador (opcional)" });
    } catch (e) {}
  }
  function clearState() {
    state.controlling = false; state.tabId = null; state.session = "";
    state.viewport = null; state.pressed = ""; setBadge(); saveState();
  }
  function detach() {
    var tabId = state.tabId;
    clearState();
    if (tabId == null) return Promise.resolve();
    return chrome.debugger.detach({ tabId: tabId }).catch(function () {});
  }
  function refreshViewport() {
    if (state.tabId == null) return Promise.resolve();
    return chrome.debugger.sendCommand({ tabId: state.tabId }, "Page.getLayoutMetrics")
      .then(function (m) {
        var vp = (m && (m.cssLayoutViewport || m.layoutViewport)) || {};
        if (vp.clientWidth && vp.clientHeight) {
          state.viewport = { width: vp.clientWidth, height: vp.clientHeight };
          state.viewportAt = Date.now();
        }
      }).catch(function () {});
  }
  function pickTab() {
    /* Aba ativa da janela atual; se ela for a própria página do TelaDesk,
       a aba web mais recente da mesma janela (a que o cliente quer mostrar). */
    return chrome.tabs.query({ lastFocusedWindow: true }).then(function (tabs) {
      var web = tabs.filter(function (t) { return /^https?:/.test(t.url || ""); });
      var active = web.filter(function (t) { return t.active; })[0];
      var isTelaDesk = function (t) { return (t.url || "").indexOf(ALLOWED_ORIGIN + "/teladesk") === 0; };
      if (active && !isTelaDesk(active)) return active;
      var others = web.filter(function (t) { return !isTelaDesk(t); })
        .sort(function (a, b) { return (b.lastAccessed || 0) - (a.lastAccessed || 0); });
      return others[0] || active || null;
    });
  }
  function start(session) {
    return detach().then(pickTab).then(function (tab) {
      if (!tab) throw new Error("nenhuma_aba_web");
      return chrome.debugger.attach({ tabId: tab.id }, "1.3").then(function () {
        state.controlling = true; state.tabId = tab.id; state.session = session || "";
        state.pressed = ""; setBadge(); saveState();
        return refreshViewport().then(function () {
          var host = "";
          try { host = new URL(tab.url).hostname; } catch (e) {}
          return { ok: true, tabId: tab.id, tabTitle: tab.title || "", tabHost: host };
        });
      });
    });
  }
  var queue = Promise.resolve();
  function inject(ev) {
    queue = queue.then(function () {
      if (!state.controlling || state.tabId == null) return { ok: false, error: "sem_controle_ativo" };
      var needVp = !state.viewport || (ev.type !== "move" && Date.now() - state.viewportAt > 3000);
      var prep = needVp ? refreshViewport() : Promise.resolve();
      return prep.then(function () {
        var cmds = mapEvent(ev, state.viewport, state.pressed);
        if (!cmds.length) return { ok: false, error: "evento_invalido" };
        var seq = Promise.resolve();
        cmds.forEach(function (c) {
          seq = seq.then(function () { return chrome.debugger.sendCommand({ tabId: state.tabId }, c.method, c.params); });
        });
        return seq.then(function () {
          if (ev.type === "down") state.pressed = ev.button || "left";
          if (ev.type === "up") state.pressed = "";
          return { ok: true };
        });
      });
    }).catch(function (e) { return { ok: false, error: String(e && e.message || e) }; });
    return queue;
  }
  function senderOk(sender) {
    return !!sender && typeof sender.url === "string" && sender.url.indexOf(ALLOWED_ORIGIN + "/") === 0;
  }
  chrome.runtime.onMessageExternal.addListener(function (msg, sender, sendResponse) {
    if (!senderOk(sender) || !msg || typeof msg.type !== "string") return false;
    restoreState().then(function () {
      if (msg.type === "td-ext-ping") {
        sendResponse({ ok: true, app: "teladesk-extensao", version: chrome.runtime.getManifest().version, controlling: state.controlling });
      } else if (msg.type === "td-ext-start") {
        start(String(msg.session || "")).then(sendResponse)
          .catch(function (e) { sendResponse({ ok: false, error: String(e && e.message || e) }); });
      } else if (msg.type === "td-ext-input") {
        if (!state.controlling || String(msg.session || "") !== state.session) {
          sendResponse({ ok: false, error: "sem_aprovacao" }); return;
        }
        inject(msg.event || {}).then(sendResponse);
      } else if (msg.type === "td-ext-stop") {
        detach().then(function () { sendResponse({ ok: true }); });
      } else {
        sendResponse({ ok: false, error: "tipo_desconhecido" });
      }
    });
    return true; /* resposta assíncrona */
  });
  /* Popup (mensagem interna): status + encerrar. */
  chrome.runtime.onMessage.addListener(function (msg, sender, sendResponse) {
    if (!msg) return false;
    restoreState().then(function () {
      if (msg.type === "td-popup-status") {
        var done = function (title) { sendResponse({ controlling: state.controlling, tabTitle: title || "" }); };
        if (state.controlling && state.tabId != null) {
          chrome.tabs.get(state.tabId).then(function (t) { done(t && t.title); }).catch(function () { done(""); });
        } else done("");
      } else if (msg.type === "td-popup-stop") {
        detach().then(function () { sendResponse({ ok: true }); });
      }
    });
    return true;
  });
  chrome.debugger.onDetach.addListener(function (source) {
    if (source && source.tabId === state.tabId) clearState();
  });
  chrome.tabs.onRemoved.addListener(function (tabId) {
    if (tabId === state.tabId) clearState();
  });
  setBadge();
}
