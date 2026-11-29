for (const panel of document.querySelectorAll("details[data-source]")) {
  panel.addEventListener("toggle", async () => {
    if (!panel.open || panel.dataset.loaded) return;
    panel.dataset.loaded = "pending";
    const code = panel.querySelector("pre code");
    try {
      const response = await fetch(panel.dataset.source, { cache: "no-store" });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      code.textContent = await response.text();
      globalThis.hljs?.highlightElement(code);
      panel.dataset.loaded = "yes";
    } catch (error) {
      code.textContent = `Could not load the source. ${error.message}`;
      delete panel.dataset.loaded;
    }
  });
}
