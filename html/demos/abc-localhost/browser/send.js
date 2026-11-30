async function requestReply() {
  // The browser sends a GET to the HTTPS server on this Mac.
  const response = await fetch("https://browser-test.localhost:80/reply", {
    // Skip cookies and stored HTTP authentication credentials.
    credentials: "omit",
    // Abort the fetch after 45 seconds.
    signal: AbortSignal.timeout(45_000)
  });
  return { status: response.status, text: await response.text() };
}

const form = document.querySelector("#request");
const send = document.querySelector("#send");
const result = document.querySelector("#result");

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  send.disabled = true;
  result.dataset.state = "pending";
  result.textContent = "Sending HTTPS request…";

  try {
    const { status, text } = await requestReply();
    result.dataset.state = status === 200 ? "success" : "error";
    result.textContent = `HTTP ${status}\n${text.trimEnd()}`;
  } catch (error) {
    result.dataset.state = "error";
    result.textContent = `Could not reach the local HTTPS server. ${error.message}\nCheck the server, certificate, and browser permission.`;
  } finally {
    send.disabled = false;
  }
});

send.disabled = false;
