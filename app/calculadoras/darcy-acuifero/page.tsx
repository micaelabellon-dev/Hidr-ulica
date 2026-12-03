"use client";

import { useCampo, useTabla } from "@/lib/hooks/useCampo";
import { BarraAcciones } from "@/components/calculadoras/comun/BarraAcciones";
import { ListaAvisos, ListaErrores } from "@/components/calculadoras/comun/BarraArchivos";
import { CampoNumerico } from "@/components/calculadoras/comun/CampoNumerico";
import { CampoSeleccion } from "@/components/calculadoras/comun/CampoSeleccion";
import { PanelFormulas } from "@/components/calculadoras/comun/PanelFormulas";
import { PanelMetricas } from "@/components/calculadoras/comun/PanelMetricas";
import { TablaEditable } from "@/components/calculadoras/comun/TablaEditable";
import { DiagramaDarcy } from "@/components/calculadoras/subterranea/DiagramaDarcy";
import { almacenamientoEspecifico, calcularDarcy, K_ORIENTATIVA, kEquivalente, viscosidadCinematica, volumenLiberado } from "@/lib/calc/subterranea/darcy";
import { aNumero, fmt } from "@/lib/calculadoras/formato";
import { buscarCalculadora } from "@/lib/calculadoras/registry";

const meta = buscarCalculadora("darcy-acuifero");
const ESTRATOS_EJEMPLO = [
  ["3", "25"],
  ["1,5", "0,05"],
  ["6", "40"],
];

/** Número legible en cualquier orden de magnitud. */
function fmtG(n: number, cifras = 3): string {
  if (!Number.isFinite(n)) return "—";
  if (n === 0) return "0";
  const a = Math.abs(n);
  if (a >= 1e5 || a < 1e-3) {
    const [m, e] = n.toExponential(cifras - 1).split("e");
    const sup: Record<string, string> = { "-": "⁻", "+": "", "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹" };
    return `${m.replace(".", ",")}·10${[...e].map((c) => sup[c] ?? c).join("")}`;
  }
  return fmt(n, Math.max(0, cifras - 1 - Math.floor(Math.log10(a))));
}

function fmtTiempo(dias: number): string {
  if (!Number.isFinite(dias)) return "—";
  if (dias < 1) return `${fmt(dias * 24, 1)} h`;
  if (dias < 365) return `${fmt(dias, dias < 10 ? 1 : 0)} días`;
  return `${fmtG(dias / 365)} años`;
}

