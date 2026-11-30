import { redirect } from "next/navigation";

/** 根路径重定向到静态首页(pdc-landing.html) */
export default function Home() {
  redirect("/pdc-landing.html");
}
