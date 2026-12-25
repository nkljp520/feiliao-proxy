// Netlify Edge Function 入口：netlify.toml 已把 /* 路由到这里
import { handleProxy } from "../../proxy-core.js";

export default (request) => handleProxy(request);

export const config = { path: "/*" };
