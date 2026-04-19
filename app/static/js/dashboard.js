const token = localStorage.getItem("token");
const statusElement = document.getElementById("status");
const moviesElement = document.getElementById("movies");
const activeServerElement = document.getElementById("active-server");
const uploadPanelElement = document.getElementById("upload-panel");

if (!token) {
  window.location.href = "/login";
}

function setStatus(message, isError = false) {
  statusElement.textContent = message;
  statusElement.className = isError ? "status error" : "status success";
}

async function api(path, options = {}) {
  const headers = options.headers || {};
  headers.Authorization = `Bearer ${token}`;

  const response = await fetch(path, {
    ...options,
    headers,
  });

  if (response.status === 204) {
    return null;
  }

  const contentType = response.headers.get("content-type") || "";
  const data = contentType.includes("application/json")
    ? await response.json()
    : { detail: await response.text() };

  if (!response.ok) {
    throw new Error(data.detail || "Request failed");
  }
  return data;
}

async function loadServerStatus() {
  try {
    const response = await fetch("/health", {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });
    const data = await response.json();
    activeServerElement.textContent = data.instance;
  } catch (error) {
    activeServerElement.textContent = "unavailable";
  }
}

function renderMovies(movies) {
  moviesElement.innerHTML = "";

  if (movies.length === 0) {
    moviesElement.innerHTML = '<p class="muted">No movies uploaded yet.</p>';
    return;
  }

  movies.forEach((movie) => {
    const card = document.createElement("article");
    card.className = "movie-card";

    const videoMarkup = movie.video_url
      ? `<video controls preload="metadata" src="${movie.video_url}"></video>`
      : '<p class="muted">No video uploaded</p>';

    card.innerHTML = `
      ${videoMarkup}
      <div class="movie-card-body">
        <h3>${movie.title}</h3>
        <p class="meta">${movie.genre}</p>
        <p>${movie.description}</p>
      </div>
      <div class="movie-card-footer">
        <button class="btn-danger" data-id="${movie.id}" type="button">Delete</button>
      </div>
    `;

    card.querySelector("button").addEventListener("click", async () => {
      try {
        await api(`/movies/${movie.id}`, { method: "DELETE" });
        setStatus("Movie deleted");
        await loadMovies();
      } catch (error) {
        setStatus(error.message, true);
      }
    });

    moviesElement.appendChild(card);
  });
}

async function loadMovies() {
  try {
    const movies = await api("/movies/");
    renderMovies(movies);
  } catch (error) {
    setStatus(error.message, true);
  }
}

document.getElementById("movie-form").addEventListener("submit", async (event) => {
  event.preventDefault();

  const formData = new FormData();
  formData.append("title", document.getElementById("title").value.trim());
  formData.append("genre", document.getElementById("genre").value.trim());
  formData.append("description", document.getElementById("description").value.trim());

  const fileInput = document.getElementById("video-file");
  if (fileInput.files.length === 0) {
    setStatus("Please select a video file", true);
    return;
  }
  formData.append("video_file", fileInput.files[0]);

  try {
    const response = await fetch("/movies/upload", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
      },
      body: formData,
    });

    const contentType = response.headers.get("content-type") || "";
    const data = contentType.includes("application/json")
      ? await response.json()
      : { detail: await response.text() };

    if (!response.ok) {
      if (response.status === 413) {
        throw new Error("Video file is too large for upload. Please use a smaller file.");
      }
      throw new Error(data.detail || "Upload failed");
    }

    setStatus("Movie uploaded successfully");
    event.target.reset();
    uploadPanelElement.classList.add("hidden");
    await loadMovies();
  } catch (error) {
    setStatus(error.message, true);
  }
});

document.getElementById("refresh-btn").addEventListener("click", async () => {
  await loadServerStatus();
  await loadMovies();
});

document.getElementById("logout-btn").addEventListener("click", () => {
  localStorage.removeItem("token");
  window.location.href = "/login";
});

document.getElementById("open-upload").addEventListener("click", () => {
  uploadPanelElement.classList.remove("hidden");
});

document.getElementById("close-upload").addEventListener("click", () => {
  uploadPanelElement.classList.add("hidden");
});

loadServerStatus();
loadMovies();
setInterval(loadServerStatus, 5000);
