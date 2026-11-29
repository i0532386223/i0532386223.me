"use strict";

const marker = "[BLOCK-SEND]";
const endpoint = "https://outlook-test.localhost:81/check";
const logPrefix = "[me.i0532386223.LocalSendCheck]";

async function getDecision(signal) {
  console.info(logPrefix, "Read the Outlook draft as plain text.");
  const draft = await new Promise((resolve, reject) => {
    Office.context.mailbox.item.body.getAsync(Office.CoercionType.Text, result => {
      if (result?.status === Office.AsyncResultStatus.Succeeded && typeof result.value === "string") {
        resolve(result.value);
      } else {
        reject(new Error("Could not read the draft. Office error code: " + (result?.error?.code ?? "unknown")));
      }
    });
  });

  signal.throwIfAborted();
  // The request contains only the marker state. URLSearchParams creates a form body.
  const body = new URLSearchParams({ marker: draft.toUpperCase().includes(marker) ? "present" : "absent" });
  console.info(logPrefix, "Send the marker state to OutlookServer.");
  const response = await fetch(endpoint, {
    method: "POST",
    body,
    credentials: "omit", // Skip cookies and stored HTTP authentication credentials.
    redirect: "error", // Keep the request on the configured local endpoint.
    signal
  });

  console.info(logPrefix, "Received HTTP status", response.status);
  if (response.status !== 200) throw new Error("OutlookServer returned HTTP " + response.status + ".");
  const reply = await response.json();
  if (typeof reply?.allow !== "boolean") throw new Error("OutlookServer returned an invalid decision.");
  return reply.allow;
}

async function checkMessageOnSend(event) {
  let timer;
  let decision;
  try {
    const controller = new AbortController();
    // The deadline includes the draft read and the HTTPS request.
    const deadline = new Promise((_, reject) => {
      timer = setTimeout(() => {
        reject(new Error("The local check timed out."));
        controller.abort();
      }, 12_000);
    });
    const allow = await Promise.race([getDecision(controller.signal), deadline]);
    decision = allow
      ? { allowEvent: true }
      : { allowEvent: false, errorMessage: "OutlookServer returned HTTP 200 and blocked the draft. Remove [BLOCK-SEND] and select Send again." };
  } catch (error) {
    console.error(logPrefix, "The local send check failed.", error);
    decision = { allowEvent: false, errorMessage: "The local send check failed. Check OutlookServer, certificate trust and Chrome loopback access." };
  } finally {
    clearTimeout(timer);
  }

  // Complete each Send event once, including on failure.
  console.info(logPrefix, decision.allowEvent ? "Allow send." : "Block send.");
  try {
    event.completed(decision);
  } catch (error) {
    console.error(logPrefix, "Outlook could not accept the send decision.", error);
  }
}

// Register the handler when Outlook loads this script.
Office.onReady();
Office.actions.associate("checkMessageOnSend", checkMessageOnSend);
