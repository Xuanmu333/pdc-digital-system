import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Providers from "./providers";
import TopNav from "@/components/TopNav";
import PageAccessGate from "@/components/PageAccessGate";
import { RoadmapControlsProvider } from "@/lib/roadmap-controls";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "PDC Program Management",
  description: "PDC Program Management — Roadmap & Schedule",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="zh-CN"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full">
        <Providers>
          <RoadmapControlsProvider>
            <TopNav />
            {/* 顶部 72px 固定导航,内容区留出相同高度避免被遮挡;浅色主题背景 */}
            <main className="min-h-screen overflow-x-auto bg-[#fafafa] pt-[72px]">
              <PageAccessGate>{children}</PageAccessGate>
            </main>
          </RoadmapControlsProvider>
        </Providers>
      </body>
    </html>
  );
}
