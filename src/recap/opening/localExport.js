// No network or host SDK calls. Telegram's story editor and download prompt
// both require an HTTPS resource. A local object URL is only for the browser.
export function localExport(blob, name, host = window) {
  const nav = host.navigator;
  let file;
  try {
    const candidate = new host.File([blob], name, { type: "image/png" });
    if (typeof nav.share === "function" && nav.canShare?.({ files: [candidate] })) file = candidate;
  } catch {
    // Some WebViews expose canShare but throw when given files.
  }

  const platform = host.Telegram?.WebApp?.platform || [host.location.hash.slice(1), host.location.search]
    .map(query => new URLSearchParams(query).get("tgWebAppPlatform")).find(Boolean);
  const embeddedAndroid = /^android/i.test(platform || "") ||
    /Android/i.test(nav.userAgent) && (/; wv\)/i.test(nav.userAgent) || !!host.Telegram?.WebApp);
  const picker = embeddedAndroid && typeof host.showSaveFilePicker === "function" && host.self === host.top;
  return {
    share: file ? () => nav.share({ files: [file] }) : null,
    download: !embeddedAndroid && !picker && "download" in host.document.createElement("a"),
    save: picker ? async () => {
      const handle = await host.showSaveFilePicker({
        suggestedName: name,
        types: [{ description: "PNG", accept: { "image/png": [".png"] } }],
      });
      const stream = await handle.createWritable();
      try {
        await stream.write(blob);
        await stream.close();
      } catch (error) {
        await stream.abort().catch(() => {});
        throw error;
      }
    } : null,
  };
}

const approvedOrigin = "https://osu-recap-tmp.davg-team.ru";
const configuredOrigin = typeof __RECAP_IMAGE_ORIGIN__ === "string" ? __RECAP_IMAGE_ORIGIN__ : "";

// Create callbacks only. Neither rendering nor previewing grants upload consent.
export function telegramExport(blob, host = window, origin = configuredOrigin) {
  const sdk = host.Telegram?.WebApp;
  if (origin !== approvedOrigin || !sdk || typeof host.fetch !== "function" ||
      !blob?.size || blob.type !== "image/png" || blob.size > 10 * 1024 * 1024) return null;
  function supports(method, version) {
    try {
      return typeof sdk[method] === "function" && sdk.isVersionAtLeast(version);
    } catch {
      return false;
    }
  }
  const story = supports("shareToStory", "7.8");
  const download = supports("downloadFile", "8.0");
  if (!story && !download) return null;

  // This closure belongs to one exact PNG in one open dialog.
  let link, sending;
  async function upload(signal) {
    if (signal.aborted) return;
    const started = Date.now();
    const response = await host.fetch(origin + "/v1/images", {
      method: "POST", headers: { "Content-Type": "image/png" }, body: blob,
      credentials: "omit", redirect: "error", referrerPolicy: "no-referrer",
      cache: "no-store", signal,
    });
    if (signal.aborted) return;
    if (!response.ok || response.redirected) throw new Error("Upload failed");
    const { url, expiresAt } = await response.json();
    if (signal.aborted) return;
    const path = typeof url === "string" && url.slice(origin.length);
    if (!path || !url.startsWith(origin) || !/^\/v1\/images\/[a-f0-9]{64}\.png$/.test(path) ||
        typeof expiresAt !== "string" || !(Date.parse(expiresAt) > Date.now())) {
      throw new Error("Invalid image link");
    }
    link = { url, until: Math.min(Date.parse(expiresAt), started + 300000) - 30000 };
    return url;
  }

  async function send(signal, open) {
    if (signal.aborted || (sending && !sending.aborted)) return;
    sending = signal;
    try {
      const url = link && Date.now() < link.until ? link.url : await upload(signal);
      if (url && !signal.aborted) return await open(url);
    } finally {
      if (sending === signal) sending = undefined;
    }
  }
  return {
    story: story ? signal => send(signal, url => sdk.shareToStory(url, { text: "@OSUrecapBot" })) : null,
    download: download ? signal => send(signal, url =>
      sdk.downloadFile({ url, file_name: "ogu-recap.png" })) : null,
  };
}

export function withTimeout(promise, ms) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error("Timeout")), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}
