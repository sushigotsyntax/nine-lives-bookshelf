const deleteModal = document.getElementById("delete-modal");
const cancelDeleteButton = document.getElementById("cancel-delete");
const confirmDeleteButton = document.getElementById("confirm-delete");

let pendingEntryId = null;

function openDeleteModal(entryId) {
  pendingEntryId = entryId;
  deleteModal.hidden = false;
  cancelDeleteButton.focus();
}

function closeDeleteModal() {
  deleteModal.hidden = true;
  pendingEntryId = null;
  confirmDeleteButton.disabled = false;
  confirmDeleteButton.textContent = "Remove book";
}

cancelDeleteButton?.addEventListener("click", closeDeleteModal);

deleteModal?.querySelector(".delete-modal-backdrop")
  ?.addEventListener("click", closeDeleteModal);

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && deleteModal && !deleteModal.hidden) {
    closeDeleteModal();
  }
});

confirmDeleteButton?.addEventListener("click", async () => {
  if (pendingEntryId === null) return;

  const entryId = pendingEntryId;

  confirmDeleteButton.disabled = true;
  confirmDeleteButton.textContent = "Removing...";

  try {
    await removeBookFromLibrary(entryId);
    closeDeleteModal();
    await loadLibrary();
  } catch (error) {
    console.error("Could not remove book:", error);
    confirmDeleteButton.disabled = false;
    confirmDeleteButton.textContent = "Try again";
  }
});

async function loadLibrary() {
  const recentBooks = document.getElementById("recent-books");
  const libraryBooks = document.getElementById("library-books");
  const totalBooks = document.getElementById("total-books");
  const libraryCount = document.getElementById("library-count");

  const container = libraryBooks || recentBooks;
  if (!container) return;

  const isFullLibrary = Boolean(libraryBooks);
  const countElement = libraryCount || totalBooks;

  try {
    container.innerHTML = `
      <div class="empty-state"><img class="pixel-icon-lg pixel-bob" src="./assets/pixel/pixel-paw.png" alt="" />
        <span class="empty-flower">✿</span>
        <h3>Opening your bookshelf…</h3>
        <p>Gathering your little collection.</p>
      </div>
    `;

    const entries = await getLibrary();
    window.__shelfEntries = entries;

    if (countElement) countElement.textContent = entries.length;

    if (!entries.length) {
      container.innerHTML = `
        <div class="empty-state"><img class="pixel-icon-lg pixel-bob" src="./assets/pixel/pixel-paw.png" alt="" />
          <span class="empty-flower">✿</span>
          <h3>Your shelf is empty — for now ♡</h3>
          <p>Add a book you own and it will live here, so you never buy it twice.</p>
          <a class="text-link" href="./search.html">
            Add your first book →
          </a>
        </div>
      `;
      return;
    }

    const booksToShow = isFullLibrary ? entries : entries.slice(0, 6);

    container.innerHTML = booksToShow.map((entry) => {
      const book = entry.book ?? entry;
      const title = escapeHTML(book.title || "Untitled");
      const author = escapeHTML(book.author || "Unknown author");

      const rawCover = book.cover_url || "";
      const validCover =
        /^https?:\/\//i.test(rawCover) &&
        !/example\.com/i.test(rawCover);

      const isbnCover = book.isbn
        ? `https://covers.openlibrary.org/b/isbn/${book.isbn.replace(/[^0-9Xx]/g, "")}-M.jpg`
        : "";
      const cover = validCover ? escapeHTML(rawCover) : escapeHTML(isbnCover);

      return `
        <article class="book-card" data-entry-id="${entry.id}" tabindex="0" role="button" aria-label="Details for ${title}">
          <div class="book-cover">
            ${
              cover
                ? `
                  <img
                    src="${cover}"
                    alt="Cover of ${title}"
                    loading="lazy"
                    onerror="
                      this.hidden = true;
                      this.nextElementSibling.hidden = false;
                    "
                  >
                  <div class="cover-placeholder" hidden>✿</div>
                `
                : `<div class="cover-placeholder">✿</div>`
            }
          </div>
          <div class="book-info">
            <h3>${title}</h3>
            <p>${author}</p>
            ${isFullLibrary ? `
  <button
    class="remove-book-button"
    type="button"
    data-entry-id="${entry.id}"
  >
    Remove from shelf
  </button>
` : ""}
          </div>
        </article>
      `;
    }).join("");

    if (isFullLibrary) {
  container.querySelectorAll(".remove-book-button").forEach((button) => {
    button.addEventListener("click", () => {
      openDeleteModal(button.dataset.entryId);
    });
  });
}

  } catch (error) {
    console.error("Could not load library:", error);

    if (countElement) countElement.textContent = "—";

    container.innerHTML = `
      <div class="empty-state"><img class="pixel-icon-lg pixel-bob" src="./assets/pixel/pixel-paw.png" alt="" />
        <h3>Couldn't open your bookshelf</h3>
        <p>Please check that the Nine Lives Bookshelf backend is running.</p>
        <button class="primary-button" id="retry-library" type="button">
          Try again →
        </button>
      </div>
    `;

    document.getElementById("retry-library")
      ?.addEventListener("click", loadLibrary);
  }
}

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character]);
}

