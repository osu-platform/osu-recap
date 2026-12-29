export function httpsOrigin(value) {
  if (typeof value !== "string" || !/^https:\/\/[a-z\d.-]+(?::\d+)?\/?$/i.test(value)) {
    throw new Error("Expected an HTTPS origin");
  }
  const url = new URL(value);
  if (url.port === "0" || url.hostname.split(".").some(label =>
    !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label))) {
    throw new Error("Invalid HTTPS origin");
  }
  return url.origin;
}
