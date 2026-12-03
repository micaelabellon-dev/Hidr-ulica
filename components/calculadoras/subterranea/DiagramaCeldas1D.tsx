import { fmt } from "@/lib/calculadoras/formato";
import type { Borde } from "@/lib/calc/subterranea/transitorio";

interface DiagramaCeldas1DProps {
  niveles: number[];
  inicial: number[];
  izquierdo: Borde;
  derecho: Borde;
  /** Índice de la celda con pozo, o null. */
  pozo: number | null;
  dxM: number;
  tiempo: string;
}

const T = { fontSize: 10, className: "fill-current font-mono" } as const;
const T_SUAVE = { fontSize: 9.5, className: "fill-muted-foreground" } as const;

/**
 * Corte del acuífero confinado dividido en celdas: cada celda como un
 * depósito con su piezómetro. A la izquierda y a la derecha, lo que hay en el
 * borde (embalse, ladera impermeable o río con lecho colmatado). La línea
 * punteada es el nivel inicial.
 */
export function DiagramaCeldas1D(p: DiagramaCeldas1DProps) {
  const ancho = 640;
  const alto = 262;
  const n = p.niveles.length;
  const x0 = 96;
  const x1 = ancho - 96;
  const w = (x1 - x0) / n;
  const yTecho = 150;
  const yBase = 205;
  const niveles = [...p.niveles, ...p.inicial, ...[p.izquierdo, p.derecho].flatMap((b) => (b.tipo === "impermeable" ? [] : [b.h]))];
  const zMax = Math.max(...niveles);
  const zMin = Math.min(...niveles);
  const margen = (zMax - zMin || 1) * 0.15;
  const Y = (z: number) => 24 + ((zMax + margen - z) / (zMax - zMin + 2 * margen || 1)) * (yTecho - 40);
  const linea = (zs: number[]) => zs.map((z, i) => `${i ? "L" : "M"}${x0 + (i + 0.5) * w},${Y(z)}`).join(" ");

  const borde = (b: Borde, lado: "izq" | "der") => {
    const xa = lado === "izq" ? 18 : x1;
    const xb = lado === "izq" ? x0 : ancho - 18;
    const xm = (xa + xb) / 2;
    if (b.tipo === "impermeable")
      return (
        <g>
          <path d={`M${xa},${yBase + 12} L${xa},${yTecho - 50} L${xb},${yTecho - 20} L${xb},${yBase + 12} Z`} fill="var(--mat-terreno)" stroke="var(--mat-canal-borde)" />
          {[0, 1, 2, 3].map((k) => (
            <line key={k} x1={xa + 6} x2={xb - 6} y1={yTecho - 8 + k * 14} y2={yTecho - 14 + k * 14} stroke="var(--mat-canal-borde)" opacity="0.4" />
          ))}
          <text x={xm} y={yBase + 28} textAnchor="middle" {...T_SUAVE}>
            impermeable
          </text>
        </g>
      );
    const yAgua = Y(b.h);
    return (
      <g>
        <rect x={xa} y={yAgua} width={xb - xa} height={yBase - yAgua} className="fill-mat-agua" />
        <line x1={xa} x2={xb} y1={yAgua} y2={yAgua} stroke="var(--mat-agua-borde)" strokeWidth="1.5" />
        {b.tipo === "colmatado" && <rect x={lado === "izq" ? xb - 7 : xa} y={yTecho} width={7} height={yBase - yTecho} fill="var(--mat-terreno)" stroke="var(--mat-canal-borde)" />}
        <text x={xm} y={yAgua - 6} textAnchor="middle" {...T}>
          {fmt(b.h, 2)}
        </text>
        <text x={xm} y={yBase + 28} textAnchor="middle" {...T_SUAVE}>
          {b.tipo === "colmatado" ? "río, lecho colmatado" : lado === "izq" ? "embalse / nivel fijo" : "nivel fijo"}
        </text>
      </g>
    );
  };

  const mostrarNumeros = w >= 34;

  return (
    <figure className="space-y-2">
      <figcaption className="flex flex-wrap items-baseline justify-between gap-2 text-sm font-medium">
        Corte del acuífero en celdas
        <span className="font-mono text-xs font-normal text-muted-foreground">{p.tiempo}</span>
      </figcaption>
      <svg viewBox={`0 0 ${ancho} ${alto}`} className="w-full" role="img" aria-label="Corte del acuífero confinado dividido en celdas con el nivel de cada una">
        {/* Capa confinante y base */}
        <rect x={x0} y={yTecho - 10} width={x1 - x0} height={10} fill="var(--mat-terreno)" opacity="0.8" />
        <rect x={x0} y={yBase} width={x1 - x0} height={10} fill="var(--mat-terreno)" opacity="0.8" />
        {p.niveles.map((h, i) => {
          const x = x0 + i * w;
          return (
            <g key={i}>
              <rect x={x} y={yTecho} width={w} height={yBase - yTecho} fill="var(--mat-agua)" opacity="0.55" stroke="var(--border)" />
              {/* Piezómetro */}
              <line x1={x + w / 2} x2={x + w / 2} y1={yTecho} y2={Math.min(Y(h), yTecho) - 4} stroke="var(--mat-tuberia-borde)" strokeWidth="2.5" opacity="0.5" />
              <line x1={x + w * 0.2} x2={x + w * 0.8} y1={Y(h)} y2={Y(h)} stroke="var(--mat-agua-borde)" strokeWidth="2" />
              {mostrarNumeros && (
                <text x={x + w / 2} y={Y(h) - 5} textAnchor="middle" {...T} fontSize={9.5}>
                  {fmt(h, 2)}
                </text>
              )}
              {n <= 30 && (
                <text x={x + w / 2} y={(yTecho + yBase) / 2 + 3} textAnchor="middle" {...T_SUAVE} fontSize={n > 12 ? 8 : 9.5}>
                  {i + 1}
                </text>
              )}
              {p.pozo === i && (
                <g>
                  <rect x={x + w / 2 - 3} y={yTecho - 34} width={6} height={yBase - yTecho + 34} fill="var(--mat-critico)" opacity="0.7" />
                  <text x={x + w / 2} y={yTecho - 38} textAnchor="middle" {...T_SUAVE}>
                    pozo
                  </text>
                </g>
              )}
            </g>
          );
        })}
        <path d={linea(p.inicial)} fill="none" stroke="var(--muted-foreground)" strokeDasharray="4 3" />
        <path d={linea(p.niveles)} fill="none" stroke="var(--serie-1)" strokeWidth="1.8" />
        {borde(p.izquierdo, "izq")}
        {borde(p.derecho, "der")}
        <text x={(x0 + x1) / 2} y={yBase + 28} textAnchor="middle" {...T_SUAVE}>
          acuífero confinado · Δx = {fmt(p.dxM, 0)} m
        </text>
        <g transform={`translate(${(x0 + x1) / 2 - 60}, ${yBase + 44})`}>
          <line x1={0} x2={16} y1={-3} y2={-3} stroke="var(--muted-foreground)" strokeDasharray="4 3" />
          <text x={20} y={0} {...T_SUAVE}>
            inicial
          </text>
          <line x1={66} x2={82} y1={-3} y2={-3} stroke="var(--serie-1)" strokeWidth="1.8" />
          <text x={86} y={0} {...T_SUAVE}>
            ahora
          </text>
        </g>
      </svg>
    </figure>
  );
}
