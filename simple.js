/* Jarvis semplice: nasconde ciò che non serve e mette tutto in ordine (vedi simple.css). */
(function () {
  "use strict";
  // Sezioni di Setup mostrate, nell'ordine di utilizzo
  var SHOW = [/^Google \(/i, /^Backup cloud/i, /^Meteo/i, /^Home Assistant/i, /^Notifiche push/i, /^Riepilogo/i, /^Routine/i, /^Regole/i, /^Webhook/i];
  var HIDE_CARDS = /^(Briefing|Studio rapido|Check-in Bio)/i; // doppioni o scorciatoie ad altre app
  var opened = {};
  document.body.classList.add("simple");
  var input = document.getElementById("prompt-input");
  if (input) input.placeholder = "Scrivi a Jarvis…";

  function tidy() {
    document.querySelectorAll("#int-panel .int-block").forEach(function (block) {
      var title = block.querySelector(":scope > b");
      if (!title) return;
      var name = title.textContent.trim();
      var pos = SHOW.findIndex(function (re) { return re.test(name); });
      block.toggleAttribute("data-simple-hide", pos < 0);
      block.style.order = pos;
      block.classList.toggle("open", !!opened[name]);
    });
    document.querySelectorAll(".quick-card").forEach(function (card) {
      card.toggleAttribute("data-simple-hide", !card.dataset.smart && HIDE_CARDS.test(card.textContent.trim()));
    });
  }

  document.addEventListener("click", function (e) {
    var title = e.target.closest("#int-panel .int-block > b");
    if (title) {
      var name = title.textContent.trim();
      opened[name] = !opened[name];
      title.parentElement.classList.toggle("open", opened[name]);
      return;
    }
    var tab = e.target.closest("#bnav [data-tab]");
    if (tab) window.scrollTo(0, 0);
  });
  // Dopo un comando si torna in cima, dove compare la risposta
  document.addEventListener("submit", function () { window.scrollTo({ top: 0, behavior: "smooth" }); }, true);
  document.addEventListener("click", function (e) { if (e.target.closest(".quick-card")) window.scrollTo({ top: 0, behavior: "smooth" }); });

  // L'app ridisegna pannelli e schede: si riapplica ogni volta
  new MutationObserver(tidy).observe(document.querySelector(".shell"), { childList: true, subtree: true });
  tidy();
})();
