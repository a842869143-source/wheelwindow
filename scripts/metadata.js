// Hosted tools only. Discard partial responses and cap decoded bytes, including gzip.
async function readMetadata(url, signal, {accept = "application/json", missing = "unknown", github = false} = {}) {
  const headers = {Accept:accept};
  if (github) headers["X-GitHub-Api-Version"] = "2026-03-10";
  const response = await fetch(url, {
    headers, signal, credentials:"omit", redirect:"error", referrerPolicy:"no-referrer", cache:"no-store"
  });
  if (response.status === 404) throw Error(missing);
  if (github && [403,429].includes(response.status)) {
    // A 403 alone does not establish a rate limit. Use only explicit reset hints.
    const error = Error("rate");
    const remaining = response.headers.get("X-RateLimit-Remaining");
    const reset = response.headers.get("X-RateLimit-Reset");
    const delay = response.headers.get("Retry-After");
    const now = Date.now();
    const resume = Math.max(
      remaining === "0" && /^\d{1,12}$/.test(reset) ? Number(reset) * 1000 : 0,
      /^\d{1,5}$/.test(delay) ? now + Number(delay) * 1000 : 0
    );
    if (resume > now && resume <= now + 86400000) error.resume = resume;
    throw error;
  }
  if (response.status !== 200) throw Error("network");
  if (!response.headers.get("Content-Type")?.includes("json") || !response.body) throw Error("format");
  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8", {fatal:true});
  let size = 0, text = "";
  for (;;) {
    const {value,done} = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > 24 * 1024 * 1024) {
      await reader.cancel();
      throw Error("large");
    }
    text += decoder.decode(value,{stream:true});
  }
  try {
    const data = JSON.parse(text + decoder.decode());
    return {data, more:response.headers.get("Link")?.includes('rel="next"') || false};
  } catch {
    throw Error("format");
  }
}
