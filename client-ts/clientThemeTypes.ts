export type ThemeId = "original" | "spring" | "summer" | "autumn" | "winter" | "light";
export type ThemeSurface = "home" | "board" | "page";
export type ThemeTransitionOptions = { readonly animate?: boolean };

type ImageProp = "clouds" | "light" | "signature" | "weather" | "petals" | "snow" | "leaves" | "fog" | "accent";
type Weather = "fog" | "petal" | "water" | "leaves" | "snow" | "cloud";
type Building = readonly [x: number, y: number, width: number, height: number];

export interface PedestrianPoses {
  readonly poseA: string;
  readonly poseB: string;
}

export type ThemeProps = Readonly<Partial<Record<ImageProp, string>> & { pedestrians?: PedestrianPoses }>;

export interface Theme {
  readonly id: ThemeId;
  readonly name: string;
  readonly shortName: string;
  readonly description: string;
  readonly ariaLabel: string;
  readonly preview: { readonly heading: string; readonly copy: string };
  readonly scene: string;
  readonly homeScene?: string;
  readonly props: ThemeProps;
  readonly homeProps?: ThemeProps;
  readonly tokens: Readonly<Record<`--${string}`, string>>;
  readonly palette: Readonly<Partial<Record<"far" | "near" | "light", string>>>;
  readonly skyline: { readonly home: readonly Building[]; readonly board: readonly Building[] };
  readonly motion: { readonly weather: Weather; readonly durationMs: number };
}
