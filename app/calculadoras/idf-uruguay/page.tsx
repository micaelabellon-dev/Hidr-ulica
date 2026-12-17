"use client";

import { useCampo } from "@/lib/hooks/useCampo";
import { BarraAcciones } from "@/components/calculadoras/comun/BarraAcciones";
import { ListaAvisos, ListaErrores, botonArchivo } from "@/components/calculadoras/comun/BarraArchivos";
import { CampoNumerico } from "@/components/calculadoras/comun/CampoNumerico";
import { PanelFormulas } from "@/components/calculadoras/comun/PanelFormulas";
import { PanelMetricas } from "@/components/calculadoras/comun/PanelMetricas";
import { GraficoLineas } from "@/components/calculadoras/graficos/GraficoLineas";
import {
  calcularIdf2026,
  coefDuracion2026,
  coefTr2026,
  DURACIONES_REF,
  lamina2026,
  P1D10_ORIENTATIVO,
  validarIdf2026,
} from "@/lib/calc/hidraulica/idf-uruguay-2026";
import { laminaUruguay } from "@/lib/calc/hidraulica/tormenta";
import { aNumero, fmt } from "@/lib/calculadoras/formato";
import { buscarCalculadora } from "@/lib/calculadoras/registry";
import { descargarXlsx } from "@/lib/calculadoras/tablas";

const meta = buscarCalculadora("idf-uruguay");

/** Duraciones para el gráfico, equiespaciadas en logaritmo entre 0,25 y 24 h. */
const D_GRAFICO = Array.from({ length: 41 }, (_, k) => 0.25 * (24 / 0.25) ** (k / 40));

const signo = (v: number, dec: number) => `${v >= 0 ? "+" : "−"}${fmt(Math.abs(v), dec)}`;

