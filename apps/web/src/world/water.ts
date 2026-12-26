/** Wind waves on open water: crest to crest in metres, turn from the wind in radians, and steepness. */
export const waveTrains = [{ length: 0.5, turn: -0.62, slope: 0.05 }, { length: 0.83, turn: 0.44, slope: 0.055 }, { length: 1.4, turn: -0.21, slope: 0.055 }, { length: 2.5, turn: 0.17, slope: 0.042 }, { length: 4.6, turn: -0.07, slope: 0.024 }]
/** Deep water carries long waves faster than short ones. Metres a second. */
export const waveSpeed = (length: number) => Math.sqrt(9.81 * length / 2 / Math.PI)
