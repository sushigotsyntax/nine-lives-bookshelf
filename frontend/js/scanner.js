/**
 * ISBN barcode scanner.
 *
 * Camera decoding via vendored html5-qrcode (works in iOS Safari, which
 * has no native BarcodeDetector). A decoded EAN-13 starting 978/979 is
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
    if (scanner && scanning) {
      scanning = false;
      try { await scanner.stop(); } catch { /* already stopped */ }
      try { scanner.clear(); } catch { /* nothing to clear */ }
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
    document.getElementById("scanner-reader").hidden = false;
    const preview = document.getElementById("cover-preview");
    if (preview) preview.hidden = true;
    status.textContent = "Starting camera…";

    if (typeof Html5Qrcode === "undefined") {
      // Lazy-load the 375KB decoder only when scanning is requested.
      try {
        await new Promise((resolve, reject) => {
          const script = document.createElement("script");
          script.src = "./js/vendor/html5-qrcode.min.js";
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

    scanner = new Html5Qrcode("scanner-reader", {
      formatsToSupport: [
        Html5QrcodeSupportedFormats.EAN_13,
        Html5QrcodeSupportedFormats.EAN_8,
        Html5QrcodeSupportedFormats.UPC_A,
        Html5QrcodeSupportedFormats.UPC_E,
      ],
      verbose: false,
      experimentalFeatures: { useBarCodeDetectorIfSupported: true },
    });

    try {
      scanning = true;
      await scanner.start(
        { facingMode: "environment" },
        {
          fps: 15,
          // Wide box: book barcodes are wide and short, and the
          // ISBN one sits beside a price barcode.
          qrbox: (viewWidth, viewHeight) => ({
            width: Math.floor(viewWidth * 0.92),
            height: Math.floor(Math.min(viewHeight * 0.45, 240)),
          }),
          videoConstraints: {
            facingMode: "environment",
            width: { ideal: 1920 },
            height: { ideal: 1080 },
          },
        },
        onDecoded,
        () => {} // per-frame decode misses are normal
      );
      status.textContent = "Looking for a barcode…";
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
