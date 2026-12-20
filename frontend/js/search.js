const searchForm = document.getElementById("book-search-form");
const searchInput = document.getElementById("book-search-input");
const searchResults = document.getElementById("search-results");
const searchMessage = document.getElementById("search-message");
const searchLanguage = document.getElementById("search-language");

const LANGUAGE_NAMES = {
  eng: "English", hin: "Hindi", urd: "Urdu", ben: "Bengali",
  tam: "Tamil", tel: "Telugu", mar: "Marathi", guj: "Gujarati",
  pan: "Punjabi", kan: "Kannada", mal: "Malayalam", san: "Sanskrit",
  fre: "French", ger: "German", spa: "Spanish", jpn: "Japanese",
  kor: "Korean",
};

if (searchLanguage) {
  searchLanguage.value = localStorage.getItem("nlb-search-language") || "";
  searchLanguage.addEventListener("change", () => {
    localStorage.setItem("nlb-search-language", searchLanguage.value);
    if (searchInput && searchInput.value.trim()) {
      searchForm?.requestSubmit();
    }
  });
}

// Search Open Library instead of Google Books.
async function searchOpenLibrary(query) {
  const url = new URL("https://openlibrary.org/search.json");

  url.searchParams.set("q", query);
  const language = searchLanguage?.value || "";
  if (language) url.searchParams.set("language", language);
  url.searchParams.set(
    "fields",
    "title,author_name,isbn,cover_i,publisher,language"
  );
  url.searchParams.set("limit", "12");

  const response = await fetch(url);

  if (!response.ok) {
    throw new Error(
      `Open Library search failed (${response.status}). Please try again.`
    );
  }

  const data = await response.json();
  return data.docs ?? [];
}

function escapeSearchHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character]);
}

let searchMessageTimeout;

function showSearchMessage(message, type = "info") {
  if (!searchMessage) return;

  clearTimeout(searchMessageTimeout);

  const textElement = searchMessage.querySelector(".search-message-text");
  if (textElement) {
    textElement.textContent = message;
  }

  searchMessage.className = `search-message ${type}`;
  searchMessage.hidden = false;

  searchMessageTimeout = setTimeout(() => {
    searchMessage.hidden = true;
  }, 4000);
}

searchMessage?.querySelector(".search-message-close")
  ?.addEventListener("click", () => {
    clearTimeout(searchMessageTimeout);
    searchMessage.hidden = true;
  });

// Convert Open Library data into Nine Lives Bookshelf's existing book format.
function getBookDetails(item) {
  const isbnList = item.isbn ?? [];

  const isbn13 = isbnList.find((isbn) => isbn.length === 13);
  const isbn10 = isbnList.find((isbn) => isbn.length === 10);

  const coverUrl = item.cover_i
    ? `https://covers.openlibrary.org/b/id/${item.cover_i}-M.jpg`
    : "";

  return {
    title: item.title ?? "Untitled",
    author: (item.author_name ?? []).join(", ") || "Unknown author",
    isbn: isbn13 ?? isbn10 ?? "",
    cover_url: coverUrl,
    publisher: (item.publisher ?? [])[0] ?? "",
  };
}

async function getOwnedIsbns() {
  try {
    const entries = await getLibrary();
    return new Set(
      entries.map((entry) => (entry.book?.isbn || "").replace(/[^0-9Xx]/g, ""))
        .filter(Boolean)
    );
  } catch {
    return new Set(); // ownership check is a nicety, never block search
  }
}

async function renderSearchResults(items) {
  if (!searchResults) return;

  if (!items.length) {
    searchResults.innerHTML = `
      <div class="empty-state">
        <h3>No books found</h3>
        <p>Try another title, author, or ISBN — or clear the language filter.</p>
      </div>
    `;
    return;
  }

  const ownedIsbns = await getOwnedIsbns();

  searchResults.innerHTML = items.map((item, index) => {
    const book = getBookDetails(item);
    const owned = book.isbn && ownedIsbns.has(book.isbn.replace(/[^0-9Xx]/g, ""));

    return `
      <article class="book-card search-book-card">
        <div class="book-cover">
          ${
            book.cover_url
              ? `<img
                   src="${escapeSearchHTML(book.cover_url)}"
                   alt="Cover of ${escapeSearchHTML(book.title)}"
                   loading="lazy"
                   onerror="this.style.display='none'; this.nextElementSibling.style.display='flex';"
                 >
                 <div class="cover-placeholder" style="display:none">✿</div>`
              : `<div class="cover-placeholder">✿</div>`
          }
        </div>

        <div class="book-info">
          <h3>${escapeSearchHTML(book.title)}</h3>
          <p>${escapeSearchHTML(book.author)}</p>
          ${item.language?.length ? `<p class="book-language">${escapeSearchHTML(
            [...new Set(item.language)]
              .map((code) => LANGUAGE_NAMES[code] || code)
              .slice(0, 3).join(" · ")
          )}</p>` : ""}
          <button
            class="primary-button"
            type="button"
            data-add-book="${index}"
            ${owned ? "disabled" : ""}
          >
            ${owned ? "Already on your shelf ♡" : "Add to my shelf"}
          </button>
        </div>
      </article>
    `;
  }).join("");

  searchResults.querySelectorAll("[data-add-book]").forEach((button) => {
    button.addEventListener("click", async () => {
      const item = items[Number(button.dataset.addBook)];
      const book = getBookDetails(item);

      button.disabled = true;
      button.textContent = "Adding…";

      try {
        await addBookToLibrary(book);
        button.textContent = "Added ✓";

        if (typeof loadLibrary === "function") {
          await loadLibrary();
        }
      } catch (error) {
        button.disabled = false;
        button.textContent = "Add to my shelf";

        const message = error.message || "Couldn't add this book.";
        const isDuplicate = /already on your shelf/i.test(message);

        showSearchMessage(
          isDuplicate
            ? "This little book is already on your shelf ♡"
            : message,
          isDuplicate ? "info" : "error"
        );
      }
    });
  });
}

async function performSearch(query) {
  if (!searchResults) return;
  if (searchMessage) searchMessage.hidden = true;

  searchResults.innerHTML = `
    <div class="empty-state">
      <p>Searching the shelves… ✿</p>
    </div>
  `;

  try {
    const items = await searchOpenLibrary(query);
    await renderSearchResults(items);
  } catch (error) {
    console.error(error);
    searchResults.innerHTML = `
      <div class="empty-state">
        <h3>Couldn't find those books</h3>
        <p>Check your internet connection and try again.</p>
      </div>
    `;
  }
}

// Used by scanner.js after a barcode decode.
window.nlbSearch = performSearch;
window.nlbSearchOpenLibrary = searchOpenLibrary;
window.nlbRenderResults = renderSearchResults;

if (searchForm && searchInput && searchResults) {
  searchForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const query = searchInput.value.trim();
    if (query) performSearch(query);
  });
}


document.getElementById("manual-add-form")?.addEventListener("submit", async (event) => {
  event.preventDefault();
  const message = document.getElementById("manual-add-message");
  const book = {
    title: document.getElementById("manual-title").value.trim(),
    author: document.getElementById("manual-author").value.trim() || null,
    isbn: document.getElementById("manual-isbn").value.replace(/[^0-9Xx]/g, "") || null,
    cover_url: null,
    publisher: null,
  };
  try {
    await addBookToLibrary(book);
    message.textContent = `“${book.title}” is on your shelf ♡`;
    event.target.reset();
  } catch (error) {
    message.textContent = error.message || "Couldn't add that book.";
  }
});
