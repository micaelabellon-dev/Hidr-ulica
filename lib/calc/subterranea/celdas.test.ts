import { describe, expect, it } from "vitest";
import { mediaArmonica, resolverCeldas, textoAMatriz, matrizATexto, validarModelo, type ModeloCeldas } from "./celdas";
import excel from "./__fixtures__/excel-celdas.json";

type Ejemplo = ModeloCeldas & { esperado: { h: (number | null)[][]; balance?: Record<string, number | null> } };
const ejemplos = excel as unknown as Record<string, Ejemplo>;

function maxDif(a: (number | null)[][], b: (number | null)[][]) {
  let d = 0;
  a.forEach((f, i) => f.forEach((v, j) => {
    const w = b[i][j];
    if (v !== null && w !== null) d = Math.max(d, Math.abs(v - w));
  }));
  return d;
}

describe("modelo de celdas contra las planillas de clase", () => {
  for (const [nombre, m] of Object.entries(ejemplos)) {
    it(`${nombre}: mismos niveles que Excel`, () => {
      expect(validarModelo(m)).toEqual([]);
      const r = resolverCeldas(m, { tolerancia: 1e-9 });
      expect(r.convergio).toBe(true);
      // Excel deja de iterar cuando ningún nivel cambia más de 0,001 m, así que
      // su solución lleva ese margen; la de acá está convergida a 1e-9.
      expect(maxDif(r.h, m.esperado.h)).toBeLessThan(nombre === "homogeneo" ? 1e-3 : 1e-4);
      expect(Math.abs(r.balance.errorPorc)).toBeLessThan(1e-4);
    });
  }

  it("confinado final: balance igual al de la hoja h", () => {
    const m = ejemplos.confinadoFinal;
    const r = resolverCeldas(m, { tolerancia: 1e-10 });
    const b = m.esperado.balance!;
    expect(r.balance.pozos).toBeCloseTo(b.pozos!, 6);
    expect(r.balance.recarga).toBeCloseTo(b.recarga!, 6);
    expect(r.balance.rioSale).toBeCloseTo(b.rioSale!, 3);
    expect(r.balance.fijosEntra + r.balance.fijosSale).toBeCloseTo(b.fijos!, 3);
  });
});

describe("piezas", () => {
  it("media armónica", () => {
    expect(mediaArmonica(1000, 500)).toBeCloseTo(666.6667, 3);
    expect(mediaArmonica(1000, 0)).toBe(0);
  });

  it("flujo 1D entre dos niveles fijos es lineal", () => {
    const fila = <V,>(v: (j: number) => V) => [Array.from({ length: 6 }, (_, j) => v(j))];
    const m: ModeloCeldas = {
      deltaM: 10,
      tipo: fila((j) => (j === 0 || j === 5 ? 2 : 1)),
      hFija: fila((j) => (j === 0 ? 10 : j === 5 ? 5 : 0)),
      T: fila(() => 100),
      pozo: fila(() => 0),
      recarga: fila(() => 0),
      rioC: fila(() => 0),
      rioH: fila(() => 0),
      rioFondo: fila(() => null),
    };
    const r = resolverCeldas(m, { tolerancia: 1e-10 });
    expect(r.h[0].map((v) => +v!.toFixed(6))).toEqual([10, 9, 8, 7, 6, 5]);
    expect(r.balance.fijosEntra).toBeCloseTo(100, 6);
  });

  it("texto pegado de Excel con coma decimal", () => {
    expect(textoAMatriz("1,5\t2\n\t3", 2, 3)).toEqual([[1.5, 2, null], [null, 3, null]]);
    expect(matrizATexto([[1.5, null]])).toBe("1,5\t");
  });
});
