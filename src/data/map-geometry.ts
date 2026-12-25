// Shared equirectangular map constants & stylized coastlines for Bible Atlas and Passage Context mini-map

export const MAP_MIN_LON = 11.0;
export const MAP_MAX_LON = 50.0;
export const MAP_MIN_LAT = 26.5;
export const MAP_MAX_LAT = 43.0;
export const MAP_SVG_W = 800;
export const MAP_SVG_H = 420;

export function projectLatLon(lat: number, lon: number): [number, number] {
  const x = ((lon - MAP_MIN_LON) / (MAP_MAX_LON - MAP_MIN_LON)) * MAP_SVG_W;
  const y = ((MAP_MAX_LAT - lat) / (MAP_MAX_LAT - MAP_MIN_LAT)) * MAP_SVG_H;
  return [x, y];
}

export function toMapPolyline(coords: [number, number][]): string {
  return coords.map(([lat, lon]) => projectLatLon(lat, lon).join(',')).join(' ');
}

export const MAP_LAND_PATHS: { id: string; d: string }[] = [
  {
    id: 'italy',
    d: 'M 0,0 L 85,0 L 100,45 L 125,85 L 108,110 L 88,92 L 60,55 L 35,35 L 0,22 Z',
  },
  {
    id: 'sicily',
    d: 'M 65,135 L 92,130 L 84,158 L 62,150 Z',
  },
  {
    id: 'greece',
    d: 'M 145,0 L 310,0 L 320,42 L 295,62 L 272,72 L 250,115 L 238,142 L 222,126 L 235,98 L 210,88 L 195,55 L 175,32 Z',
  },
  {
    id: 'anatolia',
    d: 'M 332,35 L 440,28 L 520,25 L 625,28 L 635,105 L 555,148 L 495,165 L 435,162 L 385,152 L 340,145 L 326,95 Z',
  },
  {
    id: 'cyprus',
    d: 'M 432,195 L 468,186 L 478,196 L 448,208 L 428,204 Z',
  },
  {
    id: 'crete',
    d: 'M 252,194 L 308,198 L 304,209 L 250,206 Z',
  },
  {
    id: 'levant_arabia_mesopotamia',
    d: 'M 515,160 L 635,105 L 800,0 L 800,420 L 475,420 L 485,350 L 502,305 L 492,265 L 505,215 Z',
  },
  {
    id: 'sinai',
    d: 'M 442,315 L 495,305 L 478,370 L 456,375 L 440,340 Z',
  },
  {
    id: 'egypt_north_africa',
    d: 'M 0,195 L 40,208 L 115,238 L 210,275 L 305,292 L 390,305 L 438,312 L 452,375 L 468,420 L 0,420 Z',
  },
];

export const MAP_RIVER_PATHS: { id: string; points: [number, number][] }[] = [
  { id: 'nile', points: [[26.5, 32.5], [29.0, 31.2], [30.1, 31.2], [31.2, 30.1]] },
  { id: 'nile2', points: [[30.1, 31.2], [31.5, 31.8]] },
  { id: 'jordan', points: [[33.4, 35.65], [32.82, 35.58], [32.2, 35.55], [31.56, 35.47]] },
  { id: 'euphrates', points: [[38.5, 38.8], [36.8, 38.1], [35.2, 40.3], [33.4, 43.2], [31.0, 46.1], [29.9, 48.5]] },
  { id: 'tigris', points: [[37.9, 40.2], [36.36, 43.15], [34.2, 43.8], [32.5, 45.6], [30.5, 47.8], [29.9, 48.5]] },
];

export const PLACE_TYPE_COLOR: Record<string, string> = {
  City: '#b55656',
  Water: '#3b82f6',
  Mountain: '#7c6a46',
  Region: '#7a8f52',
  Island: '#5a7f78',
};
