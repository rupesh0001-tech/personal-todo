import type { Metadata } from "next";
import { Inter } from "next/font/google";
import { Toaster } from "sonner";
import "./globals.css";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "Taskflow — Fast Kanban & Calendar Todo",
  description: "In-memory fast Kanban and Calendar todo app inspired by Todoist",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${inter.variable} dark h-full antialiased`}>
      <body className="min-h-full bg-[#1e1e1e] text-[#ececec] font-sans overflow-x-hidden selection:bg-[#dc4c3e]/30 selection:text-white">
        {children}
        <Toaster
          position="bottom-left"
          theme="dark"
          toastOptions={{
            style: {
              background: "#282828",
              border: "1px solid #3a3a3a",
              color: "#ececec",
              borderRadius: "10px",
              fontSize: "13px",
            },
          }}
        />
      </body>
    </html>
  );
}
