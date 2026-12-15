import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "API Uptime Monitor",
  description: "Monitor API endpoints, response times, and downtime incidents.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col bg-zinc-50 text-zinc-900 dark:bg-zinc-950 dark:text-zinc-50">
        {children}
      </body>
    </html>
  );
}
