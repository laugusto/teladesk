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
var state = { controlling: false, attached: false, stopping: false, tabId: null, hostTabId: null, session: "", viewport: null, viewportAt: 0, pressed: "", capture: null, geom: null, geomAt: 0, lastKeepaliveAt: 0, reattachTimer: null, reattachAttempts: 0, ensurePromise: null };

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
  var params = { type: type, x: p.x, y: p.y, modifiers: Number(ev.modifiers) || 0 };
  if (type === "mouseMoved") params.buttons = pressed ? (BUTTONS[pressed] || 0) : 0;
  if (type === "mousePressed" || type === "mouseReleased") {
    params.button = button;
    params.buttons = type === "mousePressed" ? (BUTTONS[button] || 1) : 0;
    params.clickCount = ev.double ? 2 : 1;
  }
  if (type === "mouseWheel") {
    var unit = ev.deltaMode === 1 ? 33 : (ev.deltaMode === 2 ? 800 : 1);
    params.deltaX = (Number(ev.deltaX) || 0) * unit;
    params.deltaY = (Number(ev.deltaY) || 0) * unit;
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
  if (k === "Enter") { down.text = "\r"; down.unmodifiedText = "\r"; }
  if (k === "Tab") { down.text = "\t"; down.unmodifiedText = "\t"; }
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
      /* Posiciona o cursor na aba antes de rolar: sem o mouseMoved, o
         mouseWheel sozinho nem sempre atualiza o elemento sob o cursor
         no Edge/Chrome e a página não corre (relato 1.0.1). */
      return [
        { method: "Input.dispatchMouseEvent", params: mouseParams("mouseMoved", ev, viewport, pressed) },
        { method: "Input.dispatchMouseEvent", params: mouseParams("mouseWheel", ev, viewport, pressed) }
      ];
    case "key":
      return keyCommands(ev.key);
    case "text":
      return ev.text ? [{ method: "Input.insertText", params: { text: String(ev.text).slice(0, 1000) } }] : [];
    default:
      return [];
  }
}
/* Retângulo do viewport da aba dentro da imagem compartilhada
   (normalizado 0..1). Captura da própria aba = imagem inteira.
   Janela: desconta moldura/barra do navegador. Tela inteira: usa a
   posição da janela na tela (screenX/screenY em px CSS). */
