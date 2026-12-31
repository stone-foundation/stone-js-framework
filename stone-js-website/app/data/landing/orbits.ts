import type { DustLayer, Orbit } from '../../contracts/data/orbits'

/** The adapters of the atom, three counter-rotating orbits. Names and positions are the mockup's. */
export const ORBITS: readonly Orbit[] = [
  {
    id: 'o1',
    radius: 214,
    electrons: [
      { name: 'node-http', angle: 262, flicker: '3.4s', delay: '.1s' },
      { name: 'aws-lambda', angle: 78, flicker: '2.9s', delay: '.6s' },
      { name: 'gcp·azure', angle: 340, flicker: '3.3s', delay: '.4s' }
    ],
    dots: [
      { angle: 8.7, radius: 212.6, size: 6, tone: 'gres' },
      { angle: 20.5, radius: 214.7, size: 3, tone: 'gres' },
      { angle: 48.5, radius: 213.2, size: 3, tone: 'gres' },
      { angle: 64.7, radius: 208.6, size: 2, tone: 'braise' },
      { angle: 81.9, radius: 217.1, size: 2, tone: 'braise' },
      { angle: 102.1, radius: 201.4, size: 4, tone: 'cuivre' },
      { angle: 111.8, radius: 201.7, size: 2, tone: 'gres' },
      { angle: 133.6, radius: 200.8, size: 2, tone: 'gres' },
      { angle: 151, radius: 222.7, size: 3, tone: 'braise' },
      { angle: 162.5, radius: 201.4, size: 4, tone: 'braise' },
      { angle: 183.5, radius: 218.1, size: 3, tone: 'braise' },
      { angle: 208.6, radius: 224, size: 4, tone: 'cuivre' },
      { angle: 220.1, radius: 208.2, size: 2, tone: 'gres' },
      { angle: 243.8, radius: 219.4, size: 6, tone: 'cuivre' },
      { angle: 265.6, radius: 212.1, size: 6, tone: 'cuivre' },
      { angle: 271.6, radius: 200.4, size: 3, tone: 'braise' },
      { angle: 296.8, radius: 225.2, size: 2, tone: 'gres' },
      { angle: 319.5, radius: 207.8, size: 5, tone: 'cuivre' },
      { angle: 331.5, radius: 223, size: 2, tone: 'gres' },
      { angle: 350.1, radius: 225.7, size: 4, tone: 'braise' }
    ]
  },
  {
    id: 'o2',
    radius: 156,
    electrons: [
      { name: 'cloudflare', angle: 180, flicker: '3.8s', delay: '.3s' },
      { name: 'browser', angle: 0, flicker: '3.1s', delay: '.8s' },
      { name: 'node-ws', angle: 110, flicker: '3.5s', delay: '.7s' },
      { name: 'mobile', angle: 292, flicker: '3.2s', delay: '.5s' }
    ],
    dots: [
      { angle: 6.5, radius: 158.7, size: 3, tone: 'gres' },
      { angle: 29.7, radius: 154.6, size: 6, tone: 'gres' },
      { angle: 67.1, radius: 166.9, size: 4, tone: 'braise' },
      { angle: 77.7, radius: 144.8, size: 5, tone: 'braise' },
      { angle: 111.1, radius: 167.3, size: 2, tone: 'braise' },
      { angle: 135.8, radius: 145.6, size: 6, tone: 'cuivre' },
      { angle: 157.6, radius: 161.6, size: 3, tone: 'braise' },
      { angle: 171.1, radius: 160.3, size: 3, tone: 'cuivre' },
      { angle: 204.1, radius: 166.8, size: 3, tone: 'gres' },
      { angle: 223.5, radius: 145.7, size: 6, tone: 'braise' },
      { angle: 240.2, radius: 162.6, size: 5, tone: 'gres' },
      { angle: 281.4, radius: 147.9, size: 5, tone: 'braise' },
      { angle: 291.5, radius: 143.3, size: 5, tone: 'gres' },
      { angle: 317.6, radius: 149.7, size: 3, tone: 'cuivre' },
      { angle: 340.2, radius: 169.8, size: 4, tone: 'gres' }
    ]
  },
  {
    id: 'o3',
    radius: 102,
    electrons: [
      { name: 'mcp·agents', angle: 120, flicker: '2.7s', delay: '.2s' },
      { name: 'deno·bun', angle: 300, flicker: '3.6s', delay: '.5s' }
    ],
    dots: [
      { angle: 4.3, radius: 92.8, size: 4, tone: 'braise' },
      { angle: 43.1, radius: 100.2, size: 4, tone: 'gres' },
      { angle: 75.9, radius: 97.4, size: 6, tone: 'braise' },
      { angle: 111.1, radius: 105.1, size: 4, tone: 'braise' },
      { angle: 137.1, radius: 97.1, size: 3, tone: 'braise' },
      { angle: 181.2, radius: 94.2, size: 2, tone: 'gres' },
      { angle: 204.6, radius: 91.5, size: 3, tone: 'cuivre' },
      { angle: 244.2, radius: 93.8, size: 4, tone: 'braise' },
      { angle: 280.5, radius: 113.6, size: 6, tone: 'braise' },
      { angle: 298.6, radius: 112.3, size: 4, tone: 'gres' },
      { angle: 350.7, radius: 100.6, size: 2, tone: 'braise' }
    ]
  }
]