export default function DarcyAcuiferoPage() {
  const [kTexto, setK] = useCampo("k", "20");
  const [haTexto, setHa] = useCampo("ha", "52");
  const [hbTexto, setHb] = useCampo("hb", "50,5");
  const [lTexto, setL] = useCampo("l", "500");
  const [bTexto, setB] = useCampo("b", "15");
  const [wTexto, setW] = useCampo("w", "200");
  const [neTexto, setNe] = useCampo("ne", "0,2");
  const [d50Texto, setD50] = useCampo("d50", "0,5");
  const [tTexto, setT] = useCampo("t", "18");

  const [tipo, setTipo] = useCampo<"Confinado" | "Libre">("tipo", "Confinado");
  const [sModo, setSModo] = useCampo<"Dato" | "Compresibilidades">("s-modo", "Dato");
  const [sTexto, setS] = useCampo("s", tipo === "Libre" ? "0,15" : "0,0002");
  const [alfaTexto, setAlfa] = useCampo("alfa", "1e-8");
  const [porTexto, setPor] = useCampo("porosidad", "0,3");
  const [areaTexto, setArea] = useCampo("area", "100");
  const [descTexto, setDesc] = useCampo("descenso", "2");

  const [estratos, setEstratos] = useTabla("estratos", ESTRATOS_EJEMPLO);

  // ── Darcy
  const errores: string[] = [];
  const pos = (t: string, nombre: string) => {
    const x = aNumero(t);
    if (!(x > 0)) errores.push(`${nombre} tiene que ser mayor que cero.`);
    return x;
  };
  const datos = {
    kMd: pos(kTexto, "K"),
    hAM: aNumero(haTexto),
    hBM: aNumero(hbTexto),
    largoM: pos(lTexto, "L"),
    espesorM: pos(bTexto, "El espesor b"),
    anchoM: pos(wTexto, "El ancho W"),
    porosidadEf: pos(neTexto, "La porosidad efectiva"),
    d50Mm: pos(d50Texto, "El d50"),
    temperaturaC: aNumero(tTexto),
  };
  if (!Number.isFinite(datos.hAM) || !Number.isFinite(datos.hBM)) errores.push("Faltan los niveles hA y hB.");
  if (datos.porosidadEf > 1) errores.push("La porosidad efectiva va de 0 a 1 (0,2 = 20 %).");
  const r = errores.length === 0 ? calcularDarcy(datos) : null;
  const avisos: string[] = [];
  const materiales = K_ORIENTATIVA.filter((m) => datos.kMd >= m.min && datos.kMd <= m.max).map((m) => m.material.toLowerCase());
  if (r) {
    if (r.reynolds > 10) avisos.push(`Re = ${fmtG(r.reynolds)} > 10: flujo no laminar, la ley de Darcy deja de valer (caso de gravas gruesas o karst cerca de captaciones).`);
    else if (r.reynolds > 1) avisos.push(`Re = ${fmtG(r.reynolds)} entre 1 y 10: zona de transición; Darcy todavía se acepta, con cautela.`);
    if (datos.hAM < datos.hBM) avisos.push("hB es mayor que hA: el agua circula de B hacia A (el caudal sale negativo).");
  }

  // ── Almacenamiento
  const erroresS: string[] = [];
  const ssCalc = sModo === "Compresibilidades" ? almacenamientoEspecifico(aNumero(alfaTexto.replace(/,/g, ".")), aNumero(porTexto)) : NaN;
  const sValor = tipo === "Confinado" && sModo === "Compresibilidades" ? ssCalc * datos.espesorM : aNumero(sTexto);
  if (!(sValor > 0)) erroresS.push("El coeficiente de almacenamiento tiene que ser mayor que cero.");
  const area = aNumero(areaTexto);
  const descenso = aNumero(descTexto);
  if (!(area > 0)) erroresS.push("El área tiene que ser mayor que cero.");
  if (!Number.isFinite(descenso)) erroresS.push("Falta el descenso.");
  const volumen = erroresS.length === 0 ? volumenLiberado({ tipo: tipo === "Libre" ? "libre" : "confinado", s: sValor, areaHa: area, descensoM: descenso }) : null;
  const avisosS: string[] = [];
  if (volumen !== null) {
    if (tipo === "Confinado" && (sValor > 5e-3 || sValor < 1e-6)) avisosS.push(`S = ${fmtG(sValor)} está fuera del rango típico de un confinado (1e-5 a 1e-3).`);
    if (tipo === "Libre" && (sValor < 0.01 || sValor > 0.35)) avisosS.push(`Sy = ${fmtG(sValor)} está fuera del rango típico de un libre (0,05 a 0,30).`);
  }

  // ── Estratos
  const erroresE: string[] = [];
  const capas = estratos
    .filter((f) => f.some((c) => c.trim() !== ""))
    .map((f, i) => {
      const e = { espesorM: aNumero(f[0] ?? ""), kMd: aNumero(f[1] ?? "") };
      if (!(e.espesorM > 0 && e.kMd > 0)) erroresE.push(`Estrato ${i + 1}: espesor y K tienen que ser mayores que cero.`);
      return e;
    });
  if (capas.length === 0) erroresE.push("Cargá al menos un estrato.");
  const eq = erroresE.length === 0 ? kEquivalente(capas) : null;

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-10 px-6 py-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="spec-label">{meta.categoria} · Calculadoras</p>
          <h1 className="text-4xl font-medium">{meta.nombre}</h1>
        </div>
        <BarraAcciones metodos={[]} metodo="" onMetodoChange={() => {}} />
      </div>

      {/* Darcy */}
      <div className="grid gap-x-8 gap-y-8 lg:grid-cols-2">
        <section className="min-w-0 space-y-5">
          <p className="spec-label">Ley de Darcy</p>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <CampoNumerico id="k" etiqueta="Conductividad K" sufijo="m/d" valor={kTexto} onChange={setK} advertencia={`${fmtG(aNumero(kTexto) / 86400)} m/s`} />
            <CampoNumerico id="ha" etiqueta="Nivel en A, hA" sufijo="m" valor={haTexto} onChange={setHa} />
            <CampoNumerico id="hb" etiqueta="Nivel en B, hB" sufijo="m" valor={hbTexto} onChange={setHb} />
            <CampoNumerico id="l" etiqueta="Distancia A–B, L" sufijo="m" valor={lTexto} onChange={setL} />
            <CampoNumerico id="b" etiqueta="Espesor saturado b" sufijo="m" valor={bTexto} onChange={setB} />
            <CampoNumerico id="w" etiqueta="Ancho de la sección W" sufijo="m" valor={wTexto} onChange={setW} />
            <CampoNumerico id="ne" etiqueta="Porosidad efectiva φe" valor={neTexto} onChange={setNe} advertencia="0 a 1; arenas 0,1–0,3." />
            <CampoNumerico id="d50" etiqueta="Tamaño de grano d50" sufijo="mm" valor={d50Texto} onChange={setD50} advertencia="Para Reynolds." />
            <CampoNumerico id="t" etiqueta="Temperatura del agua" sufijo="°C" valor={tTexto} onChange={setT} />
          </div>
          <details className="text-xs text-muted-foreground">
            <summary className="cursor-pointer">Valores orientativos de K</summary>
            <table className="mt-2 w-full">
              <tbody className="font-mono tabular-nums">
                {K_ORIENTATIVA.map((m) => (
                  <tr key={m.material} className="border-b border-border/40">
                    <td className="py-1 font-sans">{m.material}</td>
                    <td className="py-1 text-right">
                      {fmtG(m.min)} – {fmtG(m.max)} m/d
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        </section>
        <section className="min-w-0 space-y-5">
          <ListaErrores titulo="Revisá los datos" errores={errores} />
          {r && (
            <>
              <PanelMetricas
                horizontal
                metricas={[
                  { etiqueta: "Caudal Q", valor: `${fmtG(r.caudalM3d)} m³/d`, nota: `${fmtG(r.caudalM3d / 86.4)} L/s`, destacada: true },
                  { etiqueta: "Velocidad de Darcy q", valor: `${fmtG(r.qMd)} m/d` },
                  { etiqueta: "Velocidad real v", valor: `${fmtG(r.vRealMd)} m/d` },
                  { etiqueta: "Tránsito A → B", valor: fmtTiempo(r.transitoD) },
                ]}
              />
              <DiagramaDarcy hAM={datos.hAM} hBM={datos.hBM} largoM={datos.largoM} espesorM={datos.espesorM} caudalM3d={r.caudalM3d} vRealMd={r.vRealMd} />
              {materiales.length > 0 && (
                <p className="text-xs text-muted-foreground">
                  K = {fmtG(datos.kMd)} m/d es del orden de: {materiales.join(", ")}.
                </p>
              )}
              <ListaAvisos avisos={avisos} />
              <PanelFormulas
                titulo="Ver cálculo"
                filas={[
                  { etiqueta: "i", formula: "(hA − hB) / L", sustitucion: `(${fmt(datos.hAM, 2)} − ${fmt(datos.hBM, 2)}) / ${fmt(datos.largoM, 1)}`, valor: fmtG(r.gradiente, 4) },
                  { etiqueta: "q", formula: "K·i", sustitucion: `${fmtG(datos.kMd)}·${fmtG(r.gradiente, 4)}`, valor: `${fmtG(r.qMd)} m/d` },
                  { etiqueta: "A", formula: "b·W", sustitucion: `${fmt(datos.espesorM, 2)}·${fmt(datos.anchoM, 1)}`, valor: `${fmtG(r.areaM2)} m²` },
                  { etiqueta: "Q", formula: "K·i·A", sustitucion: `${fmtG(r.qMd)}·${fmtG(r.areaM2)}`, valor: `${fmtG(r.caudalM3d)} m³/d` },
                  { etiqueta: "q'", formula: "K·i·b (por metro de ancho)", sustitucion: `${fmtG(r.qMd)}·${fmt(datos.espesorM, 2)}`, valor: `${fmtG(r.caudalUnitarioM2d)} m²/d` },
                  { etiqueta: "T", formula: "K·b", sustitucion: `${fmtG(datos.kMd)}·${fmt(datos.espesorM, 2)}`, valor: `${fmtG(r.transmisividadM2d)} m²/d` },
                  { etiqueta: "v", formula: "q / φe", sustitucion: `${fmtG(r.qMd)} / ${fmt(datos.porosidadEf, 3)}`, valor: `${fmtG(r.vRealMd)} m/d` },
                  { etiqueta: "t", formula: "L / v", sustitucion: `${fmt(datos.largoM, 1)} / ${fmtG(r.vRealMd)}`, valor: fmtTiempo(r.transitoD) },
                  {
                    etiqueta: "Re",
                    formula: "q·d50 / ν",
                    sustitucion: `${fmtG(r.qMd / 86400)} m/s · ${fmtG(datos.d50Mm / 1000)} m / ${fmtG(viscosidadCinematica(datos.temperaturaC))} m²/s`,
                    valor: `${fmtG(r.reynolds)} ${r.reynolds <= 1 ? "(laminar)" : r.reynolds <= 10 ? "(transición)" : "(no laminar)"}`,
                  },
                ]}
              />
            </>
          )}
        </section>
      </div>

      {/* Almacenamiento */}
      <div className="grid gap-x-8 gap-y-8 border-t border-border pt-8 lg:grid-cols-2">
        <section className="min-w-0 space-y-5">
          <p className="spec-label">Almacenamiento: agua que libera el acuífero</p>
          <div className="grid grid-cols-2 gap-3">
            <CampoSeleccion
              id="tipo"
              etiqueta="Acuífero"
              valor={tipo}
              opciones={["Confinado", "Libre"]}
              onChange={(v) => {
                setTipo(v as "Confinado" | "Libre");
                setS(v === "Libre" ? "0,15" : "0,0002");
              }}
            />
            {tipo === "Confinado" && (
              <CampoSeleccion id="s-modo" etiqueta="Coeficiente S" valor={sModo} opciones={["Dato", "Compresibilidades"]} onChange={(v) => setSModo(v as "Dato" | "Compresibilidades")} />
            )}
            {(tipo === "Libre" || sModo === "Dato") && (
              <CampoNumerico id="s" etiqueta={tipo === "Libre" ? "Rendimiento específico Sy" : "Coeficiente de almacenamiento S"} valor={sTexto} onChange={setS} advertencia={tipo === "Libre" ? "≈ φe: 0,05 a 0,30." : "1e-5 a 1e-3."} />
            )}
            {tipo === "Confinado" && sModo === "Compresibilidades" && (
              <>
                <CampoNumerico id="alfa" etiqueta="Compresibilidad del esqueleto α" sufijo="1/Pa" valor={alfaTexto} onChange={setAlfa} advertencia="Arena densa 1e-8; arcilla 1e-6." />
                <CampoNumerico id="porosidad" etiqueta="Porosidad φ" valor={porTexto} onChange={setPor} />
              </>
            )}
            <CampoNumerico id="area" etiqueta="Área del acuífero" sufijo="ha" valor={areaTexto} onChange={setArea} />
            <CampoNumerico id="descenso" etiqueta="Descenso del nivel Δh" sufijo="m" valor={descTexto} onChange={setDesc} />
          </div>
        </section>
        <section className="min-w-0 space-y-5">
          <ListaErrores titulo="Revisá los datos" errores={erroresS} />
          {volumen !== null && (
            <>
              <PanelMetricas
                horizontal
                metricas={[
                  { etiqueta: "Volumen liberado", valor: `${fmtG(volumen)} m³`, nota: `${fmtG(volumen / 1e6)} hm³`, destacada: true },
                  { etiqueta: tipo === "Libre" ? "Sy" : "S", valor: fmtG(sValor) },
                  { etiqueta: "Lámina equivalente", valor: `${fmtG(sValor * descenso * 1000)} mm` },
                  ...(r ? [{ etiqueta: "Equivale a", valor: fmtTiempo(volumen / Math.abs(r.caudalM3d)), nota: "del caudal Q de arriba" }] : []),
                ]}
              />
              <ListaAvisos avisos={avisosS} />
              <PanelFormulas
                titulo="Ver cálculo"
                filas={[
                  ...(tipo === "Confinado" && sModo === "Compresibilidades"
                    ? [
                        { etiqueta: "Ss", formula: "ρ·g·(α + φ·β), β = 4,4·10⁻¹⁰ 1/Pa", sustitucion: `1000·9,81·(${alfaTexto} + ${porTexto}·4,4e-10)`, valor: `${fmtG(ssCalc)} 1/m` },
                        { etiqueta: "S", formula: "Ss·b", sustitucion: `${fmtG(ssCalc)}·${fmt(datos.espesorM, 2)}`, valor: fmtG(sValor) },
                      ]
                    : []),
                  { etiqueta: "ΔV", formula: `${tipo === "Libre" ? "Sy" : "S"}·A·Δh`, sustitucion: `${fmtG(sValor)}·${fmtG(area * 1e4)} m²·${fmt(descenso, 2)}`, valor: `${fmtG(volumen)} m³` },
                ]}
              />
              <p className="text-xs text-muted-foreground">
                {tipo === "Libre"
                  ? "En un libre el agua sale del vaciado de los poros: por eso Sy es mil veces mayor que el S de un confinado."
                  : "En un confinado el agua sale de la expansión del agua y la compresión del esqueleto: los poros siguen llenos."}
              </p>
            </>
          )}
        </section>
      </div>

      {/* Estratos */}
      <div className="grid gap-x-8 gap-y-8 border-t border-border pt-8 lg:grid-cols-2">
        <section className="min-w-0 space-y-4">
          <p className="spec-label">Medio estratificado: K equivalente</p>
          <TablaEditable
            id="estratos"
            columnas={[
              { titulo: "Espesor", sufijo: "m", ejemplo: "2" },
              { titulo: "K", sufijo: "m/d", ejemplo: "10" },
            ]}
            filas={estratos}
            onChange={setEstratos}
            filaNueva={() => ["", ""]}
          />
        </section>
        <section className="min-w-0 space-y-5">
          <ListaErrores titulo="Revisá los estratos" errores={erroresE} />
          {eq && (
            <>
              <PanelMetricas
                horizontal
                metricas={[
                  { etiqueta: "Kh (paralela)", valor: `${fmtG(eq.kh)} m/d`, destacada: true },
                  { etiqueta: "Kv (perpendicular)", valor: `${fmtG(eq.kv)} m/d` },
                  { etiqueta: "Anisotropía Kh/Kv", valor: fmtG(eq.kh / eq.kv) },
                  { etiqueta: "Transmisividad", valor: `${fmtG(eq.transmisividad)} m²/d`, nota: `b = ${fmt(eq.espesor, 2)} m` },
                ]}
              />
              <PanelFormulas
                titulo="Ver cálculo"
                filas={[
                  { etiqueta: "Kh", formula: "Σ Kᵢ·bᵢ / Σ bᵢ", sustitucion: `${fmtG(eq.transmisividad)} / ${fmt(eq.espesor, 2)}`, valor: `${fmtG(eq.kh)} m/d` },
                  { etiqueta: "Kv", formula: "Σ bᵢ / Σ (bᵢ/Kᵢ)", sustitucion: `${fmt(eq.espesor, 2)} / ${fmtG(capas.reduce((a, c) => a + c.espesorM / c.kMd, 0))}`, valor: `${fmtG(eq.kv)} m/d` },
                ]}
              />
              <p className="text-xs text-muted-foreground">
                En paralelo manda el estrato más permeable; en serie, el menos permeable. Por eso un lente de arcilla casi no cambia Kh
                pero frena el flujo vertical.
              </p>
            </>
          )}
        </section>
      </div>
    </main>
  );
}
