/**
 * Cover-photo recognition.
 *
 * Photograph (or upload) a book cover -> OCR in the browser with
 * Tesseract.js (lazy-loaded from CDN only when used, so the app shell
 * stays light) -> extract likely title/author lines -> search Open
 * Library with several candidate queries -> rank results by how well
 * their title/author match the OCR text -> show best matches through
 * the normal search results (ownership check + Add included).
 */
(function () {
  const STOP = new Set(["the","a","an","and","of","by","to","in","on","for",
    "with","edition","novel","book","books","press","publishing","publisher",
    "international","bestseller","author","new","york","times"]);

  function tokens(text) {
    return String(text || "").toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ").split(/\s+/)
      .filter((t) => t.length > 1);
  }

  function meaningfulTokens(text) {
    return tokens(text).filter((t) => !STOP.has(t));
  }

  /** Candidate search queries from raw OCR text, best guesses first. */
  function extractCandidates(ocrText) {
    const lines = String(ocrText || "").split(/\n+/)
      .map((l) => l.replace(/[|_~^`]+/g, " ").replace(/\s+/g, " ").trim())
      .filter((l) => {
        const letters = l.replace(/[^A-Za-z]/g, "").length;
        return letters >= 3 && letters / Math.max(l.length, 1) > 0.55;
      });
    // Longest meaningful lines are usually title/author.
    const ranked = [...lines].sort(
      (a, b) => meaningfulTokens(b).length - meaningfulTokens(a).length
    );
    const candidates = [];
    const push = (q) => {
      q = q.trim();
      if (q && !candidates.some((c) => c.toLowerCase() === q.toLowerCase())) {
        candidates.push(q);
      }
    };
    ranked.slice(0, 3).forEach(push);
    if (ranked.length >= 2) push(`${ranked[0]} ${ranked[1]}`);
    // All meaningful words as a last-resort bag-of-words query.
    push(meaningfulTokens(ocrText).slice(0, 8).join(" "));
    return candidates.slice(0, 4);
  }

  /** Score an Open Library doc against the OCR text (higher = better). */
  function scoreDoc(doc, ocrText) {
    const ocr = new Set(meaningfulTokens(ocrText));
    if (!ocr.size) return 0;
    const titleTokens = meaningfulTokens(doc.title || "");
    const authorTokens = meaningfulTokens((doc.author_name || []).join(" "));
    let score = 0;
    titleTokens.forEach((t) => { if (ocr.has(t)) score += 3; });
    authorTokens.forEach((t) => { if (ocr.has(t)) score += 2; });
    if (titleTokens.length) {
      const covered = titleTokens.filter((t) => ocr.has(t)).length;
      score += (covered / titleTokens.length) * 4; // full-title match bonus
    }
    if (doc.cover_i) score += 0.5;
    return score;
  }

  function rankDocs(docs, ocrText) {
    const seen = new Set();
    return docs
      .filter((d) => {
        const key = `${(d.title || "").toLowerCase()}|${(d.author_name || [])[0] || ""}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .map((d) => ({ doc: d, score: scoreDoc(d, ocrText) }))
      .filter((r) => r.score > 0)
      .sort((a, b) => b.score - a.score)
      .map((r) => r.doc);
  }

  /**
   * Candidates from Tesseract's line data: on a cover, the title is
   * physically the biggest text, so line height is a strong signal.
   */
  function candidatesFromOcrData(data) {
    const lines = (data?.lines || [])
      .map((l) => ({
        text: (l.text || "").replace(/\s+/g, " ").trim(),
        height: l.bbox ? l.bbox.y1 - l.bbox.y0 : 0,
        confidence: l.confidence || 0,
      }))
      .filter((l) => l.text.replace(/[^A-Za-z]/g, "").length >= 3 && l.confidence > 35)
      .sort((a, b) => b.height - a.height);
    if (!lines.length) return extractCandidates(data?.text || "");
    const candidates = [];
    const push = (q) => {
      q = q.trim();
      if (q && !candidates.some((c) => c.toLowerCase() === q.toLowerCase())) {
        candidates.push(q);
      }
    };
    push(lines[0].text);
    if (lines[1]) push(`${lines[0].text} ${lines[1].text}`);
    lines.slice(1, 3).forEach((l) => push(l.text));
    extractCandidates(data.text || "").forEach(push);
    return candidates.slice(0, 4);
  }

  // Pure helpers, exposed for tests/debugging.
  window.nlbCoverMatch = {
    extractCandidates, candidatesFromOcrData, scoreDoc, rankDocs,
  };

  const coverButton = document.getElementById("cover-button");
  const modal = document.getElementById("scanner-modal");
  const status = document.getElementById("scanner-status");
  const fileInput = document.getElementById("cover-file-input");
  const preview = document.getElementById("cover-preview");
  const searchInput = document.getElementById("book-search-input");
  if (!coverButton || !modal || !fileInput) return;

  let tesseractLoading = null;
  function loadTesseract() {
    if (window.Tesseract) return Promise.resolve();
    if (!tesseractLoading) {
      tesseractLoading = new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.src =
          "https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js";
        script.onload = resolve;
        script.onerror = () => reject(new Error("OCR library failed to load"));
        document.head.appendChild(script);
      });
    }
    return tesseractLoading;
  }

  /** Grayscale + contrast + upscale: OCR reads covers far better this way. */
  async function preprocess(file) {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(2, 1600 / Math.max(bitmap.width, 1)) || 1;
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const ctx = canvas.getContext("2d");
    ctx.filter = "grayscale(1) contrast(1.35) brightness(1.05)";
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return canvas;
  }

  async function recogniseCover(file) {
    modal.hidden = false;
    preview.src = URL.createObjectURL(file);
    preview.hidden = false;
    status.textContent = "Reading the cover… (first time downloads the OCR engine)";

    try {
      await loadTesseract();
      const image = await preprocess(file).catch(() => file);
      const { data } = await window.Tesseract.recognize(image, "eng", {
        // All engine assets from jsDelivr: the default language-data
        // host is blocked by our CSP and the download hangs forever.
        workerPath:
          "https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/worker.min.js",
        corePath:
          "https://cdn.jsdelivr.net/npm/tesseract.js-core@5.1.0",
        langPath:
          "https://cdn.jsdelivr.net/npm/@tesseract.js-data/eng@1.0.0/4.0.0_best_int",
        logger: (m) => {
          if (m.status === "recognizing text") {
            status.textContent = `Reading the cover… ${Math.round(m.progress * 100)}%`;
          }
        },
      });
      const ocrText = (data.text || "").trim();
      const candidates = candidatesFromOcrData(data);
      if (!candidates.length) {
        status.textContent =
          "Couldn't read text on that cover. Try a straighter, brighter photo — or type the title.";
        return;
      }
      status.textContent = `I read: “${candidates[0]}” — finding the best match…`;
      if (searchInput) searchInput.value = candidates[0];

      const allDocs = [];
      for (const query of candidates) {
        try {
          allDocs.push(...await window.nlbSearchOpenLibrary(query));
        } catch { /* try next candidate */ }
        if (allDocs.length >= 24) break;
      }
      const ranked = rankDocs(allDocs, ocrText).slice(0, 12);
      modal.hidden = true;
      if (!ranked.length) {
        if (window.nlbSearch) window.nlbSearch(candidates[0]);
        return;
      }
      await window.nlbRenderResults(ranked);
      document.getElementById("search-results")
        ?.scrollIntoView({ behavior: "smooth", block: "start" });
    } catch (error) {
      console.error("Cover recognition failed:", error);
      status.textContent =
        "Cover reading failed — check your connection, or type the title instead.";
    }
  }

  coverButton.addEventListener("click", () => fileInput.click());
  fileInput.addEventListener("change", () => {
    const file = fileInput.files?.[0];
    fileInput.value = "";
    if (file) recogniseCover(file);
  });
})();
