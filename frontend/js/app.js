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