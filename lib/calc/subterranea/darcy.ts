/**
 * Principios del flujo subterráneo (unidad 1): ley de Darcy, velocidades,
 * transmisividad, almacenamiento y conductividad equivalente de estratos.
 */

export const G = 9.81;
export const RHO_AGUA = 1000;

/** Viscosidad cinemática del agua (m²/s) en función de la temperatura (°C), ajuste de Vogel. */
export function viscosidadCinematica(tC: number): number {
  const mu = 2.414e-5 * Math.pow(10, 247.8 / (tC + 273.15 - 140)); // Pa·s
  return mu / RHO_AGUA;
}

export interface DatosDarcy {
  /** Conductividad hidráulica (m/d). */
  kMd: number;
  /** Niveles piezométricos en la entrada y la salida (m). */
  hAM: number;
  hBM: number;
  /** Distancia recorrida entre A y B (m). */
  largoM: number;
  /** Espesor saturado (m) y ancho de la sección (m). */
  espesorM: number;
  anchoM: number;
  /** Porosidad efectiva (0–1). */
  porosidadEf: number;
  /** Tamaño medio de grano (mm), para Reynolds. */
  d50Mm: number;
  temperaturaC: number;
}

export interface ResultadoDarcy {
  gradiente: number;
  /** Flujo específico o velocidad de Darcy q = K·i (m/d). */
  qMd: number;
  /** Velocidad real v = q/φe (m/d). */
  vRealMd: number;
  areaM2: number;
  /** Caudal Q = K·i·A (m³/d). */
  caudalM3d: number;
  /** Caudal por unidad de ancho q' = K·i·b (m²/d). */
  caudalUnitarioM2d: number;
  transmisividadM2d: number;
  /** Tiempo de tránsito de A a B a la velocidad real (d). */
  transitoD: number;
  reynolds: number;
  kMs: number;
}

export function calcularDarcy(d: DatosDarcy): ResultadoDarcy {
  const gradiente = (d.hAM - d.hBM) / d.largoM;
  const qMd = d.kMd * gradiente;
  const vRealMd = qMd / d.porosidadEf;
  const areaM2 = d.espesorM * d.anchoM;
  const nu = viscosidadCinematica(d.temperaturaC);
  // Re = v·d/ν con la velocidad de Darcy, como en la definición de clase
  const reynolds = ((Math.abs(qMd) / 86400) * (d.d50Mm / 1000)) / nu;
  return {
    gradiente,
    qMd,
    vRealMd,
    areaM2,
    caudalM3d: qMd * areaM2,
    caudalUnitarioM2d: qMd * d.espesorM,
    transmisividadM2d: d.kMd * d.espesorM,
    transitoD: vRealMd !== 0 ? d.largoM / Math.abs(vRealMd) : Infinity,
    reynolds,
    kMs: d.kMd / 86400,
  };
}

export interface DatosAlmacenamiento {
  tipo: "libre" | "confinado";
  /** Coeficiente de almacenamiento S (confinado) o rendimiento específico Sy (libre). */
  s: number;
  areaHa: number;
  descensoM: number;
}

/** Volumen que libera el acuífero al bajar el nivel: ΔV = S·A·Δh (m³). */
export function volumenLiberado(d: DatosAlmacenamiento): number {
  return d.s * d.areaHa * 1e4 * d.descensoM;
}

/**
 * Almacenamiento específico de un acuífero confinado por compresibilidades:
 * Ss = ρ·g·(α + φ·β)  (1/m), con α del esqueleto y β del agua (1/Pa).
 */
export function almacenamientoEspecifico(alfaPa: number, porosidad: number, betaPa = 4.4e-10): number {
  return RHO_AGUA * G * (alfaPa + porosidad * betaPa);
}

export interface Estrato {
  espesorM: number;
  kMd: number;
}

/**
 * Conductividad equivalente de un medio estratificado:
 *   paralela a los estratos  Kh = Σ Kᵢ·bᵢ / Σ bᵢ
 *   perpendicular            Kv = Σ bᵢ / Σ (bᵢ/Kᵢ)
 */
export function kEquivalente(estratos: readonly Estrato[]): { kh: number; kv: number; espesor: number; transmisividad: number } {
  const espesor = estratos.reduce((a, e) => a + e.espesorM, 0);
  const transmisividad = estratos.reduce((a, e) => a + e.kMd * e.espesorM, 0);
  const resistencia = estratos.reduce((a, e) => a + e.espesorM / e.kMd, 0);
  return { kh: transmisividad / espesor, kv: espesor / resistencia, espesor, transmisividad };
}

/** Valores orientativos de K (m/d) por material, para sugerir un orden de magnitud. */
export const K_ORIENTATIVA: readonly { material: string; min: number; max: number }[] = [
  { material: "Grava limpia", min: 100, max: 1000 },
  { material: "Arena gruesa", min: 10, max: 100 },
  { material: "Arena media", min: 1, max: 50 },
  { material: "Arena fina", min: 0.1, max: 10 },
  { material: "Limo, loess", min: 0.001, max: 1 },
  { material: "Arcilla", min: 1e-7, max: 1e-3 },
  { material: "Arenisca", min: 0.001, max: 1 },
  { material: "Basalto o granito fracturado", min: 0.001, max: 10 },
];
