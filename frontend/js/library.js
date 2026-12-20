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
      <div class="empty-state">
        <span class="empty-flower">✿</span>
        <h3>Opening your bookshelf…</h3>
        <p>Gathering your little collection.</p>
      </div>
    `;

    const entries = await getLibrary();

    if (countElement) countElement.textContent = entries.length;

    if (!entries.length) {
      container.innerHTML = `
        <div class="empty-state">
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

      const cover = validCover ? escapeHTML(rawCover) : "";

      return `
        <article class="book-card">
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
      <div class="empty-state">
        <h3>Couldn't open your bookshelf</h3>
        <p>Please check that the Paperbloom backend is running.</p>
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