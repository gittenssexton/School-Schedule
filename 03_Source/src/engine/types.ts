// Core data model. All clock times are integer minutes since local midnight.
// All dates are local ISO dates (YYYY-MM-DD). Intervals are half-open [start, end).

export const MODEL_VERSION = 1;

export type BlockKind =
  | 'class'
  | 'homeroom'
  | 'lunch'
  | 'prep'
  | 'win'
  | 'recess'
  | 'meeting'
  | 'special'
  | 'passing'
  | 'arrival'
  | 'dismissal'
  | 'duty'
  | 'breakfast'
  | 'custom';

export const BLOCK_KINDS: BlockKind[] = [
  'class', 'homeroom', 'lunch', 'prep', 'win', 'recess', 'meeting',
  'special', 'passing', 'arrival', 'dismissal', 'duty', 'breakfast', 'custom',
];

/** Kinds whose minutes count as instruction by default. */
export const INSTRUCTIONAL_KINDS: BlockKind[] = ['class', 'special', 'win'];

export type PatternKind =
  | 'solid' | 'split' | 'diagonal' | 'stripes' | 'dots' | 'checker' | 'cross' | 'diamond';
export type IconKind =
  | 'none' | 'circle' | 'square' | 'triangle' | 'diamond' | 'hexagon' | 'star' | 'ring' | 'chevron' | 'cross' | 'bolt';
export type Placement = 'full' | 'band-left' | 'band-top' | 'corner';

export interface Appearance {
  primary: string;
  secondary: string;
  pattern: PatternKind;
  icon: IconKind;
  placement: Placement;
  /** 0..1 strength of the secondary pattern */
  intensity: number;
  colorOnly: boolean;
}

export type MeasurePeriod = 'day' | 'week' | 'cycle';

export interface ClassDef {
  id: string;
  name: string;
  short: string;
  kind: BlockKind;
  appearance: Appearance;
  teacherId?: string;
  minMinutes?: number;
  maxMinutes?: number;
  measure?: MeasurePeriod;
}

export interface Group {
  id: string;
  name: string;
}

export interface AvailabilityWindow {
  id: string;
  start: number;
  end: number;
  /** 1=Mon .. 7=Sun. Empty/undefined = every day. */
  weekdays?: number[];
  label: string;
}

export interface Teacher {
  id: string;
  name: string;
  unavailable: AvailabilityWindow[];
}

export type AdvanceRule = 'pause' | 'advance';

export interface Cycle {
  id: string;
  name: string;
  /** counter: advances on each counted day; weekday: day = weekday (Mon=1..) */
  kind: 'counter' | 'weekday';
  length: number;
  anchorDate: string;
  /** 1-based cycle day on anchorDate */
  anchorDay: number;
  /** Instructional weekdays (1=Mon..7=Sun) */
  weekdays: number[];
  rules: {
    weekend: AdvanceRule;
    holiday: AdvanceRule;
    snow: AdvanceRule;
    special: AdvanceRule;
  };
  dayLabels?: string[];
}

export interface RotationEntry {
  classId: string | null; // null = dropped / empty for that day
  note?: string;
}

export type BlockContent =
  | { mode: 'none' }
  | { mode: 'fixed'; classId: string }
  | { mode: 'rotation'; cycleId: string; sequence: RotationEntry[] };

export interface EmbeddedActivity {
  id: string;
  label: string;
  kind: BlockKind;
  classId?: string;
  /** minutes from parent start */
  offset: number;
  duration: number;
  /** Who this applies to (e.g. "1st Lunch" group). Blank = everyone in the block. */
  audience?: string;
  /** Optional rotation of offset by an independent cycle (custom positions). */
  offsetRotation?: { cycleId: string; offsets: number[] };
}

export interface TemplateBlock {
  id: string;
  label: string;
  kind: BlockKind;
  /** duration in minutes; 0 = point-in-time marker (e.g. "Buses 2:00") */
  duration: number;
  /** passing time before this block; undefined = model default; 0 allowed */
  passingBefore?: number;
  /** hard anchor: start fixed at anchorStart */
  locked?: boolean;
  anchorStart?: number;
  content: BlockContent;
  children: EmbeddedActivity[];
  note?: string;
}

export type TemplateSelector =
  | { kind: 'default' }
  | { kind: 'cycleDays'; cycleId: string; days: number[] }
  | { kind: 'weekdays'; days: number[] }
  | { kind: 'manual' }; // only used when chosen explicitly (special schedules)

