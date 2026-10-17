document.addEventListener("DOMContentLoaded", () => {
  // Load the dashboard library section only when it exists.
  if (document.getElementById("recent-books")) {
    loadLibrary();
  }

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