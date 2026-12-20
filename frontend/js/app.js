if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./service-worker.js").catch(() => {
      // Offline support is a bonus; the app works without it.
    });
  });
}

document.addEventListener("DOMContentLoaded", () => {

  // Highlight the navigation link for the current HTML page.
  const currentPage = window.location.pathname
    .split("/")
    .pop()
    .replace(".html", "") || "index";

  document.querySelectorAll(".side-nav .nav-link").forEach((link) => {
    const href = link.getAttribute("href");
    if (!href) return;

    const targetPage = href.split("/").pop().replace(".html", "");
    const isActive = targetPage === currentPage;

    link.classList.toggle("active", isActive);

    if (isActive) {
      link.setAttribute("aria-current", "page");
    } else {
      link.removeAttribute("aria-current");
    }
  });
});
// iOS Safari never offers install; show a one-time hint instead.
(function () {
  const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);
  const standalone =
    window.navigator.standalone === true ||
    window.matchMedia("(display-mode: standalone)").matches;
  if (!isIos || standalone || localStorage.getItem("nlb-install-hint")) return;
  const hint = document.createElement("div");
  hint.className = "install-hint";
  hint.innerHTML =
    '<img class="pixel-icon-sm" src="./assets/pixel/pixel-lily.png" alt="" />' +
    "<span>Install Nine Lives: tap <strong>Share</strong> then " +
    "<strong>Add to Home Screen</strong> 🐾</span>" +
    '<button type="button" aria-label="Dismiss install hint">✕</button>';
  hint.querySelector("button").addEventListener("click", () => {
    localStorage.setItem("nlb-install-hint", "dismissed");
    hint.remove();
  });
  document.body.appendChild(hint);
})();
