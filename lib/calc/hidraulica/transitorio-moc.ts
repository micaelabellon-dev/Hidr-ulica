/**
 * Transitorio en una impulsión con su perfil real por el método de las
 * características (MOC), el mismo que usan Allievi, Hammer o el TRANSAM.
 *
 * La tubería se divide en N tramos de largo Δx = c·Δt, así las características
 * llegan justo a los nudos sin interpolar. En cada nudo y cada paso:
 *
 *   C+:  H_P = C_P − B·Q_P,   C_P = H_A + B·Q_A − R·Q_A·|Q_A|
 *   C−:  H_P = C_M + B·Q_P,   C_M = H_B − B·Q_B + R·Q_B·|Q_B|
 *   B = c/(g·A),   R = f·Δx/(2·g·D·A²)
 *
 * El factor de fricción f sale del régimen permanente (la pérdida entre la
 * bomba y el depósito con el caudal de servicio).
 *
 * Contornos y elementos:
 *  - Bomba aguas arriba con retención: o bien se para con su inercia
 *    (curva H–Q y par escalados por la velocidad, I·dω/dt = −Par), o bien el
 *    caudal baja linealmente a cero en un tiempo T (hipótesis de Mendiluce).
 *  - Depósito aguas abajo con nivel constante.
 *  - Cavitación (separación de columna) con el modelo de cavidad discreta
 *    (DVCM, Wylie y Streeter): si la presión cae a la de vapor, el nudo
 *    queda en esa presión y se acumula el volumen de la cavidad; cuando se
 *    cierra, las columnas chocan y aparece el pico.
 *  - Ventosa: entra aire por el orificio de admisión cuando la presión baja
 *    de la atmosférica y sale por el de expulsión; la bolsa de aire es un
 *    gas ideal isotermo (Wylie y Streeter, cap. 3).
 *  - Retención intermedia: se cierra al invertirse el caudal.
 *  - Válvula de alivio: descarga a la atmósfera cuando la presión supera la
 *    de tarado, Q = Cd·A·√(2g·p).
 */

export interface PuntoPerfil {
  /** Progresiva desde la bomba (m). */
  x: number;
  /** Cota del eje de la tubería (m). */
  z: number;
}

export type Valvula =
  | {
      tipo: "ventosa";
      x: number;
      dEntradaMm: number;
      dSalidaMm: number;
      /**
       * Curvas del fabricante, como en Allievi: pares [Δp (bar), Q aire (m³/s)].
       * Si están, reemplazan al orificio del diámetro correspondiente.
       */
      curvaAdmision?: CurvaAire;
      curvaExpulsion?: CurvaAire;
    }
  | { tipo: "retencion"; x: number }
  | { tipo: "alivio"; x: number; taradoM: number; dMm: number };

/** Curva de una ventosa: pares [diferencia de presión (bar), caudal de aire libre (m³/s)]. */
export type CurvaAire = readonly (readonly [number, number])[];

export type ParadaBomba =
  | { modo: "tiempo"; tiempoS: number }
  | {
      modo: "inercia";
      /** Momento de inercia de bomba + motor (kg·m²). */
      inerciaKgm2: number;
      rpm: number;
      /** Rendimiento en el punto de servicio (se ignora si hay punto óptimo). */
      rendimiento: number;
      /** Altura a válvula cerrada / Hm (forma de la curva; se ignora si hay punto óptimo). */
      alturaCierreRel: number;
      /**
       * Punto óptimo (de rendimiento máximo) de la bomba. Si está, la curva se
       * arma como la «universal» de Allievi: H–Q y par escalados desde ese
       * punto, y el rendimiento en servicio sale solo.
       */
      optimo?: PuntoOptimo;
    };

export interface PuntoOptimo {
  caudalM3s: number;
  alturaM: number;
  /** Fracción (0,6621 = 66,21 %). */
  rendimiento: number;
}

/** Par a caudal nulo / par en el punto de referencia, a la misma velocidad. */
const B0_PAR = 0.45;

