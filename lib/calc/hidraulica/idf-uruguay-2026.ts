/**
 * Curvas IDF de Uruguay 2026 (OPP, BID, FING-UdelaR, Fundación Ricaldoni,
 * presentadas el 17/12/2026):
 *
 *   P(d, Tr) = P(1 día, 10 años) · CD(d) · CT(Tr)
 *
 *   CT(Tr) = 0,5700 + 0,1867 · ln(Tr)                         Tr en años
 *   CD(d)  = 0,4334 · d / (d + 0,0157)^0,6126   si d ≤ 3 h    d en horas
 *   CD(d)  = 0,8371 · d / (d + 1,5550)^0,8802   si d > 3 h
 *
 * P(1 día, 10 años) se lee del mapa nacional (146 pluviómetros de INUMET,
 * 1980–2024, Gumbel a máximos anuales e interpolación espacial cúbica). Es la
 * lluvia de un día pluviométrico, no de 24 h corridas: por eso CD(24 h) ≈ 1,16.
 * No se usa para duraciones menores a 0,25 h.
 *
 * La metodología vigente con la que se compara es la de Rodríguez Fontal
 * (1980), con P(3 h, 10 años) de su mapa de isohietas (ver tormenta.ts).
 */

import { coefDuracion, coefTr, laminaUruguay } from "./tormenta";

export const D_MIN_HORAS = 0.25;

/** CT(Tr) de las curvas 2026. */
export const coefTr2026 = (tr: number) => 0.57 + 0.1867 * Math.log(tr);

/** CD(d) de las curvas 2026, d en horas. */
export const coefDuracion2026 = (dHoras: number) =>
  dHoras <= 3 ? (0.4334 * dHoras) / (dHoras + 0.0157) ** 0.6126 : (0.8371 * dHoras) / (dHoras + 1.555) ** 0.8802;

/** Lámina P(d, Tr) en mm con las curvas 2026. */
export function lamina2026(p1d10Mm: number, dHoras: number, tr: number): number {
  return p1d10Mm * coefDuracion2026(dHoras) * coefTr2026(tr);
}

/** Valores orientativos de P(1 día, 10 años) leídos del mapa (mm); para el proyecto, leer el mapa en el punto. */
export const P1D10_ORIENTATIVO: readonly { zona: string; mm: string }[] = [
  { zona: "Montevideo y costa sur", mm: "~130" },
  { zona: "Centro-sur", mm: "~140" },
  { zona: "Costa este", mm: "~150" },
  { zona: "Noreste", mm: "~140" },
  { zona: "Litoral norte", mm: "150–170" },
  { zona: "Extremo norte", mm: "~180" },
];

/** Duraciones de referencia (h) para tablas y gráficos. */
export const DURACIONES_REF = [0.25, 0.5, 1, 2, 3, 6, 12, 24] as const;
export const TR_REF = [2, 5, 10, 25, 50, 100] as const;

export interface DatosIdf2026 {
  p1d10Mm: number;
  /** P(3 h, 10 años) de Rodríguez Fontal, para comparar; null para no comparar. */
  p310Mm: number | null;
  dHoras: number;
  tr: number;
}

export interface FilaIdf {
  tr: number;
  laminaMm: number;
  intensidadMmH: number;
  laminaVigenteMm: number | null;
  intensidadVigenteMmH: number | null;
}

export interface ResultadoIdf2026 {
  cd: number;
  ct: number;
  laminaMm: number;
  intensidadMmH: number;
  /** Vigente (Rodríguez Fontal, sin reducción por área). */
  vigente: { cd: number; ct: number; laminaMm: number; intensidadMmH: number } | null;
  /** Tabla por período de retorno para la duración elegida. */
  porTr: FilaIdf[];
  avisos: string[];
}

export function validarIdf2026(d: DatosIdf2026): string[] {
  const e: string[] = [];
  if (!(d.p1d10Mm > 0)) e.push("P(1 día, 10 años) tiene que ser un número mayor que cero.");
  if (d.p310Mm !== null && !(d.p310Mm > 0)) e.push("P(3 h, 10 años) tiene que ser mayor que cero (o dejalo vacío para no comparar).");
  if (!(d.dHoras >= D_MIN_HORAS)) e.push(`La duración tiene que ser de al menos ${String(D_MIN_HORAS).replace(".", ",")} h (15 min): las curvas 2026 no valen para duraciones menores.`);
  if (!(d.tr > 1)) e.push("El período de retorno tiene que ser mayor que 1 año.");
  return e;
}

export function calcularIdf2026(d: DatosIdf2026): ResultadoIdf2026 {
  const avisos: string[] = [];
  const cd = coefDuracion2026(d.dHoras);
  const ct = coefTr2026(d.tr);
  const laminaMm = d.p1d10Mm * cd * ct;
  if (d.dHoras > 72) avisos.push("Duración mayor a 3 días: fuera del rango habitual de las curvas, revisá el informe de la metodología.");
  if (d.tr > 500) avisos.push("Período de retorno muy alto: la extrapolación de Gumbel a más de ~5 veces el largo del registro (45 años) es incierta.");
  if (d.p1d10Mm < 100 || d.p1d10Mm > 220) avisos.push("P(1 día, 10 años) fuera del rango del mapa de Uruguay (aprox. 125 a 185 mm): revisá el valor.");
  const vig = (tr: number) => (d.p310Mm === null ? null : laminaUruguay(d.p310Mm, d.dHoras, tr, 0));
  const vigLamina = vig(d.tr);
  const vigente =
    vigLamina === null ? null : { cd: coefDuracion(d.dHoras), ct: coefTr(d.tr), laminaMm: vigLamina, intensidadMmH: vigLamina / d.dHoras };
  const porTr = [...new Set([...TR_REF, d.tr])]
    .sort((a, b) => a - b)
    .map((tr) => {
      const l = lamina2026(d.p1d10Mm, d.dHoras, tr);
      const lv = vig(tr);
      return { tr, laminaMm: l, intensidadMmH: l / d.dHoras, laminaVigenteMm: lv, intensidadVigenteMmH: lv === null ? null : lv / d.dHoras };
    });
  return { cd, ct, laminaMm, intensidadMmH: laminaMm / d.dHoras, vigente, porTr, avisos };
}
