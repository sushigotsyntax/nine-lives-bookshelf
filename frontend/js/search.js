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
const _searchCache = new Map();
let _searchAbort = null;
let _lastQuery = "";

let _userSearched = false;

async function searchOpenLibrary(query, { background = false } = {}) {
  const language = searchLanguage?.value || "";
  const cacheKey = language + "|" + query.toLowerCase().trim();
  if (_searchCache.has(cacheKey)) return _searchCache.get(cacheKey);
  // Background pre-warming must never abort (or be aborted by) a
  // search the user actually typed.
  let signal;
  if (!background) {
    _userSearched = true;
    _searchAbort?.abort();
    _searchAbort = new AbortController();
    signal = _searchAbort.signal;
  }
  const isbnMatch = query.trim().match(/^(?:isbn[:\s-]*)?([0-9][0-9\s-]{8,16}[0-9Xx])$/i);
  const isbn = isbnMatch ? isbnMatch[1].replace(/[^0-9Xx]/g, "") : "";
  const url = new URL("https://openlibrary.org/search.json");
  url.searchParams.set("q", isbn ? `isbn:${isbn}` : query);
  if (language) url.searchParams.set("language", language);
  url.searchParams.set(
    "fields",
    "key,title,author_name,isbn,cover_i,publisher,language,edition_count,ratings_count,want_to_read_count"
  );
  url.searchParams.set("limit", "40");

  const response = await fetch(url, { signal });

  if (!response.ok) {
    throw new Error(
      `Open Library search failed (${response.status}). Please try again.`
    );
  }

  const data = await response.json();
  const ranked = rankSearchResults(data.docs ?? [], query, language);
  _searchCache.set(cacheKey, ranked);
  // Editions enrich in the background; first paint never waits on them.
  // Pre-warmed queries skip enrichment: 12 queries x 8 edition fetches
  // would compete with the search the user actually typed.
  if (!background) {
    enrichWithEditions(ranked, language, query).then(() => {
      if (_lastQuery === query) renderSearchResults(ranked);
    });
  }
  return ranked;
}

const JUNK_TITLE = /\b(summary|summaries|workbook|journal|study guide|companion|analysis of|sparknotes|cliffsnotes|gradesaver|quicklet|book club|discussion guide|coloring|planner|modern critical interpretations|critical interpretations|annotated edition)\b/i;

function _normText(value) {
  // Unicode-aware: Hindi/Kannada/etc. titles must survive normalising,
  // not be stripped to empty strings.
  return String(value || "").toLowerCase().replace(/[^\p{L}\p{N} ]/gu, " ")
    .replace(/\s+/g, " ").trim();
}

