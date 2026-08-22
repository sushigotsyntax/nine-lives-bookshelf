import { createWorker } from "https://cdn.jsdelivr.net/npm/tesseract.js@5/+esm";

const cameraPreview = document.querySelector("#cameraPreview");
const cameraPlaceholder = document.querySelector("#cameraPlaceholder");
const cameraContainer = document.querySelector("#cameraContainer");
const captureButton = document.querySelector("#captureButton");
const uploadButton = document.querySelector("#uploadButton");
const imageInput = document.querySelector("#imageInput");
const retakeButton = document.querySelector("#retakeButton");
const cameraError = document.querySelector("#cameraError");
const cameraErrorText = document.querySelector("#cameraErrorText");
const scannerStatus = document.querySelector("#scannerStatus");

const manualSearchForm = document.querySelector("#manualSearchForm");
const manualTitle = document.querySelector("#manualTitle");
const manualAuthor = document.querySelector("#manualAuthor");

const resultEmpty = document.querySelector("#resultEmpty");
const resultContent = document.querySelector("#resultContent");
const resultLoading = document.querySelector("#resultLoading");
const loadingTitle = document.querySelector("#loadingTitle");
const loadingText = document.querySelector("#loadingText");

const resultCover = document.querySelector("#resultCover");
const resultTitle = document.querySelector("#resultTitle");
const resultAuthor = document.querySelector("#resultAuthor");
const resultYear = document.querySelector("#resultYear");
const resultType = document.querySelector("#resultType");
const resultPages = document.querySelector("#resultPages");
const resultDescription = document.querySelector("#resultDescription");

let stream = null;
let worker = null;
let currentBook = null;

captureButton.addEventListener("click", async () => {
    try {
        if (!stream) {
            await startCamera();
            return;
        }

        const image = captureVideoFrame();
        await processImage(image);
    } catch (error) {
        showError(error.message);
    }
});

uploadButton.addEventListener("click", () => imageInput.click());

imageInput.addEventListener("change", async () => {
    const file = imageInput.files?.[0];

    if (file) {
        await processImage(file);
    }
});

retakeButton?.addEventListener("click", resetScanner);

cameraErrorText && (cameraErrorText.textContent = "");

manualSearchForm.addEventListener("submit", async (event) => {
    event.preventDefault();

    const title = manualTitle.value.trim();
    const author = manualAuthor.value.trim();

    if (!title) return;

    try {
        showLoading("Finding your book...", "Searching the book catalogue.");
        const book = await findBook(title, author);
        showBook(book);
    } catch (error) {
        showError(error.message);
    }
});

async function startCamera() {
    if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error("Camera access is not supported by this browser.");
    }

    stream = await navigator.mediaDevices.getUserMedia({
        video: {
            facingMode: { ideal: "environment" },
            width: { ideal: 1280 },
            height: { ideal: 720 }
        },
        audio: false
    });

    cameraPreview.srcObject = stream;
    cameraPreview.classList.add("active");
    cameraPlaceholder.classList.add("hidden");
    captureButton.querySelector("span:last-child").textContent = "Scan cover";
    retakeButton.classList.remove("hidden");
    setStatus("Camera ready");
}

function captureVideoFrame() {
    if (!cameraPreview.videoWidth) {
        throw new Error("The camera is not ready yet.");
    }

    const canvas = document.createElement("canvas");
    canvas.width = cameraPreview.videoWidth;
    canvas.height = cameraPreview.videoHeight;

    const context = canvas.getContext("2d");
    context.drawImage(cameraPreview, 0, 0, canvas.width, canvas.height);

    return new Promise((resolve) => {
        canvas.toBlob(resolve, "image/jpeg", 0.95);
    });
}

