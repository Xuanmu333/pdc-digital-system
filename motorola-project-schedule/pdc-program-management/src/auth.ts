import NextAuth, { customFetch } from "next-auth";
import Google from "next-auth/providers/google";
import { isApprovedUser } from "@/lib/access-approval";
import { request as httpsRequest } from "node:https";
import { HttpsProxyAgent } from "https-proxy-agent";

/**
 * 内网直连 Google 不可达(内网机器无外网 HTTPS),
 * 公司 PAC 代理 `10.99.93.35:8080` 只在浏览器生效,Node fetch 不读 HTTPS_PROXY。
 * 当设置 HTTPS_PROXY 时,外网 https 请求走代理；NO_PROXY 命中的地址保持直连。
 * 未设置时整体回退,行为不变。
 */
function makeProxyFetch(): typeof fetch | undefined {
  const proxyUrl = process.env.HTTPS_PROXY ?? process.env.HTTP_PROXY;
  if (!proxyUrl) return undefined;

  const noProxyRules = (process.env.NO_PROXY ?? process.env.no_proxy ?? "")
    .split(",")
    .map((rule) => rule.trim().toLowerCase())
    .filter(Boolean);

  function bypassesProxy(url: URL): boolean {
    const hostname = url.hostname.toLowerCase();
    const port = url.port || (url.protocol === "https:" ? "443" : "80");
    return noProxyRules.some((rawRule) => {
      if (rawRule === "*") return true;
      const [rawHost, rulePort] = rawRule.split(":");
      if (rulePort && rulePort !== port) return false;
      const host = rawHost.replace(/^\./, "");
      return hostname === host || hostname.endsWith(`.${host}`);
    });
  }

  return (async (input: any, init?: any) => {
    const urlStr =
      typeof input === "string" ? input :
      input instanceof URL ? input.href :
      input?.url ?? "";
    let url: URL;
    try { url = new URL(urlStr); } catch { return fetch(input, init); }
    if (url.protocol !== "https:" || bypassesProxy(url)) return fetch(input, init);

    const agent = new HttpsProxyAgent(proxyUrl);
    return new Promise<Response>((resolve, reject) => {
      const req = httpsRequest(
        {
          host: url.hostname,
          port: 443,
          path: url.pathname + url.search,
          method: init?.method ?? "GET",
          agent,
          headers: { ...(init?.headers as Record<string, string> | undefined), host: url.host },
        },
        (res) => {
          const chunks: Buffer[] = [];
          res.on("data", (c: Buffer) => chunks.push(c));
          res.on("end", () => {
            resolve(
              new Response(Buffer.concat(chunks), {
                status: res.statusCode,
                statusText: res.statusMessage,
                headers: res.headers as HeadersInit,
              })
            );
          });
        }
      );
      req.on("error", reject);
      if (init?.body) {
        // Node http.request.write 只接 string/Buffer/Uint8Array;
        // OAuth token 交换是 URLSearchParams,必须先序列化
        const body = init.body instanceof URLSearchParams
          ? init.body.toString()
          : init.body;
        req.write(body as any);
      }
      req.end();
    });
  }) as typeof fetch;
}

const proxyFetch = makeProxyFetch();

export const { handlers, auth, signIn, signOut } = NextAuth({
  providers: [
    Google({
      clientId: process.env.GOOGLE_CLIENT_ID,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET,
      ...(proxyFetch ? { [customFetch]: proxyFetch } : {}),
    }),
  ],
  session: { strategy: "jwt" },
  // 所有 auth 相关入口(登录页/错误页)都回首页,由 pdc-landing.html 统一处理;
  // /login 路由保留为 deprecated stub(只做 302 redirect,不再有独立 UI)
  pages: { signIn: "/pdc-landing.html", error: "/pdc-landing.html" },
  callbacks: {
    // 登录拦截:未审批(且非管理员)的邮箱拒绝登录
    // UX:不跳到独立的 /login 页,直接带 error 参数回到首页,在首页内嵌提示
    async signIn({ user }) {
      if (!user?.email) {
        return `/pdc-landing.html?error=NoEmail`;
      }
      const ok = await isApprovedUser(user.email);
      if (ok) return true;
      const email = encodeURIComponent(user.email);
      return `/pdc-landing.html?error=AccessDenied&email=${email}`;
    },
    jwt({ token, user }) {
      if (user?.email) token.email = user.email;
      return token;
    },
    session({ session, token }) {
      if (token.email) session.user.email = token.email as string;
      return session;
    },
  },
});
