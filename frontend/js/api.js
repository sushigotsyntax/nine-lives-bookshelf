const API_BASE_URL = "/api";

/**
 * Send a request to the Nine Lives Bookshelf backend.
 */
async function apiRequest(endpoint, options = {}) {
  const response = await fetch(`${API_BASE_URL}${endpoint}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...options.headers,
    },
  });

  if (!response.ok) {
    if (response.status === 401 && !window.location.pathname.endsWith("login.html")
        && !endpoint.startsWith("/auth/")) {
      window.location.replace("./login.html");
    }
    let message = `Request failed (${response.status})`;

    try {
      const error = await response.json();
      message = error.detail || message;
    } catch {
      // Keep the default error message.
    }

    const error = new Error(message);
    error.status = response.status;
    throw error;
  }

  if (response.status === 204) {
    return null;
  }

  return response.json();
}

/**
 * Check whether the backend is running.
 */
async function checkBackendHealth() {
  return apiRequest("/health");
}

/**
 * Fetch all books currently in your library.
 */
async function getLibrary() {
  return apiRequest("/library");
}

/**
 * Add a book to your library.
 * Pass the book details returned by your search.
 */
async function addBookToLibrary(book) {
  return apiRequest("/library", {
    method: "POST",
    body: JSON.stringify(book),
  });
}

async function removeBookFromLibrary(entryId) {
  return apiRequest(`/library/${entryId}`, {
    method: "DELETE",
  });
}