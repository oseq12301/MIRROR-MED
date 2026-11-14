// False-colour palettes as 256-entry lookup tables.
const hex = (s) => [parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16)];

function build(stops) {
  const rgb = new Uint8Array(256 * 3), u32 = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    const t = i / 255;
    let k = 0;
    while (k < stops.length - 2 && t > stops[k + 1][0]) k++;
    const [t0, c0] = stops[k], [t1, c1] = stops[k + 1];
    const f = Math.min(1, Math.max(0, (t - t0) / (t1 - t0 || 1)));
    const a = hex(c0), b = hex(c1);
    for (let c = 0; c < 3; c++) rgb[i * 3 + c] = Math.round(a[c] + (b[c] - a[c]) * f);
    u32[i] = (255 << 24) | (rgb[i * 3 + 2] << 16) | (rgb[i * 3 + 1] << 8) | rgb[i * 3]; // little-endian RGBA
  }
  return { rgb, u32 };
}

export const LUT = {
  iron: build([[0, '#00000a'], [0.12, '#1a0a6b'], [0.3, '#6a0b9c'], [0.45, '#b3246f'], [0.6, '#e4572e'], [0.75, '#f79a1e'], [0.9, '#fde04a'], [1, '#ffffff']]),
  turbo: build([[0, '#30123b'], [0.13, '#4662d7'], [0.25, '#36aaf9'], [0.38, '#1ae4b6'], [0.5, '#72fe5e'], [0.63, '#c7ef34'], [0.75, '#faba39'], [0.87, '#f66b19'], [1, '#7a0403']]),
  nir: build([[0, '#000403'], [0.35, '#14362b'], [0.7, '#6fc59b'], [1, '#effff6']]),
  uv: build([[0, '#04000d'], [0.3, '#24086a'], [0.6, '#5b2fd8'], [0.82, '#a886ff'], [1, '#e6f1ff']]),
  gray: build([[0, '#03060c'], [1, '#8a94a3']]),
};

export function lutCss(name, v, alpha = 1) {
  const i = Math.max(0, Math.min(255, Math.round(v * 255))) * 3, c = LUT[name].rgb;
  return `rgba(${c[i]},${c[i + 1]},${c[i + 2]},${alpha})`;
}
/** CSS gradient string for legends. */
export function lutGradient(name, dir = 'to right') {
  const parts = [];
  for (let i = 0; i <= 10; i++) parts.push(lutCss(name, i / 10) + ` ${i * 10}%`);
  return `linear-gradient(${dir}, ${parts.join(', ')})`;
}