document.addEventListener("DOMContentLoaded", loadLibrary);

  // ---- Shelf tools: search, sort, export, book details ----
  (function shelfTools() {
    const searchInput = document.getElementById("shelf-search");
    const sortSelect = document.getElementById("shelf-sort");
    const exportButton = document.getElementById("shelf-export");
    const container = document.getElementById("library-books");
    if (!container) return;

    function visibleEntries() {
      let entries = [...(window.__shelfEntries || [])];
      const q = (searchInput?.value || "").trim().toLowerCase();
      if (q) {
        entries = entries.filter((e) =>
          `${e.book?.title || ""} ${e.book?.author || ""} ${e.book?.isbn || ""}`
            .toLowerCase().includes(q));
      }
      const sort = sortSelect?.value || "recent";
      if (sort === "title") {
        entries.sort((a, b) => (a.book?.title || "").localeCompare(b.book?.title || ""));
      } else if (sort === "author") {
        entries.sort((a, b) => (a.book?.author || "").localeCompare(b.book?.author || ""));
      }
      return entries;
    }

    function renderShelf() {
      const entries = visibleEntries();
      const count = document.getElementById("library-count");
      if (count) count.textContent = (window.__shelfEntries || []).length;
      if (!entries.length) {
        container.innerHTML = `
          <div class="empty-state"><img class="pixel-icon-lg pixel-bob" src="./assets/pixel/pixel-paw.png" alt="" />
            <span class="empty-flower">✿</span>
            <h3>${(window.__shelfEntries || []).length ? "Nothing on your shelf matches" : "Your shelf is empty — for now ♡"}</h3>
            <p>${(window.__shelfEntries || []).length ? "Try another title or author." : "Add a book you own and it will live here."}</p>
          </div>`;
        return;
      }
      container.innerHTML = entries.map((entry) => {
        const book = entry.book ?? entry;
        const title = escapeHTML(book.title || "Untitled");
        const author = escapeHTML(book.author || "Unknown author");
        const cover = /^https?:\/\//i.test(book.cover_url || "")
          ? escapeHTML(book.cover_url)
          : (book.isbn
              ? `https://covers.openlibrary.org/b/isbn/${book.isbn.replace(/[^0-9Xx]/g, "")}-M.jpg`
              : "");
        return `
          <article class="book-card" data-entry-id="${entry.id}" tabindex="0"
                   role="button" aria-label="Details for ${title}">
            <div class="book-cover">
              ${cover
                ? `<img src="${cover}" alt="Cover of ${title}" loading="lazy"
                     onerror="this.hidden=true;this.nextElementSibling.hidden=false;">
                   <div class="cover-placeholder" hidden>✿</div>`
                : `<div class="cover-placeholder">✿</div>`}
            </div>
            <div class="book-info"><h3>${title}</h3><p>${author}</p>
              <button class="remove-book-button" type="button"
                      data-entry-id="${entry.id}">Remove from shelf</button>
            </div>
          </article>`;
      }).join("");
      container.querySelectorAll(".remove-book-button").forEach((button) => {
        button.addEventListener("click", (event) => {
          event.stopPropagation();
          openDeleteModal(button.dataset.entryId);
        });
      });
    }
  
    searchInput?.addEventListener("input", renderShelf);
    sortSelect?.addEventListener("change", renderShelf);

    exportButton?.addEventListener("click", () => {
      const rows = [["title","author","isbn","publisher","date_added"]];
      (window.__shelfEntries || []).forEach((e) => rows.push([
        e.book?.title || "", e.book?.author || "", e.book?.isbn || "",
        e.book?.publisher || "", e.date_added || "",
      ]));
      const csv = rows.map((r) =>
        r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\n");
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
      a.download = "nine-lives-bookshelf.csv";
      a.click();
      URL.revokeObjectURL(a.href);
    });

    // Book details modal
    const modal = document.getElementById("book-modal");
    if (modal) {
      let currentEntryId = null;
      const close = () => { modal.hidden = true; };
      document.getElementById("book-modal-close")?.addEventListener("click", close);
      document.getElementById("book-modal-backdrop")?.addEventListener("click", close);
      document.getElementById("book-modal-remove")?.addEventListener("click", () => {
        close();
        if (currentEntryId !== null) openDeleteModal(currentEntryId);
      });
      container.addEventListener("click", (event) => {
        const card = event.target.closest(".book-card[data-entry-id]");
        if (!card || event.target.closest(".remove-book-button")) return;
        const entry = (window.__shelfEntries || [])
          .find((e) => String(e.id) === card.dataset.entryId);
        if (!entry) return;
        currentEntryId = entry.id;
        const book = entry.book ?? entry;
        document.getElementById("book-modal-title").textContent = book.title || "Untitled";
        document.getElementById("book-modal-author").textContent = book.author || "";
        document.getElementById("book-modal-isbn").textContent = book.isbn || "—";
        document.getElementById("book-modal-publisher").textContent = book.publisher || "—";
        document.getElementById("book-modal-added").textContent = entry.date_added
          ? new Date(entry.date_added).toLocaleDateString() : "—";
        const cover = document.getElementById("book-modal-cover");
        if (/^https?:\/\//i.test(book.cover_url || "")) {
          cover.src = book.cover_url; cover.hidden = false;
        } else { cover.hidden = true; }
        modal.hidden = false;
      });
    }
  })();
