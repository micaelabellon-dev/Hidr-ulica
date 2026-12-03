import { fmt } from "@/lib/calculadoras/formato";

interface DiagramaDarcyProps {
  hAM: number;
  hBM: number;
  largoM: number;
  espesorM: number;
  caudalM3d: number;
  vRealMd: number;
}

const T = { fontSize: 10, className: "fill-current font-mono" } as const;
const T_SUAVE = { fontSize: 9.5, className: "fill-muted-foreground" } as const;

/**
 * Tramo de acuífero confinado entre dos piezómetros A y B: la piezométrica
 * baja de hA a hB en el largo L y el agua circula de A hacia B. Esquemático:
 * los niveles se dibujan a escala entre sí, el espesor no.
 */
export function DiagramaDarcy(p: DiagramaDarcyProps) {
  const ancho = 620;
  const alto = 240;
  const xA = 140;
  const xB = 480;
  const yTecho = 128;
  const yBase = 188;
  const zMax = Math.max(p.hAM, p.hBM);
  const zMin = Math.min(p.hAM, p.hBM);
  const rango = zMax - zMin || 1;
  const Y = (z: number) => 34 + ((zMax - z) / rango) * 52;
  const yA = Y(p.hAM);
  const yB = Y(p.hBM);
  const haciaB = p.hAM >= p.hBM;
  const yFlujo = (yTecho + yBase) / 2;

  return (
    <figure className="space-y-2">
      <figcaption className="text-sm font-medium">Tramo de acuífero entre dos piezómetros</figcaption>
      <svg viewBox={`0 0 ${ancho} ${alto}`} className="w-full" role="img" aria-label="Acuífero confinado entre dos piezómetros con la línea piezométrica y el sentido del flujo">
        <rect x={40} y={yTecho - 16} width={510} height={16} fill="var(--mat-terreno)" stroke="var(--mat-canal-borde)" strokeWidth="0.8" />
        <rect x={40} y={yBase} width={510} height={14} fill="var(--mat-terreno)" stroke="var(--mat-canal-borde)" strokeWidth="0.8" />
        <rect x={40} y={yTecho} width={510} height={yBase - yTecho} fill="var(--mat-agua)" opacity="0.5" />
        {Array.from({ length: 34 }, (_, k) => (
          <circle key={k} cx={52 + ((k * 37) % 490)} cy={yTecho + 8 + ((k * 23) % (yBase - yTecho - 14))} r={2.2} fill="var(--mat-canal-borde)" opacity="0.35" />
        ))}
        <text x={44} y={yTecho - 21} {...T_SUAVE}>
          capa confinante
        </text>
        {/* Piezómetros */}
        {[
          [xA, yA, "A", p.hAM],
          [xB, yB, "B", p.hBM],
        ].map(([x, y, n, h]) => (
          <g key={n as string}>
            <rect x={(x as number) - 4} y={(y as number) - 8} width={8} height={yFlujo - (y as number) + 8} fill="none" stroke="var(--mat-tuberia-borde)" strokeWidth="1.4" />
            <rect x={(x as number) - 3} y={y as number} width={6} height={yFlujo - (y as number)} className="fill-mat-agua" />
            <path d={`M${(x as number) - 10},${(y as number) - 6} L${(x as number) - 4},${y as number} L${(x as number) - 10},${(y as number) + 6}`} fill="none" stroke="var(--mat-agua-borde)" />
            <text x={(x as number) - 14} y={(y as number) + 4} textAnchor="end" {...T}>
              h{n} = {fmt(h as number, 2)}
            </text>
          </g>
        ))}
        {/* Piezométrica */}
        <line x1={60} x2={540} y1={yA + ((yB - yA) * (60 - xA)) / (xB - xA)} y2={yA + ((yB - yA) * (540 - xA)) / (xB - xA)} stroke="var(--primary)" strokeDasharray="5 4" />
        <text x={(xA + xB) / 2} y={(yA + yB) / 2 - 8} textAnchor="middle" {...T_SUAVE}>
          piezométrica · i = Δh/L
        </text>
        {/* Flujo */}
        {[0, 1, 2].map((k) => {
          const x1 = 200 + k * 80;
          const x2 = x1 + 46;
          const [a, b] = haciaB ? [x1, x2] : [x2, x1];
          return (
            <g key={k}>
              <line x1={a} x2={b} y1={yFlujo} y2={yFlujo} stroke="var(--mat-agua-borde)" strokeWidth="2" />
              <path d={`M${b},${yFlujo} l${haciaB ? -7 : 7},-4 v8 Z`} fill="var(--mat-agua-borde)" />
            </g>
          );
        })}
        <text x={(xA + xB) / 2} y={yFlujo - 10} textAnchor="middle" {...T}>
          Q = {fmt(Math.abs(p.caudalM3d), Math.abs(p.caudalM3d) < 10 ? 3 : 1)} m³/d · v = {fmt(Math.abs(p.vRealMd), 3)} m/d
        </text>
        {/* Cotas */}
        <line x1={xA} x2={xB} y1={yBase + 26} y2={yBase + 26} stroke="var(--mat-cota)" />
        {[xA, xB].map((x) => (
          <line key={x} x1={x} x2={x} y1={yBase + 21} y2={yBase + 31} stroke="var(--mat-cota)" />
        ))}
        <text x={(xA + xB) / 2} y={yBase + 40} textAnchor="middle" {...T}>
          L = {fmt(p.largoM, 1)} m
        </text>
        <line x1={560} x2={560} y1={yTecho} y2={yBase} stroke="var(--mat-cota)" />
        <text x={566} y={yFlujo - 2} {...T}>
          b
        </text>
        <text x={566} y={yFlujo + 11} {...T_SUAVE}>
          {fmt(p.espesorM, 1)} m
        </text>
      </svg>
    </figure>
  );
}
