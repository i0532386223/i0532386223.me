const send = document.querySelector("#send");
const result = document.querySelector("#result");

// Show the exact function that runs when the user clicks Send request.
document.querySelector("#request-code").textContent = requestReply.toString();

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
    result.textContent = `Could not reach the local HTTPS server. ${error.message}\nCheck the local server and certificate. If Chrome asks for permission, select Allow.`;
  } finally {
    send.disabled = false;
  }
});

for (const panel of document.querySelectorAll("details[data-source]")) {
  panel.addEventListener("toggle", async () => {
    if (!panel.open || panel.dataset.loaded) return;
    panel.dataset.loaded = "pending";
    const code = panel.querySelector("pre code");
    try {
      const response = await fetch(panel.dataset.source, { cache: "no-store" });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      code.textContent = await response.text();
      panel.dataset.loaded = "yes";
    } catch (error) {
      code.textContent = `Could not load the source. ${error.message}`;
      delete panel.dataset.loaded;
    }
  });
}

send.disabled = false;
