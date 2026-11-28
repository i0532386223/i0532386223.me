async function requestReply() {
  const response = await fetch("https://abc.localhost:8443/reply", {
    credentials: "omit",
    signal: AbortSignal.timeout(45_000)
  });
  return { status: response.status, text: await response.text() };
}
