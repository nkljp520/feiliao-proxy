// 飞聊免费中转反代核心逻辑（Deno Deploy / Netlify Edge / Cloudflare Worker 共用）
// 把所有请求转发到 Render 新加坡源站，SSE 流式透传不缓冲。
const ORIGIN = "https://chat-site-sg.onrender.com";

const HOP_HEADERS = [
  "connection", "keep-alive", "proxy-authenticate", "proxy-authorization",
  "te", "trailer", "transfer-encoding", "upgrade", "host",
];

export async function handleProxy(request) {
  const url = new URL(request.url);
  const target = ORIGIN + url.pathname + url.search;

  const headers = new Headers(request.headers);
  for (const h of HOP_HEADERS) headers.delete(h);
  headers.set("x-forwarded-host", url.host);
  headers.set("x-forwarded-proto", "https");
  const clientIp = request.headers.get("x-forwarded-for");
  if (clientIp) headers.set("x-forwarded-for", clientIp);

  const init = { method: request.method, headers, redirect: "manual" };
  if (request.method !== "GET" && request.method !== "HEAD") {
    init.body = request.body;
    // Node/undici 需要 duplex，Deno/Workers 忽略未知字段无害
    init.duplex = "half";
  }

  let resp;
  try {
    resp = await fetch(target, init);
  } catch (e) {
    return new Response("中转连接源站失败，请稍后重试", {
      status: 502,
      headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
    });
  }

  const outHeaders = new Headers(resp.headers);
  for (const h of HOP_HEADERS) outHeaders.delete(h);
  // SSE / API 不缓存、不缓冲
  if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/auth/")) {
    outHeaders.set("cache-control", "no-store");
    outHeaders.set("x-accel-buffering", "no");
  }
  // 重定向 Location 若指向源站域名，改回中转域名
  const loc = outHeaders.get("location");
  if (loc && loc.startsWith(ORIGIN)) {
    outHeaders.set("location", url.origin + loc.slice(ORIGIN.length));
  }

  // 直接透传 body 流，SSE 不缓冲
  return new Response(resp.body, { status: resp.status, headers: outHeaders });
}
