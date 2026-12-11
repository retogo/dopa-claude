// The kinds of mote that fly and fall in the layer under the interface.
export type MoteKind = 'snow' | 'rain' | 'hail' | 'leaf'

declare module 'claude-code' {
  interface PluginState {
    // `heap` is what lies piled at the window's foot: for each column, the colours of its pieces from the foot up.
    // `water` is the rain that lies there with it, in drops.
    weather: { heap: number[][]; water: number }
  }
}
