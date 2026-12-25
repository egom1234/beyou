import type { Metadata } from "next";
import { Bellefair, Figtree } from "next/font/google";
import { cn } from "@/lib/utils";
import "./globals.css";

const bellefair = Bellefair({ weight: "400", subsets: ["latin"], variable: "--font-bellefair" });
const figtree = Figtree({ subsets: ["latin"], variable: "--font-figtree" });

export const metadata: Metadata = {
  title: { default: "Be you. | Peluquería en Parets del Vallès", template: "%s | Be you." },
  description: "Peluquería en Parets del Vallès, Barcelona. Reserva tu cita online.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="es" className={cn("h-full antialiased", bellefair.variable, figtree.variable)}>
      <body className="min-h-full">{children}</body>
    </html>
  );
}
