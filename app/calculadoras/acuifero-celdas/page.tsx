"use client";

import { useState } from "react";
import { Copy, FileSpreadsheet } from "lucide-react";
import { useCampo } from "@/lib/hooks/useCampo";
import { BarraAcciones } from "@/components/calculadoras/comun/BarraAcciones";
import { botonArchivo, ListaAvisos, ListaErrores } from "@/components/calculadoras/comun/BarraArchivos";
import { CampoNumerico } from "@/components/calculadoras/comun/CampoNumerico";
import { CampoSeleccion } from "@/components/calculadoras/comun/CampoSeleccion";
import { PanelFormulas } from "@/components/calculadoras/comun/PanelFormulas";
import { PanelMetricas } from "@/components/calculadoras/comun/PanelMetricas";
import { GraficoLineas } from "@/components/calculadoras/graficos/GraficoLineas";
import { EditorCapas, type CapaEditable } from "@/components/calculadoras/subterranea/EditorCapas";
import { MapaNiveles } from "@/components/calculadoras/subterranea/MapaNiveles";
import {
  matrizATexto,
  mediaArmonica,
  resolverCeldas,
  tamanoTexto,
  textoAMatriz,
  TIPO_ACTIVA,
  TIPO_FIJA,
  TIPO_INACTIVA,
  validarModelo,
  type ModeloCeldas,
} from "@/lib/calc/subterranea/celdas";
import ejemplosJson from "@/lib/calc/subterranea/ejemplos-celdas.json";
import { aNumero, fmt } from "@/lib/calculadoras/formato";
import { buscarCalculadora } from "@/lib/calculadoras/registry";
import { descargarXlsx } from "@/lib/calculadoras/tablas";

const meta = buscarCalculadora("acuifero-celdas");

type Ejemplo = ModeloCeldas & { nombre: string };
const EJEMPLOS = ejemplosJson as unknown as Record<string, Ejemplo>;
const NOMBRES_EJEMPLO: Record<string, string> = {
  confinadoFinal: "Confinado: 3 zonas de T, pozos, recarga y río",
  ejemploClase: "Ejemplo de clase: niveles en los bordes y lago",
  ejemploClase2025: "Ejemplo de clase 2025: recarga y acuífero libre encima",
  homogeneo: "Confinado homogéneo con lago",
};
const CAPAS = ["tipo", "hFija", "T", "pozo", "recarga", "rioC", "rioH", "rioFondo"] as const;
type IdCapa = (typeof CAPAS)[number];

function textos(m: ModeloCeldas): Record<IdCapa, string> {
  return {
    tipo: matrizATexto(m.tipo),
    hFija: matrizATexto(m.hFija.map((f, i) => f.map((v, j) => (m.tipo[i][j] === TIPO_FIJA ? v : null)))),
    T: matrizATexto(m.T.map((f, i) => f.map((v, j) => (m.tipo[i][j] === TIPO_INACTIVA || !v ? null : v)))),
    pozo: matrizATexto(m.pozo.map((f) => f.map((v) => v || null))),
    recarga: matrizATexto(m.recarga.map((f) => f.map((v) => v || null))),
    rioC: matrizATexto(m.rioC.map((f) => f.map((v) => v || null))),
    rioH: matrizATexto(m.rioH.map((f, i) => f.map((v, j) => (m.rioC[i][j] > 0 ? v : null)))),
    rioFondo: matrizATexto(m.rioFondo.map((f, i) => f.map((v, j) => (m.rioC[i][j] > 0 ? v : null)))),
  };
}
const INICIAL = EJEMPLOS.confinadoFinal;
const TEXTOS_INICIALES = textos(INICIAL);

