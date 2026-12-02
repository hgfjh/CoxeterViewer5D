/**
 * One colour per cusp, shared by the Glued cells, Cusps and Inside views, so
 * a cusp can be followed from one view to the next by colour as well as by
 * its number.
 *
 * Hues step by the golden angle, so neighbouring indices are far apart on the
 * colour wheel; lightness alternates in three bands so cusps whose hues end
 * up close still differ in value. With 20 cusps (the ideal cube's S4 cover)
 * some colours are inevitably similar, which is why every view also shows
 * the cusp number.
 */
const GOLDEN_FRACTION = 0.618_033_988_75;
const LIGHTNESS = {
  light: [0.42, 0.55, 0.34],
  dark: [0.68, 0.58, 0.76],
} as const;

export function cuspColorRgb(
  index: number,
  scheme: "light" | "dark" = "light",
): [number, number, number] {
  const hue = (((index * GOLDEN_FRACTION + 0.12) % 1) + 1) % 1;
  const bands = LIGHTNESS[scheme];
  const lightness = bands[((index % 3) + 3) % 3];
  return hslToRgb(hue, 0.68, lightness);
}

export function cuspColor(
  index: number,
  scheme: "light" | "dark" = "light",
): string {
  const [r, g, b] = cuspColorRgb(index, scheme);
  const hex = (value: number) =>
    Math.round(value * 255)
      .toString(16)
      .padStart(2, "0");
  return `#${hex(r)}${hex(g)}${hex(b)}`;
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  // The standard closed form: a is half the chroma.
  const a = s * Math.min(l, 1 - l);
  const k = (n: number) => (n + h * 12) % 12;
  const channel = (n: number) =>
    l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
  return [channel(0), channel(8), channel(4)];
}
