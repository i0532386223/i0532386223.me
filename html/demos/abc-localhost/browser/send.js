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
