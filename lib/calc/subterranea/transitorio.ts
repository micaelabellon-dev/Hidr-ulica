/**
 * Flujo transitorio en una fila de celdas (acuífero confinado 1D), como el
 * ejercicio de clase "de las celdas a la ecuación": cada celda es un depósito
 * de nivel hᵢ que intercambia agua con sus vecinas por Darcy y la guarda o
 * suelta según su almacenamiento específico Ss.
 *
 *   Ss·Δx·(hᵢⁿ⁺¹ − hᵢⁿ)/Δt = K·(hᵢ₋₁ − 2hᵢ + hᵢ₊₁)/Δx + fuentes
 *
 * Explícito (la regla de la hoja de trabajo):
 *   hᵢⁿ⁺¹ = hᵢⁿ + λ·(hᵢ₋₁ⁿ − 2hᵢⁿ + hᵢ₊₁ⁿ),   λ = K·Δt / (Ss·Δx²)
 * estable solo si λ ≤ 1/2. Implícito: la misma regla con los niveles nuevos
 * a la derecha; siempre estable, se resuelve con el algoritmo de Thomas.
 *
 * Bordes (lo que la celda extrema usa como vecina):
 *   - nivel fijo (embalse, río en contacto directo): el nivel del borde;
 *   - impermeable: la propia celda (no hay diferencia de nivel, no hay flujo);
 *   - río con lecho colmatado: intercambio K'/b'·(hR − h) por unidad de sección.
 */

export type Borde =
  | { tipo: "fijo"; h: number }
  | { tipo: "impermeable" }
  | { tipo: "colmatado"; h: number; kLecho: number; espesorLecho: number };

export interface DatosTransitorio1D {
  celdas: number;
  dxM: number;
  dtD: number;
  pasos: number;
  kMd: number;
  ssM: number;
  /** Nivel inicial de cada celda (largo = celdas) o uno solo para todas. */
  hInicial: number[] | number;
  izquierdo: Borde;
  derecho: Borde;
  /** Bombeo en una celda (índice desde 0); el caudal se reparte en la sección b·W. */
  pozo: { celda: number; caudalM3d: number; espesorM: number; anchoM: number } | null;
  esquema: "explicito" | "implicito";
}

export interface ResultadoTransitorio1D {
  lambda: number;
  estable: boolean;
  /** Δt máximo para el esquema explícito (λ = 1/2), en días. */
  dtMaxD: number;
  /** niveles[paso][celda], con el paso 0 = inicial. */
  niveles: number[][];
  tiempos: number[];
  /** Tiempo característico de respuesta del acuífero, L²·Ss/K (d). */
  tiempoCaracteristicoD: number;
  /** Estado final de equilibrio (régimen permanente) con los mismos bordes. */
  permanente: number[] | null;
}

/** Coeficientes de una celda: a·h[i−1] + b·h[i] + c·h[i+1] = d (en "flujo por unidad de sección, ×Δx/K"). */
function terminos(d: DatosTransitorio1D, i: number) {
  const n = d.celdas;
  // conductancias adimensionales hacia izquierda y derecha (1 = vecina a Δx)
  let cIzq = 1;
  let cDer = 1;
  let hIzq: number | null = null; // nivel externo si el vecino es un borde
  let hDer: number | null = null;
  let fuente = 0; // caudal externo, en las mismas unidades (m·… ×Δx/K)
  let diagExtra = 0;
  const borde = (b: Borde): { c: number; h: number | null; diag: number; f: number } => {
    if (b.tipo === "fijo") return { c: 1, h: b.h, diag: 0, f: 0 };
    if (b.tipo === "impermeable") return { c: 0, h: null, diag: 0, f: 0 };
    // q = K'/b'·(hR − h) por unidad de sección; en la ecuación ×Δx/K
    const g = (b.kLecho / b.espesorLecho) * (d.dxM / d.kMd);
    return { c: 0, h: null, diag: g, f: g * b.h };
  };
  if (i === 0) {
    const b = borde(d.izquierdo);
    cIzq = b.c;
    hIzq = b.h;
    diagExtra += b.diag;
    fuente += b.f;
  }
  if (i === n - 1) {
    const b = borde(d.derecho);
    cDer = b.c;
    hDer = b.h;
    diagExtra += b.diag;
    fuente += b.f;
  }
  if (d.pozo && d.pozo.celda === i) {
    // −Q/(b·W) por unidad de sección, ×Δx/K
    fuente -= (d.pozo.caudalM3d / (d.pozo.espesorM * d.pozo.anchoM)) * (d.dxM / d.kMd);
  }
  return { cIzq, cDer, hIzq, hDer, fuente, diagExtra };
}

/** Lo que entra a la celda i (×Δx/K) con los niveles h. */
function flujoNeto(d: DatosTransitorio1D, h: number[], i: number): number {
  const t = terminos(d, i);
  const izq = i > 0 ? h[i - 1] : t.hIzq;
  const der = i < d.celdas - 1 ? h[i + 1] : t.hDer;
  let f = t.fuente - t.diagExtra * h[i];
  if (izq !== null) f += t.cIzq * (izq - h[i]);
  if (der !== null) f += t.cDer * (der - h[i]);
  return f;
}

