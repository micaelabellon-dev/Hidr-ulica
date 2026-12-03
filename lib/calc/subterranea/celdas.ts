/**
 * Modelo de flujo subterráneo por celdas (diferencias finitas en planta), en
 * régimen permanente. Es el mismo modelo de las planillas de clase (UPV,
 * "Modelos numéricos de flujo con hojas de cálculo"): cada celda cuadrada de
 * lado Δ cumple conservación de masa con Darcy hacia sus cuatro vecinas,
 *
 *   Σ Tij·(hj − hi) + N·Δ² + Qrío − W = 0
 *
 * con Tij la media armónica de las transmisividades de las dos celdas, W el
 * bombeo (positivo si extrae), N la recarga por unidad de área y Qrío el
 * intercambio con un río o lago a través de su lecho:
 *
 *   Qrío = C·(hR − h)       si h ≥ hB (o el lecho no tiene fondo)
 *   Qrío = C·(hR − hB)      si h < hB (el río se desconecta y pierde a caudal fijo)
 *
 * Donde la planilla itera con cálculo circular de Excel, acá se resuelve con
 * Gauss-Seidel sobrerrelajado hasta que ningún nivel cambie más que la
 * tolerancia. La solución es la misma; solo cambia cómo se llega.
 */

export const TIPO_INACTIVA = 0;
export const TIPO_ACTIVA = 1;
export const TIPO_FIJA = 2;

export interface ModeloCeldas {
  /** Lado de la celda (m). */
  deltaM: number;
  /** 0 inactiva (fuera del acuífero), 1 activa, 2 nivel fijo. */
  tipo: number[][];
  /** Nivel prescrito (m) en las celdas de tipo 2. */
  hFija: number[][];
  /** Transmisividad (m²/d). */
  T: number[][];
  /** Bombeo (m³/d): positivo extrae, negativo inyecta. */
  pozo: number[][];
  /** Recarga neta (m/d). */
  recarga: number[][];
  /** Conductancia del lecho del río o lago (m²/d); 0 donde no hay. */
  rioC: number[][];
  /** Nivel del agua del río o lago (m). */
  rioH: number[][];
  /** Cota del fondo del lecho (m); null si no se limita (lago, semipermeable). */
  rioFondo: (number | null)[][];
}

export interface OpcionesSolver {
  tolerancia?: number;
  maxIteraciones?: number;
  /** Nivel de arranque de las celdas activas; por defecto, el promedio de los fijos. */
  hInicial?: number;
}

export interface FlujosCelda {
  norte: number;
  sur: number;
  oeste: number;
  este: number;
  recarga: number;
  rio: number;
  pozo: number;
  /** Suma de todo lo que entra menos lo que sale: ≈ 0 en una celda activa. */
  residuo: number;
}

export interface BalanceCeldas {
  /** −ΣW: negativo si se extrae. */
  pozos: number;
  recarga: number;
  rioEntra: number;
  rioSale: number;
  /** Lo que entra al acuífero desde las celdas de nivel fijo (+) y lo que sale por ellas (−). */
  fijosEntra: number;
  fijosSale: number;
  /** Suma de todos los términos: ≈ 0. */
  error: number;
  errorPorc: number;
}

export interface ResultadoCeldas {
  /** Nivel en cada celda; null en las inactivas. */
  h: (number | null)[][];
  iteraciones: number;
  convergio: boolean;
  /** Mayor cambio de nivel en la última iteración (m). */
  cambioFinal: number;
  balance: BalanceCeldas;
  flujos: (FlujosCelda | null)[][];
  /** Celdas activas donde el río quedó desconectado (h < fondo). */
  rioDesconectado: number;
  hMin: number;
  hMax: number;
}

const DIRS = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
] as const;

/** Media armónica 2·T1·T2/(T1+T2); 0 si alguna es 0. */
export function mediaArmonica(t1: number, t2: number): number {
  return t1 > 0 && t2 > 0 ? (2 * t1 * t2) / (t1 + t2) : 0;
}

export function dimensiones(m: ModeloCeldas): { filas: number; columnas: number } {
  return { filas: m.tipo.length, columnas: m.tipo[0]?.length ?? 0 };
}

