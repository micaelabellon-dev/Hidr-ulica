import { describe, expect, it } from "vitest";
import { simularTransitorio1D, type DatosTransitorio1D } from "./transitorio";
import { almacenamientoEspecifico, calcularDarcy, kEquivalente, viscosidadCinematica, volumenLiberado } from "./darcy";

// Hoja de trabajo: K = 10 m/d, Ss = 1e-4 1/m, Δx = 100 m, Δt = 0,025 d, embalse de 10 a 6 m, ladera impermeable.
const hoja: DatosTransitorio1D = {
  celdas: 4, dxM: 100, dtD: 0.025, pasos: 4, kMd: 10, ssM: 1e-4, hInicial: 10,
  izquierdo: { tipo: "fijo", h: 6 }, derecho: { tipo: "impermeable" }, pozo: null, esquema: "explicito",
};

describe("ejercicio de las celdas", () => {
  it("λ = 1/4 y la tabla de la hoja", () => {
    const r = simularTransitorio1D(hoja);
    expect(r.lambda).toBeCloseTo(0.25, 12);
    expect(r.niveles[1]).toEqual([9, 10, 10, 10]);
    expect(r.niveles[2]).toEqual([8.5, 9.75, 10, 10]);
    expect(r.niveles[3][0]).toBeCloseTo(8.1875, 12);
    expect(r.niveles[3][1]).toBeCloseTo(9.5, 12);
    expect(r.niveles[3][2]).toBeCloseTo(9.9375, 12);
    expect(r.niveles[3][3]).toBe(10);
    expect(r.niveles[4][3]).toBeCloseTo(9.984375, 12);
  });

  it("a largo plazo todas las celdas llegan al nivel del embalse", () => {
    const r = simularTransitorio1D({ ...hoja, pasos: 2000 });
    r.niveles[2000].forEach((v) => expect(v).toBeCloseTo(6, 6));
    r.permanente!.forEach((v) => expect(v).toBeCloseTo(6, 9));
  });

  it("con un río a 10 m a la derecha el estado final es lineal entre 6 y 10", () => {
    const r = simularTransitorio1D({ ...hoja, derecho: { tipo: "fijo", h: 10 }, pasos: 5 });
    // celdas en x = 1..4 entre bordes en x = 0 y 5
    r.permanente!.forEach((v, i) => expect(v).toBeCloseTo(6 + (4 * (i + 1)) / 5, 9));
  });

  it("implícito converge al mismo permanente y λ > 1/2 se marca inestable en explícito", () => {
    const imp = simularTransitorio1D({ ...hoja, esquema: "implicito", dtD: 1, pasos: 400, derecho: { tipo: "colmatado", h: 10, kLecho: 0.01, espesorLecho: 1 } });
    imp.niveles[400].forEach((v, i) => expect(v).toBeCloseTo(imp.permanente![i], 6));
    expect(simularTransitorio1D({ ...hoja, dtD: 0.06 }).estable).toBe(false);
  });

  it("pozo: el permanente cumple el balance (lo que entra del embalse = Q)", () => {
    const d: DatosTransitorio1D = { ...hoja, pozo: { celda: 1, caudalM3d: 50, espesorM: 20, anchoM: 500 } };
    const r = simularTransitorio1D(d);
    const p = r.permanente!;
    const qEmbalse = (d.kMd * (6 - p[0])) / d.dxM * 20 * 500; // m³/d hacia el acuífero
    expect(qEmbalse).toBeCloseTo(50, 9);
  });
});

describe("Darcy y propiedades", () => {
  it("caudal, velocidades y tránsito", () => {
    const r = calcularDarcy({ kMd: 20, hAM: 50, hBM: 48, largoM: 1000, espesorM: 10, anchoM: 100, porosidadEf: 0.2, d50Mm: 0.5, temperaturaC: 20 });
    expect(r.gradiente).toBeCloseTo(0.002, 12);
    expect(r.qMd).toBeCloseTo(0.04, 12);
    expect(r.vRealMd).toBeCloseTo(0.2, 12);
    expect(r.caudalM3d).toBeCloseTo(40, 9);
    expect(r.transmisividadM2d).toBe(200);
    expect(r.transitoD).toBeCloseTo(5000, 6);
    expect(r.reynolds).toBeLessThan(1);
  });

  it("viscosidad del agua a 20 °C ≈ 1,0e-6 m²/s", () => {
    expect(viscosidadCinematica(20)).toBeCloseTo(1.002e-6, 8);
  });

  it("almacenamiento y estratos", () => {
    expect(volumenLiberado({ tipo: "libre", s: 0.1, areaHa: 10, descensoM: 2 })).toBeCloseTo(20000, 6);
    expect(almacenamientoEspecifico(1e-8, 0.3)).toBeCloseTo(1000 * 9.81 * (1e-8 + 0.3 * 4.4e-10), 15);
    const e = kEquivalente([{ espesorM: 2, kMd: 10 }, { espesorM: 2, kMd: 0.1 }]);
    expect(e.kh).toBeCloseTo(5.05, 9);
    expect(e.kv).toBeCloseTo(4 / (0.2 + 20), 9);
  });
});