export interface ModeloBomba {
  /** Caudal, altura y par de referencia (los del punto óptimo, o los de servicio). */
  qRef: number;
  hRef: number;
  parRef: number;
  /** H = hRef·(a0·α² + a2·(Q/qRef)²) */
  a0: number;
  a2: number;
  rendimientoServicio: number;
  alturaCierreM: number;
  /** true si se armó desde el punto óptimo. */
  desdeOptimo: boolean;
  aviso: string | null;
}

/**
 * Curva de la bomba para la parada con inercia. Con punto óptimo: parábola
 * H–Q que pasa por el óptimo y por el punto de servicio (Q0, Hm), y par
 * homólogo escalado con el par del óptimo, ρ·g·Q·H/(η·ω). El rendimiento en
 * servicio es el que resulta de ese par.
 */
export function modeloBomba(caudalM3s: number, alturaManometricaM: number, p: Extract<ParadaBomba, { modo: "inercia" }>, g = 9.81): ModeloBomba {
  const w = (2 * Math.PI * p.rpm) / 60;
  const o = p.optimo;
  if (o && o.caudalM3s > 0 && o.alturaM > 0 && o.rendimiento > 0) {
    const vd = caudalM3s / o.caudalM3s;
    const a2 = (alturaManometricaM / o.alturaM - 1) / (vd * vd - 1);
    if (Math.abs(vd - 1) > 0.03 && Number.isFinite(a2) && a2 < 0) {
      const parRef = (RHO_AGUA * g * o.caudalM3s * o.alturaM) / (o.rendimiento * w);
      const parServ = parRef * (B0_PAR + (1 - B0_PAR) * vd);
      return {
        qRef: o.caudalM3s,
        hRef: o.alturaM,
        parRef,
        a0: 1 - a2,
        a2,
        rendimientoServicio: (RHO_AGUA * g * caudalM3s * alturaManometricaM) / (parServ * w),
        alturaCierreM: o.alturaM * (1 - a2),
        desdeOptimo: true,
        aviso: null,
      };
    }
    const aviso =
      Math.abs(vd - 1) <= 0.03
        ? "El punto de servicio coincide con el óptimo: la forma de la curva sale de la altura a válvula cerrada / Hm."
        : "El punto óptimo y el de servicio no forman una curva descendente (con más caudal tiene que haber menos altura): se usa la altura a válvula cerrada / Hm.";
    const base = modeloBomba(caudalM3s, alturaManometricaM, { ...p, optimo: undefined, rendimiento: o.rendimiento }, g);
    return { ...base, aviso };
  }
  return {
    qRef: caudalM3s,
    hRef: alturaManometricaM,
    parRef: (RHO_AGUA * g * caudalM3s * alturaManometricaM) / (p.rendimiento * w),
    a0: p.alturaCierreRel,
    a2: 1 - p.alturaCierreRel,
    rendimientoServicio: p.rendimiento,
    alturaCierreM: alturaManometricaM * p.alturaCierreRel,
    desdeOptimo: false,
    aviso: null,
  };
}

export interface DatosMoc {
  perfil: PuntoPerfil[];
  diametroInteriorM: number;
  celeridadMs: number;
  caudalM3s: number;
  /** Cota de la lámina de agua en la aspiración (m). */
  nivelAspiracionM: number;
  alturaManometricaM: number;
  /** Cota de la lámina en el depósito de llegada (m). */
  nivelDepositoM: number;
  parada: ParadaBomba;
  valvulas: Valvula[];
  cavitacion: boolean;
  duracionS: number;
  g?: number;
  /** Cantidad de tramos; por defecto, según el largo. */
  tramos?: number;
}

export interface EstadoValvula {
  valvula: Valvula;
  nudo: number;
  xReal: number;
  /** Ventosa: volumen máximo de aire (m³) y si llegó a abrir. */
  aireMaxM3: number;
  abrio: boolean;
  /** Retención: instante del primer cierre. */
  cierreS: number | null;
  /** Alivio: caudal máximo descargado (m³/s). */
  descargaMaxM3s: number;
}