/** Errores de datos que impiden resolver. */
export function validarModelo(m: ModeloCeldas): string[] {
  const errores: string[] = [];
  const { filas, columnas } = dimensiones(m);
  if (!(m.deltaM > 0)) errores.push("El lado de la celda Δ tiene que ser mayor que cero.");
  if (filas < 1 || columnas < 1) {
    errores.push("La grilla está vacía.");
    return errores;
  }
  const capas: [string, unknown[][]][] = [
    ["transmisividad", m.T],
    ["nivel fijo", m.hFija],
    ["pozos", m.pozo],
    ["recarga", m.recarga],
    ["conductancia del río", m.rioC],
    ["nivel del río", m.rioH],
    ["fondo del río", m.rioFondo],
  ];
  for (const [nombre, capa] of capas) {
    if (capa.length !== filas || capa.some((f) => f.length !== columnas)) errores.push(`La capa de ${nombre} no tiene el tamaño de la grilla.`);
  }
  if (errores.length) return errores;
  let activas = 0;
  let fijas = 0;
  let sinT = 0;
  for (let i = 0; i < filas; i++)
    for (let j = 0; j < columnas; j++) {
      if (m.tipo[i][j] === TIPO_ACTIVA) {
        activas++;
        if (!(m.T[i][j] > 0)) sinT++;
      }
      if (m.tipo[i][j] === TIPO_FIJA) {
        fijas++;
        if (!(m.T[i][j] > 0)) sinT++;
      }
    }
  if (activas === 0) errores.push("No hay celdas activas.");
  if (sinT > 0) errores.push(`Hay ${sinT} celda${sinT > 1 ? "s" : ""} del acuífero sin transmisividad (T ≤ 0).`);
  let conRio = 0;
  for (let i = 0; i < filas; i++) for (let j = 0; j < columnas; j++) if (m.tipo[i][j] === TIPO_ACTIVA && m.rioC[i][j] > 0) conRio++;
  if (fijas === 0 && conRio === 0 && activas > 0)
    errores.push("Hace falta al menos una celda de nivel fijo o con río/lago: si no, el nivel queda indefinido (solo se conocen diferencias).");
  return errores;
}

/** Conductancias hacia las cuatro vecinas (N, S, O, E) de cada celda del acuífero. */
function conductancias(m: ModeloCeldas): number[][][] {
  const { filas, columnas } = dimensiones(m);
  return Array.from({ length: filas }, (_, i) =>
    Array.from({ length: columnas }, (_, j) =>
      DIRS.map(([di, dj]) => {
        const a = i + di;
        const b = j + dj;
        if (m.tipo[i][j] === TIPO_INACTIVA || a < 0 || b < 0 || a >= filas || b >= columnas || m.tipo[a][b] === TIPO_INACTIVA) return 0;
        return mediaArmonica(m.T[i][j], m.T[a][b]);
      })
    )
  );
}

function qRio(m: ModeloCeldas, i: number, j: number, h: number): number {
  const c = m.rioC[i][j];
  if (!(c > 0)) return 0;
  const fondo = m.rioFondo[i][j];
  return fondo !== null && h < fondo ? c * (m.rioH[i][j] - fondo) : c * (m.rioH[i][j] - h);
}

