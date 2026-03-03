// ---------------------------
// Simple caching layer
// ---------------------------

// In-memory cache (fastest)
const memoryCache = new Map();

// LocalStorage cache keys + TTL
const CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
function cacheKey(query) {
  return `poke:${query}`;
}

function loadFromLocalStorage(query) {
  const raw = localStorage.getItem(cacheKey(query));
  if (!raw) return null;

  try {
    const parsed = JSON.parse(raw);
    const isExpired = (Date.now() - parsed.savedAt) > CACHE_TTL_MS;
    if (isExpired) {
      localStorage.removeItem(cacheKey(query));
      return null;
    }
    return parsed.data;
  } catch {
    localStorage.removeItem(cacheKey(query));
    return null;
  }
}

function saveToLocalStorage(query, data) {
  const payload = { savedAt: Date.now(), data };
  localStorage.setItem(cacheKey(query), JSON.stringify(payload));
}

async function getPokemon(query) {
  const q = query.trim().toLowerCase();

  // 1) memory cache
  if (memoryCache.has(q)) return memoryCache.get(q);

  // 2) localStorage cache
  const stored = loadFromLocalStorage(q);
  if (stored) {
    memoryCache.set(q, stored);
    return stored;
  }

  // 3) fetch from PokeAPI
  const url = `https://pokeapi.co/api/v2/pokemon/${encodeURIComponent(q)}`;
  const resp = await fetch(url);

  if (!resp.ok) {
    throw new Error(`Could not find Pokémon "${query}" (HTTP ${resp.status})`);
  }

  const data = await resp.json();

  // save caches
  memoryCache.set(q, data);
  saveToLocalStorage(q, data);

  return data;
}

// ---------------------------
// UI logic
// ---------------------------

const pokeInput = document.getElementById("pokeInput");
const findBtn = document.getElementById("findBtn");
const addBtn = document.getElementById("addBtn");

const statusDiv = document.getElementById("status");
const pokemonView = document.getElementById("pokemonView");
const pokeNameEl = document.getElementById("pokeName");
const pokeImg = document.getElementById("pokeImg");

const pokeAudio = document.getElementById("pokeAudio");
const audioFallback = document.getElementById("audioFallback");

const moveSelects = [
  document.getElementById("move1"),
  document.getElementById("move2"),
  document.getElementById("move3"),
  document.getElementById("move4"),
];

const teamEmpty = document.getElementById("teamEmpty");
const teamTable = document.getElementById("teamTable");
const teamBody = document.getElementById("teamBody");

// Current loaded pokemon (from Find)
let currentPokemon = null;

// Team storage (in-memory)
const team = []; // each item: { name, sprite, moves[] }

// Helpers
function setStatus(msg, isError = false) {
  statusDiv.textContent = msg;
  statusDiv.style.color = isError ? "crimson" : "black";
}

function titleCase(str) {
  return str.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

function clearSelect(select) {
  while (select.firstChild) select.removeChild(select.firstChild);
}

function populateMoves(moves) {
  // moves: array of move name strings
  // Put a default "Select move" option + all moves
  moveSelects.forEach((sel) => {
    clearSelect(sel);

    const defaultOpt = document.createElement("option");
    defaultOpt.value = "";
    defaultOpt.textContent = "-- select a move --";
    sel.appendChild(defaultOpt);

    moves.forEach((m) => {
      const opt = document.createElement("option");
      opt.value = m;
      opt.textContent = m;
      sel.appendChild(opt);
    });

    // optional: auto-select first real move if you want
    // sel.selectedIndex = 1;
  });
}

function loadAudioFromPokemonData(data) {
  // PokeAPI sometimes provides cries.latest / cries.legacy (not always present)
  // We'll prefer latest, fallback to legacy, else show a message.
  const latest = data?.cries?.latest;
  const legacy = data?.cries?.legacy;
  const audioUrl = latest || legacy || "";

  audioFallback.textContent = "";
  pokeAudio.removeAttribute("src");
  pokeAudio.load();

  if (audioUrl) {
    pokeAudio.src = audioUrl;
    pokeAudio.load();
  } else {
    audioFallback.textContent = "No audio clip available for this Pokémon in the API.";
  }
}

function renderTeam() {
  teamBody.innerHTML = "";

  if (team.length === 0) {
    teamEmpty.style.display = "";
    teamTable.style.display = "none";
    return;
  }

  teamEmpty.style.display = "none";
  teamTable.style.display = "";

  team.forEach((member) => {
    const tr = document.createElement("tr");

    const tdPoke = document.createElement("td");
    const img = document.createElement("img");
    img.src = member.sprite || "";
    img.alt = member.name;
    img.width = 72;
    img.style.verticalAlign = "middle";
    img.style.marginRight = "10px";

    const nameSpan = document.createElement("span");
    nameSpan.textContent = titleCase(member.name);

    tdPoke.appendChild(img);
    tdPoke.appendChild(nameSpan);

    const tdMoves = document.createElement("td");
    const ul = document.createElement("ul");
    member.moves.forEach((mv) => {
      const li = document.createElement("li");
      li.textContent = mv ? mv : "(none)";
      ul.appendChild(li);
    });
    tdMoves.appendChild(ul);

    tr.appendChild(tdPoke);
    tr.appendChild(tdMoves);
    teamBody.appendChild(tr);
  });
}

function getSelectedMoves() {
  return moveSelects.map((sel) => sel.value || "");
}

// Main: Find button
findBtn.addEventListener("click", async () => {
  const query = pokeInput.value;
  if (!query.trim()) {
    setStatus("Enter a Pokémon name or ID first.", true);
    return;
  }

  setStatus("Loading…");
  pokemonView.style.display = "none";
  currentPokemon = null;

  try {
    const data = await getPokemon(query);

    currentPokemon = {
      name: data.name,
      sprite: data.sprites?.front_default || "",
      moves: data.moves?.map((m) => m.move.name) || [],
      raw: data,
    };

    // Update UI
    pokeNameEl.textContent = `${titleCase(currentPokemon.name)} (#${data.id})`;

    if (currentPokemon.sprite) {
      pokeImg.src = currentPokemon.sprite;
      pokeImg.style.display = "";
      pokeImg.alt = titleCase(currentPokemon.name);
    } else {
      pokeImg.removeAttribute("src");
      pokeImg.alt = "No sprite available";
    }

    loadAudioFromPokemonData(data);

    // moves list (optional: sort + make nicer labels)
    const moveNames = currentPokemon.moves
      .map(titleCase)
      .sort((a, b) => a.localeCompare(b));

    populateMoves(moveNames);

    pokemonView.style.display = "";
    setStatus("Loaded!");
  } catch (err) {
    setStatus(err.message, true);
  }
});

// Add to Team button
addBtn.addEventListener("click", () => {
  if (!currentPokemon) {
    setStatus("Find a Pokémon first.", true);
    return;
  }

  // Optional: limit to 6 members (classic Pokémon teams)
  if (team.length >= 6) {
    setStatus("Team is full (max 6). Remove one (not implemented) or refresh to start over.", true);
    return;
  }

  const chosenMoves = getSelectedMoves();

  // Save a snapshot of the current selection
  team.push({
    name: currentPokemon.name,
    sprite: currentPokemon.sprite,
    moves: chosenMoves,
  });

  renderTeam();
  setStatus(`${titleCase(currentPokemon.name)} added to team.`);
});