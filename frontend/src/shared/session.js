// Keep the hosted workspace and manual in sync without exposing the session cookie.
let channel;

export function watchSignOut() {
  if ("BroadcastChannel" in window) {
    channel = new BroadcastChannel("planarc-session");
    channel.onmessage = () => location.replace("/login");
  }
  window.addEventListener("pageshow", event => {
    if (event.persisted) location.reload();
  });
}

export function signedOut() {
  channel?.postMessage("signed-out");
  location.replace("/login");
}
