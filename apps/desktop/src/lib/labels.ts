import {
  AudioWaveform,
  CircleHelp,
  Ear,
  Feather,
  PowerOff,
  Sparkles,
  Waves,
  type LucideIcon,
} from "lucide-react";
import type { AncMode, EqPreset, FeatureStatus } from "./types";

export interface AncMeta {
  label: string;
  short: string;
  description: string;
  icon: LucideIcon;
}

export const ANC_META: Record<AncMode, AncMeta> = {
  off: {
    label: "Off",
    short: "Off",
    description: "Noise cancellation and transparency both off.",
    icon: PowerOff,
  },
  transparency: {
    label: "Transparency",
    short: "Transparency",
    description: "Ambient sound is passed through naturally.",
    icon: Ear,
  },
  adaptive: {
    label: "Adaptive ANC",
    short: "Adaptive",
    description: "Cancellation adapts automatically to your surroundings.",
    icon: Sparkles,
  },
  deep: {
    label: "Deep ANC",
    short: "Deep",
    description: "Maximum cancellation for noisy environments.",
    icon: Waves,
  },
  medium: {
    label: "Medium ANC",
    short: "Medium",
    description: "Balanced cancellation for everyday use.",
    icon: AudioWaveform,
  },
  light: {
    label: "Light ANC",
    short: "Light",
    description: "Gentle cancellation for quiet spaces.",
    icon: Feather,
  },
  unknown: {
    label: "Unrecognized mode",
    short: "Unknown",
    description: "The headphones reported a noise-control byte that is not in the verified table.",
    icon: CircleHelp,
  },
};

export interface EqMeta {
  label: string;
  tagline: string;
  /** Eight relative band gains in [-1, 1] used for the small curve illustration. */
  curve: number[];
}

export const EQ_META: Record<EqPreset, EqMeta> = {
  classic: {
    label: "Classic",
    tagline: "Balanced, natural reference tuning.",
    curve: [0.05, 0.1, 0.05, 0, 0, 0.02, 0.05, 0.08],
  },
  pop: {
    label: "Pop",
    tagline: "Lifted vocals and a crisp top end.",
    curve: [-0.1, 0.0, 0.25, 0.3, 0.15, 0.1, 0.2, 0.25],
  },
  bass: {
    label: "Bass",
    tagline: "Low-end weight and punch.",
    curve: [0.6, 0.5, 0.3, 0.05, -0.05, -0.05, 0, 0.05],
  },
  jazz: {
    label: "Jazz",
    tagline: "Warm mids with an open top.",
    curve: [0.15, 0.1, 0.05, 0.1, 0.15, 0.2, 0.25, 0.2],
  },
  electronic: {
    label: "Electronic",
    tagline: "Deep sub-bass and bright synth detail.",
    curve: [0.55, 0.45, 0.2, 0.0, 0.05, 0.2, 0.35, 0.3],
  },
  rock: {
    label: "Rock",
    tagline: "Punchy lows and forward guitars.",
    curve: [0.4, 0.3, 0.15, 0.1, 0.15, 0.25, 0.3, 0.25],
  },
  treble: {
    label: "Treble",
    tagline: "Emphasised clarity and air.",
    curve: [-0.25, -0.2, -0.1, 0, 0.1, 0.3, 0.5, 0.6],
  },
  classical: {
    label: "Classical",
    tagline: "Wide, even response for acoustic detail.",
    curve: [0.1, 0.05, 0.0, 0.05, 0.1, 0.15, 0.2, 0.15],
  },
  unknown: {
    label: "Unrecognized preset",
    tagline: "The headphones reported an EQ code outside the verified table.",
    curve: [0, 0, 0, 0, 0, 0, 0, 0],
  },
};

export const FEATURE_STATUS_LABEL: Record<FeatureStatus, string> = {
  verified: "Verified",
  partiallyVerified: "Hardware verification pending",
  unknown: "Unknown",
  unsupported: "Not yet supported",
};

export const FEATURE_STATUS_TONE: Record<FeatureStatus, "accent" | "info" | "neutral" | "warn"> = {
  verified: "accent",
  partiallyVerified: "info",
  unknown: "neutral",
  unsupported: "neutral",
};
