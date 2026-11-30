// Deprecated: 所有 auth 入口已统一到 /pdc-landing.html
// 任何直接访问 /login 的请求(包括 NextAuth 旧跳转)立即 redirect 回首页
import { redirect } from "next/navigation";

export default function LoginPage() {
  redirect("/pdc-landing.html");
}
