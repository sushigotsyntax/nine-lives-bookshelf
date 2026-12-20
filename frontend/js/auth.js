/**
 * Login / register page logic + logout button on app pages.
 * Sessions are HttpOnly cookies set by the backend; JS never sees them.
 */
(function () {
  const form = document.getElementById("auth-form");

  if (form) {
    let mode = "login"; // or "register"
    const title = document.getElementById("auth-title");
    const subtitle = document.getElementById("auth-subtitle");
    const nameLabel = document.getElementById("auth-name-label");
    const submit = document.getElementById("auth-submit");
    const message = document.getElementById("auth-message");
    const switchText = document.getElementById("auth-switch-text");
    const switchButton = document.getElementById("auth-switch");
    const password = document.getElementById("auth-password");

    function setMode(next) {
      mode = next;
      const registering = mode === "register";
      title.textContent = registering ? "Start your library ✿" : "Welcome back ♡";
      subtitle.textContent = registering
        ? "Create an account for your bookshelf."
        : "Log in to your digital bookshelf.";
      nameLabel.hidden = !registering;
      submit.textContent = registering ? "Create account →" : "Log in →";
      switchText.textContent = registering
        ? "Already have an account?"
        : "New to Paperbloom?";
      switchButton.textContent = registering ? "Log in" : "Create an account";
      password.autocomplete = registering ? "new-password" : "current-password";
      message.textContent = "";
    }

    switchButton.addEventListener("click", () =>
      setMode(mode === "login" ? "register" : "login")
    );

    // Already logged in? Skip straight to the library.
    apiRequest("/auth/me")
      .then(() => {
        localStorage.setItem("paperbloom-authed", "1");
        window.location.replace("./index.html");
      })
      .catch(() => localStorage.removeItem("paperbloom-authed"));

    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      submit.disabled = true;
      message.textContent = mode === "register" ? "Building your shelf…" : "Opening your bookshelf…";
      try {
        const payload = {
          email: document.getElementById("auth-email").value.trim(),
          password: password.value,
        };
        if (mode === "register") {
          payload.display_name =
            document.getElementById("auth-name").value.trim() || null;
        }
        await apiRequest(`/auth/${mode}`, {
          method: "POST",
          body: JSON.stringify(payload),
        });
        localStorage.setItem("paperbloom-authed", "1");
        window.location.replace("./index.html");
      } catch (error) {
        message.textContent = error.message || "Something went wrong. Try again.";
        submit.disabled = false;
      }
    });
    return;
  }

  // App pages: show who is logged in + a logout button in the sidebar.
  const sidebarNote = document.querySelector(".sidebar-note");
  const topbar = document.querySelector(".topbar");
  if (!sidebarNote && !topbar) return;

  apiRequest("/auth/me")
    .then((user) => {
      localStorage.setItem("paperbloom-authed", "1");
      const box = document.createElement("div");
      box.className = "auth-user-box";
      const label = document.createElement("p");
      label.textContent = `♡ ${user.display_name}`;
      const logout = document.createElement("button");
      logout.type = "button";
      logout.className = "auth-logout-button";
      logout.textContent = "Log out";
      logout.addEventListener("click", async () => {
        try { await apiRequest("/auth/logout", { method: "POST" }); } catch {}
          localStorage.removeItem("paperbloom-authed");
        localStorage.removeItem("paperbloom-authed");
        window.location.replace("./login.html");
      });
      box.append(label, logout);
      if (sidebarNote) sidebarNote.appendChild(box);
      if (topbar) {
        const topLogout = logout.cloneNode(true);
        topLogout.classList.add("auth-logout-topbar");
        topLogout.addEventListener("click", async () => {
          try { await apiRequest("/auth/logout", { method: "POST" }); } catch {}
          localStorage.removeItem("paperbloom-authed");
        localStorage.removeItem("paperbloom-authed");
          window.location.replace("./login.html");
        });
        topbar.appendChild(topLogout);
      }
    })
    .catch(() => {
      localStorage.removeItem("paperbloom-authed");
      window.location.replace("./login.html");
    });
})();