/** Every adapter name, orbit by orbit: the order the atom collapses through, one name per visit. */
export const ALL_NAMES: readonly string[] = ORBITS.flatMap((orbit) => orbit.electrons.map((electron) => electron.name))

/** The two layers of dust, turning slowly in opposite directions. */
export const DUST: readonly DustLayer[] = [
  {
    id: 'd1',
    grains: [
      { angle: 259.3, radius: 59.3, size: 1.7, tone: 'braise', opacity: 0.7, delay: 1.9, duration: 3.9 },
      { angle: 58.2, radius: 102, size: 1.9, tone: 'cuivre', opacity: 0.3, delay: 2.9, duration: 3.8 },
      { angle: 285.7, radius: 219.2, size: 1.5, tone: 'gres', opacity: 0.4, delay: 2.7, duration: 4 },
      { angle: 299.4, radius: 154.6, size: 1, tone: 'gres', opacity: 0.5, delay: 3.7, duration: 4.7 },
      { angle: 151.4, radius: 187.8, size: 1.2, tone: 'cuivre', opacity: 0.7, delay: 0, duration: 2.4 },
      { angle: 172.2, radius: 216, size: 2, tone: 'gres', opacity: 0.7, delay: 2.3, duration: 4.1 },
      { angle: 25.5, radius: 122.7, size: 1.8, tone: 'gres', opacity: 0.5, delay: 1.9, duration: 3.9 },
      { angle: 205.5, radius: 199.5, size: 2.4, tone: 'gres', opacity: 0.5, delay: 2.8, duration: 4.5 },
      { angle: 167.9, radius: 238, size: 2.4, tone: 'gres', opacity: 0.6, delay: 3.8, duration: 4.7 },
      { angle: 20.5, radius: 64.6, size: 1.9, tone: 'gres', opacity: 0.5, delay: 2.2, duration: 3.3 },
      { angle: 166.8, radius: 156.9, size: 1.9, tone: 'cuivre', opacity: 0.7, delay: 0.7, duration: 5.3 },
      { angle: 231.5, radius: 194.6, size: 2.2, tone: 'braise', opacity: 0.5, delay: 0.6, duration: 4.5 },
      { angle: 278.6, radius: 170, size: 2.6, tone: 'gres', opacity: 0.8, delay: 2.3, duration: 5.1 },
      { angle: 342.1, radius: 206.6, size: 1.5, tone: 'gres', opacity: 0.8, delay: 1.6, duration: 4.2 },
      { angle: 50.7, radius: 171.9, size: 1.9, tone: 'cuivre', opacity: 0.7, delay: 0.2, duration: 4.9 },
      { angle: 31.8, radius: 132.6, size: 2.4, tone: 'braise', opacity: 0.6, delay: 0.4, duration: 3.3 },
      { angle: 357.6, radius: 151.4, size: 1.3, tone: 'braise', opacity: 0.4, delay: 2.6, duration: 4.3 },
      { angle: 298, radius: 182.9, size: 2.3, tone: 'braise', opacity: 0.4, delay: 0.5, duration: 4.2 },
      { angle: 243.2, radius: 161.7, size: 2.2, tone: 'cuivre', opacity: 0.8, delay: 0.4, duration: 5.3 },
      { angle: 70.2, radius: 124.8, size: 1.8, tone: 'gres', opacity: 0.6, delay: 1.1, duration: 4.4 },
      { angle: 4.3, radius: 140, size: 2.2, tone: 'cuivre', opacity: 0.5, delay: 1.5, duration: 5.4 },
      { angle: 28.4, radius: 71.6, size: 1.3, tone: 'braise', opacity: 0.7, delay: 3.1, duration: 4.9 },
      { angle: 138.8, radius: 64.2, size: 1.5, tone: 'cuivre', opacity: 0.4, delay: 0.5, duration: 3.6 },
      { angle: 83.4, radius: 55.6, size: 1.9, tone: 'gres', opacity: 0.5, delay: 3.8, duration: 5.1 },
      { angle: 324.9, radius: 107.3, size: 1.5, tone: 'cuivre', opacity: 0.4, delay: 3.1, duration: 2.4 },
      { angle: 69.9, radius: 123.7, size: 2.6, tone: 'cuivre', opacity: 0.6, delay: 0.7, duration: 4.2 },
      { angle: 292.8, radius: 56.6, size: 2.6, tone: 'cuivre', opacity: 0.3, delay: 0.1, duration: 3.8 },
      { angle: 245.3, radius: 216.7, size: 1.9, tone: 'gres', opacity: 0.7, delay: 2.5, duration: 5 },
      { angle: 310.3, radius: 166.3, size: 1.4, tone: 'gres', opacity: 0.8, delay: 2.1, duration: 3 },
      { angle: 59.9, radius: 157.1, size: 1.3, tone: 'gres', opacity: 0.7, delay: 0.7, duration: 4.8 },
      { angle: 239.7, radius: 112.2, size: 1.4, tone: 'gres', opacity: 0.7, delay: 1.8, duration: 5.1 },
      { angle: 151.6, radius: 208.1, size: 1.7, tone: 'cuivre', opacity: 0.7, delay: 1.5, duration: 4.4 },
      { angle: 81, radius: 197.2, size: 1.7, tone: 'gres', opacity: 0.8, delay: 3.5, duration: 5 },
      { angle: 144, radius: 92.7, size: 1.1, tone: 'cuivre', opacity: 0.6, delay: 2.6, duration: 5.3 },
      { angle: 94.3, radius: 188.4, size: 1.4, tone: 'gres', opacity: 0.4, delay: 1.9, duration: 4.3 },
      { angle: 302.6, radius: 201.2, size: 1.1, tone: 'gres', opacity: 0.4, delay: 3.6, duration: 5 },
      { angle: 256.6, radius: 190.4, size: 1.7, tone: 'braise', opacity: 0.4, delay: 2.3, duration: 4 },
      { angle: 191, radius: 169.5, size: 1.1, tone: 'gres', opacity: 0.7, delay: 2.4, duration: 4.9 },
      { angle: 336.5, radius: 237.5, size: 2.6, tone: 'gres', opacity: 0.3, delay: 1.7, duration: 4 },
      { angle: 35.6, radius: 162.4, size: 1.9, tone: 'gres', opacity: 0.7, delay: 1, duration: 4.1 },
      { angle: 189.4, radius: 83.5, size: 1.1, tone: 'cuivre', opacity: 0.7, delay: 1.3, duration: 3.6 },
      { angle: 210.4, radius: 149.8, size: 1.3, tone: 'braise', opacity: 0.5, delay: 0.2, duration: 3.4 },
      { angle: 42.5, radius: 115.2, size: 1.6, tone: 'gres', opacity: 0.5, delay: 2.9, duration: 3.8 },
      { angle: 358.1, radius: 232.3, size: 2, tone: 'gres', opacity: 0.7, delay: 3.2, duration: 4.7 }
    ]
  },
  {
    id: 'd2',
    grains: [
      { angle: 56.3, radius: 170.8, size: 1.5, tone: 'gres', opacity: 0.6, delay: 1.8, duration: 4.9 },
      { angle: 86, radius: 148.3, size: 1.1, tone: 'gres', opacity: 0.3, delay: 2.3, duration: 3.1 },
      { angle: 57.8, radius: 233.4, size: 2.1, tone: 'braise', opacity: 0.4, delay: 0.2, duration: 4.1 },
      { angle: 159.9, radius: 195, size: 2.2, tone: 'braise', opacity: 0.5, delay: 1.4, duration: 3.9 },
      { angle: 115.6, radius: 150.5, size: 1.2, tone: 'gres', opacity: 0.5, delay: 2.9, duration: 5.1 },
      { angle: 184.1, radius: 182.1, size: 2.2, tone: 'gres', opacity: 0.5, delay: 1.1, duration: 2.7 },
      { angle: 111.7, radius: 242, size: 1.9, tone: 'gres', opacity: 0.3, delay: 1.8, duration: 4.8 },
      { angle: 359.2, radius: 99.5, size: 2.4, tone: 'braise', opacity: 0.6, delay: 2.1, duration: 2.9 },
      { angle: 145.9, radius: 73.9, size: 1.2, tone: 'gres', opacity: 0.7, delay: 0.8, duration: 2.5 },
      { angle: 345.2, radius: 167.2, size: 2.3, tone: 'gres', opacity: 0.5, delay: 0.1, duration: 3.7 },
      { angle: 108, radius: 185.4, size: 1, tone: 'gres', opacity: 0.5, delay: 1, duration: 5.3 },
      { angle: 319.3, radius: 211.8, size: 1.9, tone: 'gres', opacity: 0.8, delay: 1.2, duration: 2.7 },
      { angle: 210.4, radius: 127.4, size: 1.5, tone: 'gres', opacity: 0.5, delay: 2.2, duration: 3.3 },
      { angle: 260.5, radius: 153.5, size: 1.6, tone: 'gres', opacity: 0.6, delay: 2.9, duration: 4.9 },
      { angle: 130.9, radius: 102.5, size: 2.6, tone: 'braise', opacity: 0.3, delay: 2.7, duration: 3.4 },
      { angle: 337.2, radius: 57.9, size: 1.9, tone: 'cuivre', opacity: 0.6, delay: 0.5, duration: 3 },
      { angle: 92.9, radius: 195.3, size: 2.2, tone: 'braise', opacity: 0.6, delay: 1.8, duration: 4.2 },
      { angle: 96, radius: 102.2, size: 1.9, tone: 'cuivre', opacity: 0.4, delay: 1.9, duration: 3 },
      { angle: 186.5, radius: 71.1, size: 1, tone: 'gres', opacity: 0.3, delay: 2, duration: 5 },
      { angle: 220.8, radius: 133, size: 2, tone: 'cuivre', opacity: 0.4, delay: 2.8, duration: 4 },
      { angle: 330, radius: 84.8, size: 1.5, tone: 'gres', opacity: 0.7, delay: 2.3, duration: 4.4 },
      { angle: 74.3, radius: 91.2, size: 2, tone: 'gres', opacity: 0.7, delay: 0.9, duration: 3.3 },
      { angle: 343.1, radius: 101.7, size: 2.4, tone: 'braise', opacity: 0.4, delay: 0.3, duration: 3.8 },
      { angle: 84.9, radius: 106.9, size: 2.4, tone: 'braise', opacity: 0.3, delay: 2.4, duration: 4 },
      { angle: 256.3, radius: 220.9, size: 1, tone: 'cuivre', opacity: 0.4, delay: 1.2, duration: 4.3 },
      { angle: 323.8, radius: 98.5, size: 1.5, tone: 'gres', opacity: 0.7, delay: 0.1, duration: 3.6 },
      { angle: 124.4, radius: 160.4, size: 2, tone: 'gres', opacity: 0.8, delay: 2.3, duration: 2.7 },
      { angle: 66, radius: 231.8, size: 2.5, tone: 'braise', opacity: 0.4, delay: 2.4, duration: 5 },
      { angle: 207.4, radius: 214.5, size: 2.1, tone: 'cuivre', opacity: 0.5, delay: 2.5, duration: 3 },
      { angle: 287.2, radius: 199.1, size: 2.1, tone: 'gres', opacity: 0.4, delay: 3.7, duration: 2.9 },
      { angle: 129.3, radius: 216.6, size: 2.1, tone: 'gres', opacity: 0.7, delay: 2.7, duration: 2.6 },
      { angle: 194.4, radius: 158.2, size: 1.6, tone: 'gres', opacity: 0.7, delay: 1.6, duration: 4.2 },
      { angle: 324.4, radius: 63.5, size: 1.3, tone: 'braise', opacity: 0.4, delay: 0.9, duration: 2.9 },
      { angle: 94.1, radius: 134.8, size: 2.1, tone: 'gres', opacity: 0.5, delay: 2.8, duration: 5.4 },
      { angle: 110.1, radius: 56.5, size: 2.3, tone: 'gres', opacity: 0.4, delay: 0.6, duration: 2.6 },
      { angle: 236.5, radius: 57.7, size: 2, tone: 'gres', opacity: 0.4, delay: 2.7, duration: 4.7 },
      { angle: 186.2, radius: 200.1, size: 2.6, tone: 'gres', opacity: 0.4, delay: 1.3, duration: 5.1 },
      { angle: 275.4, radius: 203.9, size: 2.2, tone: 'braise', opacity: 0.6, delay: 0.6, duration: 4.6 }
    ]
  }
]