export default function AcuiferoCeldasPage() {
  const [deltaTexto, setDelta] = useCampo("delta", String(INICIAL.deltaM));
  const [filasTexto, setFilas] = useCampo("filas", String(INICIAL.tipo.length));
  const [colsTexto, setCols] = useCampo("columnas", String(INICIAL.tipo[0].length));
  const [ejemplo, setEjemplo] = useCampo("ejemplo", NOMBRES_EJEMPLO.confinadoFinal);
  const campos = {
    tipo: useCampo("capa-tipo", TEXTOS_INICIALES.tipo),
    hFija: useCampo("capa-hfija", TEXTOS_INICIALES.hFija),
    T: useCampo("capa-t", TEXTOS_INICIALES.T),
    pozo: useCampo("capa-pozo", TEXTOS_INICIALES.pozo),
    recarga: useCampo("capa-recarga", TEXTOS_INICIALES.recarga),
    rioC: useCampo("capa-rioc", TEXTOS_INICIALES.rioC),
    rioH: useCampo("capa-rioh", TEXTOS_INICIALES.rioH),
    rioFondo: useCampo("capa-riofondo", TEXTOS_INICIALES.rioFondo),
  } satisfies Record<IdCapa, [string, (v: string) => void]>;
  const [seleccion, setSeleccion] = useState<[number, number] | null>(null);
  const [perfil, setPerfil] = useCampo<"Fila" | "Columna">("perfil", "Fila");
  const [perfilNum, setPerfilNum] = useCampo("perfil-num", "10");
  const [avisoTamano, setAvisoTamano] = useState<{ filas: number; columnas: number } | null>(null);
  const [copiado, setCopiado] = useState(false);

  const errores: string[] = [];
  const deltaM = aNumero(deltaTexto);
  const filas = Math.round(aNumero(filasTexto));
  const columnas = Math.round(aNumero(colsTexto));
  if (!(filas >= 1 && filas <= 120)) errores.push("Las filas tienen que ser entre 1 y 120.");
  if (!(columnas >= 1 && columnas <= 120)) errores.push("Las columnas tienen que ser entre 1 y 120.");
  const okTamano = errores.length === 0;
  const nf = okTamano ? filas : 1;
  const nc = okTamano ? columnas : 1;

  const m = (() => {
    const leer = (id: IdCapa) => textoAMatriz(campos[id][0], nf, nc);
    const tipo = leer("tipo").map((f) => f.map((v) => (v === TIPO_FIJA ? TIPO_FIJA : v === TIPO_ACTIVA ? TIPO_ACTIVA : TIPO_INACTIVA)));
    const cero = (id: IdCapa) => leer(id).map((f) => f.map((v) => v ?? 0));
    const hFijaCruda = leer("hFija");
    return {
      hFijaCruda,
      modelo: {
        deltaM,
        tipo,
        hFija: hFijaCruda.map((f) => f.map((v) => v ?? NaN)),
        T: cero("T"),
        pozo: cero("pozo"),
        recarga: cero("recarga"),
        rioC: cero("rioC"),
        rioH: cero("rioH"),
        rioFondo: leer("rioFondo"),
      } satisfies ModeloCeldas,
    };
  })();
  const modelo = m.modelo;

  if (okTamano) {
    errores.push(...validarModelo(modelo));
    let sinNivel = 0;
    let rioSinNivel = 0;
    modelo.tipo.forEach((f, i) =>
      f.forEach((t, j) => {
        if (t === TIPO_FIJA && m.hFijaCruda[i][j] === null) sinNivel++;
        if (t === TIPO_ACTIVA && modelo.rioC[i][j] > 0 && !Number.isFinite(textoAMatriz(campos.rioH[0], nf, nc)[i][j] ?? NaN)) rioSinNivel++;
      })
    );
    if (sinNivel) errores.push(`Hay ${sinNivel} celda${sinNivel > 1 ? "s" : ""} de nivel fijo sin nivel cargado en la capa «Nivel fijo».`);
    if (rioSinNivel) errores.push(`Hay ${rioSinNivel} celda${rioSinNivel > 1 ? "s" : ""} con conductancia de río sin nivel del río.`);
  }
  const r = errores.length === 0 ? resolverCeldas(modelo, { tolerancia: 1e-8 }) : null;

  const avisos: string[] = [];
  if (r) {
    if (!r.convergio) avisos.push(`No convergió en ${r.iteraciones} iteraciones (último cambio ${fmt(r.cambioFinal, 6)} m): revisá datos muy dispares de T o del río.`);
    if (r.rioDesconectado > 0) avisos.push(`En ${r.rioDesconectado} celda${r.rioDesconectado > 1 ? "s" : ""} el nivel quedó por debajo del fondo del lecho: el río está desconectado y pierde a caudal constante C·(hR − hB).`);
    const balancePozos = modelo.pozo.flat().reduce((a, b) => a + b, 0);
    if (balancePozos > 0 && r.hMin < Math.min(...modelo.rioH.flat().filter((v) => v > 0), Infinity) - 50)
      avisos.push("Hay descensos muy grandes: en un acuífero libre la transmisividad bajaría con el nivel y el modelo confinado deja de valer.");
  }

  const cargarEjemplo = (nombre: string) => {
    const clave = Object.keys(NOMBRES_EJEMPLO).find((k) => NOMBRES_EJEMPLO[k] === nombre);
    if (!clave) return;
    const e = EJEMPLOS[clave];
    const t = textos(e);
    setEjemplo(nombre);
    setDelta(String(e.deltaM));
    setFilas(String(e.tipo.length));
    setCols(String(e.tipo[0].length));
    for (const c of CAPAS) campos[c][1](t[c]);
    setSeleccion(null);
    setAvisoTamano(null);
  };

  const definiciones: Record<IdCapa, Omit<CapaEditable, "valores" | "texto" | "onTexto" | "onValores">> = {
    tipo: { id: "tipo", nombre: "Celdas", unidad: "", esTipo: true, pincel: String(TIPO_ACTIVA), ayuda: "Qué celdas son acuífero (activas), cuáles tienen el nivel impuesto (embalse, mar, río en contacto directo) y cuáles quedan afuera. El borde del acuífero activo es impermeable." },
    hFija: { id: "hFija", nombre: "Nivel fijo", unidad: "m", pincel: "100", ayuda: "Nivel piezométrico impuesto en las celdas de nivel fijo (condición de Dirichlet)." },
    T: { id: "T", nombre: "Transmisividad", unidad: "m²/d", pincel: "1000", ayuda: "T = K·b de cada celda. Entre dos celdas se usa la media armónica 2·T₁·T₂/(T₁+T₂)." },
    pozo: { id: "pozo", nombre: "Pozos", unidad: "m³/d", pincel: "1000", ayuda: "Caudal bombeado en la celda: positivo extrae, negativo inyecta." },
    recarga: { id: "recarga", nombre: "Recarga", unidad: "m/d", pincel: "0,001", ayuda: "Infiltración neta por unidad de área (0,001 m/d = 365 mm/año). Entra N·Δ² por celda." },
    rioC: { id: "rioC", nombre: "Río: conductancia", unidad: "m²/d", pincel: "50", ayuda: "Conductancia del lecho C = K'·L·W/b' (K' y b' del lecho, L·W el área mojada en la celda). Celdas con C > 0 intercambian C·(hR − h)." },
    rioH: { id: "rioH", nombre: "Río: nivel", unidad: "m", pincel: "95", ayuda: "Cota de la lámina de agua del río o lago en cada celda con conductancia." },
    rioFondo: { id: "rioFondo", nombre: "Río: fondo", unidad: "m", pincel: "93", ayuda: "Cota del fondo del lecho. Si el acuífero baja de ahí, el río se desconecta y pierde C·(hR − hB). Vacía = sin límite (lago, acuitardo con un acuífero encima)." },
  };
  const capas: CapaEditable[] = CAPAS.map((id) => ({
    ...definiciones[id],
    texto: campos[id][0],
    valores: id === "tipo" ? modelo.tipo : id === "hFija" ? m.hFijaCruda : textoAMatriz(campos[id][0], nf, nc),
    onTexto: (t: string) => {
      campos[id][1](t);
      const tam = tamanoTexto(t);
      setAvisoTamano(tam.filas !== nf || tam.columnas !== nc ? tam : null);
    },
    onValores: (v) => campos[id][1](matrizATexto(v)),
  }));

  // Perfil
  const nPerfil = Math.round(aNumero(perfilNum)) - 1;
  const seriePerfil =
    r && nPerfil >= 0
      ? perfil === "Fila"
        ? (r.h[nPerfil] ?? []).map((v, j) => (v === null ? null : { x: (j + 0.5) * deltaM, y: v })).filter((p): p is { x: number; y: number } => p !== null)
        : r.h.map((f, i) => (f[nPerfil] == null ? null : { x: (i + 0.5) * deltaM, y: f[nPerfil] as number })).filter((p): p is { x: number; y: number } => p !== null)
      : [];

  // Celda elegida: ecuación con sus números
  const sel = r && seleccion && modelo.tipo[seleccion[0]][seleccion[1]] === TIPO_ACTIVA ? seleccion : null;
  const filasCelda = (() => {
    if (!r || !sel) return null;
    const [i, j] = sel;
    const vecinos = (
      [
        ["N", i - 1, j],
        ["S", i + 1, j],
        ["O", i, j - 1],
        ["E", i, j + 1],
      ] as const
    ).filter(([, a, b]) => modelo.tipo[a]?.[b] !== undefined && modelo.tipo[a][b] !== TIPO_INACTIVA);
    const ts = vecinos.map(([n, a, b]) => ({ n, t: mediaArmonica(modelo.T[i][j], modelo.T[a][b]), h: r.h[a][b] as number }));
    const f = r.flujos[i][j]!;
    const c = modelo.rioC[i][j];
    const fondo = modelo.rioFondo[i][j];
    const rioConectado = c > 0 && !(fondo !== null && (r.h[i][j] as number) < fondo);
    const num = ts.reduce((a, v) => a + v.t * v.h, 0) + f.recarga + f.pozo + (c > 0 ? (rioConectado ? c * modelo.rioH[i][j] : f.rio) : 0);
    const den = ts.reduce((a, v) => a + v.t, 0) + (rioConectado ? c : 0);
    return [
      ...ts.map((v) => ({ etiqueta: `T${v.n}`, formula: `2·Ti·Tj/(Ti+Tj)`, sustitucion: `vecina ${v.n}: h = ${fmt(v.h, 3)} m`, valor: `${fmt(v.t, 1)} m²/d` })),
      {
        etiqueta: `h(${i + 1},${j + 1})`,
        formula: `(Σ Tk·hk + N·Δ² − W${c > 0 ? (rioConectado ? " + C·hR" : " + C·(hR − hB)") : ""}) / (Σ Tk${rioConectado ? " + C" : ""})`,
        sustitucion: `${fmt(num, 2)} / ${fmt(den, 2)}`,
        valor: `${fmt(r.h[i][j] as number, 3)} m`,
      },
      { etiqueta: "Entra por el norte", valor: `${fmt(f.norte, 2)} m³/d` },
      { etiqueta: "Entra por el sur", valor: `${fmt(f.sur, 2)} m³/d` },
      { etiqueta: "Entra por el oeste", valor: `${fmt(f.oeste, 2)} m³/d` },
      { etiqueta: "Entra por el este", valor: `${fmt(f.este, 2)} m³/d` },
      { etiqueta: "Recarga N·Δ²", valor: `${fmt(f.recarga, 2)} m³/d` },
      { etiqueta: "Río o lago", valor: `${fmt(f.rio, 2)} m³/d` },
      { etiqueta: "Pozo −W", valor: `${fmt(f.pozo, 2)} m³/d` },
      { etiqueta: "Suma (debe ser ≈ 0)", valor: `${fmt(f.residuo, 4)} m³/d` },
    ];
  })();

  const descargar = () => {
    if (!r) return;
    const hoja = (nombre: string, mat: readonly (readonly (number | null)[])[]) => ({
      hoja: nombre,
      encabezados: ["fila", ...Array.from({ length: nc }, (_, j) => String(j + 1))],
      filas: mat.map((f, i) => [i + 1, ...f.map((v) => (v === null || !Number.isFinite(v) ? null : v))]),
    });
    const b = r.balance;
    descargarXlsx(
      [
        hoja("h", r.h),
        {
          hoja: "Balance",
          encabezados: ["Término", "m³/d"],
          filas: [
            ["Pozos (−ΣW)", b.pozos],
            ["Recarga", b.recarga],
            ["Río entra", b.rioEntra],
            ["Río sale", b.rioSale],
            ["Niveles fijos entra", b.fijosEntra],
            ["Niveles fijos sale", b.fijosSale],
            ["Error", b.error],
            ["Error %", b.errorPorc],
            ["Δ (m)", deltaM],
            ["Iteraciones", r.iteraciones],
          ],
        },
        hoja("i", modelo.tipo),
        hoja("hfix", m.hFijaCruda),
        hoja("T", modelo.T),
        hoja("W", modelo.pozo),
        hoja("N", modelo.recarga),
        hoja("R", modelo.rioC),
        hoja("hR", modelo.rioH),
        hoja("hB", modelo.rioFondo),
      ],
      "modelo-acuifero.xlsx"
    );
  };

  const b = r?.balance;
  const filasBalance = b
    ? [
        ["Pozos", b.pozos > 0 ? b.pozos : 0, b.pozos < 0 ? b.pozos : 0],
        ["Recarga", b.recarga, 0],
        ["Río o lago", b.rioEntra, b.rioSale],
        ["Niveles fijos (bordes)", b.fijosEntra, b.fijosSale],
      ]
    : [];
  const totalEntra = filasBalance.reduce((a, f) => a + (f[1] as number), 0);
  const totalSale = filasBalance.reduce((a, f) => a + (f[2] as number), 0);

  return (
    <main className="mx-auto flex w-full max-w-7xl flex-col gap-8 px-6 py-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="spec-label">{meta.categoria} · Calculadoras</p>
          <h1 className="text-4xl font-medium">{meta.nombre}</h1>
          <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
            Régimen permanente en planta por diferencias finitas, como el modelo de celdas en Excel: transmisividad por zonas,
            pozos, recarga, ríos o lagos con conductancia y bordes de nivel fijo.
          </p>
        </div>
        <BarraAcciones metodos={[]} metodo="" onMetodoChange={() => {}} />
      </div>

      <div className="grid gap-x-8 gap-y-10 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <section className="min-w-0 space-y-6">
          <div className="space-y-4">
            <p className="spec-label">Grilla</p>
            <div className="grid grid-cols-3 gap-3">
              <CampoNumerico id="delta" etiqueta="Lado de celda Δ" sufijo="m" valor={deltaTexto} onChange={setDelta} />
              <CampoNumerico id="filas" etiqueta="Filas" valor={filasTexto} onChange={setFilas} />
              <CampoNumerico id="columnas" etiqueta="Columnas" valor={colsTexto} onChange={setCols} />
            </div>
            <div className="flex flex-wrap items-end gap-2">
              <div className="min-w-0 flex-1">
                <CampoSeleccion id="ejemplo" etiqueta="Ejemplos de clase" valor={ejemplo} opciones={Object.values(NOMBRES_EJEMPLO)} onChange={setEjemplo} />
              </div>
              <button type="button" className="h-9 rounded-lg border border-input px-3 text-sm transition-colors hover:bg-secondary" onClick={() => cargarEjemplo(ejemplo)}>
                Cargar ejemplo
              </button>
            </div>
            <p className="text-xs text-muted-foreground">Cargar un ejemplo reemplaza todas las capas.</p>
          </div>

          {okTamano && (
            <div className="space-y-3">
              <p className="spec-label">Capas del modelo</p>
              <EditorCapas capas={capas} tipo={modelo.tipo} />
              {avisoTamano && (
                <div className="flex flex-wrap items-center gap-2 rounded-lg border border-primary/40 bg-accent/50 p-2.5 text-xs">
                  La matriz pegada tiene {avisoTamano.filas} × {avisoTamano.columnas} celdas y la grilla {nf} × {nc}.
                  <button
                    type="button"
                    className={botonArchivo}
                    onClick={() => {
                      setFilas(String(avisoTamano.filas));
                      setCols(String(avisoTamano.columnas));
                      setAvisoTamano(null);
                    }}
                  >
                    Usar {avisoTamano.filas} × {avisoTamano.columnas}
                  </button>
                </div>
              )}
            </div>
          )}
        </section>

        <section className="min-w-0 space-y-6">
          <ListaErrores titulo="Revisá los datos" errores={errores} />
          {r && b && (
            <>
              <PanelMetricas
                horizontal
                metricas={[
                  { etiqueta: "Nivel mínimo", valor: `${fmt(r.hMin, 2)} m`, destacada: true },
                  { etiqueta: "Nivel máximo", valor: `${fmt(r.hMax, 2)} m` },
                  { etiqueta: "Bombeo total", valor: `${fmt(-b.pozos, 0)} m³/d`, nota: `${fmt(-b.pozos / 86.4, 1)} L/s` },
                  { etiqueta: "Error de balance", valor: `${fmt(Math.abs(b.errorPorc), 4)} %`, nota: `${r.iteraciones} iteraciones` },
                ]}
              />
              <MapaNiveles
                h={r.h}
                tipo={modelo.tipo}
                pozo={modelo.pozo}
                rioC={modelo.rioC}
                flujos={r.flujos}
                deltaM={deltaM}
                hMin={r.hMin}
                hMax={r.hMax}
                seleccion={seleccion}
                onSeleccion={(c) => {
                  setSeleccion(c);
                  if (c) setPerfilNum(String((perfil === "Fila" ? c[0] : c[1]) + 1));
                }}
              />
              <ListaAvisos avisos={avisos} />

              <div className="space-y-2">
                <p className="spec-label">Balance de agua del acuífero</p>
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border text-left text-xs text-muted-foreground">
                      <th className="py-1.5 font-medium">Término</th>
                      <th className="py-1.5 text-right font-medium">Entra (m³/d)</th>
                      <th className="py-1.5 text-right font-medium">Sale (m³/d)</th>
                    </tr>
                  </thead>
                  <tbody className="font-mono tabular-nums">
                    {filasBalance.map(([n, e, s]) => (
                      <tr key={n as string} className="border-b border-border/50">
                        <td className="py-1.5 font-sans">{n}</td>
                        <td className="py-1.5 text-right">{e ? fmt(e as number, 1) : "—"}</td>
                        <td className="py-1.5 text-right">{s ? fmt(-(s as number), 1) : "—"}</td>
                      </tr>
                    ))}
                    <tr className="font-semibold">
                      <td className="py-1.5 font-sans">Total</td>
                      <td className="py-1.5 text-right">{fmt(totalEntra, 1)}</td>
                      <td className="py-1.5 text-right">{fmt(-totalSale, 1)}</td>
                    </tr>
                  </tbody>
                </table>
                <p className="text-xs text-muted-foreground">
                  Diferencia {fmt(b.error, 4)} m³/d ({fmt(b.errorPorc, 5)} %). «Niveles fijos» es lo que entra o sale por las celdas de nivel
                  impuesto, como en la hoja de la planilla.
                </p>
              </div>

              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={descargar} className={botonArchivo}>
                  <FileSpreadsheet className="h-3.5 w-3.5" />
                  Descargar Excel (niveles, balance y capas)
                </button>
                <button
                  type="button"
                  className={botonArchivo}
                  onClick={() =>
                    navigator.clipboard?.writeText(matrizATexto(r.h, 4)).then(() => {
                      setCopiado(true);
                      setTimeout(() => setCopiado(false), 1500);
                    })
                  }
                >
                  <Copy className="h-3.5 w-3.5" />
                  {copiado ? "Niveles copiados" : "Copiar niveles para Excel"}
                </button>
              </div>

              <div className="space-y-3">
                <div className="flex flex-wrap items-end gap-3">
                  <div className="w-32">
                    <CampoSeleccion id="perfil" etiqueta="Perfil por" valor={perfil} opciones={["Fila", "Columna"]} onChange={(v) => setPerfil(v as "Fila" | "Columna")} />
                  </div>
                  <div className="w-24">
                    <CampoNumerico id="perfil-num" etiqueta="Número" valor={perfilNum} onChange={setPerfilNum} />
                  </div>
                </div>
                {seriePerfil.length > 1 ? (
                  <GraficoLineas
                    titulo={`Perfil de niveles: ${perfil.toLowerCase()} ${nPerfil + 1}`}
                    series={[{ id: "h", nombre: "h", color: "var(--serie-1)", puntos: seriePerfil }]}
                    formatoX={(x) => fmt(x, 0)}
                    formatoY={(y) => fmt(y, 1)}
                    formatoValor={(y) => `${fmt(y, 3)} m`}
                    ejeX={perfil === "Fila" ? "x (m), de oeste a este" : "y (m), de norte a sur"}
                    ejeY="h (m)"
                    alto={220}
                  />
                ) : (
                  <p className="text-xs text-muted-foreground">Esa {perfil.toLowerCase()} no tiene celdas del acuífero.</p>
                )}
              </div>

              {filasCelda ? (
                <PanelFormulas titulo={`Ver cálculo de la celda (${sel![0] + 1}, ${sel![1] + 1})`} filas={filasCelda} />
              ) : (
                <p className="text-xs text-muted-foreground">Tocá una celda activa del mapa para ver su ecuación y su balance.</p>
              )}
              <PanelFormulas
                titulo="Ecuación del modelo"
                filas={[
                  { etiqueta: "Balance de la celda", formula: "Σ Tij·(hj − hi) + N·Δ² + Qrío − W = 0", valor: "conservación de masa + Darcy" },
                  { etiqueta: "Tij", formula: "2·Ti·Tj / (Ti + Tj)", valor: "media armónica" },
                  { etiqueta: "Qrío", formula: "C·(hR − h) si h ≥ hB;  C·(hR − hB) si h < hB", valor: "río conectado o colgado" },
                  { etiqueta: "Solución", formula: "Gauss-Seidel sobrerrelajado hasta |Δh| < 1e-8 m", valor: `${r.iteraciones} iteraciones` },
                ]}
              />
            </>
          )}
        </section>
      </div>
    </main>
  );
}
