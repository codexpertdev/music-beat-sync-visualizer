export interface AudioBandEnergies {
  subBass: number;  // 20 - 60 Hz
  bass: number;     // 60 - 250 Hz
  lowMid: number;   // 250 - 500 Hz
  mid: number;      // 500 - 2000 Hz
  highMid: number;  // 2000 - 6000 Hz
  treble: number;   // 6000 - 16000 Hz
  overall: number;  // Mean spectrum energy
  rms: number;      // Time-domain root mean square amplitude
  peak: number;     // Time-domain peak amplitude
}

export interface BeatState {
  isBeat: boolean;
  beatIntensity: number;  // Decaying 0..1 envelope triggered on beat
  bassBeat: number;       // Bass-weighted beat pulse 0..1
  flux: number;           // Spectral flux energy
  bpm: number;            // Estimated tempo in BPM
  beatPhase: number;      // 0..1 rhythmic phase synced to detected BPM
  beatCount: number;      // Total detected beats
}

export interface AudioAnalysisFrame {
  timeSec: number;
  durationSec: number;
  sampleRate: number;
  fftSize: number;
  /** Normalized 0..1 magnitude bins across 0..sampleRate/2 */
  bins: Float32Array;
  /** Time-domain PCM samples normalized -1..1 */
  waveform: Float32Array;
  bands: AudioBandEnergies;
  beat: BeatState;
}

export interface EqBand {
  freq: number;
  label: string;
  gain: number; // -12 to +12 dB
}
