"use client";

import { useState } from "react";
import { fmt } from "@/lib/calculadoras/formato";
import { TIPO_FIJA, type FlujosCelda } from "@/lib/calc/subterranea/celdas";
import { escalaColor } from "./escala";

interface MapaNivelesProps {
  h: (number | null)[][];
  tipo: number[][];
  pozo: number[][];
  rioC: number[][];
  flujos: (FlujosCelda | null)[][];
  deltaM: number;
  hMin: number;
  hMax: number;
  seleccion: [number, number] | null;
  onSeleccion: (celda: [number, number] | null) => void;
}

/** Marcas "lindas" para las isopiezas. */
function niveles(min: number, max: number, cantidad = 10): number[] {
  if (!(max > min)) return [];
  const crudo = (max - min) / cantidad;
  const pot = 10 ** Math.floor(Math.log10(crudo));
  const paso = [1, 2, 2.5, 5, 10].map((k) => k * pot).find((p) => p >= crudo) ?? crudo;
  const out: number[] = [];
  for (let v = Math.ceil(min / paso) * paso; v < max; v += paso) if (v > min) out.push(+v.toPrecision(10));
  return out;
}

/**
 * Isolíneas por "marching squares" sobre los centros de celda: en cada
 * cuadrado de cuatro celdas con nivel se cortan los lados donde el nivel
 * cruza el valor y se unen los cortes.
 */
function isolineas(h: (number | null)[][], v: number, lado: number): string {
  const segs: string[] = [];
  const P = (i: number, j: number) => [j * lado + lado / 2, i * lado + lado / 2] as const;
  for (let i = 0; i < h.length - 1; i++)
    for (let j = 0; j < h[0].length - 1; j++) {
      const a = h[i][j];
      const b = h[i][j + 1];
      const c = h[i + 1][j + 1];
      const d = h[i + 1][j];
      if (a === null || b === null || c === null || d === null) continue;
      const esquinas = [
        [a, P(i, j)],
        [b, P(i, j + 1)],
        [c, P(i + 1, j + 1)],
        [d, P(i + 1, j)],
      ] as const;
      const cortes: (readonly [number, number])[] = [];
      for (let k = 0; k < 4; k++) {
        const [h1, p1] = esquinas[k];
        const [h2, p2] = esquinas[(k + 1) % 4];
        if ((h1 < v && h2 >= v) || (h1 >= v && h2 < v)) {
          const t = (v - h1) / (h2 - h1);
          cortes.push([p1[0] + (p2[0] - p1[0]) * t, p1[1] + (p2[1] - p1[1]) * t]);
        }
      }
      if (cortes.length === 2) segs.push(`M${cortes[0][0]},${cortes[0][1]}L${cortes[1][0]},${cortes[1][1]}`);
      else if (cortes.length === 4) {
        // Punto de ensilladura: se decide con el promedio del cuadrado.
        const centro = (a + b + c + d) / 4;
        const [p0, p1, p2, p3] = cortes;
        if ((centro >= v) === (a >= v)) segs.push(`M${p0[0]},${p0[1]}L${p3[0]},${p3[1]}M${p1[0]},${p1[1]}L${p2[0]},${p2[1]}`);
        else segs.push(`M${p0[0]},${p0[1]}L${p1[0]},${p1[1]}M${p2[0]},${p2[1]}L${p3[0]},${p3[1]}`);
      }
    }
  return segs.join("");
}

/**
 * Mapa en planta de los niveles calculados: color por nivel, isopiezas,
 * flechas de flujo (−∇h), pozos, ríos y celdas de nivel fijo. Tocar una celda
 * muestra su nivel y su balance.
 */
