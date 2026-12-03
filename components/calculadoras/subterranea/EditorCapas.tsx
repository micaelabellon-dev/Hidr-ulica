"use client";

import { useRef, useState } from "react";
import { Copy, Eraser, PaintBucket, Paintbrush } from "lucide-react";
import { botonArchivo } from "@/components/calculadoras/comun/BarraArchivos";
import { fmt } from "@/lib/calculadoras/formato";
import { TIPO_ACTIVA, TIPO_FIJA, TIPO_INACTIVA } from "@/lib/calc/subterranea/celdas";
import { escalaColor } from "./escala";

export interface CapaEditable {
  id: string;
  nombre: string;
  unidad: string;
  ayuda: string;
  /** Matriz actual de la capa (null = vacía). */
  valores: (number | null)[][];
  /** Texto con tabuladores de la capa, tal cual está guardado. */
  texto: string;
  onTexto: (texto: string) => void;
  onValores: (valores: (number | null)[][]) => void;
  /** Capa de tipo de celda: se pinta con tres botones en lugar de un número. */
  esTipo?: boolean;
  /** Pincel por defecto. */
  pincel?: string;
}

interface EditorCapasProps {
  capas: CapaEditable[];
  /** Tipo de cada celda, para atenuar las inactivas en las demás capas. */
  tipo: number[][];
}

const TIPOS = [
  { valor: TIPO_ACTIVA, nombre: "Activa", color: "var(--celda-activa)" },
  { valor: TIPO_FIJA, nombre: "Nivel fijo", color: "var(--celda-fija)" },
  { valor: TIPO_INACTIVA, nombre: "Inactiva", color: "transparent" },
] as const;

/**
 * Editor de las capas del modelo, como las hojas de la planilla (i, hfix, T,
 * W, QN, río): se elige la capa, se pinta con el mouse o el dedo arrastrando
 * sobre la grilla, o se pega la matriz copiada de Excel.
 */
