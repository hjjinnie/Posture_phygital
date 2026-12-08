// Byte ranges for the landing page's film (media/). Cloudflare Pages serves static files whole, ignoring a Range
// header, and Safari won't play a video it can't fetch in parts (Chrome plays it, but can't seek until it has it all).
// So: fetch the file from the static assets and answer a Range request with 206 and just those bytes. Files here are
// small (the film is ~9 MB), so reading one whole per request is fine.
const RANGE = /^bytes=(\d*)-(\d*)$/;

export async function onRequest({ request, env }) {
  if (request.method !== "GET" && request.method !== "HEAD") return new Response(null, { status: 405, headers: { Allow: "GET, HEAD" } });
  const headers = new Headers(request.headers);
  headers.delete("Range");
  const asset = await env.ASSETS.fetch(new Request(request.url, { method: "GET", headers }));
  const range = request.headers.get("Range");
  if (asset.status !== 200) return asset;

  const out = new Headers(asset.headers);
  out.set("Accept-Ranges", "bytes");
  out.delete("Content-Encoding");
  const m = range && RANGE.exec(range.trim());
  if (!m || (m[1] === "" && m[2] === "")) {   // no (usable) range: the whole file
    if (request.method === "HEAD") return new Response(null, { status: 200, headers: out });
    return new Response(asset.body, { status: 200, headers: out });
  }

  const body = await asset.arrayBuffer(), size = body.byteLength;
  let start, end;
  if (m[1] === "") { start = Math.max(0, size - Number(m[2])); end = size - 1; }   // bytes=-N: the last N bytes
  else { start = Number(m[1]); end = m[2] === "" ? size - 1 : Math.min(Number(m[2]), size - 1); }
  if (start >= size || start > end) {
    out.set("Content-Range", `bytes */${size}`);
    out.delete("Content-Length");
    return new Response(null, { status: 416, headers: out });
  }
  out.set("Content-Range", `bytes ${start}-${end}/${size}`);
  out.set("Content-Length", String(end - start + 1));
  return new Response(request.method === "HEAD" ? null : body.slice(start, end + 1), { status: 206, headers: out });
}
