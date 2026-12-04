"use client";

import { useEffect, useMemo, useState } from "react";
import { useCampo, useTabla } from "@/lib/hooks/useCampo";
import { ListaAvisos, ListaErrores, botonArchivo } from "@/components/calculadoras/comun/BarraArchivos";
import { CampoNumerico } from "@/components/calculadoras/comun/CampoNumerico";
import { CampoSeleccion } from "@/components/calculadoras/comun/CampoSeleccion";
import { PanelMetricas } from "@/components/calculadoras/comun/PanelMetricas";
import { TablaEditable } from "@/components/calculadoras/comun/TablaEditable";
import { GraficoLineas } from "@/components/calculadoras/graficos/GraficoLineas";
import { inerciaThorley, modeloBomba, simularMoc, validarMoc, type DatosMoc, type Valvula } from "@/lib/calc/hidraulica/transitorio-moc";
import { aNumero, fmt } from "@/lib/calculadoras/formato";
import { descargarXlsx } from "@/lib/calculadoras/tablas";

interface SimulacionPerfilProps {
  diametroInteriorM: number;
  celeridadMs: number;
  caudalM3s: number;
  alturaManometricaM: number;
  alturaEstaticaM: number;
  longitudM: number;
  /** T de Mendiluce o el cargado a mano. */
  tiempoParadaS: number;
  g: number;
  presionNominalM: number | null;
  /** ΔH de las fórmulas simples, para comparar. */
  sobrepresionFormulaM: number;
}

const PERFIL_EJEMPLO = [
  ["0", "0"],
  ["90", "2,5"],
  ["200", "1,2"],
  ["300", "3,8"],
  ["380", "3,5"],
];

const MODO_INERCIA = "Inercia de la bomba (como Allievi)";
const MODO_TIEMPO = "Caudal que baja a cero en T (Mendiluce)";
const TIPOS = { ventosa: "Ventosa", retencion: "Retención", alivio: "Alivio" } as const;
type Tipo = keyof typeof TIPOS;
const HV = -10.09; // presión de vapor relativa (m)
const GRIS_CLARO = "color-mix(in oklab, var(--muted-foreground) 45%, transparent)";

const seleccion =
  "h-9 w-full rounded-md border border-input bg-background px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/50";
const entrada =
  "h-9 w-full min-w-0 rounded-md border border-input bg-background px-2 text-right font-mono text-sm tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-ring/50";

/**
 * Fila de válvula guardada: [tipo, progresiva, a, b, modo, curva admisión, curva expulsión].
 * En las ventosas, modo "curvas" usa las curvas (JSON de filas de texto) en lugar de los diámetros.
 */
const CURVAS = "curvas";

/** Curvas de ejemplo de una ventosa admisión DN 80 + expulsión DN 15 (Δp en bar, Q en m³/s). */
const CURVA_ADM_EJEMPLO = [
  ["0", "0"],
  ["0,07", "0,35"],
  ["0,14", "0,4943"],
  ["0,21", "0,6062"],
  ["0,28", "0,6975"],
  ["0,35", "0,7793"],
];
const CURVA_EXP_EJEMPLO = [
  ["0", "0"],
  ["0,07", "0,0092"],
  ["0,14", "0,0131"],
  ["0,21", "0,016"],
  ["0,28", "0,0183"],
  ["0,35", "0,0207"],
  ["0,42", "0,0227"],
  ["0,49", "0,0245"],
  ["0,56", "0,0262"],
  ["0,63", "0,0277"],
  ["0,7", "0,0293"],
  ["1", "0,0355"],
];

function filasDeJson(t: string | undefined, porDefecto: string[][]): string[][] {
  try {
    const v: unknown = JSON.parse(t ?? "");
    if (Array.isArray(v) && v.every((f) => Array.isArray(f))) return v as string[][];
  } catch {
    // vacío o corrupto
  }
  return porDefecto;
}

function curvaDeFilas(filas: string[][]): [number, number][] {
  return filas.filter((f) => f.some((c) => (c ?? "").trim() !== "")).map((f) => [aNumero(f[0] ?? ""), aNumero(f[1] ?? "")]);
}

function valvulaDeFila(f: string[]): Valvula | null {
  const [tipo, xs, as, bs] = f;
  const x = aNumero(xs ?? "");
  const a = aNumero(as ?? "");
  const b = aNumero(bs ?? "");
  if (tipo === "ventosa") {
    if (f[4] === CURVAS)
      return {
        tipo,
        x,
        dEntradaMm: 0,
        dSalidaMm: 0,
        curvaAdmision: curvaDeFilas(filasDeJson(f[5], CURVA_ADM_EJEMPLO)),
        curvaExpulsion: curvaDeFilas(filasDeJson(f[6], CURVA_EXP_EJEMPLO)),
      };
    return { tipo, x, dEntradaMm: a, dSalidaMm: Number.isFinite(b) ? b : 0 };
  }
  if (tipo === "retencion") return { tipo, x };
  if (tipo === "alivio") return { tipo, x, taradoM: a, dMm: b };
  return null;
}

