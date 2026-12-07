"use strict";

const catalog = document.getElementById("catalog");
const toolbar = document.getElementById("toolbar");
const search = document.getElementById("search");
const sectionTemplate = document.getElementById("section-template");
const appTemplate = document.getElementById("app-template");
const groups = [];
const unlock = document.getElementById("unlock");
const unlockForm = document.getElementById("unlock-form");
const personalLink = document.getElementById("personal-link");
const unlockStatus = document.getElementById("unlock-status");
const accessKey = "appdeck-ios:access-key";
const apiURL = "https://appdeck-ios-catalog.i0532386223.workers.dev/v1/catalog";
const payloadCache = "appdeck-private-payload-v1";

function makeApp(app) {
  const row = appTemplate.content.firstElementChild.cloneNode(true);
  const icon = row.querySelector(".app-icon");
  const primaryLink = row.querySelector(".primary-link");
  const setupButton = row.querySelector(".setup-button");
  const setup = row.querySelector(".app-setup");
  const summary = setup.querySelector("summary");
  const choice = row.querySelector(".remember-shortcut");
  const shortcutName = `AppDeck – ${app.name}`;
  const shortcutURL = `shortcuts://run-shortcut?name=${encodeURIComponent(shortcutName)}`;
  const storageKey = `appdeck-ios:shortcut:${app.id}`;

  icon.src = `data:image/png;base64,${app.icon}`;
  row.querySelector("h3").textContent = app.name;
  row.querySelector(".app-description").textContent = app.description;
  row.querySelector(".shortcut-name").textContent = shortcutName;
  row.querySelector(".test-shortcut").href = shortcutURL;
  summary.setAttribute("aria-label", `Setup for ${app.name}`);
  setupButton.setAttribute("aria-label", `Xcode setup for ${app.name}`);
  setup.id = `setup-${app.id}`;
  setupButton.setAttribute("aria-controls", setup.id);

  if (app.project) {
    const project = row.querySelector(".xcode-project");
    const [projectName, scheme] = project.querySelectorAll("strong");
    projectName.textContent = app.project;
    scheme.textContent = app.scheme;
    project.hidden = false;
  }

  if (app.storeURL) {
    const store = row.querySelector(".store-link");
    store.querySelector("a").href = app.storeURL;
    store.hidden = false;
  }

  const copy = row.querySelector(".copy-shortcut");
  if (navigator.clipboard?.writeText) {
    copy.hidden = false;
    copy.addEventListener("click", async () => {
      const status = row.querySelector(".setup-status");
      try {
        await navigator.clipboard.writeText(shortcutName);
        status.textContent = "Shortcut name copied.";
      } catch (error) {
        console.warn("AppDeck could not copy the shortcut name.", error);
        status.textContent = "Could not copy the name. Select and copy it from the instructions.";
      }
    });
  }

  row.querySelector(".direct-help").hidden = !app.launchURL;

  let useShortcut = false;
  try {
    useShortcut = localStorage.getItem(storageKey) === "true";
  } catch (error) {
    console.warn("AppDeck could not read the shortcut preference.", error);
  }

  function updateAction() {
    const openURL = useShortcut ? shortcutURL : app.launchURL;
    const href = openURL || app.storeURL;
    const label = openURL ? "Open" : "App Store";
    primaryLink.hidden = !href;
    setupButton.hidden = Boolean(href);
    summary.hidden = !href;
    row.classList.toggle("inline-setup", !href);
    setupButton.setAttribute("aria-expanded", String(setup.open));

    if (href) {
      primaryLink.href = href;
      primaryLink.textContent = label;
      primaryLink.setAttribute("aria-label", openURL ? `Open ${app.name}` : `View ${app.name} in the App Store`);
    }

    choice.textContent = useShortcut ? "Remove shortcut from Open" : "Use this shortcut for Open";
  }

  setupButton.addEventListener("click", () => {
    setup.open = !setup.open;
  });
  setup.addEventListener("toggle", () => {
    setupButton.setAttribute("aria-expanded", String(setup.open));
  });
  choice.addEventListener("click", () => {
    useShortcut = !useShortcut;
    try {
      if (useShortcut) localStorage.setItem(storageKey, "true");
      else localStorage.removeItem(storageKey);
    } catch (error) {
      console.warn("AppDeck could not save the shortcut preference.", error);
    }
    updateAction();
  });
  updateAction();

  return { row, searchText: [app.name, app.description, app.project, app.scheme, app.aliases].join(" ").toLowerCase() };
}

