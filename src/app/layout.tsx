import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Be you. | Peluquería en Parets del Vallès", template: "%s | Be you." },
  description: "Peluquería en Parets del Vallès, Barcelona.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="es" className="h-full antialiased">
      <body className="min-h-full">{children}</body>
    </html>
  );
}