/** Corre la simulación sólo cuando cambian los datos (serializados en `clave`). */
function useSimulacion(clave: string) {
  return useMemo(() => (clave ? simularMoc(JSON.parse(clave) as DatosMoc) : null), [clave]);
}

/**
 * Simulación del transitorio con el perfil real de la impulsión por el método
 * de las características, con válvulas a lo largo de la tubería.
 */
export function SimulacionPerfil(p: SimulacionPerfilProps) {
  const [perfilFilas, setPerfil] = useTabla("perfil", PERFIL_EJEMPLO);
  const [aspTexto, setAsp] = useCampo("cotaAspiracion", "0");
  const [modoBomba, setModoBomba] = useCampo("modoBomba", MODO_INERCIA);
  const [rpmTexto, setRpm] = useCampo("rpm", "1450");
  const [rendTexto, setRend] = useCampo("rendimiento", "75");
  const [qOptTexto, setQOpt] = useCampo("qOptimo", "");
  const [hOptTexto, setHOpt] = useCampo("hOptimo", "");
  const [etaOptTexto, setEtaOpt] = useCampo("etaOptimo", "");
  const [inerciaTexto, setInercia] = useCampo("inercia", "");
  const [hCierreTexto, setHCierre] = useCampo("hCierre", "1,3");
  const [valvFilas, setValv] = useTabla("valvulas", []);
  const [cavTexto, setCav] = useCampo("cavitacion", "Sí");
  const [duracionTexto, setDuracion] = useCampo("duracion", "60");
  const [cuadro, setCuadro] = useState(0);
  const [factorTexto, setFactor] = useState("0,1");
  const [animando, setAnimando] = useState(false);

  const inercia = modoBomba !== MODO_TIEMPO;
  const nivelAsp = aNumero(aspTexto);
  const rend = aNumero(rendTexto) / 100;
  const rpm = aNumero(rpmTexto);
  // Thorley con la potencia en el punto óptimo de la bomba (como Allievi:
  // P = ρ·g·Q·H/η con ρ = 1000). Vacío → el punto de servicio.
  const opt = (t: string, porDefecto: number) => (t.trim() === "" ? porDefecto : aNumero(t));
  const qOpt = opt(qOptTexto, p.caudalM3s * 1000) / 1000;
  const hOpt = opt(hOptTexto, p.alturaManometricaM);
  const etaOpt = opt(etaOptTexto, rend * 100) / 100;
  const potenciaKw = (1000 * p.g * qOpt * hOpt) / (etaOpt * 1000);
  const inerciaThor = rpm > 0 && potenciaKw > 0 ? inerciaThorley(potenciaKw, rpm) : NaN;
  const inerciaCargada = inerciaTexto.trim() === "" ? null : aNumero(inerciaTexto);
  // Con el punto óptimo completo, la curva y el rendimiento en servicio salen solos (curva universal).
  const conOptimo = [qOptTexto, hOptTexto, etaOptTexto].every((t) => t.trim() !== "");
  const optimo = conOptimo ? { caudalM3s: qOpt, alturaM: hOpt, rendimiento: etaOpt } : undefined;
  const paradaInercia = {
    modo: "inercia" as const,
    inerciaKgm2: inerciaCargada ?? inerciaThor,
    rpm,
    rendimiento: rend,
    alturaCierreRel: aNumero(hCierreTexto),
    optimo,
  };
  const curva = inercia && rpm > 0 && p.caudalM3s > 0 ? modeloBomba(p.caudalM3s, p.alturaManometricaM, paradaInercia, p.g) : null;
  const curvaSola = curva?.desdeOptimo === true;

  const errores: string[] = [];
  const perfil = perfilFilas
    .filter((f) => f.some((c) => c.trim() !== ""))
    .map((f, i) => {
      const x = aNumero(f[0] ?? "");
      const z = aNumero(f[1] ?? "");
      if (!Number.isFinite(x) || !Number.isFinite(z)) errores.push(`Perfil, fila ${i + 1}: falta la progresiva o la cota.`);
      return { x, z };
    });
  if (!Number.isFinite(nivelAsp)) errores.push("La cota de la lámina en la aspiración no es un número.");
  const valvulas = valvFilas.map(valvulaDeFila).filter((v): v is Valvula => v !== null);

  const datos: DatosMoc = {
    perfil,
    diametroInteriorM: p.diametroInteriorM,
    celeridadMs: p.celeridadMs,
    caudalM3s: p.caudalM3s,
    nivelAspiracionM: nivelAsp,
    alturaManometricaM: p.alturaManometricaM,
    nivelDepositoM: nivelAsp + p.alturaEstaticaM,
    parada: inercia
      ? paradaInercia
      : { modo: "tiempo", tiempoS: p.tiempoParadaS },
    valvulas,
    cavitacion: cavTexto === "Sí",
    duracionS: aNumero(duracionTexto),
    g: p.g,
  };
  if (errores.length === 0) errores.push(...validarMoc(datos));

  // La simulación sólo se rehace cuando cambian los datos (no al mover el deslizador).
  const clave = errores.length === 0 ? JSON.stringify(datos) : "";
  const r = useSimulacion(clave);
  // Con cavitación, la presión queda clavada en la de vapor (−10 m) y no se ve
  // cuánto más "tiraría" la columna. Se corre también sin cavitación para
  // mostrar esa mínima teórica como referencia.
  const claveSin = clave && datos.cavitacion ? JSON.stringify({ ...datos, cavitacion: false }) : "";
  const rSin = useSimulacion(claveSin);
  const nCuadros = r?.cuadros.length ?? 1;
  const cuadroVer = Math.min(cuadro, nCuadros - 1);

  useEffect(() => {
    if (!animando) return;
    const id = setInterval(() => setCuadro((c) => (c + 1 >= nCuadros ? 0 : c + 1)), 60);
    return () => clearInterval(id);
  }, [animando, nCuadros]);

  const L = perfil.length >= 2 ? perfil[perfil.length - 1].x - perfil[0].x : 0;
  const avisos: string[] = [];
  if (L > 0 && Math.abs(L - p.longitudM) > 0.01 * p.longitudM)
    avisos.push(`El perfil mide ${fmt(L, 0)} m y arriba la longitud es ${fmt(p.longitudM, 0)} m: la simulación usa el largo del perfil.`);
  if (r) avisos.push(...r.avisos);

  const cambiarValvula = (i: number, col: number, valor: string) => setValv(valvFilas.map((f, k) => (k === i ? f.map((c, j) => (j === col ? valor : c)) : f)));
  const cambiarFila = (i: number, cambios: Record<number, string>) =>
    setValv(
      valvFilas.map((f, k) => {
        if (k !== i) return f;
        const n = [...f];
        while (n.length < 7) n.push("");
        for (const [j, val] of Object.entries(cambios)) n[Number(j)] = val;
        return n;
      })
    );
  const escalarExpulsion = (i: number) => {
    const factor = aNumero(factorTexto);
    if (!(factor > 0)) return;
    const filas = filasDeJson(valvFilas[i][6], CURVA_EXP_EJEMPLO);
    const escaladas = filas.map(([dp, q]) => [dp, Number.isFinite(aNumero(q ?? "")) ? String(+(aNumero(q ?? "") * factor).toPrecision(4)).replace(".", ",") : q]);
    cambiarFila(i, { 6: JSON.stringify(escaladas) });
  };
  const copiarCurvas = (i: number) => {
    const f = valvFilas[i];
    setValv(valvFilas.map((g, k) => (k !== i && g[0] === "ventosa" ? [g[0], g[1], g[2] ?? "", g[3] ?? "", CURVAS, f[5] ?? "", f[6] ?? ""] : g)));
  };
  const cambiarTipo = (i: number, tipo: Tipo) =>
    setValv(valvFilas.map((f, k) => (k === i ? [tipo, f[1], tipo === "ventosa" ? "80" : tipo === "alivio" ? String(Math.round(p.presionNominalM ?? 60)) : "", tipo === "ventosa" ? "5" : tipo === "alivio" ? "50" : ""] : f)));
  const agregarValvula = () => {
    // Por defecto, una ventosa en el punto más alto del perfil.
    const alto = perfil.reduce((m, q) => (q.z > m.z ? q : m), perfil[0] ?? { x: 0, z: 0 });
    setValv([...valvFilas, ["ventosa", String(Math.round(alto?.x ?? 0)), "80", "5"]]);
  };

  // Resultados derivados
  let res = null;
  if (r) {
    const pres = (h: number[]) => h.map((v, i) => v - r.z[i]);
    const pMax = pres(r.hMax);
    const pMin = pres(r.hMin);
    const iMax = pMax.indexOf(Math.max(...pMax));
    const iMin = pMin.indexOf(Math.min(...pMin));
    const iHMax = r.hMax.indexOf(Math.max(...r.hMax));
    const subida = r.hMax[0] - r.hRegimen[0];
    const bajada = r.hRegimen[0] - r.hMin[0];
    const cavita = r.cavidadMax.some((v) => v > 0);
    const hMinSin = rSin && rSin.x.length === r.x.length ? rSin.hMin : null;
    const pMinSin = hMinSin ? pres(hMinSin) : null;
    const iMinSin = pMinSin ? pMinSin.indexOf(Math.min(...pMinSin)) : -1;
    const verSin = pMinSin !== null && pMinSin[iMinSin] < HV + 0.05;
    res = { pMax, pMin, iMax, iMin, iHMax, subida, bajada, cavita, hMinSin, pMinSin, iMinSin, verSin };
  }

  const xs = r?.x ?? [];
  const serie = (id: string, nombre: string, color: string, ys: number[], discontinua = false) => ({
    id,
    nombre,
    color,
    discontinua,
    puntos: xs.map((x, i) => ({ x, y: ys[i] })),
  });

  const descargar = () => {
    if (!r || !res) return;
    descargarXlsx(
      [
        {
          hoja: "Envolventes",
          encabezados: ["Progresiva (m)", "Cota eje (m)", "H régimen (m)", "H máx (m)", "H mín (m)", "p máx (m.c.a.)", "p mín (m.c.a.)", "Cavidad máx (L)"],
          filas: r.x.map((x, i) => [x, r.z[i], r.hRegimen[i], r.hMax[i], r.hMin[i], res.pMax[i], res.pMin[i], r.cavidadMax[i] * 1000]),
          formatos: ["0.0", "0.00", "0.00", "0.00", "0.00", "0.00", "0.00", "0.000"],
        },
        {
          hoja: "Bomba",
          encabezados: ["t (s)", "H (m)", "Q (L/s)", "Velocidad relativa"],
          filas: r.bomba.map((b) => [b.t, b.h, b.q * 1000, b.velocidadRel]),
          formatos: ["0.000", "0.00", "0.00", "0.000"],
        },
      ],
      "golpe-ariete-perfil.xlsx"
    );
  };

  return (
    <section className="space-y-6 border-t border-border pt-8">
      <div>
        <p className="spec-label">Simulación con el perfil</p>
        <h2 className="text-2xl font-medium">Método de las características</h2>
        <p className="mt-2 max-w-3xl text-sm text-muted-foreground">
          Lo mismo que hace Allievi: divide la impulsión en tramos y sigue las ondas de presión paso a paso con el perfil real, la
          inercia de la bomba, la cavitación y las válvulas. Usa el caudal, el diámetro, la celeridad y la Hm de arriba.
        </p>
      </div>

      <div className="grid gap-x-8 gap-y-10 lg:grid-cols-2">
        <div className="min-w-0 space-y-6">
          <div className="space-y-3">
            <p className="spec-label">Perfil de la impulsión</p>
            <p className="text-xs text-muted-foreground">
              Progresiva desde la bomba y cota del eje de la tubería. Se puede pegar desde Excel. Las cotas van en el mismo
              sistema que la cota de la lámina en la aspiración.
            </p>
            <TablaEditable
              id="tabla-perfil"
              columnas={[
                { titulo: "Progresiva", sufijo: "m", ejemplo: "0" },
                { titulo: "Cota eje", sufijo: "m", ejemplo: "0" },
              ]}
              filas={perfilFilas}
              onChange={setPerfil}
              porPagina={15}
              filaNueva={() => ["", ""]}
            />
            <div className="grid grid-cols-2 gap-4">
              <CampoNumerico id="cotaAspiracion" etiqueta="Cota de la lámina en la aspiración" sufijo="m" valor={aspTexto} onChange={setAsp} />
              <div className="space-y-1.5 text-sm">
                <p className="text-muted-foreground">Nivel en el depósito</p>
                <p className="font-mono tabular-nums">{Number.isFinite(nivelAsp) ? `${fmt(nivelAsp + p.alturaEstaticaM, 2)} m` : "—"}</p>
                <p className="text-xs text-muted-foreground">aspiración + altura estática</p>
              </div>
            </div>
          </div>

          <div className="space-y-4">
            <p className="spec-label">Parada de la bomba</p>
            <CampoSeleccion id="modoBomba" etiqueta="Cómo se para" valor={inercia ? MODO_INERCIA : MODO_TIEMPO} opciones={[MODO_INERCIA, MODO_TIEMPO]} onChange={setModoBomba} />
            {inercia ? (
              <div className="grid grid-cols-2 gap-4">
                <CampoNumerico id="rpm" etiqueta="Velocidad" sufijo="rpm" valor={rpmTexto} onChange={setRpm} />
                <CampoNumerico
                  id="inercia"
                  etiqueta="Inercia bomba + motor I"
                  sufijo="kg·m²"
                  valor={inerciaTexto}
                  onChange={setInercia}
                  advertencia="Vacío: se calcula con Thorley a partir del punto óptimo (abajo)."
                />
                <div className="col-span-2 space-y-3 rounded-md border border-border/70 p-3">
                  <p className="text-xs font-medium">Rendimiento óptimo de la bomba</p>
                  <div className="grid grid-cols-3 gap-3">
                    <CampoNumerico id="qOptimo" etiqueta="Caudal" sufijo="L/s" valor={qOptTexto} onChange={setQOpt} />
                    <CampoNumerico id="hOptimo" etiqueta="Altura" sufijo="m" valor={hOptTexto} onChange={setHOpt} />
                    <CampoNumerico id="etaOptimo" etiqueta="Rendimiento" sufijo="%" valor={etaOptTexto} onChange={setEtaOpt} />
                  </div>
                  <p className="font-mono text-sm tabular-nums">
                    I = {Number.isFinite(inerciaThor) ? fmt(inerciaThor, 3) : "—"} kg·m² · P = {Number.isFinite(potenciaKw) ? fmt(potenciaKw, 3) : "—"} kW
                    {inerciaCargada !== null && <span className="font-sans text-xs text-muted-foreground"> (no se usa: hay inercia cargada)</span>}
                  </p>
                  {curvaSola && curva && (
                    <p className="font-mono text-sm tabular-nums">
                      η servicio = {fmt(curva.rendimientoServicio * 100, 1)} % · H a válvula cerrada = {fmt(curva.alturaCierreM, 1)} m
                    </p>
                  )}
                  {curva?.aviso && <p className="text-xs text-muted-foreground">{curva.aviso}</p>}
                  <p className="text-xs text-muted-foreground">
                    Como la curva universal de Allievi: la curva H–Q pasa por el punto óptimo y por el de servicio (caudal y Hm de arriba), el
                    par se escala desde el óptimo y de ahí salen el rendimiento en servicio y la inercia (Thorley, P = ρ·g·Q·H/η). Si el
                    catálogo da la inercia, cargala arriba.
                  </p>
                </div>
                {!curvaSola && (
                  <>
                    {!conOptimo && <CampoNumerico id="rendimiento" etiqueta="Rendimiento en servicio" sufijo="%" valor={rendTexto} onChange={setRend} />}
                    <CampoNumerico id="hCierre" etiqueta="H a válvula cerrada / Hm" valor={hCierreTexto} onChange={setHCierre} advertencia="Forma de la curva; típico 1,2 a 1,4." />
                  </>
                )}
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">
                El caudal en la bomba baja linealmente a cero en T = {fmt(p.tiempoParadaS, 2)} s (el T de arriba) y la retención cierra.
              </p>
            )}
          </div>

          <div className="space-y-3">
            <p className="spec-label">Válvulas en la tubería</p>
            {valvFilas.length === 0 && <p className="text-xs text-muted-foreground">Sin válvulas. La bomba ya tiene su retención.</p>}
            {valvFilas.map((f, i) => {
              const tipo = (f[0] in TIPOS ? f[0] : "ventosa") as Tipo;
              return (
                <div key={i} className="grid grid-cols-[7.5rem_1fr_1fr_1fr_auto] items-end gap-2 text-xs">
                  <label className="space-y-1">
                    <span className="text-muted-foreground">Tipo</span>
                    <select className={seleccion} value={tipo} onChange={(e) => cambiarTipo(i, e.target.value as Tipo)} aria-label={`Tipo de la válvula ${i + 1}`}>
                      {Object.entries(TIPOS).map(([k, n]) => (
                        <option key={k} value={k}>
                          {n}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-muted-foreground">Progresiva (m)</span>
                    <input className={entrada} inputMode="decimal" value={f[1] ?? ""} onChange={(e) => cambiarValvula(i, 1, e.target.value)} />
                  </label>
                  {tipo === "retencion" ? (
                    <span className="col-span-2 pb-2 text-muted-foreground">cierra cuando el agua se da vuelta</span>
                  ) : tipo === "ventosa" && f[4] === CURVAS ? (
                    <span className="col-span-2 pb-2 text-muted-foreground">según las curvas (abajo)</span>
                  ) : (
                    <>
                      <label className="space-y-1">
                        <span className="text-muted-foreground">{tipo === "ventosa" ? "Ø admisión (mm)" : "Tarado (m.c.a.)"}</span>
                        <input className={entrada} inputMode="decimal" value={f[2] ?? ""} onChange={(e) => cambiarValvula(i, 2, e.target.value)} />
                      </label>
                      <label className="space-y-1">
                        <span className="text-muted-foreground">{tipo === "ventosa" ? "Ø expulsión (mm)" : "Ø (mm)"}</span>
                        <input className={entrada} inputMode="decimal" value={f[3] ?? ""} onChange={(e) => cambiarValvula(i, 3, e.target.value)} />
                      </label>
                    </>
                  )}
                  <button type="button" className="h-9 px-2 text-muted-foreground hover:text-foreground" onClick={() => setValv(valvFilas.filter((_, k) => k !== i))} aria-label={`Quitar la válvula ${i + 1}`}>
                    ✕
                  </button>
                  {tipo === "ventosa" && (
                    <div className="col-span-5 -mt-1 flex flex-wrap items-center gap-2 pb-1">
                      <span className="text-muted-foreground">Definida por</span>
                      <select
                        className={seleccion.replace("h-9 w-full", "h-8 w-auto")}
                        value={f[4] === CURVAS ? CURVAS : "diametros"}
                        onChange={(e) => cambiarFila(i, { 4: e.target.value === CURVAS ? CURVAS : "" })}
                        aria-label={`Cómo se define la ventosa ${i + 1}`}
                      >
                        <option value="diametros">Diámetros de los orificios</option>
                        <option value={CURVAS}>Curvas de admisión y expulsión (como Allievi)</option>
                      </select>
                    </div>
                  )}
                  {tipo === "ventosa" && f[4] === CURVAS && (
                    <div className="col-span-5 space-y-3 rounded-md border border-border/70 p-3">
                      <div className="grid gap-3 sm:grid-cols-2">
                        {(
                          [
                            [5, "Curva de admisión", CURVA_ADM_EJEMPLO],
                            [6, "Curva de expulsión", CURVA_EXP_EJEMPLO],
                          ] as const
                        ).map(([col, titulo, ejemplo]) => (
                          <div key={col} className="min-w-0 space-y-1.5">
                            <p className="font-medium">{titulo}</p>
                            <TablaEditable
                              id={`curva-${i}-${col}`}
                              columnas={[
                                { titulo: "Dif. P", sufijo: "bar", ejemplo: "0,07" },
                                { titulo: "Q aire", sufijo: "m³/s", ejemplo: "0,35" },
                              ]}
                              filas={filasDeJson(f[col], ejemplo)}
                              onChange={(filas) => cambiarFila(i, { [col]: JSON.stringify(filas) })}
                              porPagina={12}
                              filaNueva={() => ["", ""]}
                            />
                          </div>
                        ))}
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-muted-foreground">Multiplicar el caudal de expulsión por</span>
                        <input className={entrada.replace("h-9 w-full", "h-8 w-20")} inputMode="decimal" value={factorTexto} onChange={(e) => setFactor(e.target.value)} aria-label="Factor para la curva de expulsión" />
                        <button type="button" className={botonArchivo} onClick={() => escalarExpulsion(i)}>
                          Aplicar
                        </button>
                        {valvFilas.filter((g) => g[0] === "ventosa").length > 1 && (
                          <button type="button" className={botonArchivo} onClick={() => copiarCurvas(i)}>
                            Copiar estas curvas a las otras ventosas
                          </button>
                        )}
                      </div>
                      <p className="text-muted-foreground">
                        Caudal de aire libre según la diferencia de presión con la atmósfera. Se pegan tal cual los valores de las curvas de
                        Allievi. Fuera del rango de la tabla sigue como un orificio (Q ∝ √Δp). Achicar la expulsión (×0,1 ≈ orificio de 4–5 mm
                        en una DN 15) simula una ventosa antiariete (non-slam).
                      </p>
                    </div>
                  )}
                </div>
              );
            })}
            <button type="button" className={botonArchivo} onClick={agregarValvula}>
              + Agregar válvula
            </button>
            <p className="text-xs text-muted-foreground">
              Ventosa: deja entrar aire por la admisión cuando la presión baja de la atmosférica y lo saca por la expulsión (un
              orificio chico la amortigua). Alivio: descarga cuando la presión pasa el tarado.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <CampoSeleccion id="cavitacion" etiqueta="Cavitación (separación de columna)" valor={cavTexto === "Sí" ? "Sí" : "No"} opciones={["Sí", "No"]} onChange={setCav} />
            <CampoNumerico id="duracion" etiqueta="Duración simulada" sufijo="s" valor={duracionTexto} onChange={setDuracion} />
          </div>
          <p className="-mt-4 text-xs text-muted-foreground">
            Con «Sí», la línea gris clarita de los gráficos muestra hasta dónde bajaría la presión si no cavitara (−14, −20 m…):
            cuanto más abajo de −10 m, más fuerte la separación de columna. Con «No» la presión puede bajar de −10 m, que
            físicamente no pasa: sirve para comparar con programas que no la modelan.
          </p>
        </div>

        <div className="min-w-0 space-y-6">
          <ListaErrores titulo="Revisá el perfil y las válvulas" errores={errores} />
          {r && res && (
            <>
              <PanelMetricas
                horizontal
                metricas={[
                  {
                    etiqueta: "Presión máxima",
                    valor: `${fmt(res.pMax[res.iMax], 1)} m.c.a.`,
                    nota: `a ${fmt(r.x[res.iMax], 0)} m${p.presionNominalM ? ` · PN = ${fmt(p.presionNominalM, 0)} m${res.pMax[res.iMax] > p.presionNominalM ? " · la supera" : ""}` : ""}`,
                    destacada: true,
                  },
                  {
                    etiqueta: "Presión mínima",
                    valor: `${fmt(res.pMin[res.iMin], 1)} m.c.a.`,
                    nota: `a ${fmt(r.x[res.iMin], 0)} m${res.cavita ? " · cavita" : ""}${res.verSin && res.pMinSin ? ` · sin cavitación: ${fmt(res.pMinSin[res.iMinSin], 1)} m a ${fmt(r.x[res.iMinSin], 0)} m` : ""}`,
                    destacada: true,
                  },
                  {
                    etiqueta: "En la bomba",
                    valor: `+${fmt(res.subida, 1)} / −${fmt(res.bajada, 1)} m`,
                    nota: `fórmulas: ±${fmt(p.sobrepresionFormulaM, 1)} m`,
                  },
                  {
                    etiqueta: "Retención de la bomba",
                    valor: r.cierreBombaS === null ? "no cierra" : `cierra a ${fmt(r.cierreBombaS, 2)} s`,
                    nota: `${r.tramos} tramos · Δt = ${fmt(r.dtS * 1000, 1)} ms · f = ${fmt(r.factorFriccion, 4)}`,
                  },
                ]}
              />
              <ListaAvisos avisos={avisos} />

              <GraficoLineas
                titulo="Envolventes de altura piezométrica sobre el perfil"
                series={[
                  serie("max", "Máxima", "var(--serie-2)", r.hMax),
                  serie("reg", "Régimen permanente", "var(--serie-1)", r.hRegimen),
                  serie("min", "Mínima", "var(--serie-3)", r.hMin),
                  ...(res.verSin && res.hMinSin ? [serie("minsin", "Mínima sin cavitación (teórica)", GRIS_CLARO, res.hMinSin)] : []),
                  serie("z", "Eje de la tubería", "var(--mat-canal-borde)", r.z),
                  serie("vap", "Presión de vapor (eje − 10 m)", "var(--mat-critico)", r.z.map((z) => z + HV), true),
                ]}
                formatoX={(x) => fmt(x, 0)}
                formatoY={(y) => fmt(y, 0)}
                formatoXTooltip={(x) => `progresiva ${fmt(x, 0)} m`}
                formatoValor={(y) => `${fmt(y, 2)} m`}
                ejeX="Progresiva (m)"
                ejeY="Cota / altura piezométrica (m)"
              />

              <GraficoLineas
                titulo="Presiones sobre la tubería (altura piezométrica − cota del eje)"
                series={[serie("pmax", "Máxima", "var(--serie-2)", res.pMax), serie("preg", "Régimen", "var(--serie-1)", r.hRegimen.map((h, i) => h - r.z[i])), serie("pmin", "Mínima", "var(--serie-3)", res.pMin), ...(res.verSin && res.pMinSin ? [serie("pminsin", "Mínima sin cavitación (teórica)", GRIS_CLARO, res.pMinSin)] : [])]}
                referenciasY={[...(p.presionNominalM ? [{ y: p.presionNominalM, etiqueta: `PN ${fmt(p.presionNominalM / 10.197, 0)} bar` }] : []), { y: 0, etiqueta: "atmosférica" }, { y: HV, etiqueta: "vapor" }]}
                formatoX={(x) => fmt(x, 0)}
                formatoY={(y) => fmt(y, 0)}
                formatoXTooltip={(x) => `progresiva ${fmt(x, 0)} m`}
                formatoValor={(y) => `${fmt(y, 2)} m.c.a.`}
                ejeX="Progresiva (m)"
                ejeY="Presión (m.c.a.)"
                alto={220}
              />

              <div className="space-y-2">
                <GraficoLineas
                  titulo={`Línea piezométrica en t = ${fmt(r.cuadros[cuadroVer].t, 2)} s`}
                  series={[
                    serie("hmaxa", "Máxima", "var(--serie-2)", r.hMax, true),
                    serie("hmina", "Mínima", "var(--serie-3)", r.hMin, true),
                    serie("hnow", "Ahora", "var(--serie-1)", r.cuadros[cuadroVer].h),
                    serie("za", "Eje de la tubería", "var(--mat-canal-borde)", r.z),
                  ]}
                  formatoX={(x) => fmt(x, 0)}
                  formatoY={(y) => fmt(y, 0)}
                  formatoXTooltip={(x) => `progresiva ${fmt(x, 0)} m`}
                  formatoValor={(y) => `${fmt(y, 2)} m`}
                  ejeX="Progresiva (m)"
                  ejeY="Altura piezométrica (m)"
                  alto={220}
                />
                <div className="flex items-center gap-3 text-xs text-muted-foreground print:hidden">
                  <button type="button" className={botonArchivo} onClick={() => setAnimando(!animando)}>
                    {animando ? "Pausa" : "Animar"}
                  </button>
                  <input
                    type="range"
                    min={0}
                    max={nCuadros - 1}
                    value={cuadroVer}
                    onChange={(e) => {
                      setAnimando(false);
                      setCuadro(Number(e.target.value));
                    }}
                    className="flex-1 accent-[var(--primary)]"
                    aria-label="Instante que se dibuja"
                  />
                  <span className="w-14 text-right font-mono tabular-nums">{fmt(r.cuadros[cuadroVer].t, 2)} s</span>
                </div>
              </div>

              <GraficoLineas
                titulo="En la bomba"
                series={[
                  { id: "hb", nombre: "Altura piezométrica (m)", color: "var(--serie-1)", puntos: r.bomba.map((b) => ({ x: b.t, y: b.h })) },
                  { id: "qb", nombre: "Caudal (L/s)", color: "var(--serie-2)", puntos: r.bomba.map((b) => ({ x: b.t, y: b.q * 1000 })) },
                ]}
                formatoX={(t) => fmt(t, 0)}
                formatoY={(y) => fmt(y, 0)}
                formatoXTooltip={(t) => `t = ${fmt(t, 2)} s`}
                formatoValor={(y) => fmt(y, 2)}
                ejeX="Tiempo (s)"
                ejeY="m · L/s"
                alto={200}
              />

              {r.valvulas.length > 0 && (
                <div className="overflow-x-auto rounded-lg border border-border/70">
                  <table className="w-full border-collapse text-right font-mono text-xs tabular-nums">
                    <thead className="bg-muted font-sans text-[11px] text-muted-foreground">
                      <tr>
                        {["Válvula", "Progresiva", "p mín", "p máx", "Resultado"].map((h) => (
                          <th key={h} className="px-2 py-1.5 font-medium first:text-left">
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {r.valvulas.map((e, k) => (
                        <tr key={k} className="border-t border-border/60">
                          <td className="px-2 py-1.5 text-left font-sans">{TIPOS[e.valvula.tipo]}</td>
                          <td className="px-2 py-1.5">{fmt(e.xReal, 0)} m</td>
                          <td className="px-2 py-1.5">{fmt(Math.abs(res.pMin[e.nudo]) < 0.05 ? 0 : res.pMin[e.nudo], 1)}</td>
                          <td className="px-2 py-1.5">{fmt(res.pMax[e.nudo], 1)}</td>
                          <td className="px-2 py-1.5 font-sans">
                            {e.valvula.tipo === "ventosa"
                              ? e.abrio
                                ? `entró aire, máx. ${fmt(e.aireMaxM3 * 1000, 1)} L`
                                : "no abrió"
                              : e.valvula.tipo === "retencion"
                                ? e.cierreS === null
                                  ? "no cerró"
                                  : `cerró a ${fmt(e.cierreS, 2)} s`
                                : e.descargaMaxM3s > 0
                                  ? `descargó hasta ${fmt(e.descargaMaxM3s * 1000, 1)} L/s`
                                  : "no abrió"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              <button type="button" className={botonArchivo} onClick={descargar}>
                Descargar resultados (.xlsx)
              </button>
              <p className="text-[11px] text-muted-foreground">
                Las fórmulas de arriba (Joukowsky, Michaud con el T de Mendiluce) suponen la impulsión recta y horizontal y el
                caudal bajando en línea recta; la simulación tiene en cuenta el perfil, la inercia real de la bomba, la cavitación en
                los puntos altos y las válvulas, por eso los números pueden diferir. Presiones en m.c.a. relativas a la atmosférica.
              </p>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