export function EditorCapas({ capas, tipo }: EditorCapasProps) {
  const [idCapa, setIdCapa] = useState(capas[0].id);
  const capa = capas.find((c) => c.id === idCapa) ?? capas[0];
  const [pinceles, setPinceles] = useState<Record<string, string>>({});
  const pincel = pinceles[capa.id] ?? capa.pincel ?? "";
  const setPincel = (v: string) => setPinceles((p) => ({ ...p, [capa.id]: v }));
  const [borrando, setBorrando] = useState(false);
  const [borrador, setBorrador] = useState<(number | null)[][] | null>(null);
  const [verTexto, setVerTexto] = useState(false);
  const [hover, setHover] = useState<[number, number] | null>(null);
  const [copiado, setCopiado] = useState(false);
  const pintando = useRef(false);
  const svg = useRef<SVGSVGElement>(null);

  const valores = borrador ?? capa.valores;
  const filas = valores.length;
  const columnas = valores[0]?.length ?? 0;
  const lado = Math.max(6, Math.min(40, 640 / Math.max(columnas, 1), 460 / Math.max(filas, 1)));
  const ancho = columnas * lado;
  const alto = filas * lado;

  const numeros = valores.flat().filter((v): v is number => v !== null && v !== 0);
  const vMin = numeros.length ? Math.min(...numeros) : 0;
  const vMax = numeros.length ? Math.max(...numeros) : 1;
  const valorPincel = (): number | null => {
    if (borrando) return capa.esTipo ? TIPO_INACTIVA : null;
    const v = Number(pincel.replace(",", "."));
    return pincel.trim() === "" || !Number.isFinite(v) ? null : v;
  };

  const celdaDe = (e: React.PointerEvent): [number, number] | null => {
    const s = svg.current;
    const ctm = s?.getScreenCTM();
    if (!s || !ctm) return null;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse());
    const j = Math.floor(p.x / lado);
    const i = Math.floor(p.y / lado);
    return i >= 0 && j >= 0 && i < filas && j < columnas ? [i, j] : null;
  };
  const pintar = (e: React.PointerEvent, base: (number | null)[][]) => {
    const c = celdaDe(e);
    if (!c) return base;
    const v = valorPincel();
    if (base[c[0]][c[1]] === v) return base;
    const nueva = base.map((f) => [...f]);
    nueva[c[0]][c[1]] = v;
    setBorrador(nueva);
    return nueva;
  };
  const terminar = () => {
    if (pintando.current && borrador) capa.onValores(borrador);
    pintando.current = false;
    setBorrador(null);
  };

  const rellenar = () => {
    const v = valorPincel();
    capa.onValores(valores.map((f, i) => f.map((x, j) => (capa.esTipo || tipo[i]?.[j] !== TIPO_INACTIVA ? v : x))));
  };

  const colorDe = (v: number | null, i: number, j: number) => {
    if (capa.esTipo) return TIPOS.find((t) => t.valor === (v ?? 0))?.color ?? "transparent";
    if (v === null || v === 0) return "transparent";
    return escalaColor(vMax === vMin ? 0.6 : (v - vMin) / (vMax - vMin), tipo[i]?.[j] === TIPO_INACTIVA ? 0.35 : 1);
  };
  const mostrarNumeros = lado >= 26 && !capa.esTipo;
  const hv = hover ? valores[hover[0]]?.[hover[1]] : undefined;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Capa a editar">
        {capas.map((c) => (
          <button
            key={c.id}
            type="button"
            role="tab"
            aria-selected={c.id === capa.id}
            onClick={() => {
              setIdCapa(c.id);
              setBorrando(false);
            }}
            className={`rounded-full border px-3 py-1 text-xs transition-colors ${c.id === capa.id ? "border-primary bg-primary text-primary-foreground" : "border-input hover:bg-secondary"}`}
          >
            {c.nombre}
          </button>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">{capa.ayuda}</p>

      <div className="flex flex-wrap items-end gap-2">
        {capa.esTipo ? (
          TIPOS.map((t) => (
            <button
              key={t.valor}
              type="button"
              onClick={() => {
                setPincel(String(t.valor));
                setBorrando(false);
              }}
              className={`${botonArchivo} ${!borrando && pincel === String(t.valor) ? "border-primary ring-2 ring-primary/30" : ""}`}
            >
              <span className="h-3 w-3 rounded-sm border border-border" style={{ background: t.color }} />
              {t.nombre}
            </button>
          ))
        ) : (
          <label className="flex items-center gap-1.5 text-xs">
            <Paintbrush className="h-3.5 w-3.5 text-muted-foreground" />
            Pincel
            <input
              value={pincel}
              onChange={(e) => {
                setPincel(e.target.value);
                setBorrando(false);
              }}
              inputMode="decimal"
              className="h-7 w-24 rounded-md border border-input bg-background px-2 font-mono text-xs"
              aria-label={`Valor del pincel (${capa.unidad})`}
            />
            <span className="text-muted-foreground">{capa.unidad}</span>
          </label>
        )}
        {!capa.esTipo && (
          <button type="button" onClick={() => setBorrando((b) => !b)} className={`${botonArchivo} ${borrando ? "border-primary ring-2 ring-primary/30" : ""}`}>
            <Eraser className="h-3.5 w-3.5" />
            Borrar
          </button>
        )}
        <button type="button" onClick={rellenar} className={botonArchivo} title={capa.esTipo ? "Poner todas las celdas con el pincel" : "Poner el valor del pincel en todas las celdas del acuífero"}>
          <PaintBucket className="h-3.5 w-3.5" />
          {capa.esTipo ? "Rellenar todo" : "Rellenar el acuífero"}
        </button>
        <button type="button" onClick={() => setVerTexto((v) => !v)} className={botonArchivo}>
          {verTexto ? "Ocultar matriz" : "Pegar o copiar matriz"}
        </button>
      </div>

      <div className="relative overflow-x-auto">
        <svg
          ref={svg}
          viewBox={`0 0 ${ancho} ${alto}`}
          className="w-full touch-none select-none"
          style={{ maxHeight: "34rem", maxWidth: ancho * 1.6 }}
          role="application"
          aria-label={`Grilla de la capa ${capa.nombre}: arrastrá para pintar`}
          onPointerDown={(e) => {
            (e.target as Element).setPointerCapture?.(e.pointerId);
            pintando.current = true;
            pintar(e, capa.valores);
          }}
          onPointerMove={(e) => {
            setHover(celdaDe(e));
            if (pintando.current) pintar(e, borrador ?? capa.valores);
          }}
          onPointerUp={terminar}
          onPointerCancel={terminar}
          onPointerLeave={() => setHover(null)}
        >
          {valores.map((fila, i) =>
            fila.map((v, j) => (
              <g key={`${i}-${j}`}>
                <rect
                  x={j * lado}
                  y={i * lado}
                  width={lado}
                  height={lado}
                  fill={colorDe(v, i, j)}
                  stroke="var(--border)"
                  strokeWidth={0.6}
                  strokeDasharray={tipo[i]?.[j] === TIPO_INACTIVA && !capa.esTipo ? "2 2" : undefined}
                />
                {mostrarNumeros && v !== null && v !== 0 && (
                  <text x={j * lado + lado / 2} y={i * lado + lado / 2} textAnchor="middle" dominantBaseline="central" fontSize={Math.min(10, lado / 3.4)} className="pointer-events-none fill-current font-mono">
                    {Math.abs(v) >= 100 ? fmt(v, 0) : fmt(v, Math.abs(v) < 1 ? 3 : 1)}
                  </text>
                )}
              </g>
            ))
          )}
          {hover && <rect x={hover[1] * lado} y={hover[0] * lado} width={lado} height={lado} fill="none" stroke="var(--primary)" strokeWidth={2} pointerEvents="none" />}
        </svg>
      </div>
      <p className="h-4 font-mono text-[11px] text-muted-foreground tabular-nums" aria-live="polite">
        {hover &&
          `fila ${hover[0] + 1}, col ${hover[1] + 1}: ${
            capa.esTipo ? (TIPOS.find((t) => t.valor === (hv ?? 0))?.nombre ?? "—") : hv === null || hv === undefined ? "vacía" : `${fmt(hv, Math.abs(hv) < 1 ? 4 : 2)} ${capa.unidad}`
          }`}
        {!hover && !capa.esTipo && numeros.length > 0 && `rango ${fmt(vMin, Math.abs(vMin) < 1 ? 4 : 2)} – ${fmt(vMax, Math.abs(vMax) < 1 ? 4 : 2)} ${capa.unidad}`}
      </p>

      {verTexto && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs text-muted-foreground">
              Una fila de la grilla por renglón, separadas por tabulación (como sale al copiar de Excel). Coma o punto decimal.
            </p>
            <button
              type="button"
              className={botonArchivo}
              onClick={() => {
                navigator.clipboard?.writeText(capa.texto).then(() => {
                  setCopiado(true);
                  setTimeout(() => setCopiado(false), 1500);
                });
              }}
            >
              <Copy className="h-3.5 w-3.5" />
              {copiado ? "Copiada" : "Copiar"}
            </button>
          </div>
          <textarea
            value={capa.texto}
            onChange={(e) => capa.onTexto(e.target.value)}
            spellCheck={false}
            rows={Math.min(14, filas + 1)}
            className="w-full rounded-md border border-input bg-background p-2 font-mono text-[11px] leading-snug whitespace-pre"
            aria-label={`Matriz de la capa ${capa.nombre}`}
          />
        </div>
      )}
    </div>
  );
}