export interface ResultadoMoc {
  tramos: number;
  dtS: number;
  dxM: number;
  factorFriccion: number;
  perdidaM: number;
  velocidadMs: number;
  x: number[];
  z: number[];
  hRegimen: number[];
  hMax: number[];
  hMin: number[];
  /** Volumen máximo de cavidad de vapor por nudo (m³). */
  cavidadMax: number[];
  /** Cuadros para animar: tiempo y altura piezométrica en cada nudo. */
  cuadros: { t: number; h: number[] }[];
  /** Series en la bomba. */
  bomba: { t: number; h: number; q: number; velocidadRel: number }[];
  /** Instante en que cierra la retención de la bomba. */
  cierreBombaS: number | null;
  valvulas: EstadoValvula[];
  avisos: string[];
}

const H_ATM = 10.33; // m.c.a. a nivel del mar
const H_VAPOR = 0.24; // a ~20 °C
const R_AIRE = 287;
const T_AIRE = 293.15;
const RHO_AGUA = 998;
const CD_AIRE = 0.6;
const CD_ALIVIO = 0.65;

/** Cota del eje interpolada en el perfil. */
export function cotaEn(perfil: readonly PuntoPerfil[], x: number): number {
  if (x <= perfil[0].x) return perfil[0].z;
  for (let i = 1; i < perfil.length; i++) {
    if (x <= perfil[i].x) {
      const a = perfil[i - 1];
      const b = perfil[i];
      return a.z + ((b.z - a.z) * (x - a.x)) / (b.x - a.x || 1);
    }
  }
  return perfil[perfil.length - 1].z;
}

/** Inercia orientativa de bomba + motor (Thorley, 1996), con P en kW y N en rpm. */
export function inerciaThorley(potenciaKw: number, rpm: number): number {
  const n = rpm / 1000;
  const bomba = 0.03768 * Math.pow(potenciaKw / n ** 3, 0.9556);
  const motor = 0.0043 * Math.pow(potenciaKw / n, 1.48);
  return bomba + motor;
}

/** Caudal másico de aire por un orificio (kg/s): positivo entra, negativo sale. pAbs en Pa. */
function caudalAire(pAbs: number, area: number): number {
  const pAtm = H_ATM * RHO_AGUA * 9.81;
  const rhoAtm = pAtm / (R_AIRE * T_AIRE);
  if (area <= 0) return 0;
  if (pAbs < pAtm) {
    const r = Math.max(pAbs, 1) / pAtm;
    if (r > 0.528) return CD_AIRE * area * Math.sqrt(7 * pAtm * rhoAtm * (Math.pow(r, 1.4286) - Math.pow(r, 1.714)));
    return (0.686 * CD_AIRE * area * pAtm) / Math.sqrt(R_AIRE * T_AIRE);
  }
  const r = pAtm / pAbs;
  if (r > 0.528) return -CD_AIRE * area * pAbs * Math.sqrt((7 / (R_AIRE * T_AIRE)) * (Math.pow(r, 1.4286) - Math.pow(r, 1.714)));
  return (-0.686 * CD_AIRE * area * pAbs) / Math.sqrt(R_AIRE * T_AIRE);
}

/** Diferencia de presión hasta la que se extrapola la admisión (flujo crítico, ~0,48 atm). */
const DP_CRITICO_BAR = 0.48;

/**
 * Caudal de aire libre (m³/s) de una curva para una diferencia de presión
 * en bar. Interpola linealmente desde (0, 0); más allá del último punto sigue
 * como un orificio (Q ∝ √Δp) y, si `tope`, se planta en el flujo crítico.
 */
export function caudalDeCurva(curva: CurvaAire, dpBar: number, tope = false): number {
  if (dpBar <= 0 || curva.length === 0) return 0;
  let xa = 0;
  let qa = 0;
  for (const [x, q] of curva) {
    if (x <= 0) continue;
    if (dpBar <= x) return qa + ((q - qa) * (dpBar - xa)) / (x - xa);
    xa = x;
    qa = q;
  }
  const dp = tope ? Math.min(dpBar, Math.max(DP_CRITICO_BAR, xa)) : dpBar;
  return qa * Math.sqrt(dp / xa);
}

