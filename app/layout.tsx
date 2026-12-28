import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = {
  title: "LendLoop | Share more. Buy less.",
  description: "Borrow what you need and lend what you don't. A neighbourhood tool-share.",
};
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