export interface DayTemplate {
  id: string;
  name: string;
  groupId: string;
  dayStart: number;
  /** Hard stop for the day (dismissal). undefined = none */
  dayEnd?: number;
  selector: TemplateSelector;
  blocks: TemplateBlock[];
}

export type CalendarKind = 'instructional' | 'holiday' | 'snow' | 'special';

export interface CalendarEntry {
  date: string;
  kind: CalendarKind;
  note: string;
  /** explicit reset: cycleId -> day number on this date */
  cycleReset?: Record<string, number>;
  /** special days: use this template for all groups that have it, or per group via overrides */
  templateId?: string;
}

export interface DateOverride {
  id: string;
  date: string;
  groupId: string;
  note: string;
  /** a complete copy of the day, edited only for this date */
  template: DayTemplate;
}

export interface CafeteriaWindow {
  id: string;
  start: number;
  end: number;
  label: string;
}

export interface Settings {
  defaultPassing: number;
  defaultLunchMinutes: number;
  cafeteriaWindows: CafeteriaWindow[];
  /** max groups simultaneously at lunch; undefined = unlimited */
  cafeteriaCapacity?: number;
  /** extra kinds to count as instruction */
  instructionalKinds: BlockKind[];
}

/**
 * A time band laid over the schedule (e.g. breakfast in classrooms, a lunch wave, recess duty).
 * It does not move or split blocks. If `reducesInstruction` is set, overlapping minutes are
 * subtracted from the net instruction of the blocks underneath.
 */
export interface Overlay {
  id: string;
  label: string;
  kind: BlockKind;
  start: number;
  end: number;
  /** groups it applies to; empty/undefined = all groups */
  groupIds?: string[];
  /** 1=Mon..7=Sun; empty/undefined = every day */
  weekdays?: number[];
  /** optional: only on these days of a cycle */
  cycleDays?: { cycleId: string; days: number[] };
  color: string;
  reducesInstruction: boolean;
  visible: boolean;
  note?: string;
}

export interface FixtureInfo {
  source: string;
  transcribed: string;
  assumptions: string[];
  ambiguities: string[];
}

export interface Model {
  version: number;
  id: string;
  name: string;
  description?: string;
  createdAt: string;
  updatedAt: string;
  settings: Settings;
  groups: Group[];
  teachers: Teacher[];
  classes: ClassDef[];
  cycles: Cycle[];
  templates: DayTemplate[];
  calendar: CalendarEntry[];
  overrides: DateOverride[];
  overlays: Overlay[];
  fixture?: FixtureInfo;
}

// Personal plans are stored separately and never mutate a Model.
export interface LessonSegment {
  id: string;
  label: string;
  minutes: number;
  notes?: string;
}

export interface PersonalPlan {
  id: string;
  modelId: string;
  date: string;
  groupId: string;
  blockId: string;
  classId?: string;
  segments: LessonSegment[];
}

// ---------- Derived (resolved) structures ----------

export type Severity = 'error' | 'warning' | 'info';

export interface ValidationIssue {
  severity: Severity;
  rule: string;
  message: string;
  date?: string;
  groupId?: string;
  blockId?: string;
  actual?: string;
  expected?: string;
  fixes?: string[];
}

export interface ResolvedChild {
  id: string;
  label: string;
  kind: BlockKind;
  classId?: string;
  start: number;
  end: number;
  audience?: string;
}

export interface ResolvedBlock {
  id: string; // template block id
  label: string;
  kind: BlockKind;
  start: number;
  end: number;
  passingBefore: number;
  locked: boolean;
  classId: string | null;
  note?: string;
  children: ResolvedChild[];
  /** instructional minutes for the worst-case audience */
  netMinutes: number;
  /** net minutes per audience ("" = everyone) */
  netByAudience: Record<string, number>;
  /** instructional segments per audience */
  segmentsByAudience: Record<string, [number, number][]>;
}

export interface ResolvedOverlay {
  id: string;
  label: string;
  kind: BlockKind;
  start: number;
  end: number;
  color: string;
  reducesInstruction: boolean;
  visible: boolean;
  note?: string;
}

export interface ResolvedDay {
  groupId: string;
  templateId: string;
  templateName: string;
  date?: string;
  cycleDays: Record<string, number | null>;
  isOverride: boolean;
  dayStart: number;
  dayEnd?: number;
  blocks: ResolvedBlock[];
  overlays: ResolvedOverlay[];
  issues: ValidationIssue[];
}
