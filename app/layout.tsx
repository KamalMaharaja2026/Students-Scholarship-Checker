import type { ReactNode } from "react";
import "./globals.css";

export const metadata = {
  title: "ScholarScout",
  description: "Find scholarships that match your student record.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