// Open Library relevance buries the real book under summaries,
// workbooks and duplicate editions. Re-rank for "the book in my hand".
function rankSearchResults(docs, query, language = "") {
  const q = _normText(query);
  const qTokens = new Set(q.split(" ").filter((t) => t.length > 1));
  const scored = [];
  for (const doc of docs) {
    const title = _normText(doc.title);
    const author = _normText((doc.author_name || [])[0]);
    let score = 0;
    if (title === q) score += 100;
    else if (q && title.startsWith(q)) score += 60;
    else if (q && title.includes(q)) score += 40;
    for (const token of qTokens) {
      if (title.split(" ").some((w) => w.startsWith(token) && w !== token)) {
        score += 18;
      }
      if (title.split(" ").includes(token)) score += 25;
      if (author.split(" ").includes(token)) score += 15;
    }
    if (language) {
      const langs = doc.language || [];
      if (!langs.includes(language)) continue;
      // Small nudge only. A big specificity bonus let single-language
      // independently-published knockoffs (English-only, no readers)
      // outrank the real book, which lists many languages precisely
      // because it is widely translated. The edition step below is
      // what guarantees the copy shown is in the chosen language.
      score += Math.min(12, Math.round(24 / Math.max(langs.length, 1)));
      if (langs[0] === language) score += 6;
    }
    // Popularity: people usually search for the well-known book.
    score += Math.log10(1 + (doc.want_to_read_count || 0)) * 10;
    score += Math.log10(1 + (doc.ratings_count || 0)) * 6;
    score += Math.min(doc.edition_count || 0, 50) * 0.6;
    if (doc.cover_i) score += 5;
    if (doc.isbn?.length) score += 5;
    if (JUNK_TITLE.test(doc.title || "")) score -= 80;
    if ((doc.title || "").length > 80) score -= 10;
    scored.push({ doc, score, title });
  }
  // Dedupe after scoring so the best copy wins: Open Library carries
  // many same-title records (fake-author knockoffs of popular books,
  // reprints), and keeping the first seen buried the real one.
  const seen = new Set();
  const ranked = [];
  for (const entry of scored.sort((a, b) => b.score - a.score)) {
    if (seen.has(entry.title)) continue;
    seen.add(entry.title);
    ranked.push(entry.doc);
    if (ranked.length >= 12) break;
  }
  return ranked;
}
window.nlbRankSearchResults = rankSearchResults;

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
// A shelf holds a specific edition: its title, language, publisher,
// year and ISBN. Resolve the best matching edition per work.
async function enrichWithEditions(docs, language, query) {
  const wanted = language || "eng";
  await Promise.all(docs.slice(0, 8).map(async (doc) => {
    if (!doc.key) return;
    try {
      const res = await fetch(
        `https://openlibrary.org${doc.key}/editions.json?limit=50`
      );
      if (!res.ok) return;
      const entries = (await res.json()).entries || [];
      const qTokens = _normText(query).split(" ");
      let best = null, bestScore = -1;
      for (const e of entries) {
        const langs = (e.languages || []).map((l) => l.key.split("/").pop());
        let score = 0;
        if (langs.includes(wanted)) score += 50;
        else if (language) continue;
        if (e.isbn_13?.length) score += 25;
        else if (e.isbn_10?.length) score += 10;
        if (e.covers?.length) score += 10;
        if (e.publishers?.length) score += 8;
        const year = Number((e.publish_date || "").match(/\d{4}/)?.[0] || 0);
        if (year >= 1980) score += 6;
        else if (year && year < 1900) score -= 25;
        else if (year && year < 1950) score -= 10;
        const t = _normText(e.title);
        for (const token of qTokens) if (t.split(" ").includes(token)) score += 6;
        // The edition should be the book itself, not a graphic-history
        // volume or box set hanging off the same work record.
        const workTitle = _normText(doc.title);
        if (t === workTitle) score += 18;
        else if (workTitle && t.startsWith(workTitle)) score += 8;
        if (/\b(graphic|volume|box set|collection)\b/i.test(e.title || "")
            && !/\b(graphic|volume|box|collection)\b/i.test(query)) score -= 15;
        if (/independently published|createspace/i.test((e.publishers || [])[0] || "")) score -= 25;
        if (score > bestScore) { bestScore = score; best = e; }
      }
      if (best) {
        doc.edition = {
          title: best.title,
          publisher: (best.publishers || [])[0] || "",
          year: (best.publish_date || "").match(/\d{4}/)?.[0] || "",
          isbn: (best.isbn_13 || best.isbn_10 || [])[0] || "",
          cover: best.covers?.[0] || null,
          language: (best.languages || [])
            .map((l) => l.key.split("/").pop())[0] || "",
        };
      }
    } catch { /* work-level result still usable */ }
  }));
}

function getBookDetails(item) {
  const isbnList = item.isbn ?? [];

  const isbn13 = isbnList.find((isbn) => isbn.length === 13);
  const isbn10 = isbnList.find((isbn) => isbn.length === 10);

  const coverUrl = item.cover_i
    ? `https://covers.openlibrary.org/b/id/${item.cover_i}-M.jpg`
    : "";

  const ed = item.edition || {};
  return {
    title: ed.title ?? item.title ?? "Untitled",
    author: (item.author_name ?? []).join(", ") || "Unknown author",
    isbn: ed.isbn || isbn13 || isbn10 || "",
    cover_url: ed.cover
      ? `https://covers.openlibrary.org/b/id/${ed.cover}-M.jpg`
      : coverUrl,
    publisher: ed.publisher || (item.publisher ?? [])[0] || "",
  };
}