async function processImage(image) {
    try {
        hideError();
        showLoading(
            "Preparing your image...",
            "Cropping, resizing, and improving contrast."
        );

        const preparedImage = await preprocessImage(image);

        showLoading(
            "Reading your cover...",
            "Extracting the title and author with OCR."
        );

        const rawText = await runOcr(preparedImage);
        const cleanedText = cleanOcrText(rawText);
        const query = extractSearchTerms(cleanedText);

        if (!query.title) {
            throw new Error(
                "No book title was detected. Try a clearer image."
            );
        }

        showLoading(
            "Finding your book...",
            `Searching for “${query.title}”.`
        );

        const book = await findBook(query.title, query.author);
        showBook(book);
    } catch (error) {
        showError(error.message);
    }
}

async function preprocessImage(source) {
    const image = await loadImage(source);
    const canvas = document.createElement("canvas");

    const maxWidth = 1600;
    const scale = Math.min(1, maxWidth / image.width);

    canvas.width = Math.round(image.width * scale);
    canvas.height = Math.round(image.height * scale);

    const context = canvas.getContext("2d", {
        willReadFrequently: true
    });

    context.drawImage(
        image,
        0,
        0,
        canvas.width,
        canvas.height
    );

    const imageData = context.getImageData(
        0,
        0,
        canvas.width,
        canvas.height
    );

    for (let index = 0; index < imageData.data.length; index += 4) {
        const gray =
            imageData.data[index] * 0.299 +
            imageData.data[index + 1] * 0.587 +
            imageData.data[index + 2] * 0.114;

        const contrast = Math.max(
            0,
            Math.min(255, (gray - 128) * 1.4 + 128)
        );

        imageData.data[index] = contrast;
        imageData.data[index + 1] = contrast;
        imageData.data[index + 2] = contrast;
    }

    context.putImageData(imageData, 0, 0);
    return canvas;
}

function loadImage(source) {
    return new Promise((resolve, reject) => {
        const image = new Image();
        const url = source instanceof Blob
            ? URL.createObjectURL(source)
            : source.toDataURL("image/png");

        image.onload = () => {
            URL.revokeObjectURL(url);
            resolve(image);
        };

        image.onerror = () => {
            URL.revokeObjectURL(url);
            reject(new Error("Unable to load the image."));
        };

        image.src = url;
    });
}

