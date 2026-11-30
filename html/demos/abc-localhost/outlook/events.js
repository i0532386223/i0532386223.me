"use strict";

const marker = "[BLOCK-SEND]";
const endpoint = "https://outlook-test.localhost:81/check";
const requestTimeoutMs = 12_000;
const logPrefix = "[me.i0532386223.LocalSendCheck]";
const stampTitle = "Processed by Outlook Send Check";

function createCheckBody(markerState) {
  return new URLSearchParams({ marker: markerState });
}

function sendCheckRequest(body, signal) {
  return fetch(endpoint, {
    method: "POST",
    body,
    credentials: "omit", // Skip cookies and stored HTTP authentication credentials.
    redirect: "error", // Keep the request on the configured local endpoint.
    signal
  });
}

function readOfficeResult(operation, failureMessage) {
  return new Promise((resolve, reject) => {
    operation(result => {
      if (result?.status === Office.AsyncResultStatus.Succeeded) {
        resolve(result.value);
      } else {
        reject(new Error(failureMessage + " Office error code: " + (result?.error?.code ?? "unknown")));
      }
    });
  });
}

async function addProcessingNote(body, draft, serverNote, signal) {
  // A blocked draft keeps its first note when the user retries.
  if (draft.trimStart().startsWith(stampTitle)) return;

  const format = await readOfficeResult(callback => body.getTypeAsync(callback), "Could not read the draft format.");
  signal.throwIfAborted();
  let note = serverNote + "\n\n";
  if (format === Office.CoercionType.Html) {
    // Escape the server text before adding the HTML formatting for the draft.
    const safeLines = serverNote.split(/\r?\n/).map(line =>
      line.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
    );
    note = '<p style="color:#8b2338"><strong>' + safeLines[0] + "</strong><br>" +
      safeLines.slice(1).join("<br>") + "</p>";
  }

  console.info(logPrefix, "Add the processing note to the draft.");
  await readOfficeResult(callback => body.prependAsync(note, { coercionType: format }, callback),
    "Could not add the processing note.");
}

async function getDecision(signal) {
  console.info(logPrefix, "Read the Outlook draft as plain text.");
  const draftBody = Office.context.mailbox.item.body;
  const draft = await readOfficeResult(callback => draftBody.getAsync(Office.CoercionType.Text, callback),
    "Could not read the draft.");
  if (typeof draft !== "string") throw new Error("Outlook returned no draft text.");
  signal.throwIfAborted();
  // The request contains only the marker state. URLSearchParams creates a form body.
  const body = createCheckBody(draft.toUpperCase().includes(marker) ? "present" : "absent");
  console.info(logPrefix, "Send the marker state to OutlookServer.");
  const response = await sendCheckRequest(body, signal);

  console.info(logPrefix, "Received HTTP status", response.status);
  if (response.status !== 200) throw new Error("OutlookServer returned HTTP " + response.status + ".");
  const reply = await response.json();
  if (typeof reply?.allow !== "boolean") throw new Error("OutlookServer returned an invalid decision.");
  signal.throwIfAborted();
  if (reply.note === undefined) {
    // An older server sends only the decision. Keep its send result during updates.
    console.warn(logPrefix, "OutlookServer returned a decision without a processing note.");
  } else {
    if (typeof reply.note !== "string" || !reply.note.trim()) {
      throw new Error("OutlookServer returned an invalid processing note.");
    }
    await addProcessingNote(draftBody, draft, reply.note, signal);
  }
  return reply.allow;
}

async function checkMessageOnSend(event) {
  let timer;
  let decision;
  try {
    const controller = new AbortController();
    // The deadline covers the Office body operations and the HTTPS request.
    const deadline = new Promise((_, reject) => {
      timer = setTimeout(() => {
        reject(new Error("The local check timed out."));
        controller.abort();
      }, requestTimeoutMs);
    });
    const allow = await Promise.race([getDecision(controller.signal), deadline]);
    decision = allow
      ? { allowEvent: true }
      : { allowEvent: false, errorMessage: "OutlookServer returned HTTP 200 and blocked the draft. Remove [BLOCK-SEND] and select Send again." };
  } catch (error) {
    console.error(logPrefix, "The local send check failed.", error);
    decision = { allowEvent: false, errorMessage: "The send check could not finish. Check the add-in permissions, OutlookServer and loopback access." };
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
if (typeof Office !== "undefined") {
  Office.onReady();
  Office.actions.associate("checkMessageOnSend", checkMessageOnSend);
}
