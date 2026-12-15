type Rgb = readonly [number, number, number];

export const ACTIVITY_PALETTES: Record<
  'light' | 'dark',
  { front: Rgb; back: Rgb }
> = {
  light: { front: [61, 97, 214], back: [159, 178, 238] },
  dark: { front: [157, 178, 255], back: [61, 97, 214] },
};
