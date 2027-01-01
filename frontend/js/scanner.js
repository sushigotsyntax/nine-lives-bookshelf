/**
 * ISBN barcode scanner.
 *
 * Camera decoding via ZXing (html5-qrcode failed to decode on iOS). A decoded EAN-13 starting 978/979 is
 * the book's ISBN-13; after checksum validation it runs through the
 * exact same search -> ownership check -> add flow as typing it.
 */
(function () {
  const scanButton = document.getElementById("scan-button");
  const modal = document.getElementById("scanner-modal");
  const closeButton = document.getElementById("scanner-close");
  const backdrop = document.getElementById("scanner-backdrop");
  const status = document.getElementById("scanner-status");
  const searchInput = document.getElementById("book-search-input");
  if (!scanButton || !modal) return;

  let scanner = null;
  let scanning = false;

  function isValidIsbn13(code) {
    if (!/^97[89]\d{10}$/.test(code)) return false;
    let sum = 0;
    for (let i = 0; i < 13; i++) {
      sum += Number(code[i]) * (i % 2 === 0 ? 1 : 3);
    }
    return sum % 10 === 0;
  }

  function isValidIsbn10(code) {
    if (!/^\d{9}[\dX]$/.test(code)) return false;
    let sum = 0;
    for (let i = 0; i < 10; i++) {
      sum += (10 - i) * (code[i] === "X" ? 10 : Number(code[i]));
    }
    return sum % 11 === 0;
  }

  function normaliseScannedCode(raw) {
    const code = String(raw || "").replace(/[^0-9Xx]/g, "").toUpperCase();
    if (isValidIsbn13(code) || isValidIsbn10(code)) return code;
    return null;
  }

  // Exposed for tests / debugging.
  window.nlbNormaliseIsbn = normaliseScannedCode;

  async function stopScanner() {
    scanning = false;
    if (scanner) {
      try { scanner.reset(); } catch { /* already stopped */ }
      scanner = null;
    }
    modal.hidden = true;
  }

  async function onDecoded(decodedText) {
    const isbn = normaliseScannedCode(decodedText);
    if (!isbn) {
      status.textContent = "That barcode isn't a book ISBN — try the one on the back cover.";
      return; // keep scanning
    }
    await stopScanner();
    if (searchInput) searchInput.value = isbn;
    if (typeof window.nlbSearch === "function") {
      window.nlbSearch(isbn);
    }
  }

  async function startScanner() {
    modal.hidden = false;
    const readerEl = document.getElementById("scanner-reader");
    readerEl.hidden = false;
    const preview = document.getElementById("cover-preview");
    if (preview) preview.hidden = true;
    status.textContent = "Starting camera…";

    if (typeof ZXing === "undefined") {
      try {
        await new Promise((resolve, reject) => {
          const script = document.createElement("script");
          script.src =
            "https://cdn.jsdelivr.net/npm/@zxing/library@0.21.3/umd/index.min.js";
          script.onload = resolve;
          script.onerror = reject;
          document.head.appendChild(script);
        });
      } catch {
        status.textContent = "Scanner couldn't load. You can type the ISBN instead.";
        return;
      }
    }
    if (!window.isSecureContext) {
      status.textContent = "Camera needs HTTPS (or localhost). You can type the ISBN instead.";
      return;
    }

    readerEl.innerHTML = '<video id="scanner-video" playsinline muted></video>';
    const hints = new Map();
    hints.set(ZXing.DecodeHintType.POSSIBLE_FORMATS, [
      ZXing.BarcodeFormat.EAN_13,
      ZXing.BarcodeFormat.EAN_8,
      ZXing.BarcodeFormat.UPC_A,
      ZXing.BarcodeFormat.UPC_E,
    ]);
    hints.set(ZXing.DecodeHintType.TRY_HARDER, true);
    scanner = new ZXing.BrowserMultiFormatReader(hints, 200);
    try {
      scanning = true;
      status.textContent = "Looking for a barcode…";
      await scanner.decodeFromConstraints(
        { video: { facingMode: "environment",
                   width: { ideal: 1920 }, height: { ideal: 1080 } } },
        "scanner-video",
        (result) => { if (result && scanning) onDecoded(result.getText()); }
      );
    } catch (error) {
      scanning = false;
      console.error("Scanner failed:", error);
      status.textContent =
        "Couldn't open the camera — check camera permission, or type the ISBN instead.";
    }
  }

  scanButton.addEventListener("click", startScanner);
  document.getElementById("barcode-button")
    ?.addEventListener("click", startScanner);
  document.getElementById("cover-again-button")?.addEventListener("click", () => {
    document.getElementById("cover-file-input")?.click();
  });
  closeButton?.addEventListener("click", stopScanner);
  backdrop?.addEventListener("click", stopScanner);
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !modal.hidden) stopScanner();
  });
})();
