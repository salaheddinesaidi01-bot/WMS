import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "Mini-ERP Stock & Facturation",
    template: "%s | Mini-ERP Stock & Facturation",
  },
  description:
    "Application de gestion de stock, bons de livraison, facturation et suivi des créances en réseau local.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="fr">
      <body className="min-h-screen font-sans antialiased">{children}</body>
    </html>
  );
}
