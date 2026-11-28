async function requestReply() {
  const response = await fetch("https://browser-test.localhost:80/reply", {
    credentials: "omit",
    signal: AbortSignal.timeout(45_000)
  });
  return { status: response.status, text: await response.text() };
}
