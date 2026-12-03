"use client";

import { FileSpreadsheet } from "lucide-react";
import { useCampo } from "@/lib/hooks/useCampo";
import { BarraAcciones } from "@/components/calculadoras/comun/BarraAcciones";
import { botonArchivo, ListaAvisos, ListaErrores } from "@/components/calculadoras/comun/BarraArchivos";
import { CampoNumerico } from "@/components/calculadoras/comun/CampoNumerico";
import { CampoSeleccion } from "@/components/calculadoras/comun/CampoSeleccion";
import { PanelFormulas } from "@/components/calculadoras/comun/PanelFormulas";
import { PanelMetricas } from "@/components/calculadoras/comun/PanelMetricas";
import { GraficoLineas, type SerieGrafico } from "@/components/calculadoras/graficos/GraficoLineas";
import { DiagramaCeldas1D } from "@/components/calculadoras/subterranea/DiagramaCeldas1D";
import { simularTransitorio1D, validarTransitorio, type Borde, type DatosTransitorio1D } from "@/lib/calc/subterranea/transitorio";
import { aNumero, fmt } from "@/lib/calculadoras/formato";
import { buscarCalculadora } from "@/lib/calculadoras/registry";
import { descargarXlsx } from "@/lib/calculadoras/tablas";

const meta = buscarCalculadora("celdas-transitorio");
const TIPOS_BORDE = ["Nivel fijo", "Impermeable", "Río con lecho colmatado"] as const;
type TipoBorde = (typeof TIPOS_BORDE)[number];
const ESQUEMAS = ["Explícito (como la hoja de trabajo)", "Implícito (siempre estable)"] as const;
const COLORES = ["var(--serie-1)", "var(--serie-2)", "var(--serie-3)", "#5f9e6e", "#b08d3c", "#7a7a7a"];

/** Tiempo en la unidad que mejor se lee. */
function fmtTiempo(dias: number): string {
  if (dias < 1 / 24) return `${fmt(dias * 1440, 1)} min`;
  if (dias < 2) return `${fmt(dias * 24, dias * 24 < 10 ? 2 : 1)} h`;
  if (dias < 730) return `${fmt(dias, dias < 10 ? 2 : 1)} d`;
  return `${fmt(dias / 365, 1)} años`;
}

function useBorde(lado: string, tipoInicial: TipoBorde, hInicial: string) {
  const [tipo, setTipo] = useCampo<TipoBorde>(`${lado}-tipo`, tipoInicial);
  const [h, setH] = useCampo(`${lado}-h`, hInicial);
  const [k, setK] = useCampo(`${lado}-k`, "0,01");
  const [b, setB] = useCampo(`${lado}-b`, "1");
  const borde: Borde =
    tipo === "Impermeable" ? { tipo: "impermeable" } : tipo === "Nivel fijo" ? { tipo: "fijo", h: aNumero(h) } : { tipo: "colmatado", h: aNumero(h), kLecho: aNumero(k), espesorLecho: aNumero(b) };
  return { tipo, setTipo, h, setH, k, setK, b, setB, borde };
}

function CamposBorde({ titulo, id, s }: { titulo: string; id: string; s: ReturnType<typeof useBorde> }) {
  return (
    <div className="space-y-3">
      <CampoSeleccion id={`${id}-tipo`} etiqueta={titulo} valor={s.tipo} opciones={TIPOS_BORDE} onChange={(v) => s.setTipo(v as TipoBorde)} />
      {s.tipo !== "Impermeable" && (
        <div className="grid grid-cols-3 gap-2">
          <CampoNumerico id={`${id}-h`} etiqueta="Nivel" sufijo="m" valor={s.h} onChange={s.setH} />
          {s.tipo === "Río con lecho colmatado" && (
            <>
              <CampoNumerico id={`${id}-k`} etiqueta="K' lecho" sufijo="m/d" valor={s.k} onChange={s.setK} />
              <CampoNumerico id={`${id}-b`} etiqueta="b' lecho" sufijo="m" valor={s.b} onChange={s.setB} />
            </>
          )}
        </div>
      )}
    </div>
  );
}

