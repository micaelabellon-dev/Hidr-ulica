import { describe, expect, it } from "vitest";
import { caudalDeCurva, inerciaThorley, modeloBomba, simularMoc, validarCurvaAire, validarMoc, type DatosMoc } from "./transitorio-moc";

const D = 0.2;
const A = (Math.PI * D * D) / 4;
const base: DatosMoc = {
  perfil: [{ x: 0, z: 0 }, { x: 1000, z: 0 }],
  diametroInteriorM: D,
  celeridadMs: 1000,
  caudalM3s: 0.5 * A, // V = 0,5 m/s → cV/g ≈ 51 m
  nivelAspiracionM: 0,
  alturaManometricaM: 80.05,
  nivelDepositoM: 80,
  parada: { modo: "tiempo", tiempoS: 0 },
  valvulas: [],
  cavitacion: false,
  duracionS: 8,
};
const joukowsky = (1000 * 0.5) / 9.81;

describe("MOC: casos con solución conocida", () => {
  it("sin perturbación el régimen permanente se mantiene", () => {
    const r = simularMoc({ ...base, parada: { modo: "tiempo", tiempoS: 1e9 }, duracionS: 3 });
    // con T enorme el caudal casi no cambia
    r.hMax.forEach((h, i) => expect(h - r.hRegimen[i]).toBeLessThan(0.05));
    expect(validarMoc(base)).toEqual([]);
  });

  it("parada instantánea: la bomba baja c·V/g (Joukowsky)", () => {
    const r = simularMoc(base);
    expect(r.hRegimen[0] - r.hMin[0]).toBeCloseTo(joukowsky, 0);
    // y en el depósito no pasa nada
    expect(r.hMax[r.x.length - 1]).toBeCloseTo(80, 6);
  });

  it("parada lenta (T > 2L/c): el descenso en la bomba ≈ Michaud 2LV/(gT)", () => {
    const T = 10;
    const r = simularMoc({ ...base, parada: { modo: "tiempo", tiempoS: T }, duracionS: 30 });
    const michaud = (2 * 1000 * 0.5) / (9.81 * T);
    const bajada = r.hRegimen[0] - r.hMin[0];
    expect(bajada).toBeGreaterThan(michaud * 0.85);
    expect(bajada).toBeLessThan(michaud * 1.15);
  });

  it("con cavitación la presión no baja de la de vapor", () => {
    const r = simularMoc({ ...base, alturaManometricaM: 30.05, nivelDepositoM: 30, cavitacion: true, duracionS: 20 });
    r.hMin.forEach((h, i) => expect(h - r.z[i]).toBeGreaterThan(-10.1));
    expect(Math.max(...r.cavidadMax)).toBeGreaterThan(0);
    // sin modelarla, la mínima sería imposible (< −10 m)
    const sin = simularMoc({ ...base, alturaManometricaM: 30.05, nivelDepositoM: 30, cavitacion: false, duracionS: 20 });
    expect(Math.min(...sin.hMin.map((h, i) => h - sin.z[i]))).toBeLessThan(-15);
  });

  it("una ventosa en el punto alto limita la depresión a casi la atmosférica", () => {
    const perfil = [{ x: 0, z: 0 }, { x: 500, z: 25 }, { x: 1000, z: 0 }];
    const d: DatosMoc = { ...base, perfil, alturaManometricaM: 40.5, nivelDepositoM: 40, cavitacion: true, duracionS: 30 };
    const sin = simularMoc(d);
    const con = simularMoc({ ...d, valvulas: [{ tipo: "ventosa", x: 500, dEntradaMm: 100, dSalidaMm: 10 }] });
    const k = con.valvulas[0].nudo;
    expect(sin.hMin[k] - sin.z[k]).toBeLessThan(-9);
    expect(con.hMin[k] - con.z[k]).toBeGreaterThan(-1.5);
    expect(con.valvulas[0].abrio).toBe(true);
    expect(con.valvulas[0].aireMaxM3).toBeGreaterThan(0);
  });

  it("una retención intermedia cierra al invertirse el caudal", () => {
    const r = simularMoc({ ...base, alturaManometricaM: 100.05, nivelDepositoM: 100, valvulas: [{ tipo: "retencion", x: 500 }], duracionS: 10 });
    expect(r.valvulas[0].cierreS).not.toBeNull();
  });

  it("la válvula de alivio recorta la sobrepresión", () => {
    const d: DatosMoc = { ...base, parada: { modo: "tiempo", tiempoS: 0 }, valvulas: [], duracionS: 10 };
    const sin = simularMoc(d);
    const con = simularMoc({ ...d, valvulas: [{ tipo: "alivio", x: 50, taradoM: 90, dMm: 80 }] });
    expect(Math.max(...con.hMax)).toBeLessThan(Math.max(...sin.hMax));
    expect(con.valvulas[0].descargaMaxM3s).toBeGreaterThan(0);
  });

  it("parada con inercia: más inercia, menos golpe; con poca, se acerca a la instantánea", () => {
    const inercia = (I: number) =>
      simularMoc({ ...base, parada: { modo: "inercia", inerciaKgm2: I, rpm: 1450, rendimiento: 0.75, alturaCierreRel: 1.25 }, duracionS: 20 });
    const poca = inercia(0.001);
    const mucha = inercia(50);
    const bajada = (r: ReturnType<typeof simularMoc>) => r.hRegimen[0] - r.hMin[0];
    expect(bajada(poca)).toBeGreaterThan(joukowsky * 0.9);
    expect(bajada(mucha)).toBeLessThan(bajada(poca) * 0.5);
    expect(poca.cierreBombaS).not.toBeNull();
  });

  it("inercia de Thorley del orden esperado", () => {
    const I = inerciaThorley(15, 1450);
    expect(I).toBeGreaterThan(0.05);
    expect(I).toBeLessThan(0.5);
  });
});