export function resolverCeldas(m: ModeloCeldas, op: OpcionesSolver = {}): ResultadoCeldas {
  const { filas, columnas } = dimensiones(m);
  const tol = op.tolerancia ?? 1e-6;
  const maxIt = op.maxIteraciones ?? 50000;
  const tc = conductancias(m);
  const area = m.deltaM * m.deltaM;

  // Arranque: promedio de los niveles conocidos (fijos y ríos).
  let suma = 0;
  let n = 0;
  for (let i = 0; i < filas; i++)
    for (let j = 0; j < columnas; j++) {
      if (m.tipo[i][j] === TIPO_FIJA) {
        suma += m.hFija[i][j];
        n++;
      } else if (m.tipo[i][j] === TIPO_ACTIVA && m.rioC[i][j] > 0) {
        suma += m.rioH[i][j];
        n++;
      }
    }
  const h0 = op.hInicial ?? (n ? suma / n : 0);
  const h: number[][] = Array.from({ length: filas }, (_, i) =>
    Array.from({ length: columnas }, (_, j) => (m.tipo[i][j] === TIPO_FIJA ? m.hFija[i][j] : h0))
  );

  // Sobrerrelajación óptima de la ecuación de Laplace en la grilla.
  const lado = Math.max(filas, columnas, 2);
  const omega = 2 / (1 + Math.sin(Math.PI / lado));
  let it = 0;
  let cambio = Infinity;
  let w = omega;
  let cambioAnterior = Infinity;
  let crecimientos = 0;
  while (it < maxIt && cambio > tol) {
    cambio = 0;
    for (let i = 0; i < filas; i++)
      for (let j = 0; j < columnas; j++) {
        if (m.tipo[i][j] !== TIPO_ACTIVA) continue;
        const t = tc[i][j];
        let num = m.recarga[i][j] * area - m.pozo[i][j];
        let den = 0;
        for (let k = 0; k < 4; k++) {
          if (t[k] === 0) continue;
          num += t[k] * h[i + DIRS[k][0]][j + DIRS[k][1]];
          den += t[k];
        }
        const c = m.rioC[i][j];
        if (c > 0) {
          const fondo = m.rioFondo[i][j];
          if (fondo !== null && h[i][j] < fondo) num += c * (m.rioH[i][j] - fondo);
          else {
            num += c * m.rioH[i][j];
            den += c;
          }
        }
        if (den === 0) continue; // celda aislada: queda en el nivel de arranque
        const nuevo = h[i][j] + w * (num / den - h[i][j]);
        const d = Math.abs(nuevo - h[i][j]);
        if (d > cambio) cambio = d;
        h[i][j] = nuevo;
      }
    it++;
    // Si el río que se conecta y desconecta hace oscilar la iteración, se baja la relajación.
    if (cambio > cambioAnterior) {
      crecimientos++;
      if (crecimientos > 20 && w > 1.05) {
        w = 1 + (w - 1) * 0.7;
        crecimientos = 0;
      }
    }
    cambioAnterior = cambio;
  }

  // Flujos por celda y balance (igual que las hojas QNorth…CellBal de la planilla).
  const flujos: (FlujosCelda | null)[][] = Array.from({ length: filas }, () => Array<FlujosCelda | null>(columnas).fill(null));
  const bal = { pozos: 0, recarga: 0, rioEntra: 0, rioSale: 0, fijosEntra: 0, fijosSale: 0 };
  let desconectado = 0;
  let hMin = Infinity;
  let hMax = -Infinity;
  for (let i = 0; i < filas; i++)
    for (let j = 0; j < columnas; j++) {
      const tipo = m.tipo[i][j];
      if (tipo === TIPO_INACTIVA) continue;
      hMin = Math.min(hMin, h[i][j]);
      hMax = Math.max(hMax, h[i][j]);
      const q = DIRS.map(([di, dj], k) => (tc[i][j][k] ? tc[i][j][k] * (h[i + di][j + dj] - h[i][j]) : 0));
      if (tipo === TIPO_FIJA) {
        // Lo que sale de la celda fija hacia celdas activas entra al acuífero.
        DIRS.forEach(([di, dj], k) => {
          if (m.tipo[i + di]?.[j + dj] !== TIPO_ACTIVA) return;
          const hacia = -q[k];
          if (hacia > 0) bal.fijosEntra += hacia;
          else bal.fijosSale += hacia;
        });
        continue;
      }
      const recarga = m.recarga[i][j] * area;
      const rio = qRio(m, i, j, h[i][j]);
      const fondo = m.rioFondo[i][j];
      if (m.rioC[i][j] > 0 && fondo !== null && h[i][j] < fondo) desconectado++;
      const pozo = -m.pozo[i][j];
      bal.pozos += pozo;
      bal.recarga += recarga;
      if (rio > 0) bal.rioEntra += rio;
      else bal.rioSale += rio;
      flujos[i][j] = { norte: q[0], sur: q[1], oeste: q[2], este: q[3], recarga, rio, pozo, residuo: q[0] + q[1] + q[2] + q[3] + recarga + rio + pozo };
    }
  const error = bal.pozos + bal.recarga + bal.rioEntra + bal.rioSale + bal.fijosEntra + bal.fijosSale;
  const entradas = Math.max(0, bal.pozos) + bal.recarga + bal.rioEntra + bal.fijosEntra;
  return {
    h: h.map((fila, i) => fila.map((v, j) => (m.tipo[i][j] === TIPO_INACTIVA ? null : v))),
    iteraciones: it,
    convergio: cambio <= tol,
    cambioFinal: cambio,
    balance: { ...bal, error, errorPorc: entradas > 0 ? (100 * error) / entradas : 0 },
    flujos,
    rioDesconectado: desconectado,
    hMin,
    hMax,
  };
}

/* ------------------------------------------------------------------------ */
/* Capas como texto: se pegan desde Excel y se guardan en el navegador.      */
/* ------------------------------------------------------------------------ */

/** Matriz a texto con tabuladores (lo que pega Excel). Las celdas null o vacías quedan en blanco. */
export function matrizATexto(mat: readonly (readonly (number | null)[])[], decimales = 6): string {
  return mat
    .map((fila) =>
      fila
        .map((v) => (v === null || !Number.isFinite(v) ? "" : String(Number(v.toFixed(decimales))).replace(".", ",")))
        .join("\t")
    )
    .join("\n");
}

/**
 * Texto pegado (tabuladores, punto y coma o espacios) a matriz de filas×columnas.
 * Acepta coma decimal. Lo que falta o no es número queda como null.
 */
export function textoAMatriz(texto: string, filas: number, columnas: number): (number | null)[][] {
  const lineas = texto.replace(/\r/g, "").split("\n");
  return Array.from({ length: filas }, (_, i) => {
    const linea = lineas[i] ?? "";
    const partes = linea.includes("\t") ? linea.split("\t") : linea.includes(";") ? linea.split(";") : linea.trim() ? linea.trim().split(/\s+/) : [];
    return Array.from({ length: columnas }, (_, j) => {
      const p = (partes[j] ?? "").trim();
      if (p === "") return null;
      const v = Number(p.replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", "."));
      return Number.isFinite(v) ? v : null;
    });
  });
}

/** Tamaño de una matriz pegada: filas no vacías del final recortadas y la fila más larga. */
export function tamanoTexto(texto: string): { filas: number; columnas: number } {
  const lineas = texto.replace(/\r/g, "").split("\n");
  while (lineas.length && lineas[lineas.length - 1].trim() === "") lineas.pop();
  let columnas = 0;
  for (const l of lineas) {
    const n = l.includes("\t") ? l.split("\t").length : l.includes(";") ? l.split(";").length : l.trim() ? l.trim().split(/\s+/).length : 0;
    columnas = Math.max(columnas, n);
  }
  return { filas: lineas.length, columnas };
}
