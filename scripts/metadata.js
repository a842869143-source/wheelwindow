// Hosted tools only. Discard partial responses and cap decoded bytes, including gzip.
async function readMetadata(url, signal, {accept = "application/json", missing = "unknown", github = false} = {}) {
  const headers = {Accept:accept};
  if (github) headers["X-GitHub-Api-Version"] = "2026-03-10";
  const response = await fetch(url, {
    headers, signal, credentials:"omit", redirect:"error", referrerPolicy:"no-referrer", cache:"no-store"
  });
  if (response.status === 404) throw Error(missing);
  if (github && [403,429].includes(response.status)) throw Error("rate");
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
