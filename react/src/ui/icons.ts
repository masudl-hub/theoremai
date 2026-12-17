import type { IconName } from '@astryxdesign/core/Icon';
import { Spinner } from '@astryxdesign/core/Spinner';
import {
  IconActivity,
  IconAdjustmentsHorizontal,
  IconAlertTriangle,
  IconArchive,
  IconArrowBigRightLines,
  IconArrowDown,
  IconArrowLeft,
  IconArrowsDiagonal,
  IconArrowsDiagonalMinimize2,
  IconArrowsSort,
  IconArrowUp,
  IconBaselineDensityMedium,
  IconBiohazard,
  IconBolt,
  IconBrain,
  IconCalendar,
  IconCamera,
  IconCameraRotate,
  IconCheck,
  IconChecks,
  IconChevronDown,
  IconChevronLeft,
  IconChevronRight,
  IconChevronsLeft,
  IconChevronsRight,
  IconChevronUp,
  IconCircleCheck,
  IconCircleX,
  IconClock,
  IconCode,
  IconColumns,
  IconCopy,
  IconCornerDownLeft,
  IconCsv,
  IconDeviceMobile,
  IconDots,
  IconDownload,
  IconExternalLink,
  IconEye,
  IconEyeOff,
  IconFileSmile,
  IconFileText,
  IconFilter,
  IconFlame,
  IconGripVertical,
  IconHandStop,
  IconInfoCircle,
  IconInputAi,
  IconListNumbers,
  IconMathFunction,
  IconMenu2,
  IconMessage,
  IconMessageCircle,
  IconMicrophone,
  IconMicrophoneOff,
  IconMinus,
  IconPaperclip,
  IconPencil,
  IconPhone,
  IconPhoneOff,
  IconPhotoUp,
  IconPilcrow,
  IconPlayerRecordFilled,
  IconPlayerStopFilled,
  IconPlus,
  IconScissors,
  IconSearch,
  IconSend,
  IconServer,
  IconShield,
  IconStack2,
  IconSteeringWheel,
  IconSubtitles,
  IconTool,
  IconUpload,
  IconUser,
  IconVideo,
  IconVideoOff,
  IconWorld,
  IconX,
  IconZoomOut,
  type Icon as TablerIcon,
} from '@tabler/icons-react';
import {
  type ComponentType,
  createContext,
  createElement,
  type ReactNode,
  type SVGProps,
  use,
  useMemo,
} from 'react';
import { IconMcp } from './mcp-icon.tsx';

/** What Theorem passes to a glyph it draws. A host's own icon takes these. */
export type TheoremIconProps = SVGProps<SVGSVGElement> & { size?: number | string };

export type TheoremIconGlyph = ComponentType<TheoremIconProps>;

/** The glyph that draws nothing: a host gives it to a name to have no icon there. */
export const noIcon: TheoremIconGlyph = () => null;

function PillSpinner({ 'aria-label': label }: TheoremIconProps) {
  return createElement(Spinner, { size: 'sm', shade: 'inherit', 'aria-label': label });
}

/**
 * Every glyph Theorem's React draws itself, by the place it is drawn. Astryx's own components take
 * theirs from the theme (`tablerIcons` below).
 */
const DEFAULT_ICONS = {
  accessDestructive: IconFlame,
  accessReadOnly: IconEye,
  accessReadWrite: IconPencil,
  add: IconPlus,
  anotherDevice: IconDeviceMobile,
  askAddImage: IconPhotoUp,
  askLess: IconMinus,
  askMore: IconPlus,
  askPicked: IconCheck,
  attach: IconPaperclip,
  attachThisDevice: IconUpload,
  back: IconArrowLeft,
  callMessages: IconMessage,
  camera: IconCamera,
  captions: IconSubtitles,
  close: IconX,
  composerBackgroundJob: PillSpinner,
  composerStop: IconPlayerStopFilled,
  composerWorking: PillSpinner,
  copied: IconCheck,
  copy: IconCopy,
  download: IconDownload,
  edit: IconPencil,
  effort: IconBrain,
  endCall: IconPhoneOff,
  expandCall: IconArrowsDiagonal,
  flipCamera: IconCameraRotate,
  guardBlocked: IconHandStop,
  guardNoted: IconInfoCircle,
  guardRedacted: IconEyeOff,
  guardTainted: IconBiohazard,
  guardrail: IconShield,
  micOff: IconMicrophoneOff,
  micOn: IconMicrophone,
  minimizeCall: IconArrowsDiagonalMinimize2,
  model: IconInputAi,
  moveDown: IconArrowDown,
  moveUp: IconArrowUp,
  next: IconChevronRight,
  options: IconAdjustmentsHorizontal,
  paneError: IconAlertTriangle,
  previous: IconChevronLeft,
  queue: IconListNumbers,
  queueStashed: IconCornerDownLeft,
  record: IconMicrophone,
  recording: IconPlayerRecordFilled,
  remove: IconX,
  search: IconSearch,
  send: IconSend,
  sendNow: IconArrowBigRightLines,
  sendOptions: IconStack2,
  signedIn: IconCheck,
  spanError: IconAlertTriangle,
  spanHost: IconServer,
  spanMessage: IconMessageCircle,
  spanModel: IconInputAi,
  spanTheorem: IconBolt,
  spanTool: IconTool,
  spanUser: IconUser,
  splitCommas: IconCsv,
  splitCustom: IconScissors,
  splitLines: IconBaselineDensityMedium,
  splitParagraphs: IconPilcrow,
  splitWhole: IconFileText,
  startCall: IconPhone,
  stash: IconArchive,
  steer: IconSteeringWheel,
  toolAgent: IconFileSmile,
  toolFunction: IconMathFunction,
  toolHttp: IconWorld,
  toolMcp: IconMcp,
  trace: IconActivity,
  trayClosed: IconChevronUp,
  trayOpen: IconChevronDown,
  videoOff: IconVideoOff,
  videoOn: IconVideo,
  viewRendered: IconEye,
  viewSource: IconCode,
  zoomOut: IconZoomOut,
} satisfies Record<string, TheoremIconGlyph>;