export default function CeldasTransitorioPage() {
  const [kTexto, setK] = useCampo("k", "10");
  const [ssTexto, setSs] = useCampo("ss", "0,0001");
  const [dxTexto, setDx] = useCampo("dx", "100");
  const [dtTexto, setDt] = useCampo("dt", "0,025");
  const [nTexto, setN] = useCampo("celdas", "4");
  const [pasosTexto, setPasos] = useCampo("pasos", "40");
  const [h0Texto, setH0] = useCampo("h0", "10");
  const [esquema, setEsquema] = useCampo<(typeof ESQUEMAS)[number]>("esquema", ESQUEMAS[0]);
  const izq = useBorde("izq", "Nivel fijo", "6");
  const der = useBorde("der", "Impermeable", "10");
  const [conPozo, setConPozo] = useCampo<"No" | "Sí">("pozo", "No");
  const [pozoCelda, setPozoCelda] = useCampo("pozo-celda", "2");
  const [pozoQ, setPozoQ] = useCampo("pozo-q", "100");
  const [pozoB, setPozoB] = useCampo("pozo-b", "20");
  const [pozoW, setPozoW] = useCampo("pozo-w", "500");
  const [pasoVerTexto, setPasoVer] = useCampo("paso-ver", "4");

  const d: DatosTransitorio1D = {
    celdas: Math.round(aNumero(nTexto)),
    dxM: aNumero(dxTexto),
    dtD: aNumero(dtTexto),
    pasos: Math.round(aNumero(pasosTexto)),
    kMd: aNumero(kTexto),
    ssM: aNumero(ssTexto),
    hInicial: aNumero(h0Texto),
    izquierdo: izq.borde,
    derecho: der.borde,
    pozo: conPozo === "Sí" ? { celda: Math.round(aNumero(pozoCelda)) - 1, caudalM3d: aNumero(pozoQ), espesorM: aNumero(pozoB), anchoM: aNumero(pozoW) } : null,
    esquema: esquema === ESQUEMAS[0] ? "explicito" : "implicito",
  };
  const errores = validarTransitorio(d);
  const r = errores.length === 0 ? simularTransitorio1D(d) : null;
  const pasoVer = r ? Math.min(d.pasos, Math.max(0, Math.round(aNumero(pasoVerTexto)) || 0)) : 0;

  const avisos: string[] = [];
  if (r) {
    if (!r.estable)
      avisos.push(
        `λ = ${fmt(r.lambda, 3)} > 0,5: el esquema explícito es inestable y los niveles oscilan sin sentido. Bajá Δt a ${fmt(r.dtMaxD, 4)} d o menos, o usá el implícito.`
      );
    const tFinal = r.tiempos[r.tiempos.length - 1];
    if (r.permanente && tFinal < r.tiempoCaracteristicoD * 0.5)
      avisos.push(`Al final de la simulación (${fmtTiempo(tFinal)}) el acuífero sigue lejos del equilibrio: el tiempo característico L²·Ss/K es ${fmtTiempo(r.tiempoCaracteristicoD)}.`);
    if (!r.permanente) avisos.push("Con los dos bordes impermeables el nivel final depende solo del agua guardada: no hay régimen permanente que comparar.");
  }

  // Perfiles en algunos instantes
  const instantes = r ? [...new Set([0, 1, Math.round(d.pasos / 8), Math.round(d.pasos / 3), d.pasos].filter((p) => p >= 0 && p <= d.pasos))].sort((a, b) => a - b) : [];
  const xCelda = (i: number) => (i + 0.5) * d.dxM;
  const seriesPerfil: SerieGrafico[] = r
    ? [
        ...instantes.map((p, k) => ({
          id: `p${p}`,
          nombre: `t = ${fmtTiempo(r.tiempos[p])}`,
          color: COLORES[k % COLORES.length],
          puntos: r.niveles[p].map((y, i) => ({ x: xCelda(i), y })),
        })),
        ...(r.permanente ? [{ id: "perm", nombre: "permanente", color: "var(--muted-foreground)", discontinua: true, puntos: r.permanente.map((y, i) => ({ x: xCelda(i), y })) }] : []),
      ]
    : [];
  const celdasGrafico = r ? (d.celdas <= 6 ? Array.from({ length: d.celdas }, (_, i) => i) : [0, 1, Math.floor(d.celdas / 3), Math.floor((2 * d.celdas) / 3), d.celdas - 1]) : [];
  const seriesTiempo: SerieGrafico[] = r
    ? celdasGrafico.map((i, k) => ({
        id: `c${i}`,
        nombre: `celda ${i + 1}`,
        color: COLORES[k % COLORES.length],
        puntos: r.niveles.map((f, p) => ({ x: r.tiempos[p], y: f[i] })),
      }))
    : [];
  const enHoras = d.dtD * d.pasos < 3;

  const columnasTabla = r ? (d.celdas <= 12 ? Array.from({ length: d.celdas }, (_, i) => i) : celdasGrafico) : [];
  const filasTabla = r ? r.niveles.slice(0, Math.min(r.niveles.length, 61)) : [];
  const valorBorde = (b: Borde) => (b.tipo === "impermeable" ? "—" : fmt(b.h, 2));

  const descargar = () => {
    if (!r) return;
    descargarXlsx(
      [
        {
          hoja: "Niveles",
          encabezados: ["Paso", "Tiempo (d)", "Borde izq.", ...Array.from({ length: d.celdas }, (_, i) => `Celda ${i + 1}`), "Borde der."],
          filas: r.niveles.map((f, p) => [p, r.tiempos[p], d.izquierdo.tipo === "impermeable" ? null : d.izquierdo.h, ...f, d.derecho.tipo === "impermeable" ? null : d.derecho.h]),
        },
        {
          hoja: "Datos",
          encabezados: ["Dato", "Valor"],
          filas: [
            ["K (m/d)", d.kMd],
            ["Ss (1/m)", d.ssM],
            ["Δx (m)", d.dxM],
            ["Δt (d)", d.dtD],
            ["λ", r.lambda],
            ["Esquema", esquema],
          ],
        },
      ],
      "celdas-transitorio.xlsx"
    );
  };

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-8 px-6 py-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="spec-label">{meta.categoria} · Calculadoras</p>
          <h1 className="text-4xl font-medium">{meta.nombre}</h1>
          <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
            El ejercicio de las celdas: un acuífero confinado en una fila de depósitos que se pasan agua por Darcy. Por defecto, el
            embalse que baja de 10 a 6 m con la ladera impermeable al otro lado.
          </p>
        </div>
        <BarraAcciones metodos={[]} metodo="" onMetodoChange={() => {}} />
      </div>

      <div className="grid gap-x-8 gap-y-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <section className="min-w-0 space-y-6">
          <div className="space-y-4">
            <p className="spec-label">Acuífero</p>
            <div className="grid grid-cols-2 gap-3">
              <CampoNumerico id="k" etiqueta="Conductividad K" sufijo="m/d" valor={kTexto} onChange={setK} />
              <CampoNumerico id="ss" etiqueta="Almacenamiento específico Ss" sufijo="1/m" valor={ssTexto} onChange={setSs} advertencia="Confinados: S = Ss·b entre 1e-5 y 1e-3." />
              <CampoNumerico id="h0" etiqueta="Nivel inicial de las celdas" sufijo="m" valor={h0Texto} onChange={setH0} />
            </div>
          </div>
          <div className="space-y-4">
            <p className="spec-label">Discretización</p>
            <div className="grid grid-cols-2 gap-3">
              <CampoNumerico id="celdas" etiqueta="Cantidad de celdas" valor={nTexto} onChange={setN} />
              <CampoNumerico id="dx" etiqueta="Largo de celda Δx" sufijo="m" valor={dxTexto} onChange={setDx} />
              <CampoNumerico id="dt" etiqueta="Paso de tiempo Δt" sufijo="d" valor={dtTexto} onChange={setDt} advertencia={`${fmt(aNumero(dtTexto) * 1440, 1)} min`} />
              <CampoNumerico id="pasos" etiqueta="Cantidad de pasos" valor={pasosTexto} onChange={setPasos} />
            </div>
            <CampoSeleccion id="esquema" etiqueta="Esquema" valor={esquema} opciones={ESQUEMAS} onChange={(v) => setEsquema(v as (typeof ESQUEMAS)[number])} />
          </div>
          <div className="space-y-4">
            <p className="spec-label">Bordes</p>
            <CamposBorde titulo="Izquierdo (celda 1)" id="izq" s={izq} />
            <CamposBorde titulo="Derecho (última celda)" id="der" s={der} />
          </div>
          <div className="space-y-4">
            <p className="spec-label">Pozo</p>
            <CampoSeleccion id="con-pozo" etiqueta="¿Un regante enciende un pozo?" valor={conPozo} opciones={["No", "Sí"]} onChange={(v) => setConPozo(v as "No" | "Sí")} />
            {conPozo === "Sí" && (
              <div className="grid grid-cols-2 gap-3">
                <CampoNumerico id="pozo-celda" etiqueta="Celda" valor={pozoCelda} onChange={setPozoCelda} />
                <CampoNumerico id="pozo-q" etiqueta="Caudal" sufijo="m³/d" valor={pozoQ} onChange={setPozoQ} />
                <CampoNumerico id="pozo-b" etiqueta="Espesor b" sufijo="m" valor={pozoB} onChange={setPozoB} />
                <CampoNumerico id="pozo-w" etiqueta="Ancho W de la franja" sufijo="m" valor={pozoW} onChange={setPozoW} advertencia="El caudal se reparte en la sección b·W." />
              </div>
            )}
          </div>
        </section>

        <section className="min-w-0 space-y-6">
          <ListaErrores titulo="Revisá los datos" errores={errores} />
          {r && (
            <>
              <PanelMetricas
                horizontal
                metricas={[
                  { etiqueta: "λ = K·Δt/(Ss·Δx²)", valor: fmt(r.lambda, 4), nota: r.estable ? (d.esquema === "explicito" ? "≤ 0,5: estable" : "implícito: siempre estable") : "> 0,5: inestable", destacada: true },
                  { etiqueta: "Δt máximo explícito", valor: fmtTiempo(r.dtMaxD) },
                  { etiqueta: "Tiempo característico", valor: fmtTiempo(r.tiempoCaracteristicoD), nota: "L²·Ss/K" },
                  { etiqueta: "Tiempo simulado", valor: fmtTiempo(r.tiempos[r.tiempos.length - 1]) },
                ]}
              />
              <div className="space-y-2">
                <DiagramaCeldas1D
                  niveles={r.niveles[pasoVer]}
                  inicial={r.niveles[0]}
                  izquierdo={d.izquierdo}
                  derecho={d.derecho}
                  pozo={d.pozo ? d.pozo.celda : null}
                  dxM={d.dxM}
                  tiempo={`paso ${pasoVer} · t = ${fmtTiempo(r.tiempos[pasoVer])}`}
                />
                <label className="flex items-center gap-3 text-xs text-muted-foreground print:hidden">
                  Paso
                  <input type="range" min={0} max={d.pasos} value={pasoVer} onChange={(e) => setPasoVer(e.target.value)} className="flex-1 accent-[var(--primary)]" aria-label="Paso de tiempo que se dibuja" />
                  <span className="w-10 text-right font-mono tabular-nums">{pasoVer}</span>
                </label>
              </div>
              <ListaAvisos avisos={avisos} />
              <GraficoLineas
                titulo="Perfil de niveles en distintos instantes"
                series={seriesPerfil}
                formatoX={(x) => fmt(x, 0)}
                formatoY={(y) => fmt(y, 2)}
                formatoValor={(y) => `${fmt(y, 3)} m`}
                ejeX="distancia desde el borde izquierdo (m)"
                ejeY="h (m)"
                alto={240}
              />
              <GraficoLineas
                titulo="Nivel de cada celda en el tiempo"
                series={seriesTiempo.map((s) => ({ ...s, puntos: s.puntos.map((q) => ({ x: enHoras ? q.x * 24 : q.x, y: q.y })) }))}
                formatoX={(x) => fmt(x, enHoras ? 1 : 0)}
                formatoY={(y) => fmt(y, 2)}
                formatoValor={(y) => `${fmt(y, 3)} m`}
                ejeX={enHoras ? "tiempo (h)" : "tiempo (d)"}
                ejeY="h (m)"
                alto={240}
              />

              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="spec-label">Tabla de resultados</p>
                  <button type="button" onClick={descargar} className={botonArchivo}>
                    <FileSpreadsheet className="h-3.5 w-3.5" />
                    Descargar Excel con todos los pasos
                  </button>
                </div>
                <div className="max-h-96 overflow-auto rounded-lg border border-border">
                  <table className="w-full text-xs">
                    <thead className="sticky top-0 bg-card">
                      <tr className="border-b border-border text-left text-muted-foreground">
                        <th className="px-2 py-1.5 font-medium">Paso</th>
                        <th className="px-2 py-1.5 font-medium">Tiempo</th>
                        <th className="px-2 py-1.5 text-right font-medium">Izq.</th>
                        {columnasTabla.map((i) => (
                          <th key={i} className="px-2 py-1.5 text-right font-medium">
                            Celda {i + 1}
                          </th>
                        ))}
                        <th className="px-2 py-1.5 text-right font-medium">Der.</th>
                      </tr>
                    </thead>
                    <tbody className="font-mono tabular-nums">
                      {filasTabla.map((f, p) => (
                        <tr key={p} className={`border-b border-border/40 ${p === pasoVer ? "bg-accent/60" : ""}`}>
                          <td className="px-2 py-1">{p}</td>
                          <td className="px-2 py-1">{fmtTiempo(r.tiempos[p])}</td>
                          <td className="px-2 py-1 text-right">{valorBorde(d.izquierdo)}</td>
                          {columnasTabla.map((i) => (
                            <td key={i} className="px-2 py-1 text-right">
                              {fmt(f[i], 4)}
                            </td>
                          ))}
                          <td className="px-2 py-1 text-right">{d.derecho.tipo === "impermeable" ? fmt(f[d.celdas - 1], 4) : valorBorde(d.derecho)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="text-xs text-muted-foreground">
                  {r.niveles.length > 61 ? `Se muestran los primeros 60 pasos; el Excel trae los ${d.pasos}. ` : ""}
                  Con borde impermeable, la columna «Der.» repite la última celda: es el valor que usa como vecina.
                </p>
              </div>

              <PanelFormulas
                titulo="Ver cálculo"
                filas={[
                  { etiqueta: "λ", formula: "K·Δt / (Ss·Δx²)", sustitucion: `${fmt(d.kMd, 3)}·${fmt(d.dtD, 4)} / (${fmt(d.ssM, 6)}·${fmt(d.dxM, 1)}²)`, valor: fmt(r.lambda, 4) },
                  d.esquema === "explicito"
                    ? { etiqueta: "Regla", formula: "hᵢ ← hᵢ + λ·(hᵢ₋₁ − 2hᵢ + hᵢ₊₁)", valor: "todas las celdas a la vez, con los niveles del paso anterior" }
                    : { etiqueta: "Regla", formula: "(1 + 2λ)·hᵢⁿ⁺¹ − λ·(hᵢ₋₁ⁿ⁺¹ + hᵢ₊₁ⁿ⁺¹) = hᵢⁿ", valor: "sistema tridiagonal (Thomas) en cada paso" },
                  { etiqueta: "Borde impermeable", formula: "la celda usa su propio nivel como vecina", valor: "q = 0" },
                  { etiqueta: "Lecho colmatado", formula: "+ Δt·K'·(hR − h) / (b'·Ss·Δx)", valor: "en la celda del borde" },
                  ...(d.pozo ? [{ etiqueta: "Pozo", formula: "− Q·Δt / (Ss·Δx·b·W)", sustitucion: `${fmt(d.pozo.caudalM3d, 1)}·${fmt(d.dtD, 4)} / (${fmt(d.ssM, 6)}·${fmt(d.dxM, 1)}·${fmt(d.pozo.espesorM, 1)}·${fmt(d.pozo.anchoM, 1)})`, valor: `${fmt((d.pozo.caudalM3d * d.dtD) / (d.ssM * d.dxM * d.pozo.espesorM * d.pozo.anchoM), 4)} m por paso` }] : []),
                  { etiqueta: "Estabilidad", formula: "λ ≤ 1/2  ⇒  Δt ≤ Ss·Δx² / (2K)", sustitucion: `${fmt(d.ssM, 6)}·${fmt(d.dxM, 1)}² / (2·${fmt(d.kMd, 3)})`, valor: fmtTiempo(r.dtMaxD) },
                ]}
              />
            </>
          )}
        </section>
      </div>
    </main>
  );
}
