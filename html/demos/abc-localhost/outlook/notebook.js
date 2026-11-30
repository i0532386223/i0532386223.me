"use strict";

const form = document.querySelector("#send-check");
const markerState = document.querySelector("#marker-state");
const requestBody = document.querySelector("#request-body");
const expectedAllow = document.querySelector("#expected-allow");
const send = document.querySelector("#send");
const result = document.querySelector("#result");

function updatePreview() {
  const body = createCheckBody(markerState.value);
  const encodedBody = body.toString();
  if (requestBody.textContent !== encodedBody) {
    requestBody.textContent = encodedBody;
    result.textContent = "Waiting for a request.";
    delete result.dataset.state;
  }
  expectedAllow.textContent = String(markerState.value === "absent");
  return body;
}

markerState.addEventListener("change", updatePreview);
window.addEventListener("pageshow", updatePreview);

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const body = updatePreview();
  markerState.disabled = true;
  send.disabled = true;
  result.textContent = "Sending HTTPS request…";
  delete result.dataset.state;

  try {
    const response = await sendCheckRequest(body, AbortSignal.timeout(requestTimeoutMs));
    const text = await response.text();
    let displayedBody = text.trimEnd();
    let validDecision = false;
    if (response.headers.get("Content-Type")?.includes("application/json")) {
      try {
        const reply = JSON.parse(text);
        displayedBody = JSON.stringify(reply, null, 2);
        validDecision = typeof reply?.allow === "boolean" &&
          (reply.note === undefined || (typeof reply.note === "string" && Boolean(reply.note.trim())));
      } catch {
        // Show the original body if the server labels it as JSON but it cannot be parsed.
      }
    }
    const status = `HTTP ${response.status}`;
    const summary = response.status === 200 && !validDecision ? status + " · Invalid decision" : status;
    result.dataset.state = response.status === 200 && validDecision ? "success" : "error";
    result.textContent = displayedBody ? summary + "\n" + displayedBody : summary;
  } catch (error) {
    result.dataset.state = "error";
    result.textContent = error.name === "TimeoutError"
      ? "The local check timed out."
      : "Could not reach OutlookServer. Check the server, certificate, and browser permission.";
  } finally {
    markerState.disabled = false;
    send.disabled = false;
  }
});

markerState.disabled = false;
send.disabled = false;