export default function IdfUruguayPage() {
  const [p1d10Texto, setP1d10] = useCampo("p1d10", "127,4");
  const [p310Texto, setP310] = useCampo("p310", "79");
  const [dTexto, setD] = useCampo("duracion", "1");
  const [trTexto, setTr] = useCampo("tr", "10");

  const p310 = p310Texto.trim() === "" ? null : aNumero(p310Texto);
  const datos = { p1d10Mm: aNumero(p1d10Texto), p310Mm: p310, dHoras: aNumero(dTexto), tr: aNumero(trTexto) };
  const errores = validarIdf2026(datos);
  const r = errores.length === 0 ? calcularIdf2026(datos) : null;

  const descargar = () => {
    if (!r) return;
    descargarXlsx(
      [
        {
          hoja: "Por Tr",
          encabezados: ["Tr (años)", "P nueva (mm)", "i nueva (mm/h)", "P vigente (mm)", "i vigente (mm/h)", "Diferencia (mm)"],
          filas: r.porTr.map((f) => [f.tr, f.laminaMm, f.intensidadMmH, f.laminaVigenteMm, f.intensidadVigenteMmH, f.laminaVigenteMm === null ? null : f.laminaMm - f.laminaVigenteMm]),
          formatos: ["0", "0.0", "0.0", "0.0", "0.0", "0.0"],
        },
        {
          hoja: "Por duración",
          encabezados: ["d (h)", "CD 2026", `P nueva Tr ${datos.tr} (mm)`, `i nueva (mm/h)`, `P vigente (mm)`, `i vigente (mm/h)`],
          filas: DURACIONES_REF.map((d) => {
            const l = lamina2026(datos.p1d10Mm, d, datos.tr);
            const lv = p310 === null ? null : laminaUruguay(p310, d, datos.tr, 0);
            return [d, coefDuracion2026(d), l, l / d, lv, lv === null ? null : lv / d];
          }),
          formatos: ["0.00", "0.000", "0.0", "0.0", "0.0", "0.0"],
        },
      ],
      "idf-uruguay-2026.xlsx"
    );
  };

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-col gap-8 px-6 py-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="spec-label">{meta.categoria} · Calculadoras</p>
          <h1 className="text-4xl font-medium">{meta.nombre}</h1>
        </div>
        <BarraAcciones metodos={[]} metodo="" onMetodoChange={() => {}} />
      </div>

      <div className="grid gap-x-8 gap-y-10 lg:grid-cols-2">
        <div className="min-w-0 space-y-6">
          <div className="space-y-4">
            <p className="spec-label">Lluvia del punto</p>
            <div className="grid grid-cols-2 gap-4">
              <CampoNumerico
                id="p1d10"
                etiqueta="P(1 día, 10 años)"
                sufijo="mm"
                valor={p1d10Texto}
                onChange={setP1d10}
                advertencia="Del mapa nacional 2026 en el punto. Montevideo: 127,4."
              />
              <CampoNumerico
                id="p310"
                etiqueta="P(3 h, 10 años) vigente"
                sufijo="mm"
                valor={p310Texto}
                onChange={setP310}
                advertencia="Isohietas de Rodríguez Fontal, para comparar. Vacío: no compara."
              />
            </div>
            <div className="rounded-md bg-muted/50 p-3 text-xs text-muted-foreground">
              <p className="mb-1.5 font-medium text-foreground">Valores orientativos del mapa 2026</p>
              <ul className="grid grid-cols-2 gap-x-4 gap-y-0.5">
                {P1D10_ORIENTATIVO.map((z) => (
                  <li key={z.zona} className="flex justify-between gap-2">
                    <span>{z.zona}</span>
                    <span className="font-mono tabular-nums">{z.mm} mm</span>
                  </li>
                ))}
              </ul>
              <p className="mt-1.5">Para el proyecto, leé el mapa en el punto.</p>
            </div>
          </div>

          <div className="space-y-4">
            <p className="spec-label">Lluvia de diseño</p>
            <div className="grid grid-cols-2 gap-4">
              <CampoNumerico id="duracion" etiqueta="Duración d" sufijo="h" valor={dTexto} onChange={setD} advertencia="Mínimo 0,25 h (15 min). 30 min = 0,5." />
              <CampoNumerico id="tr" etiqueta="Período de retorno Tr" sufijo="años" valor={trTexto} onChange={setTr} />
            </div>
          </div>
        </div>

        <div className="min-w-0 space-y-6">
          <ListaErrores titulo="Revisá los datos" errores={errores} />
          {!r ? (
            <div className="rounded-md bg-muted/50 p-4 text-sm text-muted-foreground">Completá los datos de la lluvia.</div>
          ) : (
            <>
              <PanelMetricas
                horizontal
                metricas={[
                  { etiqueta: "Lámina P (2026)", valor: `${fmt(r.laminaMm, 1)} mm`, nota: `d = ${fmt(datos.dHoras, 2)} h · Tr = ${fmt(datos.tr, 0)} años`, destacada: true },
                  { etiqueta: "Intensidad i (2026)", valor: `${fmt(r.intensidadMmH, 1)} mm/h`, nota: `${fmt(r.intensidadMmH / 60, 3)} mm/min`, destacada: true },
                  ...(r.vigente
                    ? [
                        { etiqueta: "Vigente (Rodríguez Fontal)", valor: `${fmt(r.vigente.laminaMm, 1)} mm`, nota: `${fmt(r.vigente.intensidadMmH, 1)} mm/h` },
                        {
                          etiqueta: "Diferencia",
                          valor: `${signo(r.laminaMm - r.vigente.laminaMm, 1)} mm`,
                          nota: `${signo((100 * (r.laminaMm - r.vigente.laminaMm)) / r.vigente.laminaMm, 0)} % sobre la vigente`,
                        },
                      ]
                    : []),
                ]}
              />
              <ListaAvisos avisos={r.avisos} />

              <div className="overflow-x-auto rounded-lg border border-border/70">
                <table className="w-full border-collapse text-right font-mono text-xs tabular-nums">
                  <thead className="bg-muted font-sans text-[11px] text-muted-foreground">
                    <tr>
                      {["Tr (años)", "P 2026 (mm)", "i 2026 (mm/h)", ...(r.vigente ? ["P vigente (mm)", "Dif. (mm)"] : [])].map((h) => (
                        <th key={h} className="px-2 py-1.5 font-medium">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {r.porTr.map((f) => (
                      <tr key={f.tr} className={`border-t border-border/60 ${f.tr === datos.tr ? "bg-primary/5 font-semibold" : ""}`}>
                        <td className="px-2 py-1.5">{fmt(f.tr, 0)}</td>
                        <td className="px-2 py-1.5">{fmt(f.laminaMm, 1)}</td>
                        <td className="px-2 py-1.5">{fmt(f.intensidadMmH, 1)}</td>
                        {f.laminaVigenteMm !== null && (
                          <>
                            <td className="px-2 py-1.5">{fmt(f.laminaVigenteMm, 1)}</td>
                            <td className="px-2 py-1.5">{signo(f.laminaMm - f.laminaVigenteMm, 1)}</td>
                          </>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="-mt-4 text-[11px] text-muted-foreground">Para la duración d = {fmt(datos.dHoras, 2)} h. La vigente, sin reducción por área (CA = 1).</p>

              <GraficoLineas
                titulo={`Curva IDF para Tr = ${fmt(datos.tr, 0)} años`}
                series={[
                  {
                    id: "nueva",
                    nombre: "2026",
                    color: "var(--serie-1)",
                    puntos: D_GRAFICO.map((d) => ({ x: Math.log10(d), y: lamina2026(datos.p1d10Mm, d, datos.tr) / d })),
                  },
                  ...(p310 !== null
                    ? [
                        {
                          id: "vigente",
                          nombre: "Vigente (Rodríguez Fontal)",
                          color: "var(--serie-2)",
                          discontinua: true,
                          puntos: D_GRAFICO.map((d) => ({ x: Math.log10(d), y: laminaUruguay(p310, d, datos.tr, 0) / d })),
                        },
                      ]
                    : []),
                ]}
                ticksX={DURACIONES_REF.map((d) => Math.log10(d))}
                formatoX={(x) => fmt(10 ** x, 10 ** x < 1 ? 2 : 0)}
                formatoXTooltip={(x) => `d = ${fmt(10 ** x, 2)} h`}
                formatoY={(y) => fmt(y, 0)}
                formatoValor={(y) => `${fmt(y, 1)} mm/h`}
                ejeX="Duración (h, escala logarítmica)"
                ejeY="Intensidad (mm/h)"
                desdeCero
              />

              <button type="button" className={botonArchivo} onClick={descargar}>
                Descargar tablas (.xlsx)
              </button>

              <PanelFormulas
                titulo="Ver cálculo"
                filas={[
                  {
                    etiqueta: "CD(d)",
                    formula: datos.dHoras <= 3 ? "0,4334·d / (d + 0,0157)^0,6126   (d ≤ 3 h)" : "0,8371·d / (d + 1,5550)^0,8802   (d > 3 h)",
                    sustitucion:
                      datos.dHoras <= 3
                        ? `0,4334·${fmt(datos.dHoras, 3)} / (${fmt(datos.dHoras, 3)} + 0,0157)^0,6126`
                        : `0,8371·${fmt(datos.dHoras, 3)} / (${fmt(datos.dHoras, 3)} + 1,5550)^0,8802`,
                    valor: fmt(r.cd, 4),
                  },
                  { etiqueta: "CT(Tr)", formula: "0,5700 + 0,1867·ln(Tr)", sustitucion: `0,5700 + 0,1867·ln(${fmt(datos.tr, 0)})`, valor: fmt(coefTr2026(datos.tr), 4) },
                  {
                    etiqueta: "P(d, Tr)",
                    formula: "P(1 día, 10 años) · CD · CT",
                    sustitucion: `${fmt(datos.p1d10Mm, 1)} · ${fmt(r.cd, 4)} · ${fmt(r.ct, 4)}`,
                    valor: `${fmt(r.laminaMm, 2)} mm`,
                  },
                  { etiqueta: "i", formula: "P / d", sustitucion: `${fmt(r.laminaMm, 2)} / ${fmt(datos.dHoras, 3)}`, valor: `${fmt(r.intensidadMmH, 2)} mm/h` },
                  ...(r.vigente && p310 !== null
                    ? [
                        {
                          etiqueta: "Vigente",
                          formula: "P(3,10) · CD · CT   (Rodríguez Fontal, CA = 1)",
                          sustitucion: `${fmt(p310, 1)} · ${fmt(r.vigente.cd, 4)} · ${fmt(r.vigente.ct, 4)}`,
                          valor: `${fmt(r.vigente.laminaMm, 2)} mm`,
                        },
                      ]
                    : []),
                ]}
              />
              <p className="text-[11px] text-muted-foreground">
                Curvas IDF de Uruguay presentadas el 17/12/2026 (OPP, BID, FING-UdelaR, Fundación Ricaldoni): 146 pluviómetros de INUMET
                (1980–2024), Gumbel a máximos anuales. P(1 día, 10 años) es la lluvia de un día pluviométrico; por eso CD(24 h) ≈ 1,16. No
                usar para duraciones menores a 15 min.
              </p>
            </>
          )}
        </div>
      </div>
    </main>
  );
}