/** Errores de una curva de ventosa (vacío si está bien). */
export function validarCurvaAire(curva: CurvaAire): string | null {
  const puntos = curva.filter(([x]) => x > 0);
  if (puntos.length === 0) return "necesita al menos un punto con Δp > 0";
  if (curva.some(([x, q]) => !Number.isFinite(x) || !Number.isFinite(q) || x < 0 || q < 0)) return "hay valores vacíos o negativos";
  for (let i = 1; i < curva.length; i++) {
    if (!(curva[i][0] > curva[i - 1][0])) return "Δp tiene que ir creciendo";
    if (curva[i][1] < curva[i - 1][1]) return "el caudal no puede bajar cuando sube Δp";
  }
  return null;
}

export function validarMoc(d: DatosMoc): string[] {
  const e: string[] = [];
  if (d.perfil.length < 2) e.push("El perfil necesita al menos dos puntos (bomba y llegada).");
  for (let i = 1; i < d.perfil.length; i++)
    if (!(d.perfil[i].x > d.perfil[i - 1].x)) {
      e.push(`Las progresivas del perfil tienen que ir creciendo (punto ${i + 1}).`);
      break;
    }
  if (!(d.diametroInteriorM > 0 && d.celeridadMs > 0 && d.caudalM3s > 0)) e.push("Faltan diámetro, celeridad o caudal.");
  const L = d.perfil.length >= 2 ? d.perfil[d.perfil.length - 1].x - d.perfil[0].x : 0;
  const hBomba = d.nivelAspiracionM + d.alturaManometricaM;
  if (hBomba <= d.nivelDepositoM) e.push("Con esa Hm la bomba no llega al depósito: Hm tiene que ser mayor que la altura estática.");
  if (!(d.duracionS > 0 && d.duracionS <= 1800)) e.push("La duración de la simulación tiene que ser entre 0 y 1800 s.");
  if (d.parada.modo === "tiempo" && !(d.parada.tiempoS >= 0)) e.push("El tiempo de parada no puede ser negativo.");
  if (d.parada.modo === "inercia") {
    if (!(d.parada.inerciaKgm2 > 0)) e.push("La inercia tiene que ser mayor que cero.");
    if (!(d.parada.rpm > 0)) e.push("Las rpm tienen que ser mayores que cero.");
    const o = d.parada.optimo;
    if (o) {
      if (!(o.caudalM3s > 0 && o.alturaM > 0)) e.push("Faltan el caudal y la altura del punto óptimo.");
      if (!(o.rendimiento > 0 && o.rendimiento <= 1)) e.push("El rendimiento óptimo va entre 0 y 100 %.");
    }
    const m = o && o.caudalM3s > 0 && o.alturaM > 0 && o.rendimiento > 0 ? modeloBomba(d.caudalM3s, d.alturaManometricaM, d.parada, d.g) : null;
    if (!m || !m.desdeOptimo) {
      if (!o && !(d.parada.rendimiento > 0 && d.parada.rendimiento <= 1)) e.push("El rendimiento va entre 0 y 1 (0,75 = 75 %).");
      if (!(d.parada.alturaCierreRel > 1)) e.push("La altura a válvula cerrada tiene que ser mayor que Hm (relación > 1).");
    }
  }
  d.valvulas.forEach((v, i) => {
    if (!(v.x > d.perfil[0]?.x && v.x < d.perfil[0]?.x + L)) e.push(`La válvula ${i + 1} tiene que estar entre la bomba y la llegada.`);
    if (v.tipo === "ventosa") {
      if (!v.curvaAdmision && !(v.dEntradaMm > 0)) e.push(`Ventosa ${i + 1}: falta el diámetro de admisión.`);
      if (!v.curvaExpulsion && !(v.dSalidaMm >= 0)) e.push(`Ventosa ${i + 1}: falta el diámetro de expulsión.`);
      for (const [nombre, c] of [
        ["admisión", v.curvaAdmision],
        ["expulsión", v.curvaExpulsion],
      ] as const) {
        const err = c ? validarCurvaAire(c) : null;
        if (err) e.push(`Ventosa ${i + 1}, curva de ${nombre}: ${err}.`);
      }
    }
    if (v.tipo === "alivio" && !(v.dMm > 0 && Number.isFinite(v.taradoM))) e.push(`Alivio ${i + 1}: faltan presión de tarado y diámetro.`);
  });
  return e;
}

