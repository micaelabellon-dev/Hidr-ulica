import { describe, expect, it } from "vitest";
import { calcularIdf2026, coefDuracion2026, coefTr2026, lamina2026, validarIdf2026 } from "./idf-uruguay-2026";

// Test de la presentación: Montevideo, d = 1 h. Vigente (Rodríguez Fontal) → nueva, en mm.
const MONTEVIDEO_1H: [number, number, number][] = [
  [2, 31.5, 38.3],
  [5, 41.8, 47.6],
  [10, 48.7, 54.7],
  [50, 63.7, 71.2],
  [100, 70.1, 78.3],
];

describe("IDF Uruguay 2026", () => {
  it("reproduce la tabla de Montevideo (P1d10 = 127,4 mm; vigente P3,10 = 79 mm)", () => {
    const r = calcularIdf2026({ p1d10Mm: 127.4, p310Mm: 79, dHoras: 1, tr: 10 });
    for (const [tr, vigente, nueva] of MONTEVIDEO_1H) {
      const f = r.porTr.find((x) => x.tr === tr)!;
      expect(Math.abs(f.laminaMm - nueva)).toBeLessThanOrEqual(0.15);
      expect(Math.abs(f.laminaVigenteMm! - vigente)).toBeLessThanOrEqual(0.15);
      expect(f.intensidadMmH).toBeCloseTo(f.laminaMm, 9); // d = 1 h
    }
  });

  it("CD coincide con la tabla de referencia donde corresponde y es continuo en 3 h", () => {
    const ref: [number, number][] = [
      [0.25, 0.24],
      [0.5, 0.33],
      [1, 0.44],
      [3, 0.66],
      [6, 0.85],
      [12, 1.01],
      [24, 1.16],
    ];
    for (const [d, cd] of ref) expect(Math.abs(coefDuracion2026(d) - cd)).toBeLessThan(0.015);
    const izq = coefDuracion2026(3);
    const der = coefDuracion2026(3 + 1e-9);
    expect(Math.abs(izq - der)).toBeLessThan(0.002);
  });

  it("CT vale 1 en Tr = 10 y crece con Tr", () => {
    expect(coefTr2026(10)).toBeCloseTo(1, 3);
    expect(coefTr2026(100)).toBeGreaterThan(coefTr2026(50));
    expect(lamina2026(127.4, 1, 10)).toBeCloseTo(54.7, 1);
  });

  it("valida duración mínima y datos", () => {
    expect(validarIdf2026({ p1d10Mm: 127.4, p310Mm: null, dHoras: 0.2, tr: 10 })).toHaveLength(1);
    expect(validarIdf2026({ p1d10Mm: 0, p310Mm: 79, dHoras: 1, tr: 1 })).toHaveLength(2);
    expect(validarIdf2026({ p1d10Mm: 127.4, p310Mm: null, dHoras: 0.25, tr: 2 })).toEqual([]);
    expect(calcularIdf2026({ p1d10Mm: 127.4, p310Mm: null, dHoras: 1, tr: 10 }).vigente).toBeNull();
  });
});