/** Thomas: a·x[i−1] + b·x[i] + c·x[i+1] = r. */
function thomas(a: number[], b: number[], c: number[], r: number[]): number[] {
  const n = b.length;
  const cp = new Array<number>(n);
  const rp = new Array<number>(n);
  cp[0] = c[0] / b[0];
  rp[0] = r[0] / b[0];
  for (let i = 1; i < n; i++) {
    const m = b[i] - a[i] * cp[i - 1];
    cp[i] = c[i] / m;
    rp[i] = (r[i] - a[i] * rp[i - 1]) / m;
  }
  const x = new Array<number>(n);
  x[n - 1] = rp[n - 1];
  for (let i = n - 2; i >= 0; i--) x[i] = rp[i] - cp[i] * x[i + 1];
  return x;
}

/** Sistema a·h[i−1] + b·h[i] + c·h[i+1] = r para coeficiente de almacenamiento s (0 = permanente). */
function sistema(d: DatosTransitorio1D, hViejo: number[] | null, s: number) {
  const n = d.celdas;
  const a = new Array<number>(n).fill(0);
  const b = new Array<number>(n).fill(0);
  const c = new Array<number>(n).fill(0);
  const r = new Array<number>(n).fill(0);
  for (let i = 0; i < n; i++) {
    const t = terminos(d, i);
    // s·(h − hViejo) = Σ c·(vecino − h) + fuente − diag·h
    b[i] = s + t.diagExtra;
    r[i] = (hViejo ? s * hViejo[i] : 0) + t.fuente;
    if (i > 0) {
      a[i] = -1;
      b[i] += 1;
    } else if (t.hIzq !== null) {
      b[i] += t.cIzq;
      r[i] += t.cIzq * t.hIzq;
    }
    if (i < n - 1) {
      c[i] = -1;
      b[i] += 1;
    } else if (t.hDer !== null) {
      b[i] += t.cDer;
      r[i] += t.cDer * t.hDer;
    }
  }
  return { a, b, c, r };
}

export function validarTransitorio(d: DatosTransitorio1D): string[] {
  const e: string[] = [];
  if (!Number.isInteger(d.celdas) || d.celdas < 1 || d.celdas > 500) e.push("La cantidad de celdas tiene que ser un entero entre 1 y 500.");
  if (!(d.dxM > 0)) e.push("Δx tiene que ser mayor que cero.");
  if (!(d.dtD > 0)) e.push("Δt tiene que ser mayor que cero.");
  if (!Number.isInteger(d.pasos) || d.pasos < 1 || d.pasos > 20000) e.push("La cantidad de pasos tiene que ser un entero entre 1 y 20 000.");
  if (!(d.kMd > 0)) e.push("K tiene que ser mayor que cero.");
  if (!(d.ssM > 0)) e.push("Ss tiene que ser mayor que cero.");
  for (const [nombre, b] of [["izquierdo", d.izquierdo], ["derecho", d.derecho]] as const) {
    if (b.tipo !== "impermeable" && !Number.isFinite(b.h)) e.push(`Falta el nivel del borde ${nombre}.`);
    if (b.tipo === "colmatado" && !(b.kLecho > 0 && b.espesorLecho > 0)) e.push(`El lecho del borde ${nombre} necesita K' y b' mayores que cero.`);
  }
  if (d.pozo) {
    if (!Number.isInteger(d.pozo.celda) || d.pozo.celda < 0 || d.pozo.celda >= d.celdas) e.push("El pozo tiene que estar en una de las celdas.");
    if (!(d.pozo.espesorM > 0 && d.pozo.anchoM > 0)) e.push("Para el pozo hacen falta el espesor b y el ancho W del acuífero.");
  }
  const h0 = Array.isArray(d.hInicial) ? d.hInicial : [d.hInicial];
  if (h0.some((v) => !Number.isFinite(v))) e.push("Falta el nivel inicial.");
  return e;
}

export function simularTransitorio1D(d: DatosTransitorio1D): ResultadoTransitorio1D {
  const n = d.celdas;
  const lambda = (d.kMd * d.dtD) / (d.ssM * d.dxM * d.dxM);
  const s = 1 / lambda; // Ss·Δx²/(K·Δt): almacenamiento en las unidades de la ecuación
  let h = Array.isArray(d.hInicial) ? [...d.hInicial] : new Array<number>(n).fill(d.hInicial);
  const niveles = [h];
  const tiempos = [0];
  for (let p = 1; p <= d.pasos; p++) {
    if (d.esquema === "explicito") {
      const viejo = h;
      h = viejo.map((v, i) => v + lambda * flujoNeto(d, viejo, i));
    } else {
      const { a, b, c, r } = sistema(d, h, s);
      h = thomas(a, b, c, r);
    }
    niveles.push(h);
    tiempos.push(p * d.dtD);
  }
  const hayNivel = [d.izquierdo, d.derecho].some((b) => b.tipo !== "impermeable");
  let permanente: number[] | null = null;
  if (hayNivel) {
    const { a, b, c, r } = sistema(d, null, 0);
    permanente = thomas(a, b, c, r);
  }
  const L = n * d.dxM;
  return {
    lambda,
    estable: d.esquema === "implicito" || lambda <= 0.5 + 1e-12,
    dtMaxD: (0.5 * d.ssM * d.dxM * d.dxM) / d.kMd,
    niveles,
    tiempos,
    tiempoCaracteristicoD: (L * L * d.ssM) / d.kMd,
    permanente,
  };
}