function computeGeom(tabGeom, capture) {
  var diag = { surface: (capture && capture.displaySurface) || "",
    innerWidth: tabGeom && tabGeom.innerWidth || 0, innerHeight: tabGeom && tabGeom.innerHeight || 0,
    outerWidth: tabGeom && tabGeom.outerWidth || 0, outerHeight: tabGeom && tabGeom.outerHeight || 0,
    screenX: tabGeom && tabGeom.screenX || 0, screenY: tabGeom && tabGeom.screenY || 0,
    dpr: tabGeom && tabGeom.devicePixelRatio || 1,
    trackWidth: capture && capture.width || 0, trackHeight: capture && capture.height || 0,
    screenWidth: capture && capture.screenWidth || 0, screenHeight: capture && capture.screenHeight || 0 };
  function direct(fallback) {
    return { direct: true, fallback: !!fallback, source: "extensao",
      rect: { left: 0, top: 0, width: 1, height: 1 }, diag: diag };
  }
  if (!tabGeom || !capture || capture.displaySurface === "browser" || !capture.displaySurface) {
    return direct(false);
  }
  var iw = tabGeom.innerWidth, ih = tabGeom.innerHeight;
  var ow = tabGeom.outerWidth, oh = tabGeom.outerHeight;
  if (!iw || !ih || !ow || !oh || ow < iw || oh < ih) return direct(true);
  /* Moldura lateral: janela comum tem poucos px dos dois lados. Diferença
     grande é barra lateral do navegador (só de um lado), não moldura. */
  var frame = ow - iw;
  var side = frame <= 40 ? frame / 2 : 0;
  var topChrome = Math.max(0, oh - ih);
  var rect;
  if (capture.displaySurface === "window") {
    rect = { left: side / ow, top: topChrome / oh, width: iw / ow, height: ih / oh };
  } else if (capture.width && capture.height && diag.dpr) {
    /* Tela inteira: retângulo na imagem capturada de verdade (track em px
       físicos), não em screen.width CSS, que em Mac Retina/escala ou
       segundo monitor pode não bater com a imagem compartilhada e jogava
       o clique para baixo/direita (ex.: Suplementos caindo em "Basic"). */
    rect = {
      left: ((tabGeom.screenX || 0) + side) * diag.dpr / capture.width,
      top: ((tabGeom.screenY || 0) + topChrome) * diag.dpr / capture.height,
      width: iw * diag.dpr / capture.width,
      height: ih * diag.dpr / capture.height
    };
    /* Se o track foi reduzido proporcionalmente, a fração acima encolhe
       junto; nesse caso screen CSS é a referência certa. Escolhe a que
       mantém o retângulo dentro da imagem e com aspecto coerente. */
    if (capture.screenWidth && capture.screenHeight) {
      var alt = {
        left: ((tabGeom.screenX || 0) + side) / capture.screenWidth,
        top: ((tabGeom.screenY || 0) + topChrome) / capture.screenHeight,
        width: iw / capture.screenWidth,
        height: ih / capture.screenHeight
      };
      var fits = function (r) { return r.left >= -0.02 && r.top >= -0.02 &&
        r.left + r.width <= 1.03 && r.top + r.height <= 1.03 && r.width > 0.05 && r.height > 0.05; };
      if (!fits(rect) && fits(alt)) rect = alt;
      else if (fits(rect) && fits(alt)) {
        /* Track físico coerente com a tela: as duas quase coincidem.
           Divergência grande indica track reduzido: fica com a tela CSS. */
        if (Math.abs(rect.width - alt.width) > 0.08) rect = alt;
      }
    }
  } else if (capture.screenWidth && capture.screenHeight) {
    rect = {
      left: ((tabGeom.screenX || 0) + side) / capture.screenWidth,
      top: ((tabGeom.screenY || 0) + topChrome) / capture.screenHeight,
      width: iw / capture.screenWidth,
      height: ih / capture.screenHeight
    };
  } else {
    return direct(true);
  }
  var ok = rect.width > 0.05 && rect.height > 0.05 && rect.width <= 1.02 && rect.height <= 1.02 &&
    rect.left > -0.05 && rect.top > -0.05 && rect.left + rect.width < 1.08 && rect.top + rect.height < 1.08;
  if (!ok) return direct(true);
  rect.left = Math.max(0, Math.min(1, rect.left));
  rect.top = Math.max(0, Math.min(1, rect.top));
  return { direct: false, source: "extensao", rect: rect, diag: diag };
}
function captureToViewport(ev, geom) {
  /* ev.mapped: o site do anfitrião já transformou imagem->aba uma única
     vez. Transformar de novo aqui deslocava o clique. Extensão antiga
     ignora a marca e usa x/y já transformados, também correto. */
  if (ev && ev.mapped) return ev;
  if (!geom || geom.direct || !geom.rect || typeof ev.sx !== "number" || typeof ev.sy !== "number") return ev;
  var r = geom.rect;
  if (!r.width || !r.height) return ev;
  return Object.assign({}, ev, {
    x: clamp01((ev.sx - r.left) / r.width),
    y: clamp01((ev.sy - r.top) / r.height)
  });
}
if (typeof module !== "undefined" && module.exports) {
  module.exports = { mapEvent: mapEvent, parseKeyCombo: parseKeyCombo, toViewport: toViewport, computeGeom: computeGeom, captureToViewport: captureToViewport };
}

