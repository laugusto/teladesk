"use strict";
function refresh() {
  chrome.runtime.sendMessage({ type: "td-popup-status" }, function (r) {
    var el = document.getElementById("status"), btn = document.getElementById("stop");
    if (r && r.controlling) {
      el.className = "on";
      el.textContent = "● Controle ATIVO na aba: " + (r.tabTitle || "(aba do navegador)");
      btn.style.display = "block";
    } else {
      el.className = "";
      el.textContent = "Nenhum controle ativo. O controle só começa quando você aprova na sessão do TelaDesk.";
      btn.style.display = "none";
    }
  });
}
document.getElementById("stop").addEventListener("click", function () {
  chrome.runtime.sendMessage({ type: "td-popup-stop" }, refresh);
});
refresh();