describe("curva universal desde el punto óptimo", () => {
  const optimo = { caudalM3s: 0.076, alturaM: 24.6, rendimiento: 0.6621 };
  const parada = { modo: "inercia" as const, inerciaKgm2: 0.644, rpm: 1455, rendimiento: 0.75, alturaCierreRel: 1.3, optimo };

  it("pasa por el óptimo y por el punto de servicio y da un rendimiento razonable", () => {
    const m = modeloBomba(0.039, 30, parada);
    expect(m.desdeOptimo).toBe(true);
    const H = (q: number) => m.hRef * (m.a0 + m.a2 * (q / m.qRef) ** 2);
    expect(H(0.076)).toBeCloseTo(24.6, 9);
    expect(H(0.039)).toBeCloseTo(30, 9);
    expect(m.rendimientoServicio).toBeGreaterThan(0.45);
    expect(m.rendimientoServicio).toBeLessThan(0.6621);
  });

  it("sin cambiar el régimen permanente", () => {
    const r = simularMoc({ ...base, caudalM3s: 0.039, alturaManometricaM: 30.05, nivelDepositoM: 30, parada: { ...parada, inerciaKgm2: 1e6 }, duracionS: 2 });
    r.hMax.forEach((h, i) => expect(Math.abs(h - r.hRegimen[i])).toBeLessThan(0.05));
  });
});

describe("ventosas con curvas del fabricante", () => {
  // Curvas de una ventosa admisión DN 80 + expulsión DN 15 (formato Allievi: bar, m³/s).
  const ADM = [[0, 0], [0.07, 0.35], [0.14, 0.4943], [0.21, 0.6062], [0.28, 0.6975], [0.35, 0.7793]] as const;
  const EXP = [[0, 0], [0.07, 0.0092], [0.14, 0.0131], [0.21, 0.016], [0.28, 0.0183], [0.35, 0.0207], [0.42, 0.0227], [0.49, 0.0245], [0.56, 0.0262], [0.63, 0.0277], [0.7, 0.0293], [1, 0.0355]] as const;

  it("interpola, extrapola como orificio y valida", () => {
    expect(caudalDeCurva(EXP, 0.035)).toBeCloseTo(0.0046, 6);
    expect(caudalDeCurva(EXP, 4)).toBeCloseTo(0.0355 * 2, 6);
    expect(caudalDeCurva(ADM, 1, true)).toBeCloseTo(0.7793 * Math.sqrt(0.48 / 0.35), 6);
    expect(validarCurvaAire(EXP)).toBeNull();
    expect(validarCurvaAire([[0, 0], [0.1, 0.02], [0.05, 0.03]])).not.toBeNull();
  });

  it("expulsión rápida da golpe al cerrar; restringida (×0,1) no", () => {
    const perfil = [{ x: 0, z: 0 }, { x: 500, z: 25 }, { x: 1000, z: 0 }];
    const d: DatosMoc = { ...base, perfil, alturaManometricaM: 40.5, nivelDepositoM: 40, cavitacion: true, duracionS: 40 };
    const con = (exp: readonly (readonly [number, number])[]) =>
      simularMoc({ ...d, valvulas: [{ tipo: "ventosa", x: 500, dEntradaMm: 0, dSalidaMm: 0, curvaAdmision: ADM, curvaExpulsion: exp }] });
    const rapida = con(EXP);
    const lenta = con(EXP.map(([p, q]) => [p, q * 0.1] as const));
    const max = (r: ReturnType<typeof simularMoc>) => Math.max(...r.hMax.map((h, i) => h - r.z[i]));
    expect(rapida.valvulas[0].abrio).toBe(true);
    expect(max(lenta)).toBeLessThan(max(rapida));
    const k = lenta.valvulas[0].nudo;
    expect(lenta.hMin[k] - lenta.z[k]).toBeGreaterThan(-1.5);
    expect(validarMoc({ ...d, valvulas: [{ tipo: "ventosa", x: 500, dEntradaMm: 0, dSalidaMm: 0, curvaAdmision: ADM, curvaExpulsion: EXP }] })).toEqual([]);
  });
});
