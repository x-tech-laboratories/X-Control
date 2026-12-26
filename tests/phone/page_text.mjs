// Prints what the app's WebView shows, as JSON, through its DevTools socket forwarded to 127.0.0.1:<port>.
//
// Usage: node tests/phone/page_text.mjs <port>

const port = process.argv[2];
const pages = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
const target = pages.find((each) => each.type === "page" && each.webSocketDebuggerUrl);
if (!target) throw new Error(`no page to inspect among ${JSON.stringify(pages)}`);

const socket = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((open, fail) => {
  socket.addEventListener("open", open, { once: true });
  socket.addEventListener("error", () => fail(new Error("the DevTools socket did not open")), { once: true });
});

// The page's address, how much #app holds and its text, read in the page itself.
const expression = `JSON.stringify({
  url: location.href,
  app_children: document.getElementById("app")?.childElementCount ?? null,
  text: (document.body?.textContent ?? "").replace(/\\s+/g, " ").trim().slice(0, 2000),
})`;
const answer = await new Promise((done, fail) => {
  const timer = setTimeout(() => fail(new Error("the page did not answer in 10 seconds")), 10_000);
  socket.addEventListener("message", (event) => {
    const message = JSON.parse(String(event.data));
    if (message.id !== 1) return;
    clearTimeout(timer);
    done(message.result?.result?.value ?? JSON.stringify({ error: message }));
  });
  socket.send(JSON.stringify({ id: 1, method: "Runtime.evaluate", params: { expression, returnByValue: true } }));
});
socket.close();
console.log(answer);