let _ownedCache = null;
async function getOwnedIsbns() {
  if (_ownedCache) return _ownedCache;
  try {
    const entries = await getLibrary();
    _ownedCache = new Set(
      entries.map((entry) => (entry.book?.isbn || "").replace(/[^0-9Xx]/g, ""))
        .filter(Boolean)
    );
    return _ownedCache;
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
          <p class="book-language">${escapeSearchHTML(
            [
              item.edition?.language
                ? (LANGUAGE_NAMES[item.edition.language] || item.edition.language)
                : "",
              item.edition?.publisher || "",
              item.edition?.year || "",
            ].filter(Boolean).join(" · ")
          )}</p>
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
  _lastQuery = query;
  if (searchMessage) searchMessage.hidden = true;

  searchResults.innerHTML = `
    <div class="empty-state">
      <p>Searching the shelves… ✿</p>
    </div>
  `;

  try {
    // Shelf check runs alongside the search, not after it.
    let [items] = await Promise.all([
      searchOpenLibrary(query),
      getOwnedIsbns(),
    ]);
    const isbnOnly = query.trim().replace(/^isbn[:\s-]*/i, "").replace(/[^0-9Xx]/g, "");
    if (!items.length && /^97[89]\d{10}$|^\d{9}[\dXx]$/.test(isbnOnly)) {
      items = await googleBooksIsbn(isbnOnly).catch(() => []);
      if (!items.length) {
        // Not in any catalogue: prefill manual add with the ISBN.
        const isbnInput = document.getElementById("manual-isbn");
        if (isbnInput) isbnInput.value = isbnOnly;
        document.querySelector(".manual-add")?.setAttribute("open", "");
        showSearchMessage(
          "That ISBN isn't in the catalogue yet — add it by hand below, ISBN filled in for you ♡",
          "info"
        );
      }
    }
    await renderSearchResults(items);
  } catch (error) {
    if (error.name === "AbortError") return; // newer search took over
    console.error(error);
    searchResults.innerHTML = `
      <div class="empty-state">
        <h3>Couldn't find those books</h3>
        <p>Check your internet connection and try again.</p>
      </div>
    `;
  }
}

async function googleBooksIsbn(isbn) {
  const res = await fetch(
    `https://www.googleapis.com/books/v1/volumes?q=isbn:${isbn}`
  );
  if (!res.ok) return [];
  const data = await res.json();
  return (data.items || []).map((item) => {
    const v = item.volumeInfo || {};
    return {
      title: v.title || "Untitled",
      author_name: v.authors || [],
      isbn: [isbn],
      publisher: v.publisher ? [v.publisher] : [],
      language: v.language ? [v.language.slice(0, 3)] : [],
      _edition: {
        title: v.title || "Untitled",
        publisher: v.publisher || "",
        year: (v.publishedDate || "").slice(0, 4),
        isbn,
        cover: (v.imageLinks?.thumbnail || "").replace("http://", "https://"),
        languageName: "",
      },
    };
  });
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
  let _typeTimer;
  searchInput.addEventListener("input", () => {
    clearTimeout(_typeTimer);
    const query = searchInput.value.trim();
    if (query.length < 3) return;
    _typeTimer = setTimeout(() => performSearch(query), 450);
  });
}


// Pre-warm the cache with books people most often shelve, so those
// searches feel instant. Runs idle, never blocks typing.
const POPULAR_QUERIES = [
  "atomic habits", "the alchemist", "ikigai", "sapiens",
  "the psychology of money", "harry potter", "1984 orwell",
  "the subtle art of not giving a fuck", "deep work",
  "the midnight library", "educated tara westover", "becoming michelle obama",
];
if ("requestIdleCallback" in window) {
  requestIdleCallback(() => {
    POPULAR_QUERIES.reduce(
      (chain, q) => chain.then(() => {
        // Stop the moment she searches herself; her query wins.
        if (_userSearched) return;
        return searchOpenLibrary(q, { background: true }).catch(() => {});
      }),
      Promise.resolve()
    );
  }, { timeout: 4000 });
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