export function simularMoc(d: DatosMoc): ResultadoMoc {
  const g = d.g ?? 9.81;
  const avisos: string[] = [];
  const x0 = d.perfil[0].x;
  const L = d.perfil[d.perfil.length - 1].x - x0;
  const N = d.tramos ?? Math.min(400, Math.max(20, Math.ceil(L / 5)));
  const dx = L / N;
  const dt = dx / d.celeridadMs;
  const D = d.diametroInteriorM;
  const A = (Math.PI * D * D) / 4;
  const Q0 = d.caudalM3s;
  const V0 = Q0 / A;
  const B = d.celeridadMs / (g * A);
  const hBomba0 = d.nivelAspiracionM + d.alturaManometricaM;
  const perdida = hBomba0 - d.nivelDepositoM;
  const f = (perdida * 2 * g * D) / (L * V0 * V0);
  const R = (f * dx) / (2 * g * D * A * A);

  const x = Array.from({ length: N + 1 }, (_, i) => x0 + i * dx);
  const z = x.map((xi) => cotaEn(d.perfil, xi));
  const hRegimen = x.map((_, i) => hBomba0 - (perdida * i) / N);
  const hv = -(H_ATM - H_VAPOR); // presión de vapor relativa (m)

  if (hRegimen.some((h, i) => h - z[i] < 0)) avisos.push("En régimen permanente ya hay presiones negativas en algún punto alto: la piezométrica pasa por debajo del perfil.");
  if (z[N] > d.nivelDepositoM) avisos.push("La llegada está por encima del nivel del depósito: el modelo supone descarga ahogada.");

  // Estado: dos alturas y dos caudales por nudo (a cada lado), iguales salvo en válvulas y cavidades.
  const Hu = [...hRegimen];
  const Hd = [...hRegimen];
  const Qu = new Array<number>(N + 1).fill(Q0);
  const Qd = new Array<number>(N + 1).fill(Q0);
  const cav = new Array<number>(N + 1).fill(0);
  const cavMax = new Array<number>(N + 1).fill(0);
  const hMax = [...hRegimen];
  const hMin = [...hRegimen];

  // Válvulas en el nudo más cercano
  const estados: EstadoValvula[] = d.valvulas.map((v) => {
    const nudo = Math.min(N - 1, Math.max(1, Math.round((v.x - x0) / dx)));
    return { valvula: v, nudo, xReal: x[nudo], aireMaxM3: 0, abrio: false, cierreS: null, descargaMaxM3s: 0 };
  });
  const porNudo = new Map<number, number>();
  estados.forEach((e, k) => porNudo.set(e.nudo, k));
  const aire = estados.map(() => ({ abierta: false, masa: 0, vol: 0 }));
  const retCerrada = estados.map(() => false);

  // Bomba
  const p = d.parada;
  let alfa = 1;
  let bombaCerrada = false;
  let cierreBombaS: number | null = null;
  const omega0 = p.modo === "inercia" ? (2 * Math.PI * p.rpm) / 60 : 0;
  const mb = p.modo === "inercia" ? modeloBomba(Q0, d.alturaManometricaM, p, g) : null;
  if (mb?.aviso) avisos.push(mb.aviso);
  const qRef = mb?.qRef ?? Q0;
  const hRef = mb?.hRef ?? 0;
  const parRef = mb?.parRef ?? 0;
  const a0 = mb?.a0 ?? 0;
  const a2 = mb?.a2 ?? 0;
  const b0 = B0_PAR;

  const pasos = Math.ceil(d.duracionS / dt);
  const cadaCuadro = Math.max(1, Math.ceil(pasos / 400));
  const cuadros: ResultadoMoc["cuadros"] = [{ t: 0, h: [...hRegimen] }];
  const serieBomba: ResultadoMoc["bomba"] = [{ t: 0, h: hBomba0, q: Q0, velocidadRel: 1 }];

  const nHu = new Array<number>(N + 1);
  const nHd = new Array<number>(N + 1);
  const nQu = new Array<number>(N + 1);
  const nQd = new Array<number>(N + 1);

  /** Cavidad de vapor en un nudo con C+ y C− (DVCM). Devuelve true si el nudo quedó cavitando. */
  const cavidad = (i: number, CP: number, CM: number): boolean => {
    const hVap = z[i] + hv;
    const hNormal = (CP + CM) / 2;
    if (cav[i] <= 0 && hNormal >= hVap) return false;
    const qu = (CP - hVap) / B;
    const qd = (hVap - CM) / B;
    const vol = cav[i] + 0.5 * dt * (qd - qu + (Qd[i] - Qu[i]));
    if (vol <= 0) {
      cav[i] = 0;
      if (hNormal >= hVap) return false;
      // La cavidad se cerró en este paso pero las columnas siguen tirando:
      // el nudo queda en la presión de vapor con volumen nulo.
      nHu[i] = nHd[i] = hVap;
      nQu[i] = qu;
      nQd[i] = qd;
      return true;
    }
    cav[i] = vol;
    nHu[i] = nHd[i] = hVap;
    nQu[i] = qu;
    nQd[i] = qd;
    return true;
  };

  for (let n = 1; n <= pasos; n++) {
    const t = n * dt;
    // Interiores
    for (let i = 1; i < N; i++) {
      const qa = Qd[i - 1];
      const qb = Qu[i + 1];
      const CP = Hd[i - 1] + B * qa - R * qa * Math.abs(qa);
      const CM = Hu[i + 1] - B * qb + R * qb * Math.abs(qb);
      const k = porNudo.get(i);
      const v = k !== undefined ? estados[k].valvula : null;

      if (v?.tipo === "retencion") {
        const e = estados[k!];
        const qNormal = (CP - CM) / (2 * B);
        if (!retCerrada[k!] && qNormal < 0) {
          retCerrada[k!] = true;
          if (e.cierreS === null) e.cierreS = t;
        } else if (retCerrada[k!] && CP > CM) retCerrada[k!] = false;
        if (retCerrada[k!]) {
          nQu[i] = nQd[i] = 0;
          nHu[i] = CP;
          nHd[i] = CM;
          // aguas abajo de la retención cerrada puede cavitar
          if (d.cavitacion && CM < z[i] + hv) {
            nHd[i] = z[i] + hv;
            nQd[i] = 0;
          }
        } else {
          nHu[i] = nHd[i] = (CP + CM) / 2;
          nQu[i] = nQd[i] = qNormal;
        }
        continue;
      }

      if (v?.tipo === "ventosa") {
        const e = estados[k!];
        const s = aire[k!];
        const hNormal = (CP + CM) / 2;
        if (!s.abierta && hNormal - z[i] >= 0) {
          nHu[i] = nHd[i] = hNormal;
          nQu[i] = nQd[i] = (CP - CM) / (2 * B);
          continue;
        }
        if (!s.abierta) {
          s.abierta = true;
          e.abrio = true;
        }
        // Bolsa de aire isoterma, resuelta implícitamente en la altura absoluta u = H − z + Hatm:
        //   u·V(u) = m(u)·R·T/(ρg),  V(u) = a + b·(u − kk),  m(u) = m_ant + ṁ(u)·Δt
        // (ṁ con el orificio de admisión por debajo de la atmósfera y el de expulsión por encima).
        const rg = RHO_AGUA * g;
        const areaDe = (u: number) => (Math.PI / 4) * ((u < H_ATM ? v.dEntradaMm : v.dSalidaMm) / 1000) ** 2;
        const b = dt / B;
        const a = s.vol + 0.5 * dt * (Qd[i] - Qu[i]) - (0.5 * dt * (CP + CM)) / B;
        const kk = H_ATM - z[i];
        const volDe = (u: number) => a + b * (u - kk);
        // Caudal másico de aire (kg/s): con curvas, aire libre a densidad atmosférica.
        const rhoAtm = (H_ATM * rg) / (R_AIRE * T_AIRE);
        const flujo = (u: number) => {
          const dpBar = (Math.abs(u - H_ATM) * rg) / 1e5;
          if (u < H_ATM && v.curvaAdmision) return rhoAtm * caudalDeCurva(v.curvaAdmision, dpBar, true);
          if (u >= H_ATM && v.curvaExpulsion) return -rhoAtm * caudalDeCurva(v.curvaExpulsion, dpBar);
          return caudalAire(u * rg, areaDe(u));
        };
        const masaDe = (u: number) => Math.max(0, s.masa + flujo(u) * dt);
        const fu = (u: number) => u * volDe(u) - (masaDe(u) * R_AIRE * T_AIRE) / rg;
        let lo = Math.max(H_VAPOR, kk - a / b);
        let hP = NaN;
        let vol = 0;
        if (fu(lo) < 0) {
          let hi = Math.max(2 * lo, 2 * H_ATM);
          for (let it = 0; it < 60 && fu(hi) < 0; it++) hi *= 2;
          for (let it = 0; it < 60; it++) {
            const m = 0.5 * (lo + hi);
            if (fu(m) < 0) lo = m;
            else hi = m;
          }
          const u = 0.5 * (lo + hi);
          s.masa = masaDe(u);
          vol = volDe(u);
          hP = u - kk;
        }
        if (!(vol > 0) || s.masa <= 1e-12) {
          // Se expulsó todo el aire: la ventosa cierra y las columnas se juntan.
          s.abierta = false;
          s.masa = 0;
          s.vol = 0;
          if (d.cavitacion && cavidad(i, CP, CM)) continue;
          nHu[i] = nHd[i] = hNormal;
          nQu[i] = nQd[i] = (CP - CM) / (2 * B);
          continue;
        }
        s.vol = vol;
        e.aireMaxM3 = Math.max(e.aireMaxM3, vol);
        nHu[i] = nHd[i] = hP;
        nQu[i] = (CP - hP) / B;
        nQd[i] = (hP - CM) / B;
        continue;
      }

      if (v?.tipo === "alivio") {
        const e = estados[k!];
        const hNormal = (CP + CM) / 2;
        if (hNormal - z[i] > v.taradoM) {
          const cv = CD_ALIVIO * (Math.PI / 4) * (v.dMm / 1000) ** 2 * Math.sqrt(2 * g);
          // Abre en proporción al exceso sobre el tarado: Q = cv·√(H − z − p_tarado)
          // 2s²/B + cv·s − (CP + CM − 2z − 2p_t)/B = 0
          const aa = 2 / B;
          const cc = -(CP + CM - 2 * z[i] - 2 * v.taradoM) / B;
          const s = (-cv + Math.sqrt(cv * cv - 4 * aa * cc)) / (2 * aa);
          const hP = z[i] + v.taradoM + s * s;
          const qv = cv * s;
          e.descargaMaxM3s = Math.max(e.descargaMaxM3s, qv);
          nHu[i] = nHd[i] = hP;
          nQu[i] = (CP - hP) / B;
          nQd[i] = (hP - CM) / B;
          continue;
        }
      }

      if (d.cavitacion && cavidad(i, CP, CM)) continue;
      nHu[i] = nHd[i] = (CP + CM) / 2;
      nQu[i] = nQd[i] = (CP - CM) / (2 * B);
    }

    // Bomba (nudo 0): C− desde el nudo 1
    {
      const qb = Qu[1];
      const CM = Hu[1] - B * qb + R * qb * Math.abs(qb);
      let q: number;
      if (p.modo === "tiempo") {
        q = p.tiempoS > 0 ? Q0 * Math.max(0, 1 - t / p.tiempoS) : 0;
        if (q === 0 && !bombaCerrada) {
          bombaCerrada = true;
          cierreBombaS = t;
        }
      } else if (bombaCerrada) {
        q = 0;
      } else {
        // Velocidad: I·dω/dt = −Par, con el par homólogo β = b0·α² + (1 − b0)·α·v
        const v = Qd[0] / qRef;
        const beta = b0 * alfa * alfa + (1 - b0) * alfa * v;
        alfa = Math.max(0, alfa - (dt * parRef * beta) / (p.inerciaKgm2 * omega0));
        // Hasp + Href·(a0·α² + a2·(Q/qRef)²) = CM + B·Q
        const AA = (hRef * a2) / (qRef * qRef);
        const CC = d.nivelAspiracionM + hRef * a0 * alfa * alfa - CM;
        const disc = B * B - 4 * AA * CC;
        q = disc >= 0 ? (B - Math.sqrt(disc)) / (2 * AA) : 0;
        if (!(q > 0)) {
          q = 0;
          bombaCerrada = true;
          cierreBombaS = t;
        }
      }
      let h = CM + B * q;
      nQu[0] = q;
      nQd[0] = q;
      if (d.cavitacion && (h - z[0] < hv || cav[0] > 0)) {
        const hVap = z[0] + hv;
        const qd = (hVap - CM) / B;
        const vol = cav[0] + 0.5 * dt * (qd - q + (Qd[0] - Qu[0]));
        if (vol > 0 || h < hVap) {
          cav[0] = Math.max(0, vol);
          h = hVap;
          nQd[0] = qd;
        } else cav[0] = 0;
      }
      nHu[0] = nHd[0] = h;
    }

    // Depósito (nudo N): C+ desde N−1
    {
      const qa = Qd[N - 1];
      const CP = Hd[N - 1] + B * qa - R * qa * Math.abs(qa);
      nHu[N] = nHd[N] = d.nivelDepositoM;
      nQu[N] = nQd[N] = (CP - d.nivelDepositoM) / B;
    }

    for (let i = 0; i <= N; i++) {
      Hu[i] = nHu[i];
      Hd[i] = nHd[i];
      Qu[i] = nQu[i];
      Qd[i] = nQd[i];
      const hi = Math.max(Hu[i], Hd[i]);
      const lo = Math.min(Hu[i], Hd[i]);
      if (hi > hMax[i]) hMax[i] = hi;
      if (lo < hMin[i]) hMin[i] = lo;
      if (cav[i] > cavMax[i]) cavMax[i] = cav[i];
    }
    if (n % cadaCuadro === 0 || n === pasos) {
      cuadros.push({ t, h: Hu.map((h, i) => Math.min(h, Hd[i])) });
      serieBomba.push({ t, h: Hu[0], q: Qu[0], velocidadRel: p.modo === "inercia" ? alfa : Math.max(0, Qu[0] / Q0) });
    }
  }

  if (cavMax.some((v) => v > 0)) avisos.push("Hay separación de columna (cavitación): las presiones llegan a la de vapor y el cierre de la cavidad produce picos.");
  if (estados.some((e) => e.valvula.tipo === "ventosa" && e.abrio && e.aireMaxM3 > 0 && aire[estados.indexOf(e)].abierta))
    avisos.push("Al final de la simulación alguna ventosa todavía tiene aire: alargá la duración para ver la expulsión completa.");

  return {
    tramos: N,
    dtS: dt,
    dxM: dx,
    factorFriccion: f,
    perdidaM: perdida,
    velocidadMs: V0,
    x,
    z,
    hRegimen,
    hMax,
    hMin,
    cavidadMax: cavMax,
    cuadros,
    bomba: serieBomba,
    cierreBombaS,
    valvulas: estados,
    avisos,
  };
}