/* ---------- cola com o Chrome (só roda na extensão) ---------- */
if (typeof chrome !== "undefined" && chrome.runtime && chrome.debugger) {
  function saveState() {
    try { chrome.storage.session.set({ tdState: { controlling: state.controlling, tabId: state.tabId, hostTabId: state.hostTabId, session: state.session, capture: state.capture, lastKeepaliveAt: state.lastKeepaliveAt } }); } catch (e) {}
  }
  function restoreState() {
    return chrome.storage.session.get("tdState").then(function (d) {
      if (d && d.tdState && d.tdState.controlling && !state.controlling) {
        state.controlling = true; state.tabId = d.tdState.tabId;
        state.hostTabId = d.tdState.hostTabId != null ? d.tdState.hostTabId : null;
        state.session = d.tdState.session || "";
        state.capture = d.tdState.capture || null; state.stopping = false;
        /* Service worker reiniciou no meio do controle: selo volta e o
           watchdog ganha uma janela curta para o keepalive do site. Sem
           keepalive, desanexa sozinho — nada de depuração zumbi. */
        state.lastKeepaliveAt = Date.now(); setBadge(); armWatchdog(); ensureAttached("sw-restart");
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
  var watchdogTimer = null;
  function armWatchdog() {
    if (watchdogTimer) clearTimeout(watchdogTimer);
    if (!state.controlling) { watchdogTimer = null; return; }
    watchdogTimer = setTimeout(function () {
      watchdogTimer = null;
      if (!state.controlling) return;
      var stale = Date.now() - state.lastKeepaliveAt;
      if (stale < 45000) { armWatchdog(); return; }
      /* A aba do anfitrião fica OCULTA durante o controle (a extensão
         ativa a aba controlada) e o navegador estrangula o setInterval
         do keepalive dela para até 1x/min. Watchdog curto (15s, 1.0.4)
         desanexava no meio da navegação e exigia pedir controle de
         novo. Agora: keepalive velho só encerra se a aba do anfitrião
         sumiu, saiu do TelaDesk, ou silêncio passa de 3 min. Encerrar/
         revogar continua imediato via td-ext-stop e fechar aba. */
      var hostCheck = state.hostTabId != null
        ? chrome.tabs.get(state.hostTabId).catch(function () { return null; })
        : Promise.resolve(null);
      hostCheck.then(function (hostTab) {
        if (!state.controlling) return;
        var hostAlive = !!hostTab && (hostTab.url || "").indexOf(ALLOWED_ORIGIN + "/teladesk") === 0;
        if (hostAlive && stale < 180000) { ensureAttached("watchdog"); armWatchdog(); return; }
        detach();
      });
    }, 15000);
  }
  function clearState() {
    state.controlling = false; state.attached = false; state.tabId = null; state.hostTabId = null; state.session = "";
    state.reattachAttempts = 0;
    if (state.reattachTimer) { clearTimeout(state.reattachTimer); state.reattachTimer = null; }
    state.viewport = null; state.pressed = ""; state.capture = null; state.geom = null;
    state.lastKeepaliveAt = 0;
    if (watchdogTimer) { clearTimeout(watchdogTimer); watchdogTimer = null; }
    setBadge(); saveState();
  }
  function detach() {
    state.stopping = true;
    var tabId = state.tabId;
    /* Fila de injeção morre junto: nenhum evento depois do encerramento. */
    try {
      if (typeof injectQueue !== "undefined") {
        injectQueue.splice(0).forEach(function (q) { q.resolve({ ok: false, error: "encerrado" }); });
      }
    } catch (e) {}
    clearState();
    if (tabId == null) return Promise.resolve({ ok: true });
    /* Mantém o tabId até o detach resolver e tenta de novo uma vez:
       engolir a falha aqui deixava a faixa de depuração ligada sem
       estado para tentar outra vez. */
    return chrome.debugger.detach({ tabId: tabId })
      .then(function () { return { ok: true }; })
      .catch(function () {
        return chrome.debugger.detach({ tabId: tabId })
          .then(function () { return { ok: true }; })
          .catch(function () { return { ok: true, jaDesanexado: true }; });
      });
  }
  /* Garante debugger anexado na MESMA aba aprovada. Navegação (link,
     recarregar, redirect, cross-origin) pode gerar onDetach no
     Edge/Chrome; isso NÃO é revogação. Reanexa sem pedir aprovação de
     novo enquanto a sessão aprovada estiver válida. Só desiste se a
     aba sumiu ou o usuário cancelou na faixa (canceled_by_user). */
  function ensureAttached(reason) {
    if (!state.controlling || state.stopping || state.tabId == null) return Promise.resolve(false);
    if (state.ensurePromise) return state.ensurePromise;
    var tabId = state.tabId;
    state.ensurePromise = chrome.debugger.getTargets().then(function (targets) {
      var t = (targets || []).filter(function (x) { return x.tabId === tabId; })[0];
      if (t && t.attached) { state.attached = true; return true; }
      return chrome.debugger.attach({ tabId: tabId }, "1.3").then(function () {
        state.attached = true; state.reattachAttempts = 0; state.pressed = "";
        setBadge(); saveState();
        return chrome.debugger.sendCommand({ tabId: tabId }, "Emulation.setFocusEmulationEnabled", { enabled: true })
          .catch(function () {}).then(refreshViewport).then(refreshGeom).then(function () { return true; });
      });
    }).catch(function () {
      state.attached = false;
      /* Aba ainda existe? Agenda nova tentativa (navegação lenta). */
      return chrome.tabs.get(tabId).then(function () {
        scheduleReattach();
        return false;
      }).catch(function () { clearState(); return false; });
    }).then(function (ok) { state.ensurePromise = null; return ok; });
    return state.ensurePromise;
  }
  function scheduleReattach() {
    if (!state.controlling || state.stopping || state.reattachTimer) return;
    if (state.reattachAttempts >= 20) return;
    state.reattachAttempts++;
    var delay = Math.min(5000, 300 * state.reattachAttempts);
    state.reattachTimer = setTimeout(function () {
      state.reattachTimer = null;
      ensureAttached("reattach");
    }, delay);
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
  function refreshGeom() {
    if (state.tabId == null) return Promise.resolve();
    return chrome.debugger.sendCommand({ tabId: state.tabId }, "Runtime.evaluate", {
      expression: "({innerWidth:innerWidth,innerHeight:innerHeight,outerWidth:outerWidth,outerHeight:outerHeight,screenX:screenX,screenY:screenY,devicePixelRatio:devicePixelRatio})",
      returnByValue: true
    }).then(function (r) {
      var g = r && r.result && r.result.value;
      if (g && g.innerWidth) {
        state.geom = computeGeom(g, state.capture);
        state.geomAt = Date.now();
        /* Coordenada do CDP é px CSS do viewport: innerWidth/innerHeight
           da aba são a referência, não o layout viewport, que em zoom/
           escala pode vir maior e multiplicar o deslocamento. */
        state.viewport = { width: g.innerWidth, height: g.innerHeight };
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
  function start(session, capture, hostTabId) {
    return detach().then(function () { state.stopping = false; }).then(pickTab).then(function (tab) {
      if (!tab) throw new Error("nenhuma_aba_web");
      /* Ativa a aba controlada e traz a janela para frente: aba em
         segundo plano ignora parte dos eventos (foco, rolagem, texto). */
      var activate = Promise.resolve();
      try {
        activate = chrome.tabs.update(tab.id, { active: true })
          .then(function () { return chrome.windows.update(tab.windowId, { focused: true }); })
          .catch(function () {});
      } catch (e) {}
      return activate.then(function () {
        return chrome.debugger.attach({ tabId: tab.id }, "1.3");
      }).then(function () {
        state.controlling = true; state.attached = true; state.stopping = false; state.reattachAttempts = 0; state.tabId = tab.id; state.hostTabId = hostTabId != null ? hostTabId : null; state.session = session || ""; state.lastKeepaliveAt = Date.now(); armWatchdog();
        state.capture = capture || null; state.pressed = ""; setBadge(); saveState();
        return chrome.debugger.sendCommand({ tabId: tab.id }, "Emulation.setFocusEmulationEnabled", { enabled: true })
          .catch(function () {})
          .then(refreshViewport).then(refreshGeom).then(function () {
            var host = "";
            try { host = new URL(tab.url).hostname; } catch (e) {}
            return { ok: true, tabId: tab.id, tabTitle: tab.title || "", tabHost: host, geom: state.geom, version: chrome.runtime.getManifest().version };
          });
      });
    });
  }
  /* Fila com coalescência de moves: sem isso, moves a 30fps
     enfileiram atrás da latência do CDP e o clique chega segundos
     depois, no lugar errado. Move pendente é substituído pelo mais
     novo; down/up/wheel/tecla descartam moves pendentes. */
  var injectQueue = [], injectRunning = false;
  function inject(ev) {
    return new Promise(function (resolve) {
      if (ev && ev.type === "move") {
        for (var i = 0; i < injectQueue.length; i++) {
          if (injectQueue[i].ev.type === "move") {
            injectQueue[i].resolve({ ok: true, superseded: true });
            injectQueue[i] = { ev: ev, resolve: resolve };
            pumpInject();
            return;
          }
        }
      } else if (ev && ev.type === "wheel") {
        /* Trackpad gera dezenas de wheel pequenos: soma os deltas no
           wheel pendente em vez de enfileirar todos atrás da latência
           do CDP (a rolagem chegava picada/atrasada ou parecia morta). */
        for (var j = 0; j < injectQueue.length; j++) {
          if (injectQueue[j].ev.type === "wheel") {
            var pend = injectQueue[j].ev;
            pend.deltaX = (Number(pend.deltaX) || 0) + (Number(ev.deltaX) || 0);
            pend.deltaY = (Number(pend.deltaY) || 0) + (Number(ev.deltaY) || 0);
            pend.x = ev.x; pend.y = ev.y; pend.sx = ev.sx; pend.sy = ev.sy;
            pend.mapped = ev.mapped; pend.modifiers = ev.modifiers;
            resolve({ ok: true, coalesced: true });
            pumpInject();
            return;
          }
        }
        injectQueue = injectQueue.filter(function (item) {
          if (item.ev.type === "move") { item.resolve({ ok: true, superseded: true }); return false; }
          return true;
        });
        injectQueue.push({ ev: ev, resolve: resolve });
        pumpInject();
        return;
      } else {
        injectQueue = injectQueue.filter(function (item) {
          if (item.ev.type === "move") { item.resolve({ ok: true, superseded: true }); return false; }
          return true;
        });
      }
      injectQueue.push({ ev: ev, resolve: resolve });
      pumpInject();
    });
  }
  function pumpInject() {
    if (injectRunning) return;
    var item = injectQueue.shift();
    if (!item) return;
    injectRunning = true;
    runInject(item.ev).then(function (r) {
      injectRunning = false;
      item.resolve(r);
      pumpInject();
    });
  }
  function runInject(ev) {
    if (!state.controlling || state.tabId == null) return Promise.resolve({ ok: false, error: "sem_controle_ativo" });
    var needVp = !state.viewport || (ev.type !== "move" && ev.type !== "wheel" && Date.now() - state.viewportAt > 500) ||
      (ev.type === "move" && Date.now() - state.viewportAt > 2000);
    var needGeom = !ev.mapped && state.capture && typeof ev.sx === "number" &&
      (!state.geom || (ev.type !== "move" && Date.now() - state.geomAt > 1000));
    var prep = ensureAttached("input").then(function () {});
    if (needVp) prep = prep.then(refreshViewport);
    if (needGeom) prep = prep.then(refreshGeom);
    return prep.then(function () {
      var mapped = captureToViewport(ev, state.geom);
      var cmds = mapEvent(mapped, state.viewport, state.pressed);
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
    }).catch(function (e) {
      /* Detach no meio da navegação: reanexa na mesma aba aprovada e
         tenta o evento uma vez, sem derrubar o controle aprovado. */
      if (!state.controlling || state.stopping) return { ok: false, error: String(e && e.message || e) };
      state.attached = false;
      return ensureAttached("input-retry").then(function (ok) {
        if (!ok) return { ok: false, error: "reconectando" };
        var mapped2 = captureToViewport(ev, state.geom);
        var cmds2 = mapEvent(mapped2, state.viewport, state.pressed);
        var seq2 = Promise.resolve();
        cmds2.forEach(function (c) {
          seq2 = seq2.then(function () { return chrome.debugger.sendCommand({ tabId: state.tabId }, c.method, c.params); });
        });
        return seq2.then(function () { return { ok: true, reattached: true }; });
      }).catch(function (e2) { return { ok: false, error: String(e2 && e2.message || e2) }; });
    });
  }
  function senderOk(sender) {
    return !!sender && typeof sender.url === "string" && sender.url.indexOf(ALLOWED_ORIGIN + "/") === 0;
  }
  chrome.runtime.onMessageExternal.addListener(function (msg, sender, sendResponse) {
    if (!senderOk(sender) || !msg || typeof msg.type !== "string") return false;
    restoreState().then(function () {
      if (msg.type === "td-ext-ping") {
        sendResponse({ ok: true, app: "teladesk-extensao", version: chrome.runtime.getManifest().version, controlling: state.controlling, attached: state.attached });
      } else if (msg.type === "td-ext-start") {
        start(String(msg.session || ""), msg.capture || null, sender && sender.tab ? sender.tab.id : null).then(sendResponse)
          .catch(function (e) { sendResponse({ ok: false, error: String(e && e.message || e) }); });
      } else if (msg.type === "td-ext-input") {
        if (!state.controlling || String(msg.session || "") !== state.session) {
          sendResponse({ ok: false, error: "sem_aprovacao" }); return;
        }
        inject(msg.event || {}).then(sendResponse);
      } else if (msg.type === "td-ext-keepalive") {
        if (state.controlling && String(msg.session || "") === state.session) {
          state.lastKeepaliveAt = Date.now(); armWatchdog();
          ensureAttached("keepalive").then(function (ok) {
            sendResponse({ ok: true, controlling: state.controlling, attached: ok });
          });
          return;
        }
        sendResponse({ ok: true, controlling: state.controlling, attached: state.attached });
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
  chrome.debugger.onDetach.addListener(function (source, reason) {
    if (!source || source.tabId !== state.tabId) return;
    state.attached = false; state.pressed = "";
    /* Encerramento nosso, usuário clicou Cancelar na faixa, aba fechou
       ou DevTools assumiu: respeita e limpa de verdade. */
    if (state.stopping || reason === "canceled_by_user" || reason === "target_closed" || reason === "replaced_with_devtools") {
      clearState(); return;
    }
    /* Detach de navegação com aprovação válida: mantém sessão/selo e
       reanexa na mesma aba aprovada, sem pedir controle de novo. */
    if (state.controlling) { setBadge(); saveState(); scheduleReattach(); }
  });
  chrome.tabs.onUpdated.addListener(function (tabId, changeInfo) {
    if (!state.controlling || state.stopping) return;
    if (tabId === state.tabId && (changeInfo.status === "complete" || changeInfo.url)) {
      /* Navegou/recarregou na mesma aba aprovada: confirma attach e
         atualiza viewport/geometria da página nova. */
      ensureAttached("navigation").then(function () { return refreshViewport(); }).then(refreshGeom);
    }
    if (state.hostTabId != null && tabId === state.hostTabId && changeInfo.url &&
        changeInfo.url.indexOf(ALLOWED_ORIGIN + "/teladesk") !== 0) {
      detach();
    }
  });
  chrome.tabs.onActivated.addListener(function (info) {
    if (state.controlling && !state.stopping && info && info.tabId === state.tabId) {
      ensureAttached("tab-activated");
    }
  });
  chrome.tabs.onRemoved.addListener(function (tabId) {
    /* Fechou a aba controlada OU a aba do TelaDesk do anfitrião:
       desanexa na hora, sem esperar keepalive vencer. */
    if (tabId === state.tabId || (state.hostTabId != null && tabId === state.hostTabId)) detach();
  });
  setBadge();
}
