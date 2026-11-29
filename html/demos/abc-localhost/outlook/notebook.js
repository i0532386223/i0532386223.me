for (const panel of document.querySelectorAll("details[data-source]")) {
  const code = panel.querySelector("pre code");
  const tabs = panel.querySelectorAll("button[data-source]");

  function showSource({ source, language }) {
    code.className = "language-" + language;
    delete code.dataset.highlighted;
    const text = globalThis.demoSources?.[source];
    code.textContent = text ?? "Could not read the source copy for " + source + ".";
    if (text !== undefined) globalThis.hljs?.highlightElement(code);
    code.parentElement.scrollTo(0, 0);
  }

  panel.addEventListener("toggle", () => {
    if (panel.open && !panel.dataset.loaded) {
      showSource(panel.dataset);
      panel.dataset.loaded = "yes";
    }
  });

  for (const tab of tabs) {
    tab.addEventListener("click", () => {
      for (const button of tabs) button.setAttribute("aria-pressed", String(button === tab));
      showSource(tab.dataset);
    });
  }
}
