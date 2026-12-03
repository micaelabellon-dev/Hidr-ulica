/**
 * Escala secuencial de azules para niveles y capas: de un celeste casi crema
 * a un azul profundo, interpolada en RGB. Se usa en los mapas en planta.
 */
const PARADAS = [
  [234, 242, 248],
  [170, 203, 228],
  [98, 150, 196],
  [42, 89, 140],
] as const;

export function escalaColor(t: number, opacidad = 1): string {
  const x = Math.min(1, Math.max(0, Number.isFinite(t) ? t : 0)) * (PARADAS.length - 1);
  const k = Math.min(PARADAS.length - 2, Math.floor(x));
  const f = x - k;
  const [r, g, b] = PARADAS[k].map((c, n) => Math.round(c + (PARADAS[k + 1][n] - c) * f));
  return `rgba(${r}, ${g}, ${b}, ${opacidad})`;
}

/** ¿Texto claro u oscuro sobre ese punto de la escala? */
export function textoSobre(t: number): string {
  return t > 0.6 ? "#ffffff" : "#24323f";
}
