const endpoint = "https://outlook-test.localhost:81/reply";
const result = document.querySelector("#result");

async function sendOutlookContext({ host, platform }) {
  // URLSearchParams encodes the two Office values as a form body.
  const body = new URLSearchParams({ host, platform });
  document.querySelector("#live-request").textContent = `POST ${endpoint}\n${body}`;
  result.textContent = "Waiting for the local HTTPS server…";

  try {
    const response = await fetch(endpoint, {
      method: "POST",
      body,
      // Skip cookies and stored HTTP authentication credentials.
      credentials: "omit",
      // Give the user time to answer the Chrome prompt, then stop the request.
      signal: AbortSignal.timeout(45_000)
    });
    const text = await response.text();
    result.dataset.state = response.ok ? "success" : "error";
    result.textContent = `HTTP ${response.status}\n${text.trimEnd()}`;
  } catch (error) {
    result.dataset.state = "error";
    result.textContent = `${error.message}\nStart OutlookServer, check certificate trust and allow Chrome loopback access. Then reopen Local Reply.`;
  }
}

// Run once when Outlook opens this pane. The public guide only shows an example.
const office = globalThis.Office;
if (office?.onReady) {
  office.onReady().then(async context => {
    if (context?.host !== office.HostType.Outlook) return;

    document.querySelector("#guide").hidden = true;
    document.querySelector("#live").hidden = false;
    // The local server receives only the host and platform supplied by Office.
    let permission = "prompt";
    try {
      permission = (await navigator.permissions.query({ name: "loopback-network" })).state;
    } catch (error) {
      console.info("Could not read the loopback permission. Wait for a click.", error);
    }

    if (permission === "granted") {
      return sendOutlookContext(context);
    }
    if (permission === "denied") {
      result.textContent = "Allow loopback access in Chrome site settings for Outlook, then reopen Local Reply.";
      return;
    }

    // A first-time Chrome permission prompt needs a click inside the pane.
    result.textContent = "Connect to OutlookServer on this Mac. Select Allow if Chrome asks for access.";
    const connect = document.querySelector("#connect");
    connect.hidden = false;
    connect.addEventListener("click", () => {
      connect.hidden = true;
      void sendOutlookContext(context);
    }, { once: true });
  }).catch(error => console.error("Could not initialize the Outlook pane.", error));
}