export type TheoremIconName = keyof typeof DEFAULT_ICONS;

export type TheoremIconMap = Readonly<Record<TheoremIconName, TheoremIconGlyph>>;

const IconsContext = createContext<TheoremIconMap>(DEFAULT_ICONS);

/**
 * A hook the host writes: given the sites of a reply's sources, it returns each site's icon URL,
 * or undefined for a site that has none to show.
 *
 * invariant: It is called as a hook, so give one function that stays the same while mounted.
 */
export type UseCitationIcons = (sites: readonly string[]) => (site: string) => string | undefined;

// why: An icon for a site comes from a service, and which one to ask is the host's to choose.
const useNoCitationIcons: UseCitationIcons = () => () => undefined;

const CitationIconsContext = createContext<UseCitationIcons>(useNoCitationIcons);

/** The icons of these sites, from the host's hook. */
export function useCitationIcons(sites: readonly string[]): (site: string) => string | undefined {
  const useHostIcons = use(CitationIconsContext);
  return useHostIcons(sites);
}

export type TheoremIconsProviderProps = {
  /** The names to draw differently; the rest keep what the nearest provider above gives them. */
  icons?: Partial<TheoremIconMap>;
  /** Where a source's site icon comes from. Unset above and here, a source has no icon. */
  citationIcons?: UseCitationIcons;
  children: ReactNode;
};

export function TheoremIconsProvider({
  icons,
  citationIcons,
  children,
}: TheoremIconsProviderProps) {
  const above = use(IconsContext);
  const merged = useMemo(() => ({ ...above, ...icons }), [above, icons]);
  const citationsAbove = use(CitationIconsContext);
  return createElement(
    IconsContext,
    { value: merged },
    createElement(CitationIconsContext, { value: citationIcons ?? citationsAbove }, children),
  );
}

/** The glyphs in force here, for a caller that must know which one it holds. */
export function useTheoremIcons(): TheoremIconMap {
  return use(IconsContext);
}

function named(name: TheoremIconName): TheoremIconGlyph {
  return function TheoremGlyph(props: TheoremIconProps) {
    return createElement(use(IconsContext)[name], props);
  };
}

/** Each name as a component that draws whatever the host gives that name. */
export const Icons = Object.fromEntries(
  (Object.keys(DEFAULT_ICONS) as TheoremIconName[]).map((name) => [name, named(name)]),
) as TheoremIconMap;

const TABLER_BY_NAME: Record<IconName, TablerIcon> = {
  close: IconX,
  chevronDown: IconChevronDown,
  chevronLeft: IconChevronLeft,
  chevronRight: IconChevronRight,
  chevronsLeft: IconChevronsLeft,
  chevronsRight: IconChevronsRight,
  check: IconCheck,
  success: IconCircleCheck,
  error: IconCircleX,
  warning: IconAlertTriangle,
  info: IconInfoCircle,
  calendar: IconCalendar,
  clock: IconClock,
  externalLink: IconExternalLink,
  menu: IconMenu2,
  moreHorizontal: IconDots,
  search: IconSearch,
  arrowUp: IconArrowUp,
  arrowDown: IconArrowDown,
  arrowsUpDown: IconArrowsSort,
  funnel: IconFilter,
  eyeSlash: IconEyeOff,
  viewColumns: IconColumns,
  copy: IconCopy,
  checkDouble: IconChecks,
  wrench: IconTool,
  stop: IconPlayerStopFilled,
  microphone: IconMicrophone,
  upload: IconUpload,
  drag: IconGripVertical,
};

/** Astryx semantic icon registry drawn from Tabler (replaces neutral's lucide set). */
export const tablerIcons = Object.fromEntries(
  Object.entries(TABLER_BY_NAME).map(([name, Glyph]) => [
    name,
    createElement(Glyph, { size: '1em', stroke: 1.75, 'aria-hidden': true }),
  ]),
) as Record<IconName, ReactNode>;
