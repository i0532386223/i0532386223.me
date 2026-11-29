const send = document.querySelector("#send");
const result = document.querySelector("#result");

// Show the exact function that runs when the user clicks Send request.
const requestCode = document.querySelector("#request-code");
requestCode.textContent = requestReply.toString();
globalThis.hljs?.highlightElement(requestCode);

send.addEventListener("click", async () => {
  send.disabled = true;
  result.dataset.state = "pending";
  result.textContent = "Sending HTTPS request…";
  try {
    const { status, text } = await requestReply();
    result.dataset.state = status === 200 ? "success" : "error";
    result.textContent = `HTTP ${status}\n${text.trimEnd()}`;
  } catch (error) {
    result.dataset.state = "error";
    result.textContent = `Could not reach the local HTTPS server. ${error.message}\nCheck the local server and certificate. If your browser asks for permission, select Allow.`;
  } finally {
    send.disabled = false;
  }
});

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

send.disabled = false;