function cleanOcrText(text) {
    const replacements = {
        "|": "I",
        "0": "O",
        "1": "I",
        "5": "S",
        "8": "B"
    };

    const ignored = [
        "publisher",
        "publishing",
        "edition",
        "translated",
        "translation",
        "introduction",
        "bestseller",
        "winner",
        "penguin",
        "vintage",
        "harpercollins",
        "random house"
    ];

    return text
        .split(/\r?\n/)
        .map((line) => line.trim())
        .map((line) => line.replace(/[|0158]/g, (char) => replacements[char]))
        .map((line) => line.replace(/[^\p{L}\p{N}'&:,\-!? ]/gu, ""))
        .map((line) => line.replace(/\s+/g, " ").trim())
        .filter((line) => line.length >= 3)
        .filter((line) => !ignored.some((word) =>
            line.toLowerCase().includes(word)
        ))
        .filter((line, index, lines) => lines.indexOf(line) === index)
        .join("\n");
}

function extractSearchTerms(text) {
    const lines = text.split("\n").filter(Boolean);

    const authorLine = lines.find((line) =>
        /^(by|written by)\s+/i.test(line)
    );

    const author = authorLine
        ? authorLine.replace(/^(by|written by)\s+/i, "").trim()
        : "";

    const title = lines
        .filter((line) => line !== authorLine)
        .filter((line) => line.split(/\s+/).length >= 2)
        .sort((a, b) => titleScore(b) - titleScore(a))[0] || "";

    return {
        title: title.slice(0, 120),
        author
    };
}

function titleScore(line) {
    let score = 0;
    const words = line.split(/\s+/);

    if (words.length >= 2) score += 3;
    if (words.length <= 12) score += 2;
    if (line === line.toUpperCase()) score += 2;
    if (/^[A-Z]/.test(line)) score += 1;

    return score;
}

async function runOcr(image) {
    worker ??= await createWorker("eng");

    const variants = [
        image,
        await makeOcrVariant(image, 1.15),
        await makeOcrVariant(image, 0.85)
    ];

    const results = [];

    for (const variant of variants) {
        const result = await worker.recognize(variant, {
            tessedit_pageseg_mode: "11"
        });

        if (result.data.text?.trim()) {
            results.push(result.data.text);
        }
    }

    return [...new Set(results)].join("\n");
}

async function makeOcrVariant(source, contrast) {
    const image = await loadImage(source);
    const canvas = document.createElement("canvas");

    canvas.width = image.width;
    canvas.height = image.height;

    const context = canvas.getContext("2d", {
        willReadFrequently: true
    });

    context.drawImage(image, 0, 0);

    const pixels = context.getImageData(
        0,
        0,
        canvas.width,
        canvas.height
    );

    for (let index = 0; index < pixels.data.length; index += 4) {
        const gray =
            pixels.data[index] * 0.299 +
            pixels.data[index + 1] * 0.587 +
            pixels.data[index + 2] * 0.114;

        const value = Math.max(
            0,
            Math.min(255, (gray - 128) * contrast + 128)
        );

        pixels.data[index] = value;
        pixels.data[index + 1] = value;
        pixels.data[index + 2] = value;
    }

    context.putImageData(pixels, 0, 0);
    return canvas;
}

async function findBook(title, author = "") {
    const params = new URLSearchParams({
        title,
        limit: "1",
        fields: "title,author_name,first_publish_year,number_of_pages_median,cover_i,subject"
    });

    if (author) params.set("author", author);

    const response = await fetch(
        `https://openlibrary.org/search.json?${params.toString()}`
    );

    if (!response.ok) {
        throw new Error("The book search service is unavailable.");
    }

    const data = await response.json();
    const doc = data.docs?.[0];

    if (!doc) {
        throw new Error("No matching book was found.");
    }

    return {
        title: doc.title || title,
        author: doc.author_name?.[0] || author || "Unknown author",
        year: doc.first_publish_year || "—",
        pages: doc.number_of_pages_median || "—",
        type: "Book",
        cover: doc.cover_i
            ? `https://covers.openlibrary.org/b/id/${doc.cover_i}-L.jpg`
            : "",
        description: doc.subject?.slice(0, 3).join(" · ")
            || "We found a likely match from your search."
    };
}

function showBook(book) {
    currentBook = book;

    resultTitle.textContent = book.title;
    resultAuthor.textContent = `by ${book.author}`;
    resultDescription.textContent = book.description;

    if (resultCover) {
        resultCover.src = book.cover || "";
        resultCover.alt = `${book.title} cover`;
        resultCover.classList.toggle("hidden", !book.cover);
    }

    resultEmpty.classList.add("hidden");
    resultLoading.classList.add("hidden");
    resultContent.classList.remove("hidden");
    setStatus("Book found");
}

function showLoading(title, text) {
    loadingTitle.textContent = title;
    loadingText.textContent = text;
    resultEmpty.classList.add("hidden");
    resultContent.classList.add("hidden");
    resultLoading.classList.remove("hidden");
    setStatus("Working...");
}

function showError(message) {
    resultLoading.classList.add("hidden");
    cameraErrorText.textContent = message;
    cameraError.classList.remove("hidden");
    setStatus("Needs attention");
}

function hideError() {
    cameraError.classList.add("hidden");
}

function setStatus(text) {
    scannerStatus.lastChild.textContent = ` ${text}`;
}

function resetScanner() {
    if (stream) {
        stream.getTracks().forEach((track) => track.stop());
        stream = null;
    }

    cameraPreview.srcObject = null;
    cameraPreview.classList.remove("active");
    cameraPlaceholder.classList.remove("hidden");
    retakeButton.classList.add("hidden");
    captureButton.querySelector("span:last-child").textContent =
        "Capture from camera";

    resultContent.classList.add("hidden");
    resultLoading.classList.add("hidden");
    resultEmpty.classList.remove("hidden");
    hideError();
    setStatus("Ready");
}
