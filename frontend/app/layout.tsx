import type { Metadata } from "next";
import "./globals.css";
import Layout from "../components/Layout";

export const metadata: Metadata = {
  title: "OpportunityOS",
  description: "Personal economic operating system powered by AI.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className="dark">
      <body className="bg-background text-slate-100">
        <Layout>{children}</Layout>
      </body>
    </html>
  );
}