export function MapaNiveles(p: MapaNivelesProps) {
  const [hover, setHover] = useState<[number, number] | null>(null);
  const filas = p.h.length;
  const columnas = p.h[0]?.length ?? 0;
  const lado = Math.max(6, Math.min(40, 640 / Math.max(columnas, 1), 460 / Math.max(filas, 1)));
  const ancho = columnas * lado;
  const alto = filas * lado;
  const rango = p.hMax - p.hMin || 1;
  const lineas = niveles(p.hMin, p.hMax);
  const cada = Math.max(1, Math.round(Math.max(filas, columnas) / 14));

  const celdaDe = (e: React.PointerEvent<SVGSVGElement>): [number, number] | null => {
    const ctm = e.currentTarget.getScreenCTM();
    if (!ctm) return null;
    const q = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse());
    const i = Math.floor(q.y / lado);
    const j = Math.floor(q.x / lado);
    return i >= 0 && j >= 0 && i < filas && j < columnas && p.h[i][j] !== null ? [i, j] : null;
  };
  const marcada = hover ?? p.seleccion;
  const hm = marcada ? p.h[marcada[0]][marcada[1]] : null;

  // Flechas: dirección de −∇h por diferencias centradas, largo fijo.
  const flechas: { x: number; y: number; dx: number; dy: number }[] = [];
  for (let i = Math.floor(cada / 2); i < filas; i += cada)
    for (let j = Math.floor(cada / 2); j < columnas; j += cada) {
      const c = p.h[i][j];
      if (c === null) continue;
      const g = (a: number | null | undefined, b: number | null | undefined) => (a != null && b != null ? (b - a) / 2 : a != null ? c - a : b != null ? b - c : 0);
      const gx = g(p.h[i][j - 1], p.h[i][j + 1]);
      const gy = g(p.h[i - 1]?.[j], p.h[i + 1]?.[j]);
      const m = Math.hypot(gx, gy);
      if (m < rango * 1e-4) continue;
      flechas.push({ x: j * lado + lado / 2, y: i * lado + lado / 2, dx: -gx / m, dy: -gy / m });
    }
  const largoFlecha = lado * cada * 0.42;

  return (
    <figure className="space-y-2">
      <figcaption className="flex flex-wrap items-center justify-between gap-2 text-sm font-medium">
        Niveles piezométricos en planta
        <span className="flex items-center gap-2 text-[11px] font-normal text-muted-foreground">
          <span className="font-mono tabular-nums">{fmt(p.hMin, 2)}</span>
          <span className="h-2.5 w-24 rounded-full" style={{ background: `linear-gradient(90deg, ${escalaColor(0)}, ${escalaColor(0.5)}, ${escalaColor(1)})` }} />
          <span className="font-mono tabular-nums">{fmt(p.hMax, 2)} m</span>
        </span>
      </figcaption>
      <div className="overflow-x-auto">
        <svg
          viewBox={`-1 -1 ${ancho + 2} ${alto + 2}`}
          className="w-full touch-none"
          style={{ maxHeight: "36rem", maxWidth: ancho * 1.6 }}
          role="img"
          aria-label="Mapa de niveles piezométricos con isopiezas, pozos y ríos"
          onPointerMove={(e) => setHover(celdaDe(e))}
          onPointerLeave={() => setHover(null)}
          onPointerDown={(e) => p.onSeleccion(celdaDe(e))}
        >
          <defs>
            <marker id="mapa-punta" viewBox="0 0 6 6" refX="5" refY="3" markerWidth="5" markerHeight="5" orient="auto">
              <path d="M0,0 L6,3 L0,6 Z" fill="#1f3550" opacity="0.7" />
            </marker>
            <pattern id="mapa-rio" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <line x1="0" y1="0" x2="0" y2="5" stroke="#2a598c" strokeWidth="1.4" opacity="0.6" />
            </pattern>
          </defs>
          {p.h.map((fila, i) =>
            fila.map((v, j) =>
              v === null ? null : (
                <rect key={`${i}-${j}`} x={j * lado} y={i * lado} width={lado + 0.3} height={lado + 0.3} fill={escalaColor((v - p.hMin) / rango)} />
              )
            )
          )}
          {/* Ríos y celdas de nivel fijo */}
          {p.tipo.map((fila, i) =>
            fila.map((t, j) => {
              if (p.h[i][j] === null) return null;
              if (t === TIPO_FIJA)
                return <rect key={`f${i}-${j}`} x={j * lado + 1} y={i * lado + 1} width={lado - 2} height={lado - 2} fill="none" stroke="#1f3550" strokeWidth={1.2} />;
              if (p.rioC[i][j] > 0) return <rect key={`r${i}-${j}`} x={j * lado} y={i * lado} width={lado} height={lado} fill="url(#mapa-rio)" />;
              return null;
            })
          )}
          {lineas.map((v, k) => (
            <path key={v} d={isolineas(p.h, v, lado)} fill="none" stroke="#1d2b38" strokeWidth={k % 2 === 0 ? 1 : 0.6} opacity={0.55} />
          ))}
          {flechas.map((f, k) => (
            <line
              key={k}
              x1={f.x - (f.dx * largoFlecha) / 2}
              y1={f.y - (f.dy * largoFlecha) / 2}
              x2={f.x + (f.dx * largoFlecha) / 2}
              y2={f.y + (f.dy * largoFlecha) / 2}
              stroke="#1f3550"
              strokeWidth={0.9}
              opacity={0.55}
              markerEnd="url(#mapa-punta)"
            />
          ))}
          {/* Pozos */}
          {p.pozo.map((fila, i) =>
            fila.map((q, j) =>
              q !== 0 && p.h[i][j] !== null ? (
                <g key={`p${i}-${j}`}>
                  <circle cx={j * lado + lado / 2} cy={i * lado + lado / 2} r={Math.max(3, lado * 0.3)} fill={q > 0 ? "var(--mat-critico)" : "#2a8c5a"} stroke="#fff" strokeWidth={1.2} />
                </g>
              ) : null
            )
          )}
          {marcada && <rect x={marcada[1] * lado} y={marcada[0] * lado} width={lado} height={lado} fill="none" stroke="var(--primary)" strokeWidth={2.2} />}
        </svg>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
        <span className="flex items-center gap-1">
          <svg width="10" height="10" aria-hidden="true"><circle cx="5" cy="5" r="4" fill="var(--mat-critico)" /></svg>
          pozo de bombeo
        </span>
        <span className="flex items-center gap-1">
          <svg width="10" height="10" aria-hidden="true"><circle cx="5" cy="5" r="4" fill="#2a8c5a" /></svg>
          inyección
        </span>
        <span className="flex items-center gap-1">
          <svg width="12" height="10" aria-hidden="true"><rect x="1" y="1" width="10" height="8" fill="none" stroke="#1f3550" /></svg>
          nivel fijo
        </span>
        <span className="flex items-center gap-1">
          <svg width="12" height="10" aria-hidden="true"><rect width="12" height="10" fill="#9fc0dc" /><path d="M0,10 L10,0 M4,10 L12,2" stroke="#2a598c" /></svg>
          río o lago
        </span>
        <span>isopiezas cada {lineas.length > 1 ? fmt(lineas[1] - lineas[0], lineas[1] - lineas[0] < 1 ? 2 : 1) : "—"} m · flechas: sentido del flujo</span>
      </div>
      <p className="h-4 font-mono text-[11px] tabular-nums" aria-live="polite">
        {marcada && hm !== null && `fila ${marcada[0] + 1}, col ${marcada[1] + 1} · x = ${fmt((marcada[1] + 0.5) * p.deltaM, 0)} m, y = ${fmt((marcada[0] + 0.5) * p.deltaM, 0)} m · h = ${fmt(hm, 3)} m`}
      </p>
    </figure>
  );
}