function addSection(title, entries) {
  if (!entries.length) return;
  const section = sectionTemplate.content.firstElementChild.cloneNode(true);
  const list = section.querySelector("ul");
  section.querySelector("h2").textContent = title;
  const apps = entries.map(makeApp);
  list.append(...apps.map(app => app.row));
  catalog.append(section);
  groups.push({ section, apps });
}

function filterCatalog() {
  const terms = search.value.trim().toLowerCase().split(/\s+/);
  let count = 0;
  for (const { section, apps } of groups) {
    let visible = 0;
    for (const { row, searchText } of apps) {
      row.hidden = !terms.every(term => searchText.includes(term));
      if (!row.hidden) visible++;
    }
    section.hidden = visible === 0;
    count += visible;
  }
  document.getElementById("empty-state").hidden = count !== 0;
  document.getElementById("catalog-status").textContent = count === 1 ? "1 app shown" : `${count} apps shown`;
}

function readKey(value) {
  if (/^[A-Za-z0-9_-]{43}$/.test(value)) return value;
  try {
    const url = new URL(value);
    const key = url.hash.slice(1);
    if (url.origin === location.origin && url.pathname === location.pathname && /^[A-Za-z0-9_-]{43}$/.test(key)) {
      return key;
    }
  } catch {
    // Invalid text remains in the field so the user can replace it.
  }
  return "";
}

function decodeBase64URL(text) {
  const base64 = text.replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(base64), character => character.charCodeAt(0));
}

async function fetchCatalog(key) {
  // Derive an API credential without sending the catalog decryption key.
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256",
    new TextEncoder().encode(`appdeck-ios-download-v1:${key}`)));
  const token = btoa(String.fromCharCode(...digest)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  try {
    return await fetch(apiURL, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
  } catch (error) {
    const saved = await caches.match(apiURL, { cacheName: payloadCache });
    if (saved) return saved;
    throw error;
  }
}

function showInvalidLink() {
  unlockStatus.textContent = "This link could not unlock the catalog. Paste your current personal link.";
  unlock.hidden = false;
}

async function unlockCatalog(key) {
  unlockStatus.textContent = "";
  const button = unlockForm.querySelector("button");
  button.disabled = true;

  try {
    const response = await fetchCatalog(key);
    if (response.status === 401) {
      showInvalidLink();
      return;
    }
    if (!response.ok) throw new Error(`Catalog request returned ${response.status}.`);
    const sealed = await response.json();
    if (sealed.version !== 1) throw new Error("Unsupported catalog format.");

    const cryptoKey = await crypto.subtle.importKey("raw", decodeBase64URL(key), "AES-GCM", false, ["decrypt"]);
    let plain;
    try {
      plain = await crypto.subtle.decrypt({
        name: "AES-GCM",
        iv: decodeBase64URL(sealed.iv),
        additionalData: new TextEncoder().encode("appdeck-ios-catalog-v1")
      }, cryptoKey, decodeBase64URL(sealed.data));
    } catch {
      showInvalidLink();
      return;
    }

    const entries = JSON.parse(new TextDecoder().decode(plain));
    try {
      const cache = await caches.open(payloadCache);
      await cache.put(apiURL, new Response(JSON.stringify(sealed), {
        headers: { "Content-Type": "application/json" }
      }));
    } catch (error) {
      console.warn("AppDeck could not save the offline catalog.", error);
    }
    addSection("Development builds", entries.filter(app => app.project));
    addSection("App Store", entries.filter(app => app.storeURL));
    try {
      localStorage.setItem(accessKey, key);
    } catch (error) {
      console.warn("AppDeck could not remember access on this device.", error);
    }

    personalLink.value = "";
    unlock.hidden = true;
    toolbar.hidden = false;
    search.addEventListener("input", filterCatalog);
  } catch (error) {
    console.warn("AppDeck could not load the encrypted catalog.", error);
    unlock.hidden = false;
    unlockStatus.textContent = "The catalog could not load. Connect to the internet and try again.";
  } finally {
    button.disabled = false;
  }
}

unlockForm.addEventListener("submit", event => {
  event.preventDefault();
  const key = readKey(personalLink.value.trim());
  if (key) unlockCatalog(key);
  else unlockStatus.textContent = "Paste the complete personal link for this catalog.";
});

let initialKey = readKey(location.hash.slice(1));
if (!initialKey) {
  try {
    initialKey = readKey(localStorage.getItem(accessKey) || "");
  } catch (error) {
    console.warn("AppDeck could not read saved access.", error);
  }
}
if (initialKey) unlockCatalog(initialKey);
else unlock.hidden = false;

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("./sw.js", { updateViaCache: "none" }).catch(error => {
    console.warn("AppDeck could not enable offline access.", error);
  });
}
