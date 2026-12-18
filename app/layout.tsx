import type { Metadata } from "next";
import localFont from "next/font/local";
import { Shell } from "@/components/shell/Shell";
import { scriptTemaInicial } from "@/components/TemaToggle";
import "./globals.css";

/**
 * Cormorant Garamond para títulos y logo (serif fina, estética cálida);
 * Manrope para la interfaz. La monoespaciada no
 * es decorativa: números, cotas y unidades van en ancho fijo para que no
 * bailen al recalcular mientras se tipea. Mismo criterio tipográfico que el
 * resto de las herramientas de cálculo de la oficina.
 *
 * Las fuentes van en el repo (app/fuentes) en vez de bajarse de Google en
 * cada build: si la descarga falla, el deploy entero se cae.
 */
const sans = localFont({
  variable: "--font-body",
  display: "swap",
  src: [
    { path: "./fuentes/manrope-latin-400-normal.woff2", weight: "400", style: "normal" },
    { path: "./fuentes/manrope-latin-500-normal.woff2", weight: "500", style: "normal" },
    { path: "./fuentes/manrope-latin-600-normal.woff2", weight: "600", style: "normal" },
    { path: "./fuentes/manrope-latin-700-normal.woff2", weight: "700", style: "normal" },
    { path: "./fuentes/manrope-latin-800-normal.woff2", weight: "800", style: "normal" },
  ],
});

const mono = localFont({
  variable: "--font-mono-tecnica",
  display: "swap",
  src: [
    { path: "./fuentes/ibm-plex-mono-latin-400-normal.woff2", weight: "400", style: "normal" },
    { path: "./fuentes/ibm-plex-mono-latin-500-normal.woff2", weight: "500", style: "normal" },
  ],
});

const display = localFont({
  variable: "--font-display",
  display: "swap",
  src: [
    { path: "./fuentes/cormorant-garamond-latin-400-normal.woff2", weight: "400", style: "normal" },
    { path: "./fuentes/cormorant-garamond-latin-500-normal.woff2", weight: "500", style: "normal" },
    { path: "./fuentes/cormorant-garamond-latin-600-normal.woff2", weight: "600", style: "normal" },
  ],
});

const descripcion =
  "Calculadoras de hidráulica: pérdida de carga en tuberías, golpe de ariete, estaciones de bombeo (pozo, bomba y potencia), tirante normal en canales con Manning y balance hídrico de embalses.";

export const metadata: Metadata = {
  title: {
    default: "HidroCalc · Calculadoras de hidráulica",
    template: "%s · HidroCalc",
  },
  description: descripcion,
  applicationName: "HidroCalc",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="es"
      className={`${sans.variable} ${mono.variable} ${display.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: scriptTemaInicial }} />
      </head>
      <body className="min-h-full flex flex-col">
        <Shell>{children}</Shell>
      </body>
    </html>
  );
}
