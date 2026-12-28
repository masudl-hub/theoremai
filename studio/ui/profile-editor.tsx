import { Badge } from '@astryxdesign/core/Badge';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { CheckboxInput } from '@astryxdesign/core/CheckboxInput';
import { CheckboxList, CheckboxListItem } from '@astryxdesign/core/CheckboxList';
import { CodeBlock } from '@astryxdesign/core/CodeBlock';
import { Collapsible, CollapsibleGroup } from '@astryxdesign/core/Collapsible';
import { ComplexSelector } from '@astryxdesign/core/ComplexSelector';
import { FileInput } from '@astryxdesign/core/FileInput';
import { HStack } from '@astryxdesign/core/HStack';
import { Icon, type IconType } from '@astryxdesign/core/Icon';
import { IconButton } from '@astryxdesign/core/IconButton';
import { List, ListItem } from '@astryxdesign/core/List';
import { NumberInput } from '@astryxdesign/core/NumberInput';
import { Popover } from '@astryxdesign/core/Popover';
import { Section } from '@astryxdesign/core/Section';
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl';
import { StackItem } from '@astryxdesign/core/Stack';
import { pixel, proportional, Table } from '@astryxdesign/core/Table';
import { Text } from '@astryxdesign/core/Text';
import { TextInput } from '@astryxdesign/core/TextInput';
import { Thumbnail } from '@astryxdesign/core/Thumbnail';
import { Token } from '@astryxdesign/core/Token';
import { Tooltip } from '@astryxdesign/core/Tooltip';
import { VStack } from '@astryxdesign/core/VStack';
import {
  IconAbc,
  IconAdjustmentsHorizontal,
  IconAlertTriangle,
  IconAlignLeft,
  IconAntennaBars1,
  IconAntennaBars2,
  IconAntennaBars3,
  IconAntennaBars4,
  IconAntennaBars5,
  IconAntennaBarsOff,
  IconArrowDown,
  IconArrowLeft,
  IconArrowUp,
  IconBan,
  IconBandage,
  IconBiohazard,
  IconBraces,
  IconBulb,
  IconBulbOff,
  IconCertificate,
  IconCheck,
  IconChevronRight,
  IconCircleDashed,
  IconClock,
  IconDatabase,
  IconDeviceDesktop,
  IconEraser,
  IconEye,
  IconEyeOff,
  IconFeather,
  IconFileOff,
  IconFilter,
  IconFlag,
  IconFlame,
  IconFlask,
  IconFold,
  IconGauge,
  IconHandOff,
  IconHandStop,
  IconHeadset,
  IconHourglass,
  IconHttpDelete,
  IconHttpGet,
  IconHttpPatch,
  IconHttpPost,
  IconHttpPut,
  IconInfoCircle,
  IconInputAi,
  IconKey,
  IconLayersUnion,
  IconLockOpen,
  IconLogin,
  IconMessage,
  IconMessageQuestion,
  IconMicrophone,
  IconPackage,
  IconPaperclip,
  IconPencil,
  IconPlayerPause,
  IconPlayerPlay,
  IconPlayerStop,
  IconPlayerTrackNext,
  IconPlugConnected,
  IconPlus,
  IconRefresh,
  IconRegex,
  IconRuler,
  IconSearch,
  IconSend,
  IconServer,
  IconShieldLock,
  IconShieldOff,
  IconShieldSearch,
  IconSquareRoundedNumber0,
  IconSquareRoundedNumber2,
  IconTextSize,
  IconTool,
  IconTrash,
  IconUser,
  IconUserCheck,
  IconWaveSine,
  IconWriting,
  IconX,
} from '@tabler/icons-react';
import {
  ATTACHMENT_ACCEPT_MIMES,
  type AuthUnauthenticatedPolicy,
  type BlockedReplyOnBlock,
  CONTINUE_STOP_KINDS,
  type ContinueStopKind,
  type CustomToolType,
  fieldMeta,
  HTTP_METHODS,
  type HttpMethod,
  IMAGE_ATTACHMENT_ACCEPT_MIMES,
  type LabelKey,
  labelDefault,
  type PartialReplyMode,
  PROFILE_HANDLE_MAX_CHARS,
  PROFILE_ID_MAX_CHARS,
  type ProfileGraphFacetId,
  profileGraphFacet,
  SPEECH_AUDIO_FORMATS,
  type StepLimitMode,
  type StudioAuthType,
  THINKING_LEVELS,
  type ThinkingLevel,
  type ToolAccess,
  type ToolBackground,
  type ToolLoadTier,
  type ToolPermission,
  VOICE_ACCEPT_MIMES,
} from '@theoremjs/agents';
import {
  BOUNDARIES,
  BOUNDARY_META,
  type Boundary,
  DETECT_ACTION_META,
  DETECT_ACTIONS,
  DETECTOR_BOUNDARIES,
  DETECTOR_GROUP_META,
  DETECTOR_GROUPS,
  DETECTOR_META,
  DETECTORS,
  type DetectAction,
  type Detector,
  type LiveSpeechMode,
  TOOL_BOUNDARIES,
  TOOL_KINDS,
} from '@theoremjs/agents/guardrails';
import { MODEL_SELECT_MIN_MODELS } from '@theoremjs/agents/interface';
import type { FieldMeta } from '@theoremjs/agents/schema';
import {
  type ContextType,
  createContext,
  type Dispatch,
  lazy,
  type ReactNode,
  type RefObject,
  type SetStateAction,
  Suspense,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import type { ListedProfileType } from '../browser.ts';
import {
  type AcceptSection,
  acceptSections,
  agentToolTarget,
  bindingSlots,
  COMPACTION_DRAFT_DEFAULTS,
  canSize,
  type DecisionDraft,
  type DecisionImageDraft,
  type DecisionQuestionDraft,
  type DecisionQuestionType,
  defaultEffortRequired,
  defaultModelRequired,
  definitionOf,
  draftAllows,
  draftKey,
  draftResendsFailedCalls,
  expandAccept,
  GOOGLE_BUILTIN_TOOLS,
  GOOGLE_IMAGE_ASPECT_RATIOS,
  GOOGLE_IMAGE_OUTPUT_MIMES,
  GOOGLE_IMAGE_RESOLUTIONS,
  GOOGLE_SPEECH_FORMATS,
  GOOGLE_SPEECH_VOICES,
  type GuardrailsDraft,
  type ImageReferenceDraft,
  INLINE_LABELS,
  type ItemRuleOnFail,
  includableFacets,
  includeFacet,
  inputLimitsRequired,
  isGoogleRoute,
  isOpenRouterRoute,
  keptLimits,
  kernelDefinitions,
  LABEL_AREAS,
  type LabelAreaPrefix,
  type LabelAudience,
  type LentKeys,
  LOCAL_PROVIDER_ID,
  labelAreaOf,
  lentCompression,
  loadTierWarning,
  MODEL_LIMITS,
  type ModelBindingDraft,
  modelRoute,
  modelSlots,
  newCriteria,
  newCriterion,
  newDecisionImage,
  newDecisionQuestion,
  newModelBinding,
  newOption,
  newOwnDetector,
  newPattern,
  newToolSpec,
  nextAccept,
  type ObservabilityDraft,
  type OptionChoiceDraft,
  type OptionDraft,
  type OutputsDraft,
  type OwnDetectorDraft,
  onStudioLocal,
  optionAt,
  optionChoices,
  type PatternDraft,
  type PatternSourceDraft,
  PROFILE_LABEL_KEYS,
  type ProtocolOptionField,
  plantsCanary,
  protocolOptionFields,
  removeModelBinding,
  STUDIO_TRACE_DESTINATION,
  type StudioDraft,
  type StudioIssue,
  type StudioProfileType,
  type StudioProvider,
  sampleToolInput,
  sectionNote,
  servedProtocols,
  servesProfileType,
  setProfileType,
  studioNetworkNote,
  studioNodeRef,
  studioRunsProvider,
  studioTaintNote,
  TIMER_MAX_MS,
  type ToolSpecDraft,
  takesContinueInstruction,
  toolSpecKeyOf,
  toolSpecNodeId,
  updateModelBinding,
  withOption,
} from '../mod.ts';
import { SECTION_HINTS } from '../section-notes.ts';
import { AddProviderButton } from './add-provider.tsx';
import {
  IconAnthropic,
  IconGoogle,
  IconOpenAi,
  IconOpenRouter,
  IconTypeSafe,
} from './brand-icons.tsx';
import {
  type Choice,
  ChoiceRow,
  EntriesRow,
  InspectorGroupTitle,
  InspectorRow,
  InspectorSection,
  JsonRow,
  LABEL_COLUMN,
  ListRow,
  NamesInput,
  NamesRow,
  NumberRow,
  OriginLine,
  OwnField,
  type Segment,
  SegmentedRow,
  SetInCode,
  SliderRow,
  SwitchRow,
  TextAreaRow,
  TextRow,
  WideRow,
} from './inspector.tsx';
import {
  GuardrailTest,
  LeavePage,
  ListBadges,
  LocalConnection,
  NodeIssues,
  QuestionLink,
  RowOrigins,
  RunsOn,
  SaidOrigin,
  useFieldStatus,
  useRowOrigin,
  type WorkspaceAgent,
  WorkspaceContext,
} from './inspector-context.ts';
import {
  CONTEXT_PLACEHOLDER,
  contextErrorOf,
  pickedValue,
  usePageValues,
} from './lib/studio-page.ts';
import { useProject } from './lib/studio-project.ts';
import {
  setToolCredential,
  subscribeToolCredentials,
  toolCredential,
} from './lib/tool-credentials.ts';
import { type ProbeResult, runToolProbe } from './lib/tool-probe.ts';
import {
  PROFILE_TYPE_ICON,
  QUESTION_TYPE_ICON,
  TOOL_TYPE_ICON,
  toolTypeIcon,
} from './lib/type-icons.ts';
import { slotDescription, useProviderModels } from './studio-connection.tsx';
import { IconTheorem } from './theorem-mark.tsx';

// The tester and its probes load when a detector's page first shows it.
const DetectorTester = lazy(() =>
  import('./guardrail-tester.tsx').then((tester) => ({ default: tester.DetectorTester })),
);

// The formatted editor and Lexical load when a prompt first shows.
const PromptRow = lazy(() =>
  import('./prompt-row.tsx').then((row) => ({ default: row.PromptRow })),
);

export type SetDraft = Dispatch<SetStateAction<StudioDraft>>;

/** The draft's sections that are one object of settings, rather than a list. */
type SettingsSection = Exclude<keyof StudioDraft, 'included' | 'modelBindings' | 'toolSpecs'>;

/** Sets fields of one section of the draft, leaving the rest as it is. */
function patch<K extends SettingsSection>(setDraft: SetDraft, key: K) {
  return (change: Partial<StudioDraft[K]>) => {
    setDraft((draft) => ({ ...draft, [key]: { ...draft[key], ...change } }));
  };
}

/** The setter `patch` returns for one section, as a section's component takes it. */
type SetSection<K extends SettingsSection> = (change: Partial<StudioDraft[K]>) => void;

const PROFILE_TYPE_SEGMENTS: Segment<StudioProfileType>[] = [
  { value: 'text', label: 'Text', icon: PROFILE_TYPE_ICON.text },
  { value: 'image', label: 'Image', icon: PROFILE_TYPE_ICON.image },
  { value: 'speech', label: 'Speech', icon: PROFILE_TYPE_ICON.speech },
  {
    value: 'transcription',
    label: 'Transcription',
    icon: PROFILE_TYPE_ICON.transcription,
  },
  { value: 'live', label: 'Live', icon: PROFILE_TYPE_ICON.live },
  { value: 'decision', label: 'Decision', icon: PROFILE_TYPE_ICON.decision },
  { value: 'embedding', label: 'Embedding', icon: PROFILE_TYPE_ICON.embedding },
  { value: 'host', label: 'Host', icon: PROFILE_TYPE_ICON.host },
];

const HISTORY_HOLDER_SEGMENTS: Segment<'host' | 'stateless' | 'provider'>[] = [
  { value: 'host', label: 'Host', icon: IconDeviceDesktop },
  { value: 'stateless', label: 'Stateless', icon: IconBan },
  { value: 'provider', label: 'Provider', icon: IconServer },
];

const CONTENT_OF_SEGMENTS: Segment<OwnDetectorDraft['contentOf']['reads']>[] = [
  {
    value: 'everything',
    label: 'All',
    icon: IconCheck,
    description: 'Every text, and what any tool makes for the person.',
  },
  {
    value: 'only',
    label: 'Only',
    icon: IconFilter,
    description: 'Only what the named tools make for the person, and no other text.',
  },
  {
    value: 'except',
    label: 'Except',
    icon: IconBan,
    description: 'Every text except what the named tools make for the person.',
  },
];

/** How the studio's own providers are named. A project's provider is named by its id. */
const PROVIDER_LABEL: Record<string, string> = {
  anthropic: 'Anthropic',
  gemini: 'Gemini',
  openrouter: 'OpenRouter',
  [LOCAL_PROVIDER_ID]: 'Local',
  typesafe: 'TypeSafe',
};

/** The mark of the service a kernel definition reaches. */
const DEFINITION_ICON: Record<string, Segment<string>['icon']> = {
  anthropic: IconAnthropic,
  gemini: IconGoogle,
  openrouter: IconOpenRouter,
  local: IconOpenAi,
  typesafe: IconTypeSafe,
};

const LEVEL_SEGMENT = {
  none: { label: 'None', icon: IconAntennaBarsOff },
  minimal: { label: 'Minimal', icon: IconAntennaBars1 },
  low: { label: 'Low', icon: IconAntennaBars2 },
  medium: { label: 'Medium', icon: IconAntennaBars3 },
  high: { label: 'High', icon: IconAntennaBars4 },
  xhigh: { label: 'Extra high', icon: IconAntennaBars5 },
  max: { label: 'Max', icon: IconFlame },
} satisfies Record<ThinkingLevel, Omit<Segment<ThinkingLevel>, 'value'>>;

const LEVEL_SEGMENTS: Segment<ThinkingLevel>[] = THINKING_LEVELS.map((value) => ({
  value,
  ...LEVEL_SEGMENT[value],
}));

/** The segment for a closed set left unset: the provider's default. */
const PROVIDER_DEFAULT = {
  value: 'default',
  label: 'Provider default',
  icon: IconCircleDashed,
} as const;

/** Thought summaries: on, off, or left to the provider (`null` in the draft). */
const SUMMARIES_SEGMENTS: Segment<'default' | 'on' | 'off'>[] = [
  PROVIDER_DEFAULT,
  { value: 'on', label: 'On', icon: IconBulb },
  { value: 'off', label: 'Off', icon: IconBulbOff },
];
/** A setting left to the provider (`null` in the draft), on, or off. */
const PROVIDER_DEFAULT_SEGMENT = { default: null, on: true, off: false } as const;

function providerDefaultSegment(value: boolean | null): keyof typeof PROVIDER_DEFAULT_SEGMENT {
  if (value === null) return 'default';
  return value ? 'on' : 'off';
}

const KIND_TITLE: Record<AcceptSection['kind'], string> = {
  image: 'Image',
  video: 'Video',
  document: 'Document',
  audio: 'Audio',
};

/** A MIME allowlist's picker: a section per media kind, its wildcard first. */
function acceptPicker(mimes: readonly string[]) {
  const sections = acceptSections(mimes);
  const options = sections.map(({ kind, wildcard, mimes: kindMimes }) => ({
    type: 'section' as const,
    title: KIND_TITLE[kind],
    options: [
      ...(wildcard ? [{ value: wildcard, description: `Every ${kind} type` }] : []),
      ...kindMimes.map((value) => ({ value })),
    ],
  }));
  return { sections, options };
}

const ATTACHMENT_PICKER = acceptPicker(ATTACHMENT_ACCEPT_MIMES);
const IMAGE_ATTACHMENT_PICKER = acceptPicker(IMAGE_ATTACHMENT_ACCEPT_MIMES);
const VOICE_PICKER = acceptPicker(VOICE_ACCEPT_MIMES);

/** The page's lent keys, while the studio runs on them. */
function useLentKeys(): LentKeys | undefined {
  const on = useContext(RunsOn);
  return on.mode === 'demo' ? on.keys : undefined;
}

/**
 * Moves a binding to another provider. It keeps its protocol where the new provider serves it, and
 * that protocol's options with it; otherwise it takes the first protocol served and starts with no
 * options. On lent keys it takes their first model there and keeps the built-ins that model may
 * use; otherwise the builder picks the model, and only Google keeps them.
 */
function reprovide(
  binding: ModelBindingDraft,
  type: ListedProfileType | 'decision',
  provider: StudioProvider,
  keys: LentKeys | undefined,
): Partial<ModelBindingDraft> {
  const served = servedProtocols(provider, type);
  const kept = !served || served.some((protocol) => protocol.id === binding.protocol);
  const protocol = kept ? binding.protocol : (served[0]?.id ?? binding.protocol);
  const apiId = keys?.models(type, provider.definition)[0]?.id ?? '';
  const allowed = new Set(
    keys
      ? keys.builtins(apiId)
      : isGoogleRoute({ protocol })
        ? GOOGLE_BUILTIN_TOOLS.map((tool) => tool.name)
        : [],
  );
  return {
    provider: provider.id,
    protocol,
    options: kept ? binding.options : {},
    apiId,
    builtInTools: binding.builtInTools.filter((id) => allowed.has(id)),
  };
}

/**
 * A type change turns on each optional section the new type brings that the old one didn't: the
 * first pick shows them all. One the author took out under the old type stays out.
 */
function withNewSections(before: StudioDraft, after: StudioDraft): StudioDraft {
  const leftOut = new Set(includableFacets(before));
  return includableFacets(after)
    .filter((facet) => !leftOut.has(facet))
    .reduce(includeFacet, after);
}

function SystemPromptSection({
  identity,
  canShowOptions,
  set,
}: {
  identity: StudioDraft['identity'];
  canShowOptions: boolean;
  set: SetSection<'identity'>;
}) {
  return (
    <InspectorSection title="System prompt" hint={SECTION_HINTS.system}>
      <OptionRows identity={identity} canShow={canShowOptions} set={set} />
      <Suspense fallback={null}>
        <PromptRow
          value={identity.system}
          options={identity.options}
          rows={PROMPT_ROWS}
          placeholder={fieldMeta('identity.system')?.unset}
          onChange={(system) => {
            set({ system });
          }}
        />
      </Suspense>
    </InspectorSection>
  );
}

/** A value's hover: what the catalog says of it, then what pressing it does here. */
const valueHint = (meta: ReturnType<typeof fieldMeta>, canUnset: boolean) => ({
  marked:
    `${meta?.doc ?? ''} The studio states this value.${canUnset ? ' Press to leave it unset.' : ''}`.trim(),
  other: `${meta?.doc ?? ''} Press to state this value.`.trim(),
});

const OPTION_FIELDS_WIDTH = 320;

/**
 * What a person or a page reads of an option, and, where the profile lets a person pick it, whether
 * they do. Its label and its values' descriptions compile with the option, wherever it goes.
 */
function OptionFields({
  option,
  canShow,
  onChange,
}: {
  option: OptionDraft;
  canShow: boolean;
  onChange: (change: Partial<OptionDraft>) => void;
}) {
  const isShown = option.isShownInChat;
  const label = {
    label: 'Label',
    value: option.label,
    placeholder: option.name.trim() || undefined,
    onChange: (next: string) => {
      onChange({ label: next });
    },
  };
  const description = (choice: OptionChoiceDraft) => ({
    label: choice.value,
    value: choice.description,
    placeholder: 'Optional',
    onChange: (next: string) => {
      onChange({
        choices: option.choices.map((each) =>
          each.key === choice.key ? { ...each, description: next } : each,
        ),
      });
    },
  });
  const descriptions = option.choices.map((choice) =>
    isShown ? (
      <TextRow
        key={choice.key}
        {...description(choice)}
        path="inputs.options.*.choices.*.description"
      />
    ) : (
      <TextRow
        key={choice.key}
        {...description(choice)}
        path="identity.options.*.choices.*.description"
      />
    ),
  );
  return (
    <VStack gap={1}>
      {canShow && (
        <SwitchRow
          label="Shown in interface"
          path="inputs.options"
          meta={fieldMeta('studio.optionShown')}
          field="options"
          value={isShown}
          onChange={(isShownInChat) => {
            onChange({ isShownInChat });
          }}
        />
      )}
      {isShown ? (
        <TextRow {...label} path="inputs.options.*.label" />
      ) : (
        <TextRow {...label} path="identity.options.*.label" />
      )}
      {descriptions.length > 0 &&
        (isShown ? (
          <WideRow
            label="Values"
            path="inputs.options.*.choices"
            isRequired={false}
            hasIssue={false}
          >
            {descriptions}
          </WideRow>
        ) : (
          <WideRow
            label="Values"
            path="identity.options.*.choices"
            isRequired={false}
            hasIssue={false}
          >
            {descriptions}
          </WideRow>
        ))}
    </VStack>
  );
}

/** One option on one row: its name, its values with the one the chat states marked, whether a person picks it, and its remove button. */
function OptionRow({
  option,
  at,
  canShow,
  stated,
  onState,
  onChange,
  onRemove,
}: {
  option: OptionDraft;
  at: number;
  canShow: boolean;
  stated: string | undefined;
  onState: (value: string) => void;
  onChange: (change: Partial<OptionDraft>) => void;
  onRemove: () => void;
}) {
  const status = useFieldStatus()('options', at);
  const row = `Option ${String(at + 1)}`;
  return (
    <HStack gap={1} vAlign="start" paddingBlockEnd={2} className="option-row">
      <StackItem size="static">
        <HStack width={LABEL_COLUMN}>
          <StackItem size="fill">
            <TextInput
              label={`${row} name`}
              isLabelHidden
              size="sm"
              status={status}
              value={option.name}
              placeholder="plan"
              onChange={(name) => {
                onChange({ name });
              }}
            />
          </StackItem>
        </HStack>
      </StackItem>
      <StackItem size="fill">
        <NamesInput
          label={`${row} values`}
          value={option.choices.map(({ value }) => value)}
          placeholder="free"
          overflow="none"
          marked={stated}
          onMark={onState}
          markHint={valueHint(
            option.isShownInChat
              ? fieldMeta('inputs.options.*.choices.*.value')
              : fieldMeta('identity.options.*.choices.*.value'),
            !option.isShownInChat,
          )}
          onChange={(values) => {
            onChange({ choices: optionChoices(values, option.choices) });
          }}
        />
      </StackItem>
      <Popover
        placement="below"
        alignment="end"
        width={OPTION_FIELDS_WIDTH}
        label={`${row} in interface`}
        content={<OptionFields option={option} canShow={canShow} onChange={onChange} />}
      >
        <IconButton
          label={`${row} ${option.isShownInChat ? 'shown' : 'not shown'} in interface`}
          tooltip={option.isShownInChat ? 'Shown in interface' : 'Not shown in interface'}
          variant="ghost"
          size="sm"
          icon={<Icon icon={IconPencil} size="sm" />}
        />
      </Popover>
      <IconButton
        label={`Remove ${row.toLowerCase()}`}
        variant="ghost"
        size="sm"
        icon={<Icon icon={IconX} size="sm" />}
        onClick={onRemove}
      />
    </HStack>
  );
}

function OptionRows({
  identity,
  canShow,
  set,
}: {
  identity: StudioDraft['identity'];
  canShow: boolean;
  set: SetSection<'identity'>;
}) {
  const { options } = identity;
  const [values, setValues] = usePageValues(useContext(WorkspaceContext)?.self ?? '');
  return (
    <WideRow label="Options" path="identity.options" isRequired={false} hasIssue={false}>
      <OwnField path="identity.options">
        {options.map((option, at) => (
          <OwnField
            key={option.key}
            path={option.isShownInChat ? 'inputs.options' : 'identity.options'}
          >
            <OptionRow
              option={option}
              at={at}
              canShow={canShow}
              stated={pickedValue(
                option.choices.map(({ value }) => value),
                values.options[option.name],
                option.isShownInChat,
              )}
              onState={(value) => {
                const { [option.name]: stated, ...rest } = values.options;
                const isUnpick = stated === value && !option.isShownInChat;
                setValues({
                  ...values,
                  options: isUnpick ? rest : { ...rest, [option.name]: value },
                });
              }}
              onChange={(change) => {
                set({
                  options: options.map((each) =>
                    each.key === option.key ? { ...each, ...change } : each,
                  ),
                });
              }}
              onRemove={() => {
                set({ options: options.filter((each) => each.key !== option.key) });
              }}
            />
          </OwnField>
        ))}
        <HStack>
          <Button
            label="Add option"
            tooltip="A named value that lines of the prompt can read and print"
            variant="ghost"
            size="sm"
            icon={<Icon icon={IconPlus} size="sm" />}
            onClick={() => {
              set({ options: [...options, newOption()] });
            }}
          />
        </HStack>
      </OwnField>
    </WideRow>
  );
}

function IdentityEditor({ draft, setDraft }: { draft: StudioDraft; setDraft: SetDraft }) {
  const keys = useLentKeys();
  const { identity } = draft;
  const set = patch(setDraft, 'identity');
  return (
    <>
      <InspectorSection title="Profile" hint={SECTION_HINTS.profile}>
        <TextRow
          label="Id"
          path="profile.id"
          field="agentId"
          value={identity.agentId}
          placeholder="my.agent"
          maxLength={PROFILE_ID_MAX_CHARS}
          onChange={(agentId) => {
            set({ agentId });
          }}
        />
        <SegmentedRow
          label="Type"
          path="profile.type"
          field="profileType"
          value={identity.profileType}
          segments={PROFILE_TYPE_SEGMENTS}
          onChange={(type) => {
            if (type)
              setDraft((current) => withNewSections(current, setProfileType(current, type, keys)));
          }}
        />
        {/* A host runs no model: nothing speaks, so it has no handle. */}
        {identity.profileType !== 'host' && (
          <TextRow
            label="Handle"
            path="identity.handle"
            field="handle"
            value={identity.handle}
            placeholder="agent"
            maxLength={PROFILE_HANDLE_MAX_CHARS}
            onChange={(handle) => {
              set({ handle });
            }}
          />
        )}
      </InspectorSection>
      {identity.profileType !== 'speech' &&
        identity.profileType !== 'transcription' &&
        identity.profileType !== 'decision' &&
        identity.profileType !== 'host' && (
          <SystemPromptSection
            identity={identity}
            canShowOptions={draftAllows(draft, 'inputs.options')}
            set={set}
          />
        )}
    </>
  );
}

/** The policy every model of the profile shares: default, switching, steps, and key slots. */
function ModelPolicySection({
  draft,
  type,
  set,
}: {
  draft: StudioDraft;
  type: ListedProfileType;
  set: SetSection<'models'>;
}) {
  const { models } = draft;
  return (
    <InspectorSection title="Policy" hint={SECTION_HINTS.modelPolicy}>
      <ChoiceRow
        label="Default"
        path="profile.defaultModel"
        field="defaultModel"
        value={models.defaultModel}
        isRequired={defaultModelRequired(draft)}
        options={draft.modelBindings.map((binding) => binding.modelId)}
        onChange={(defaultModel) => {
          set({ defaultModel });
        }}
      />
      <SwitchRow
        label="Switching"
        path="profile.allowModelSelect"
        field="allowModelSelect"
        value={models.allowModelSelect}
        isDisabled={draft.modelBindings.length < MODEL_SELECT_MIN_MODELS}
        disabledMessage="Add a second model to let people switch."
        onChange={(allowModelSelect) => {
          set({ allowModelSelect });
        }}
      />
      {type !== 'embedding' && (
        <>
          <SegmentedRow<'host' | 'stateless' | 'provider'>
            label="Conversation history kept by"
            path="providerContinuation.history"
            field="providerHistory"
            value={models.providerHistory ?? 'host'}
            segments={HISTORY_HOLDER_SEGMENTS}
            onChange={(providerHistory) => {
              set({ providerHistory });
            }}
          />
          {draftAllows(draft, 'profile.maxSteps') && (
            <NumberRow
              label="Max steps"
              path="profile.maxSteps"
              units="steps"
              field="maxSteps"
              value={models.maxSteps}
              min={1}
              isIntegerOnly
              onChange={(maxSteps) => {
                set({ maxSteps });
              }}
            />
          )}
        </>
      )}
      <SlotRow
        label="Key slot"
        path="models.*.keySlot"
        field="key"
        value={models.key}
        onChange={(key) => {
          set({ key });
        }}
      />
      <SlotRow
        label="Fallback slot"
        path="models.*.fallbackKeySlot"
        field="fallbackKey"
        value={models.fallbackKey ?? ''}
        onChange={(fallbackKey) => {
          set({ fallbackKey });
        }}
      />
    </InspectorSection>
  );
}

function ModelsEditor({
  draft,
  setDraft,
  onSelect,
}: {
  draft: StudioDraft;
  setDraft: SetDraft;
  onSelect: (id: string) => void;
}) {
  const set = patch(setDraft, 'models');
  const start = useLentKeys()?.start;
  const { open, show, frame } = usePageSwap<string>();
  const binding = open
    ? draft.modelBindings.find((candidate) => candidate.key === open)
    : undefined;
  const backToModels = () => {
    show(null);
  };
  const openBinding = (id: string) => {
    if (id === 'models') {
      backToModels();
      return;
    }
    const key = id.startsWith('modelBinding:') ? id.slice('modelBinding:'.length) : id;
    if (draft.modelBindings.some((candidate) => candidate.key === key)) {
      show(key);
      return;
    }
    onSelect(id);
  };
  const addModel = () => {
    const next = newModelBinding(draft, start);
    setDraft((current) => ({ ...current, modelBindings: [...current.modelBindings, next] }));
    show(next.key);
  };
  if (binding) {
    const title = binding.modelId.trim() || 'Unnamed model';
    return frame(
      binding.key,
      <>
        <PageHeader title={title} back="Back to models" onBack={backToModels} />
        {draft.identity.profileType === 'decision' ? (
          <DecisionModelEditor draft={draft} setDraft={setDraft} bindingKey={binding.key} />
        ) : (
          <ModelBindingEditor
            draft={draft}
            setDraft={setDraft}
            bindingKey={binding.key}
            onSelect={openBinding}
          />
        )}
      </>,
    );
  }
  return frame(
    'list',
    <>
      <InspectorSection
        note={
          draft.identity.profileType === 'decision'
            ? sectionNote('models.decision')
            : sectionNote('models')
        }
      >
        {draft.modelBindings.length > 0 && (
          <List density="compact">
            {draft.modelBindings.map((row) => (
              <ListItem
                key={row.key}
                label={row.modelId.trim() || 'Unnamed model'}
                description={[row.provider, row.apiId].filter(Boolean).join(' · ') || undefined}
                startContent={<Icon icon={IconInputAi} size="sm" color="secondary" />}
                onClick={() => {
                  show(row.key);
                }}
              />
            ))}
          </List>
        )}
        <Button
          label="Add model"
          variant="ghost"
          size="sm"
          icon={<Icon icon={IconPlus} size="sm" />}
          isDisabled={draft.identity.profileType === 'decision' && draft.modelBindings.length >= 1}
          onClick={addModel}
        />
      </InspectorSection>
      {draft.identity.profileType !== 'decision' && (
        <ModelPolicySection
          draft={draft}
          type={bindingProfileType(draft.identity.profileType)}
          set={set}
        />
      )}
    </>,
  );
}

/** A decision binding's wire model: picked from the demo's list, typed outside the demo. */
function DecisionApiModelRow({
  binding,
  definition,
  set,
}: {
  binding: ModelBindingDraft;
  definition: string | undefined;
  set: SetBinding;
}) {
  const keys = useLentKeys();
  if (!keys)
    return (
      <TextRow
        label="API model"
        path="models.*.apiId"
        field="apiId"
        value={binding.apiId}
        isRequired
        onChange={(apiId) => {
          set({ apiId });
        }}
      />
    );
  return (
    <ChoiceRow
      label="API model"
      path="models.*.apiId"
      field="apiId"
      value={binding.apiId}
      options={keys.models('decision', definition).map((model) => ({
        value: model.id,
        label: model.label,
        description: model.id,
      }))}
      onChange={(apiId) => {
        set({ apiId });
      }}
    />
  );
}

/** Decision model binding, using the same provider and API id rows as other models. */
function DecisionModelEditor({
  draft,
  setDraft,
  bindingKey,
}: {
  draft: StudioDraft;
  setDraft: SetDraft;
  bindingKey: string;
}) {
  const keys = useLentKeys();
  const binding = draft.modelBindings.find((candidate) => candidate.key === bindingKey);
  if (!binding) return null;
  const set = (change: Partial<ModelBindingDraft>) => {
    setDraft((current) => updateModelBinding(current, bindingKey, change));
  };
  return (
    <InspectorSection title="Decision model" note={sectionNote('decisionModel')}>
      <TextRow
        label="Id"
        path="models.*"
        meta={fieldMeta('studio.modelId')}
        field="modelId"
        value={binding.modelId}
        isRequired
        onChange={(modelId) => {
          set({ modelId });
        }}
      />
      <ProviderRow providers={draft.providers} binding={binding} type="decision" set={set} />
      <ProtocolRow providers={draft.providers} binding={binding} type="decision" set={set} />
      <DecisionApiModelRow
        binding={binding}
        definition={definitionOf(draft.providers, binding.provider)}
        set={set}
      />
      <ProtocolOptionRows providers={draft.providers} binding={binding} type="decision" set={set} />
      <SlotRow
        label="Key slot"
        path="models.*.keySlot"
        value={draft.models.key}
        onChange={(key) => {
          setDraft((current) => ({ ...current, models: { ...current.models, key } }));
        }}
      />
      <NumberRow
        label="Timeout"
        path="models.*.timeoutMs"
        units="ms"
        field="timeoutMs"
        value={binding.timeoutMs}
        min={1}
        max={keys?.decision.timeoutMs}
        isIntegerOnly
        onChange={(timeoutMs) => {
          set({ timeoutMs });
        }}
      />
    </InspectorSection>
  );
}

function LimitsSection({ binding, set }: { binding: ModelBindingDraft; set: SetBinding }) {
  return (
    <InspectorSection title="Limits" path="models.*.limits">
      {MODEL_LIMITS.map(({ name, label, units, isTimer }) => (
        <NumberRow
          key={name}
          label={label}
          path={`models.*.limits.${name}`}
          units={units}
          field={`limits.${name}`}
          value={binding.limits?.[name] ?? null}
          min={1}
          max={isTimer ? TIMER_MAX_MS : undefined}
          isIntegerOnly
          onChange={(value) => {
            set({ limits: { ...binding.limits, [name]: value } });
          }}
        />
      ))}
    </InspectorSection>
  );
}

/** A key slot, chosen from the slots the keys panel holds; each says which service its key is for. */
export function SlotRow({
  label,
  path,
  meta,
  field,
  value,
  isRequired,
  given,
  onChange,
}: {
  label: string;
  path: string;
  /** What describes it, for a slot the catalog has no entry for at `path`. */
  meta?: FieldMeta;
  field?: string;
  value: string;
  isRequired?: boolean;
  /** The slot the model reads while this is blank: its provider's. */
  given?: string;
  onChange: (slot: string) => void;
}) {
  const connection = useContext(LocalConnection);
  const hint = given ? `${given}, from its provider` : undefined;
  if (!connection)
    return (
      <TextRow
        label={label}
        path={path}
        meta={meta}
        field={field}
        value={value}
        isRequired={isRequired}
        hint={hint}
        onChange={onChange}
      />
    );
  // A slot the profile names but the panel doesn't hold yet stays choosable.
  const slots =
    value && !connection.slots.includes(value) ? [...connection.slots, value] : connection.slots;
  return (
    <ChoiceRow
      label={label}
      path={path}
      meta={meta}
      field={field}
      value={value}
      isRequired={isRequired}
      options={slots.map((slot) => ({
        value: slot,
        label: slot,
        description: slotDescription(connection.vault[slot]),
      }))}
      emptyText="Add a key under Keys first."
      placeholder={hint}
      onChange={onChange}
    />
  );
}

/**
 * The provider's model, picked from what it lists for this profile type with the key in the
 * model's slot. Until there is a list (a Gemini model with no key, or a list that failed), the id
 * is typed.
 */
function ProviderModelRow({
  definition,
  type,
  slot,
  value,
  onChange,
}: {
  definition: string | undefined;
  type: ListedProfileType;
  slot: string;
  value: string;
  onChange: (apiId: string) => void;
}) {
  const connection = useContext(LocalConnection);
  const listed = definition === 'gemini' || definition === 'openrouter' ? definition : undefined;
  const models = useProviderModels(listed, type, slot ? connection?.vault[slot] : undefined);
  if (models.status === 'idle' || models.status === 'error')
    return (
      <TextRow
        label="API model"
        path="models.*.apiId"
        field="apiId"
        value={value}
        isRequired
        placeholder={listed === 'gemini' ? 'Choose a key to list models' : 'Provider model id'}
        status={models.status === 'error' ? { type: 'error', message: models.error } : undefined}
        onChange={onChange}
      />
    );
  const options = models.models.map((model) => ({
    value: model.id,
    label: model.label,
    description: model.id,
  }));
  return (
    <ChoiceRow
      label="API model"
      path="models.*.apiId"
      field="apiId"
      value={value}
      options={options}
      isLoading={models.status === 'loading'}
      emptyText={`No ${type} models listed.`}
      hasSearch
      isRequired
      onChange={onChange}
    />
  );
}

type LocalConnectionValue = NonNullable<ContextType<typeof LocalConnection>>;

/** The profile type a model runs as: a decision has its own binding editor; a host has no model. */
function bindingProfileType(chosen: StudioDraft['identity']['profileType']): ListedProfileType {
  return chosen && chosen !== 'decision' && chosen !== 'host' ? chosen : 'text';
}

/** A provider's segment, disabled with the reason when the studio can't run it here. */
function providerSegment(
  provider: StudioProvider,
  type: ListedProfileType | 'decision',
  on: ContextType<typeof RunsOn>,
  inProject: boolean,
): Segment<string> {
  const local = onStudioLocal(provider.id, inProject);
  return {
    value: provider.id,
    label: PROVIDER_LABEL[provider.id] ?? provider.id,
    icon: local ? IconDeviceDesktop : (DEFINITION_ICON[provider.definition] ?? IconServer),
    isDisabled: !studioRunsProvider(type, provider, local ? { mode: 'local' } : on),
    disabledMessage:
      on.mode === 'demo' && !local
        ? 'Add your own key under Keys to use it.'
        : `It doesn't run ${type} agents.`,
  };
}

/** Past this many providers, the row is a dropdown: more icons are too small to tell apart. */
const MOST_PROVIDER_SEGMENTS = 4;

/** The workspace's providers that serve this kind of agent, each enabled only where the studio runs it. */
function ProviderRow({
  providers,
  binding,
  type,
  set,
}: {
  providers: readonly StudioProvider[];
  binding: ModelBindingDraft;
  type: ListedProfileType | 'decision';
  set: SetBinding;
}) {
  const on = useContext(RunsOn);
  const keys = on.mode === 'demo' ? on.keys : undefined;
  const inProject = useProject() !== null;
  const add = useContext(WorkspaceContext)?.addProvider;
  const serving = providers.filter(
    (provider) => provider.id === binding.provider || servesProfileType(provider, type),
  );
  // A new provider starts on the definition of the one the model is on, so the model keeps its API id.
  const now = providers.find((provider) => provider.id === binding.provider)?.definition;
  const serves = kernelDefinitions().filter((definition) =>
    servesProfileType({ id: definition, definition }, type),
  );
  const definitions =
    now && serves.includes(now)
      ? [now, ...serves.filter((definition) => definition !== now)]
      : serves;
  return (
    <SegmentedRow<string>
      label="Provider"
      path="models.*.provider"
      field="provider"
      value={binding.provider}
      segments={serving.map((provider) => providerSegment(provider, type, on, inProject))}
      selectorPast={MOST_PROVIDER_SEGMENTS}
      onChange={(id) => {
        const provider = providers.find((each) => each.id === id);
        if (provider) set(reprovide(binding, type, provider, keys));
      }}
      trailing={
        add && (
          <AddProviderButton
            isCompact
            taken={providers.map((provider) => provider.id)}
            definitions={definitions}
            // The model moves to it, and its editor opens for what it connects with.
            onAdd={(provider) => {
              set(reprovide(binding, type, provider, keys));
              add(provider);
            }}
          />
        )
      }
    />
  );
}

/**
 * A local model's endpoint, with help when the page's origin can't reach it. It is the tab's
 * connection, so changing it leaves the profile's model as it is: a model the new endpoint does
 * not list shows as not in the list.
 */
function LocalEndpointRows() {
  const localConnection = useContext(LocalConnection);
  if (!localConnection) return null;
  const failed = localConnection.localModels.status === 'error';
  return (
    <>
      <TextRow
        label="Endpoint"
        path="local.baseUrl"
        value={localConnection.local.baseUrl}
        placeholder="http://127.0.0.1:11434"
        status={
          failed ? { type: 'error', message: localConnection.localModels.error ?? '' } : undefined
        }
        onChange={(baseUrl) => {
          localConnection.setLocal((current) => ({ ...current, baseUrl }));
        }}
      />
      {failed && !isLocalPage() && <LocalOriginHelp />}
    </>
  );
}

/** A hosted model's key slot and fallback slot; left blank, each is the one its provider gives. */
function KeySlotRows({
  providers,
  binding,
  set,
}: {
  providers: readonly StudioProvider[];
  binding: ModelBindingDraft;
  set: SetBinding;
}) {
  const given = modelSlots(providers, { provider: binding.provider });
  return (
    <>
      <SlotRow
        label="Key slot"
        path="models.*.keySlot"
        field="keySlot"
        given={given.keySlot}
        value={binding.keySlot ?? ''}
        onChange={(keySlot) => {
          set({ keySlot });
        }}
      />
      <SlotRow
        label="Fallback slot"
        path="models.*.fallbackKeySlot"
        field="fallbackKeySlot"
        given={given.fallbackKeySlot}
        value={binding.fallbackKeySlot ?? ''}
        onChange={(fallbackKeySlot) => {
          set({ fallbackKeySlot });
        }}
      />
    </>
  );
}

/** A local model, picked from what the endpoint lists, or typed while the endpoint lists nothing. */
function LocalApiModelRow({
  binding,
  localConnection,
  set,
}: {
  binding: ModelBindingDraft;
  localConnection: LocalConnectionValue;
  set: SetBinding;
}) {
  const { status } = localConnection.localModels;
  const onChange = (apiId: string) => {
    set({ apiId });
  };
  if (status === 'idle' || status === 'error')
    return (
      <TextRow
        label="API model"
        path="models.*.apiId"
        field="apiId"
        value={binding.apiId}
        isRequired
        placeholder="Local model id"
        status={
          status === 'error'
            ? {
                type: 'error',
                message: "Can't reach the endpoint. Start it to list its models, or type the id.",
              }
            : undefined
        }
        onChange={onChange}
      />
    );
  return (
    <ChoiceRow
      label="API model"
      path="models.*.apiId"
      field="apiId"
      value={binding.apiId}
      options={localConnection.localModels.ids}
      isLoading={status === 'loading'}
      emptyText="This server has no models."
      hasSearch
      isRequired
      onChange={onChange}
    />
  );
}

/** A model the lent keys offer here; built-ins the model may not use on them are dropped. */
function LentApiModelRow({
  binding,
  type,
  definition,
  keys,
  set,
}: {
  binding: ModelBindingDraft;
  type: ListedProfileType;
  definition: string | undefined;
  keys: LentKeys;
  set: SetBinding;
}) {
  return (
    <ChoiceRow
      label="API model"
      path="models.*.apiId"
      field="apiId"
      value={binding.apiId}
      options={keys.models(type, definition).map((model) => ({
        value: model.id,
        label: model.label,
        description: model.id,
      }))}
      onChange={(apiId) => {
        const allowed = new Set(keys.builtins(apiId));
        set({ apiId, builtInTools: binding.builtInTools.filter((id) => allowed.has(id)) });
      }}
    />
  );
}

/** The model's API id: from the local endpoint, the lent keys' list, or the provider's list. */
function ApiModelRow({
  draft,
  binding,
  type,
  set,
}: {
  draft: StudioDraft;
  binding: ModelBindingDraft;
  type: ListedProfileType;
  set: SetBinding;
}) {
  const keys = useLentKeys();
  const localConnection = useContext(LocalConnection);
  const inProject = useProject() !== null;
  const { definition } = modelRoute(draft.providers, type, binding);
  if (onStudioLocal(binding.provider, inProject) && localConnection)
    return <LocalApiModelRow binding={binding} localConnection={localConnection} set={set} />;
  if (keys)
    return (
      <LentApiModelRow
        binding={binding}
        type={type}
        definition={definition}
        keys={keys}
        set={set}
      />
    );
  return (
    <ProviderModelRow
      definition={definition}
      type={type}
      slot={bindingSlots(draft, binding).keySlot ?? ''}
      value={binding.apiId}
      onChange={(apiId) => {
        set({ apiId });
      }}
    />
  );
}

/** Whether a local model may call the project's remote tools. */
function RemoteToolsRow() {
  const localConnection = useContext(LocalConnection);
  if (!localConnection) return null;
  return (
    <SwitchRow
      label="Remote tools"
      path="studio.remoteTools"
      value={localConnection.remoteTools}
      onChange={localConnection.setRemoteTools}
    />
  );
}

/**
 * The protocol the model is spoken to in, picked from those its provider serves for this kind of
 * agent. Shown when there is a choice, or when the model names one the provider doesn't serve; a
 * provider from a project's own definition takes the protocol typed.
 */
function ProtocolRow({
  providers,
  binding,
  type,
  set,
}: {
  providers: readonly StudioProvider[];
  binding: ModelBindingDraft;
  type: ListedProfileType | 'decision';
  set: SetBinding;
}) {
  const provider = providers.find((each) => each.id === binding.provider);
  const served = provider && servedProtocols(provider, type);
  if (!served)
    return (
      <TextRow
        label="Protocol"
        path="models.*.protocol"
        field="protocol"
        value={binding.protocol}
        isRequired
        onChange={(protocol) => {
          set({ protocol, options: {} });
        }}
      />
    );
  if (served.length === 1 && served[0]?.id === binding.protocol) return null;
  return (
    <ChoiceRow
      label="Protocol"
      path="models.*.protocol"
      field="protocol"
      value={binding.protocol}
      options={served.map((protocol) => ({
        value: protocol.id,
        label: protocol.name,
        description: protocol.description,
      }))}
      isRequired
      onChange={(protocol) => {
        if (protocol !== binding.protocol) set({ protocol, options: {} });
      }}
    />
  );
}

/** The protocol's own options, a row per setting its schema describes; a provider of the project's own leaves them to code. */
function ProtocolOptionRows({
  providers,
  binding,
  type,
  set,
}: {
  providers: readonly StudioProvider[];
  binding: ModelBindingDraft;
  type: ListedProfileType | 'decision';
  set: SetBinding;
}) {
  const protocol = protocolOf(providers, binding, type);
  if (!protocol) return null;
  return (
    <>
      {protocolOptionFields(protocol, binding).map((option) => (
        <ProtocolOptionRow key={option.path} option={option} binding={binding} set={set} />
      ))}
    </>
  );
}

/** The protocol `binding` is spoken to in, where its provider is one of the kernel's own and serves it. */
function protocolOf(
  providers: readonly StudioProvider[],
  binding: ModelBindingDraft,
  type: ListedProfileType | 'decision',
) {
  const provider = providers.find((each) => each.id === binding.provider);
  return provider && servedProtocols(provider, type)?.find((each) => each.id === binding.protocol);
}

/** A model's protocol options, as a section of their own, named for the protocol. */
function ProtocolOptionsSection({
  providers,
  binding,
  type,
  set,
}: {
  providers: readonly StudioProvider[];
  binding: ModelBindingDraft;
  type: ListedProfileType;
  set: SetBinding;
}) {
  const protocol = protocolOf(providers, binding, type);
  if (!protocol || protocolOptionFields(protocol, binding).length === 0) return null;
  return (
    <InspectorSection title={protocol.name} path="models.*.options">
      <ProtocolOptionRows providers={providers} binding={binding} type={type} set={set} />
    </InspectorSection>
  );
}

/** What a boolean option takes: left out, which does what its protocol says in `unset`, on, or off. */
function optionSwitchSegments(unset: string | undefined): Segment<'default' | 'on' | 'off'>[] {
  return [
    { ...PROVIDER_DEFAULT, label: 'Left out', description: unset },
    { value: 'on', label: 'On', icon: IconCheck },
    { value: 'off', label: 'Off', icon: IconX },
  ];
}

/** One protocol option, edited by the row its kind takes. */
function ProtocolOptionRow({
  option,
  binding,
  set,
}: {
  option: ProtocolOptionField;
  binding: ModelBindingDraft;
  set: SetBinding;
}) {
  const value = optionAt(binding.options, option.path);
  const field = `options.${option.path}`;
  const write = (next: string | number | boolean | string[] | undefined) => {
    set({ options: withOption(binding.options, option.path, next) });
  };
  const common = {
    label: option.label,
    path: `models.*.options.${option.path}`,
    meta: option.meta,
    field,
  };
  switch (option.kind) {
    case 'boolean':
      return (
        <SegmentedRow<'default' | 'on' | 'off'>
          {...common}
          value={value === undefined ? 'default' : value ? 'on' : 'off'}
          segments={optionSwitchSegments(option.meta.unset)}
          onChange={(segment) => {
            write(segment === 'default' ? undefined : segment === 'on');
          }}
        />
      );
    case 'choice':
      return (
        <ChoiceRow<string>
          {...common}
          value={
            option.choiceType === 'number' && typeof value === 'number'
              ? String(value)
              : typeof value === 'string'
                ? value
                : ''
          }
          options={option.choices ?? []}
          hasHoverDescriptions
          onChange={(next) => {
            write(next ? (option.choiceType === 'number' ? Number(next) : next) : undefined);
          }}
        />
      );
    case 'number':
      return (
        <NumberRow
          {...common}
          value={typeof value === 'number' ? value : null}
          onChange={(next) => {
            write(next ?? undefined);
          }}
        />
      );
    case 'names':
      return (
        <NamesRow
          {...common}
          value={Array.isArray(value) ? value.filter((name) => typeof name === 'string') : []}
          onChange={(next) => {
            write(next.length ? next : undefined);
          }}
        />
      );
    case 'text':
      return (
        <TextRow
          {...common}
          value={typeof value === 'string' ? value : ''}
          onChange={(next) => {
            write(next || undefined);
          }}
        />
      );
  }
}

/** A Google model's built-ins: on lent keys, those its model may use on them. */
function BuiltinsRow({ binding, set }: { binding: ModelBindingDraft; set: SetBinding }) {
  const keys = useLentKeys();
  const builtins = keys
    ? [...keys.builtins(binding.apiId)]
    : GOOGLE_BUILTIN_TOOLS.map((tool) => tool.name);
  return (
    <ListRow
      label="Built-ins"
      path="models.*.builtInTools"
      field="builtInTools"
      value={binding.builtInTools}
      options={builtins}
      onChange={(builtInTools) => {
        set({ builtInTools });
      }}
    />
  );
}

/** Which model the binding runs: its id, transport, key slots, and API model. */
function ModelSection({
  draft,
  binding,
  type,
  set,
}: {
  draft: StudioDraft;
  binding: ModelBindingDraft;
  type: ListedProfileType;
  set: SetBinding;
}) {
  const google = isGoogleRoute(modelRoute(draft.providers, type, binding));
  const local = onStudioLocal(binding.provider, useProject() !== null);
  return (
    <InspectorSection path="models.*">
      <TextRow
        label="Id"
        path="models.*"
        meta={fieldMeta('studio.modelId')}
        field="modelId"
        // A model\'s id is its key in the profile\'s models, so it can\'t be left out.
        isRequired
        value={binding.modelId}
        placeholder="fast"
        onChange={(modelId) => {
          set({ modelId });
        }}
      />
      <ProviderRow providers={draft.providers} binding={binding} type={type} set={set} />
      <ProtocolRow providers={draft.providers} binding={binding} type={type} set={set} />
      {local ? (
        <LocalEndpointRows />
      ) : (
        <KeySlotRows providers={draft.providers} binding={binding} set={set} />
      )}
      <ApiModelRow draft={draft} binding={binding} type={type} set={set} />

      {local && type !== 'embedding' && <RemoteToolsRow />}

      {google && type !== 'embedding' && <BuiltinsRow binding={binding} set={set} />}
    </InspectorSection>
  );
}

/** How the model generates: its output cap, temperature, and summaries. */
function GenerationSection({ binding, set }: { binding: ModelBindingDraft; set: SetBinding }) {
  return (
    <InspectorSection title="Generation" hint={SECTION_HINTS.generation}>
      <NumberRow
        label="Max output"
        path="models.*.maxOutputTokens"
        units="tokens"
        field="maxOutputTokens"
        value={binding.maxOutputTokens}
        min={1}
        isIntegerOnly
        onChange={(maxOutputTokens) => {
          set({ maxOutputTokens });
        }}
      />
      <NumberRow
        label="Temperature"
        path="models.*.temperature"
        field="temperature"
        value={binding.temperature}
        min={0}
        step={0.1}
        onChange={(temperature) => {
          set({ temperature });
        }}
      />
      <SegmentedRow
        label="Summaries"
        path="models.*.summaries"
        value={providerDefaultSegment(binding.summaries)}
        segments={SUMMARIES_SEGMENTS}
        onChange={(segment) => {
          set({ summaries: PROVIDER_DEFAULT_SEGMENT[segment] });
        }}
      />
    </InspectorSection>
  );
}

type SetEfforts = (
  efforts: ModelBindingDraft['efforts'],
  renamed?: { from: string; to: string },
) => void;

/** One effort: its alias, a remove button, and its level. */
function EffortRow({
  efforts,
  index,
  setEfforts,
}: {
  efforts: ModelBindingDraft['efforts'];
  index: number;
  setEfforts: SetEfforts;
}) {
  const statusAt = useFieldStatus();
  const status = statusAt('efforts', index);
  const effort = efforts[index];
  return (
    <VStack gap={3}>
      <InspectorRow
        label={`Effort ${String(index + 1)}`}
        path="models.*.efforts"
        meta={fieldMeta('studio.effortAlias')}
        hasIssue={status !== undefined}
      >
        <StackItem size="fill">
          <TextInput
            label={`Effort ${String(index + 1)} alias`}
            isLabelHidden
            size="sm"
            status={status}
            value={effort.alias}
            placeholder="Alias"
            onChange={(alias) => {
              setEfforts(
                efforts.map((e, i) => (i === index ? { ...e, alias } : e)),
                { from: effort.alias, to: alias },
              );
            }}
          />
        </StackItem>
        <IconButton
          label={`Remove effort ${String(index + 1)}`}
          variant="ghost"
          size="sm"
          icon={<Icon icon={IconX} size="sm" />}
          onClick={() => {
            setEfforts(efforts.filter((_, i) => i !== index));
          }}
        />
      </InspectorRow>
      <SegmentedRow
        label="Level"
        path="models.*.efforts.*"
        value={effort.level}
        segments={LEVEL_SEGMENTS}
        onChange={(level) => {
          setEfforts(efforts.map((e, i) => (i === index ? { ...e, level } : e)));
        }}
      />
    </VStack>
  );
}

/** The model's named efforts, its default effort, and whether people can switch. */
function EffortsSection({ binding, set }: { binding: ModelBindingDraft; set: SetBinding }) {
  const aliases = binding.efforts.map((effort) => effort.alias).filter(Boolean);
  /**
   * Sets the efforts and keeps the settings that depend on them valid: the default follows its
   * alias through a rename (`renamed`) and is cleared when the alias goes, and effort switching
   * turns off below two aliases, where its switch is disabled and couldn't be turned off.
   */
  const setEfforts: SetEfforts = (efforts, renamed) => {
    const next = new Set(efforts.map((effort) => effort.alias).filter(Boolean));
    const defaultEffort =
      renamed && binding.defaultEffort === renamed.from ? renamed.to : binding.defaultEffort;
    set({
      efforts,
      defaultEffort: next.has(defaultEffort) ? defaultEffort : '',
      allowEffortSelect: binding.allowEffortSelect && next.size >= 2,
    });
  };
  return (
    <InspectorSection title="Efforts" path="models.*.efforts">
      {binding.efforts.map((_, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: efforts have no id and are only appended or removed
        <EffortRow key={index} efforts={binding.efforts} index={index} setEfforts={setEfforts} />
      ))}
      <Button
        label="Add effort"
        variant="ghost"
        size="sm"
        icon={<Icon icon={IconPlus} size="sm" />}
        onClick={() => {
          setEfforts([...binding.efforts, { alias: '', level: 'medium' }]);
        }}
      />
      <ChoiceRow
        label="Default"
        path="models.*.defaultEffort"
        field="defaultEffort"
        value={binding.defaultEffort}
        isRequired={defaultEffortRequired(binding)}
        options={aliases}
        onChange={(defaultEffort) => {
          set({ defaultEffort });
        }}
      />
      <SwitchRow
        label="Switching"
        path="models.*.allowEffortSelect"
        field="allowEffortSelect"
        value={binding.allowEffortSelect}
        isDisabled={aliases.length < 2}
        disabledMessage="Add a second effort to let people switch."
        onChange={(allowEffortSelect) => {
          set({ allowEffortSelect });
        }}
      />
    </InspectorSection>
  );
}

function ModelBindingEditor({
  draft,
  setDraft,
  bindingKey,
  onSelect,
}: {
  draft: StudioDraft;
  setDraft: SetDraft;
  bindingKey: string;
  onSelect: (id: string) => void;
}) {
  const binding = draft.modelBindings.find((candidate) => candidate.key === bindingKey);
  if (!binding) return null;
  const type = bindingProfileType(draft.identity.profileType);
  const set = (change: Partial<ModelBindingDraft>) => {
    setDraft((current) => updateModelBinding(current, bindingKey, change));
  };
  return (
    <>
      <ModelSection draft={draft} binding={binding} type={type} set={set} />
      {type !== 'embedding' && <GenerationSection binding={binding} set={set} />}
      <ProtocolOptionsSection providers={draft.providers} binding={binding} type={type} set={set} />
      <LimitsSection binding={binding} set={set} />
      {type === 'text' && <CompactionSection binding={binding} set={set} />}
      {type !== 'embedding' && <EffortsSection binding={binding} set={set} />}
      {/* A profile runs on at least one model, so the last one stays. */}
      {draft.modelBindings.length > 1 && (
        <Section variant="transparent" padding={3}>
          <Button
            label="Remove model"
            variant="ghost"
            size="sm"
            icon={<Icon icon={IconTrash} size="sm" />}
            onClick={() => {
              setDraft((current) => removeModelBinding(current, bindingKey));
              onSelect('models');
            }}
          />
        </Section>
      )}
    </>
  );
}

/** The inputs slice of the draft and its setter, for each inputs section. */
interface InputsSectionProps {
  inputs: StudioDraft['inputs'];
  set: SetSection<'inputs'>;
}

/** What a type picker holds: the types it takes, and the largest file of each, by type. */
interface Accepted {
  accept: string[];
  limits: Record<string, number>;
}

type AcceptPicker = ReturnType<typeof acceptPicker>;

/** The trigger's tokens: each type taken, a ruler on the ones with a size of their own. */
function AcceptTokens({ accept, limits }: Accepted) {
  const maxBadges = useContext(ListBadges);
  const rest = accept.length - maxBadges;
  return (
    <HStack gap={1} vAlign="center">
      {accept.slice(0, maxBadges).map((mime) => {
        const bytes = limits[mime];
        return (
          <Token
            key={mime}
            size="sm"
            label={mime}
            icon={bytes === undefined ? undefined : <Icon icon={IconRuler} size="sm" />}
            description={bytes === undefined ? undefined : `Up to ${COMPACT_BYTES.format(bytes)}B`}
          />
        );
      })}
      {rest > 0 && <Token size="sm" label={`+${String(rest)}`} />}
    </HStack>
  );
}

const COMPACT_BYTES = new Intl.NumberFormat('en-US', { notation: 'compact' });

/** The picker's table: a row per type, ticked when taken, with its own largest file. */
function AcceptGrid({
  current,
  change,
  picker,
  hasSizes,
}: {
  current: Accepted;
  change: (next: Accepted) => void;
  picker: AcceptPicker;
  hasSizes: boolean;
}) {
  const [query, setQuery] = useState('');
  const needle = query.trim().toLowerCase();
  const taken = expandAccept(current.accept, picker.sections);
  const rows = picker.sections
    .flatMap(({ wildcard, mimes }) => (wildcard ? [wildcard, ...mimes] : mimes))
    .filter((mime) => mime.includes(needle))
    .map((mime) => ({ mime }));
  const tick = (mime: string, checked: boolean) => {
    const selected = checked ? [...taken, mime] : taken.filter((each) => each !== mime);
    const accept = nextAccept(current.accept, selected, picker.sections);
    change({ accept, limits: keptLimits(current.limits, accept, picker.sections) });
  };
  const size = (mime: string, bytes: number | null) => {
    const { [mime]: _dropped, ...others } = current.limits;
    change({ ...current, limits: bytes === null ? others : { ...others, [mime]: bytes } });
  };
  return (
    <VStack width={hasSizes ? 360 : 280} padding={2} gap={2}>
      <TextInput
        label="Find a type"
        isLabelHidden
        size="sm"
        placeholder="Find a type"
        value={query}
        onChange={setQuery}
        startIcon={IconSearch}
        hasClear
      />
      <Table
        density="compact"
        dividers="rows"
        idKey="mime"
        data={rows}
        columns={[
          {
            key: 'taken',
            header: '',
            width: pixel(36),
            align: 'center',
            renderCell: ({ mime }) => (
              <CheckboxInput
                label={`Take ${mime}`}
                isLabelHidden
                value={taken.includes(mime)}
                onChange={(checked) => {
                  tick(mime, checked);
                }}
              />
            ),
          },
          {
            key: 'mime',
            header: 'Type',
            width: proportional(1),
            renderCell: ({ mime }) => mime,
          },
          ...(hasSizes
            ? [
                {
                  key: 'size',
                  header: (
                    <Tooltip
                      content={fieldMeta('inputs.limitsByMime.*')?.doc}
                      hasHoverIndication={false}
                    >
                      Max bytes
                    </Tooltip>
                  ),
                  width: pixel(128),
                  renderCell: ({ mime }: { mime: string }) => (
                    <NumberInput
                      label={`Max bytes for ${mime}`}
                      isLabelHidden
                      size="sm"
                      value={current.limits[mime] ?? null}
                      placeholder={fieldMeta('inputs.limitsByMime')?.unset ?? 'Max bytes'}
                      min={1}
                      isIntegerOnly
                      isWheelEnabled={false}
                      isDisabled={!canSize(mime, current.accept, picker.sections)}
                      onChange={(bytes) => {
                        size(mime, bytes);
                      }}
                    />
                  ),
                },
              ]
            : []),
        ]}
      />
    </VStack>
  );
}

/**
 * Which types an input takes, and the largest file of each, as one picker. A family (`image/*`)
 * takes every type in it; a size left blank keeps Max bytes.
 */
function AcceptRow({
  label,
  path,
  value,
  picker,
  hasSizes,
  onChange,
}: {
  label: string;
  path: string;
  value: Accepted;
  picker: AcceptPicker;
  hasSizes: boolean;
  onChange: (next: Accepted) => void;
}) {
  const status = useFieldStatus()('limitsByMime');
  const unset = fieldMeta(path)?.unset;
  return (
    <InspectorRow
      label={label}
      path={path}
      hasIssue={status !== undefined}
      hasNote={Boolean(status?.message)}
    >
      <StackItem size="fill">
        <ComplexSelector
          label={label}
          isLabelHidden
          size="sm"
          placement="below"
          status={status}
          value={value}
          triggerLabel={value.accept.length ? <AcceptTokens {...value} /> : undefined}
          placeholder={unset}
          onChange={onChange}
        >
          {(current, change) => (
            <AcceptGrid current={current} change={change} picker={picker} hasSizes={hasSizes} />
          )}
        </ComplexSelector>
      </StackItem>
    </InspectorRow>
  );
}

/** The length a message's text starts with when its limit is switched on. */
const TEXT_MAX_CHARS_START = 4000;

function InputAcceptsSection({
  inputs,
  set,
  image,
  voiceOnly,
  hasSizes,
  anotherDevice,
}: InputsSectionProps & {
  image: boolean;
  voiceOnly: boolean;
  hasSizes: boolean;
  /** The profile type has a composer that can take shots from a phone. */
  anotherDevice: boolean;
}) {
  const attachmentPicker = image ? IMAGE_ATTACHMENT_PICKER : ATTACHMENT_PICKER;
  return (
    <InspectorSection title="Accepts" path="inputs">
      {!voiceOnly && (
        <>
          <SwitchRow
            label="Text"
            path="inputs.text"
            value={inputs.text}
            onChange={(text) => {
              set({ text });
            }}
          />
          <SwitchRow
            label="Limit length"
            path="inputs.maxTextChars"
            field="maxTextChars"
            value={inputs.maxTextChars !== null}
            isDisabled={!inputs.text}
            onChange={(limited) => {
              // why: The kernel has no default length; switching on starts one to edit.
              set({ maxTextChars: limited ? TEXT_MAX_CHARS_START : null });
            }}
          />
          {inputs.maxTextChars !== null && (
            <NumberRow
              label="Max characters"
              path="inputs.maxTextChars"
              units="characters"
              field="maxTextChars"
              isRequired
              value={inputs.maxTextChars}
              min={1}
              isIntegerOnly
              onChange={(maxTextChars) => {
                set({ maxTextChars });
              }}
            />
          )}
          <AcceptRow
            label="Attachments"
            path="inputs.attachments.accept"
            value={{ accept: inputs.attachmentsAccept, limits: inputs.limitsByMime }}
            picker={attachmentPicker}
            hasSizes={hasSizes}
            onChange={({ accept, limits }) => {
              set({ attachmentsAccept: accept, limitsByMime: limits });
            }}
          />
          {anotherDevice && (
            <SwitchRow
              label="Photos or videos from a phone"
              path="inputs.attachments.anotherDevice"
              field="attachmentsAnotherDevice"
              value={inputs.attachmentsAnotherDevice}
              isDisabled={!inputs.attachmentsAccept.length}
              disabledMessage="Accept attachments first."
              onChange={(attachmentsAnotherDevice) => {
                set({ attachmentsAnotherDevice });
              }}
            />
          )}
        </>
      )}
      {!image && (
        <AcceptRow
          label="Voice"
          path="inputs.voice.accept"
          value={{ accept: inputs.voiceAccept, limits: inputs.limitsByMime }}
          picker={VOICE_PICKER}
          hasSizes={hasSizes}
          onChange={({ accept, limits }) => {
            set({ voiceAccept: accept, limitsByMime: limits });
          }}
        />
      )}
    </InspectorSection>
  );
}

function InputLimitsSection({ inputs, set }: InputsSectionProps) {
  const limitsRequired = inputLimitsRequired(inputs);
  return (
    <InspectorSection title="Limits" hint={SECTION_HINTS.limits}>
      <NumberRow
        label="Max files"
        path="inputs.maxFiles"
        units="files"
        field="maxFiles"
        isRequired={limitsRequired}
        value={inputs.maxFiles}
        min={0}
        isIntegerOnly
        onChange={(maxFiles) => {
          set({ maxFiles });
        }}
      />
      <NumberRow
        label="Max bytes"
        path="inputs.maxBytes"
        units="bytes"
        field="maxBytes"
        isRequired={limitsRequired}
        value={inputs.maxBytes}
        min={0}
        isIntegerOnly
        onChange={(maxBytes) => {
          set({ maxBytes });
        }}
      />
      <NumberRow
        label="Turn bytes"
        path="inputs.maxTurnBytes"
        units="bytes"
        field="maxTurnBytes"
        isRequired={limitsRequired}
        value={inputs.maxTurnBytes}
        min={0}
        isIntegerOnly
        onChange={(maxTurnBytes) => {
          set({ maxTurnBytes });
        }}
      />
    </InspectorSection>
  );
}

type ContextSender = StudioDraft['inputs']['contextFrom'][number];

const CONTEXT_SENDER_LABELS: Record<ContextSender, string> = {
  client: 'The page',
  server: 'The server',
};

const CONTEXT_SENDERS = Object.keys(CONTEXT_SENDER_LABELS) as ContextSender[];

/** The size a context starts with when its first sender is ticked. */
const CONTEXT_MAX_CHARS_START = 4000;

/** Who may tell the agent what the page shows, and how much. */
function InputContextSection({ inputs, set }: InputsSectionProps) {
  return (
    <InspectorSection title="Context" path="inputs.context" note={sectionNote('context')}>
      <InspectorRow label="From" path="inputs.context.from">
        <StackItem size="fill">
          <CheckboxList
            label="From"
            isLabelHidden
            density="compact"
            value={inputs.contextFrom}
            onChange={(checked) => {
              set({
                contextFrom: CONTEXT_SENDERS.filter((sender) => checked.includes(sender)),
                // why: The kernel has no default size; the first sender starts with one to edit.
                contextMaxChars: inputs.contextMaxChars ?? CONTEXT_MAX_CHARS_START,
              });
            }}
          >
            {CONTEXT_SENDERS.map((sender) => (
              <CheckboxListItem key={sender} value={sender} label={CONTEXT_SENDER_LABELS[sender]} />
            ))}
          </CheckboxList>
        </StackItem>
      </InspectorRow>
      {inputs.contextFrom.length > 0 && (
        <NumberRow
          label="Max size"
          path="inputs.context.maxChars"
          units="characters"
          field="contextMaxChars"
          isRequired
          value={inputs.contextMaxChars}
          min={1}
          isIntegerOnly
          onChange={(contextMaxChars) => {
            set({ contextMaxChars });
          }}
        />
      )}
      {inputs.contextFrom.includes('client') && <ContextPreviewRow />}
    </InspectorSection>
  );
}

/** The context the studio's page sends the open agent. Kept in this tab, not in the profile. */
function ContextPreviewRow() {
  const [values, setValues] = usePageValues(useContext(WorkspaceContext)?.self ?? '');
  const error = contextErrorOf(values.contextJson);
  return (
    <JsonRow
      label="Preview"
      path="studio.contextPreview"
      isRequired={false}
      value={values.contextJson}
      placeholder={CONTEXT_PLACEHOLDER}
      status={error ? { type: 'error', message: error } : undefined}
      onChange={(contextJson) => {
        setValues({ ...values, contextJson });
      }}
    />
  );
}

function InputsEditor({ draft, setDraft }: { draft: StudioDraft; setDraft: SetDraft }) {
  const { inputs } = draft;
  const set = patch(setDraft, 'inputs');
  /** An image profile takes images, video, and PDF as references, and no voice. */
  const image = draft.identity.profileType === 'image';
  const voiceOnly = !draftAllows(draft, 'inputs.attachments.accept');
  return (
    <>
      {(!voiceOnly || draftAllows(draft, 'inputs.voice')) && (
        <InputAcceptsSection
          inputs={inputs}
          set={set}
          image={image}
          voiceOnly={voiceOnly}
          hasSizes={draftAllows(draft, 'inputs.limitsByMime')}
          anotherDevice={draftAllows(draft, 'inputs.attachments.anotherDevice')}
        />
      )}
      {draftAllows(draft, 'inputs.maxFiles') && <InputLimitsSection inputs={inputs} set={set} />}
      {draftAllows(draft, 'inputs.context') && <InputContextSection inputs={inputs} set={set} />}
    </>
  );
}

/** How tall the system prompt starts. */
const PROMPT_ROWS = 12;

type SetBinding = (change: Partial<ModelBindingDraft>) => void;

/** The agents another agent can name: every one but itself, each by its id. */
function otherAgents(
  agents: readonly WorkspaceAgent[],
  self: string,
  canName: (agent: WorkspaceAgent) => boolean,
): Choice<string>[] {
  return agents
    .filter((agent) => agent.key !== self)
    .map((agent) => ({
      value: agent.key,
      label: agent.agentId.trim() || 'Unnamed agent',
      disabled: !canName(agent),
    }));
}

/** The other text agent that writes the summary, where the workspace has one to name. */
function CompactionSummariserRow({
  binding,
  set,
}: {
  binding: ModelBindingDraft;
  set: SetBinding;
}) {
  const workspace = useContext(WorkspaceContext);
  // Kept while it names an agent, so a removed one can still be cleared here.
  if (!workspace || !(workspace.agents.length > 1 || binding.compactWith)) return null;
  return (
    <ChoiceRow
      label="Summarised by"
      path="models.*.compaction.profile"
      field="compactWith"
      isRequired={false}
      value={binding.compactWith ?? ''}
      options={otherAgents(workspace.agents, workspace.self, (agent) => agent.type === 'text')}
      onChange={(compactWith) => {
        set({ compactWith });
      }}
    />
  );
}

/** How compaction runs once it has a timing: its budget, threshold, kept turns, and meter. */
function CompactionRows({ binding, set }: { binding: ModelBindingDraft; set: SetBinding }) {
  return (
    <>
      <NumberRow
        label="Budget"
        path="models.*.compaction.maxTokens"
        field="compactMaxTokens"
        value={binding.compactMaxTokens ?? null}
        min={1}
        isIntegerOnly
        units="tokens"
        onChange={(compactMaxTokens) => {
          set({ compactMaxTokens });
        }}
      />
      <SliderRow
        label="Starts at"
        path="models.*.compaction.compactAt"
        field="compactAt"
        value={binding.compactAt ?? COMPACTION_DRAFT_DEFAULTS.compactAt}
        min={0.05}
        max={0.95}
        step={0.05}
        format={(at) => PERCENT.format(at)}
        onChange={(compactAt) => {
          set({ compactAt });
        }}
      />
      <NumberRow
        label="Keep"
        path="models.*.compaction.previousExchanges"
        field="compactKeep"
        value={binding.compactKeep ?? null}
        min={0}
        onChange={(compactKeep) => {
          set({ compactKeep });
        }}
      />
      <CompactionSummariserRow binding={binding} set={set} />
      <ChoiceRow
        label="Counts"
        path="models.*.compaction.meter"
        field="compactMeter"
        isRequired={false}
        placeholder={fieldMeta('models.*.compaction.meter')?.unset}
        value={binding.compactMeter ?? ''}
        options={catalogChoices<CompactionMeter>('models.*.compaction.meter')}
        onChange={(compactMeter) => {
          set({ compactMeter });
        }}
      />
      <ChoiceRow
        label="Written by"
        path="models.*.compaction.writer"
        field="compactWriter"
        isRequired={false}
        placeholder={fieldMeta('models.*.compaction.writer')?.unset}
        value={binding.compactWriter ?? ''}
        options={catalogChoices<CompactionWriter>('models.*.compaction.writer')}
        onChange={(compactWriter) => {
          set({ compactWriter });
        }}
      />
    </>
  );
}

/** Compaction, where the agent summarises its older history, or another text agent does. */
function CompactionSection({ binding, set }: { binding: ModelBindingDraft; set: SetBinding }) {
  return (
    <InspectorSection path="models.*.compaction" note={sectionNote('compaction')}>
      <ChoiceRow
        label="Compact"
        path="models.*.compaction.timing"
        field="compactTiming"
        isRequired={false}
        placeholder={fieldMeta('models.*.compaction')?.unset}
        value={binding.compactTiming ?? ''}
        options={catalogChoices<CompactionTiming>('models.*.compaction.timing')}
        onChange={(compactTiming) => {
          set({
            compactTiming,
            compactMaxTokens:
              binding.compactMaxTokens ?? COMPACTION_DRAFT_DEFAULTS.compactMaxTokens,
            compactAt: binding.compactAt ?? COMPACTION_DRAFT_DEFAULTS.compactAt,
            compactKeep: binding.compactKeep ?? COMPACTION_DRAFT_DEFAULTS.compactKeep,
          });
        }}
      />
      {binding.compactTiming && <CompactionRows binding={binding} set={set} />}
    </InspectorSection>
  );
}

type CompactionTiming = Exclude<NonNullable<ModelBindingDraft['compactTiming']>, ''>;
type CompactionMeter = Exclude<NonNullable<ModelBindingDraft['compactMeter']>, ''>;
type CompactionWriter = Exclude<NonNullable<ModelBindingDraft['compactWriter']>, ''>;

/** A closed set's options as the kernel's catalog lists them, each with its own description. */
function catalogChoices<T extends string>(path: string): Choice<T>[] {
  const meta = fieldMeta(path);
  return (meta?.options ?? []).map((value) => ({
    value: value as T,
    description: meta?.optionDescriptions?.[value],
  }));
}

/** An unset pin (`''`) as the provider-default segment. */
function segmentOf<T extends string>(value: T | ''): T | 'default' {
  return value === '' ? 'default' : value;
}

/** The provider-default segment back to an unset pin. */
function pinOf<T extends string>(segment: T | 'default'): T | '' {
  return segment === 'default' ? '' : segment;
}

const BARGE_IN_SEGMENTS: Segment<'default' | 'START_OF_ACTIVITY_INTERRUPTS' | 'NO_INTERRUPTION'>[] =
  [
    PROVIDER_DEFAULT,
    { value: 'START_OF_ACTIVITY_INTERRUPTS', label: 'Interrupts', icon: IconHandStop },
    { value: 'NO_INTERRUPTION', label: 'No interruption', icon: IconHandOff },
  ];

/** Gemini reads only a sensitivity's LOW or HIGH, so each end offers its own pair. */
const START_SENSITIVITY_SEGMENTS: Segment<
  'default' | 'START_SENSITIVITY_LOW' | 'START_SENSITIVITY_HIGH'
>[] = [
  PROVIDER_DEFAULT,
  { value: 'START_SENSITIVITY_LOW', label: 'Low', icon: IconAntennaBars2 },
  { value: 'START_SENSITIVITY_HIGH', label: 'High', icon: IconAntennaBars5 },
];
const END_SENSITIVITY_SEGMENTS: Segment<
  'default' | 'END_SENSITIVITY_LOW' | 'END_SENSITIVITY_HIGH'
>[] = [
  PROVIDER_DEFAULT,
  { value: 'END_SENSITIVITY_LOW', label: 'Low', icon: IconAntennaBars2 },
  { value: 'END_SENSITIVITY_HIGH', label: 'High', icon: IconAntennaBars5 },
];

/** Whether every model is on Google, so the Google preset's vocabularies apply to the pins. */
function allGoogle(draft: StudioDraft): boolean {
  return (
    draft.modelBindings.length > 0 &&
    draft.modelBindings.every((binding) =>
      isGoogleRoute(modelRoute(draft.providers, draft.identity.profileType, binding)),
    )
  );
}

/**
 * A pin the kernel takes as any string: the Google preset's values when every model is on
 * Google, free text otherwise.
 */
function PresetRow({
  google,
  label,
  path,
  value,
  preset,
  hasSearch,
  onChange,
}: {
  google: boolean;
  label: string;
  path: string;
  value: string;
  preset: readonly string[];
  hasSearch?: boolean;
  onChange: (next: string) => void;
}) {
  return google ? (
    <ChoiceRow
      label={label}
      path={path}
      value={value}
      options={preset}
      hasSearch={hasSearch}
      onChange={onChange}
    />
  ) : (
    <TextRow label={label} path={path} value={value} onChange={onChange} />
  );
}

/** OpenRouter's image vocabularies; the kernel takes free strings, so these are the studio's. */
const OPENROUTER_IMAGE_QUALITIES = ['auto', 'low', 'medium', 'high'] as const;
const OPENROUTER_IMAGE_BACKGROUNDS = ['auto', 'transparent', 'opaque'] as const;

/** A picked file's type and its bytes in base64. */
async function fileData(file: File): Promise<{ mimeType: string; data: string }> {
  const url = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      resolve(typeof reader.result === 'string' ? reader.result : '');
    };
    reader.onerror = () => {
      reject(reader.error ?? new Error('Couldn’t read the file.'));
    };
    reader.readAsDataURL(file);
  });
  return { mimeType: file.type, data: url.slice(url.indexOf(',') + 1) };
}

/** A picked image file as a pinned reference. */
async function referenceFromFile(file: File): Promise<ImageReferenceDraft> {
  return { key: draftKey('reference'), name: file.name, ...(await fileData(file)) };
}

/** The image slice of the draft and its setter, for each group of image rows. */
interface ImageRowsProps {
  image: StudioDraft['image'];
  set: SetSection<'image'>;
}

/** An image's aspect ratio, resolution, and format. */
function ImageShapeRows({ image, set, google }: ImageRowsProps & { google: boolean }) {
  return (
    <>
      <PresetRow
        google={google}
        label="Aspect ratio"
        path="image.aspectRatio"
        value={image.aspectRatio}
        preset={GOOGLE_IMAGE_ASPECT_RATIOS}
        onChange={(aspectRatio) => {
          set({ aspectRatio });
        }}
      />
      <PresetRow
        google={google}
        label="Resolution"
        path="image.resolution"
        value={image.resolution}
        preset={GOOGLE_IMAGE_RESOLUTIONS}
        onChange={(resolution) => {
          set({ resolution });
        }}
      />
      <PresetRow
        google={google}
        label="Format"
        path="image.mimeType"
        value={image.mimeType}
        preset={GOOGLE_IMAGE_OUTPUT_MIMES}
        onChange={(mimeType) => {
          set({ mimeType });
        }}
      />
    </>
  );
}

/** The pins only OpenRouter takes: quality, background, compression, and image count. */
function OpenRouterImageRows({ image, set }: ImageRowsProps) {
  return (
    <>
      <ChoiceRow
        label="Quality"
        path="image.quality"
        field="quality"
        value={image.quality}
        options={OPENROUTER_IMAGE_QUALITIES}
        onChange={(quality) => {
          set({ quality });
        }}
      />
      <ChoiceRow
        label="Background"
        path="image.background"
        field="background"
        value={image.background}
        options={OPENROUTER_IMAGE_BACKGROUNDS}
        onChange={(background) => {
          set({ background });
        }}
      />
      <NumberRow
        label="Compression"
        path="image.outputCompression"
        field="outputCompression"
        value={image.outputCompression}
        min={0}
        max={100}
        isIntegerOnly
        onChange={(outputCompression) => {
          set({ outputCompression });
        }}
      />
      <NumberRow
        label="Images"
        path="image.n"
        field="n"
        units="per request"
        value={image.n}
        min={1}
        isIntegerOnly
        onChange={(n) => {
          set({ n });
        }}
      />
    </>
  );
}

/** Image output pins. OpenRouter-only pins show when every model is on OpenRouter. */
function ImageEditor({ draft, setDraft }: { draft: StudioDraft; setDraft: SetDraft }) {
  const google = allGoogle(draft);
  const openRouter =
    draft.modelBindings.length > 0 &&
    draft.modelBindings.every((binding) =>
      isOpenRouterRoute(modelRoute(draft.providers, 'image', binding)),
    );
  const { image } = draft;
  const set = patch(setDraft, 'image');
  return (
    <>
      <InspectorSection title="Output" path="image">
        <ImageShapeRows image={image} set={set} google={google} />
        {openRouter && <OpenRouterImageRows image={image} set={set} />}
        <NumberRow
          label="Seed"
          path="image.seed"
          field="seed"
          value={image.seed}
          min={0}
          isIntegerOnly
          onChange={(seed) => {
            set({ seed });
          }}
        />
        <SwitchRow
          label="With text"
          path="image.includeText"
          value={image.includeText}
          onChange={(includeText) => {
            set({ includeText });
          }}
        />
      </InspectorSection>
      <ImageReferencesEditor
        references={image.references}
        onChange={(references) => {
          set({ references });
        }}
      />
    </>
  );
}

/** One reference: a pinned file's thumbnail and name, or a link's field, and a remove button. */
function ImageReferenceRow({
  reference,
  index,
  onReplace,
  onRemove,
}: {
  reference: ImageReferenceDraft;
  index: number;
  onReplace: (next: ImageReferenceDraft) => void;
  onRemove: () => void;
}) {
  const statusAt = useFieldStatus();
  const label = `Reference ${String(index + 1)}`;
  const status = statusAt('references', index);
  return (
    <InspectorRow
      label={label}
      path="image.references"
      meta={fieldMeta('studio.imageReference')}
      hasIssue={status !== undefined}
    >
      {'data' in reference ? (
        <StackItem size="fill">
          <HStack gap={2} vAlign="center">
            <Thumbnail
              src={`data:${reference.mimeType};base64,${reference.data}`}
              alt={reference.name}
              label={reference.name}
            />
            <Text size="sm" maxLines={1}>
              {reference.name}
            </Text>
          </HStack>
        </StackItem>
      ) : (
        <StackItem size="fill">
          <TextInput
            label={`${label} link`}
            isLabelHidden
            size="sm"
            status={status}
            value={reference.uri}
            placeholder="https://…/image.png"
            onChange={(uri) => {
              onReplace({ ...reference, uri });
            }}
          />
        </StackItem>
      )}
      <IconButton
        label={`Remove ${label.toLowerCase()}`}
        variant="ghost"
        size="sm"
        icon={<Icon icon={IconX} size="sm" />}
        onClick={onRemove}
      />
    </InspectorRow>
  );
}

/** A dropzone's `changeAction`: the files picked, read while it shows as loading. */
function useFilesRead(read: (files: File[]) => Promise<void>) {
  const [reading, setReading] = useState(false);
  const changeAction = async (files: File | File[] | null) => {
    const picked = files === null ? [] : Array.isArray(files) ? files : [files];
    if (!picked.length) return;
    setReading(true);
    try {
      await read(picked);
    } finally {
      setReading(false);
    }
  };
  return { reading, changeAction };
}

/** Reference images sent with every turn, ahead of what the user attaches: files or links. */
function ImageReferencesEditor({
  references,
  onChange,
}: {
  references: ImageReferenceDraft[];
  onChange: (references: ImageReferenceDraft[]) => void;
}) {
  const { reading, changeAction } = useFilesRead(async (picked) => {
    onChange([...references, ...(await Promise.all(picked.map(referenceFromFile)))]);
  });
  const replace = (key: string, next: ImageReferenceDraft) => {
    onChange(references.map((reference) => (reference.key === key ? next : reference)));
  };
  return (
    <InspectorSection title="References" path="image.references">
      {references.map((reference, index) => (
        <ImageReferenceRow
          key={reference.key}
          reference={reference}
          index={index}
          onReplace={(next) => {
            replace(reference.key, next);
          }}
          onRemove={() => {
            onChange(references.filter((candidate) => candidate.key !== reference.key));
          }}
        />
      ))}
      <FileInput
        label="Add images"
        isLabelHidden
        mode="dropzone"
        accept="image/*"
        isMultiple
        isLoading={reading}
        placeholder="Drop images or choose files"
        value={null}
        changeAction={changeAction}
        onChange={() => undefined}
      />
      <Button
        label="Add link"
        variant="ghost"
        size="sm"
        icon={<Icon icon={IconPlus} size="sm" />}
        onClick={() => {
          onChange([...references, { key: draftKey('reference'), uri: '' }]);
        }}
      />
    </InspectorSection>
  );
}

/** Speech pins. A format is on offer only when every model's provider can make it. */
function SpeechEditor({ draft, setDraft }: { draft: StudioDraft; setDraft: SetDraft }) {
  const google = allGoogle(draft);
  const { speech } = draft;
  const set = patch(setDraft, 'speech');
  const onGemini = draft.modelBindings.some((binding) =>
    isGoogleRoute(modelRoute(draft.providers, 'speech', binding)),
  );
  return (
    <InspectorSection path="speech">
      <PresetRow
        google={google}
        label="Voice"
        path="speech.voice"
        value={speech.voice}
        preset={GOOGLE_SPEECH_VOICES}
        hasSearch
        onChange={(voice) => {
          set({ voice });
        }}
      />
      <TextAreaRow
        label="Style"
        path="speech.style"
        field="style"
        value={speech.style}
        rows={2}
        onChange={(style) => {
          set({ style });
        }}
      />
      <NumberRow
        label="Speed"
        path="speech.speed"
        field="speed"
        value={speech.speed}
        step={0.1}
        onChange={(speed) => {
          set({ speed });
        }}
      />
      <ChoiceRow
        label="Format"
        path="speech.format"
        field="format"
        value={speech.format}
        options={SPEECH_AUDIO_FORMATS.map((format) =>
          onGemini && !(GOOGLE_SPEECH_FORMATS as readonly string[]).includes(format)
            ? {
                value: format,
                label: format,
                description: `Gemini cannot make ${format}`,
                disabled: true,
              }
            : format,
        )}
        onChange={(format) => {
          set({ format });
        }}
      />
    </InspectorSection>
  );
}

/** Compression sliders move in steps of 1,024 tokens, which divides the free key's cap. */
const COMPRESSION_STEP = 1024;

/** The live slice of the draft and its setter, for each live section. */
interface LiveSectionProps {
  live: StudioDraft['live'];
  set: SetSection<'live'>;
}

function LiveIngressSection({ live, set }: LiveSectionProps) {
  return (
    <InspectorSection title="Ingress" path="live.ingress">
      <SwitchRow
        label="Audio"
        path="live.ingress.audio"
        value={live.ingressAudio}
        onChange={(ingressAudio) => {
          set({ ingressAudio });
        }}
      />
      <SwitchRow
        label="Video"
        path="live.ingress.video"
        value={live.ingressVideo}
        onChange={(ingressVideo) => {
          set({ ingressVideo });
        }}
      />
      <SwitchRow
        label="Text"
        path="live.ingress.text"
        value={live.ingressText}
        onChange={(ingressText) => {
          set({ ingressText });
        }}
      />
    </InspectorSection>
  );
}

function LiveVoiceSection({ live, set, google }: LiveSectionProps & { google: boolean }) {
  return (
    <InspectorSection path="live.voice">
      <PresetRow
        google={google}
        label="Voice"
        path="live.voice"
        value={live.voice}
        preset={GOOGLE_SPEECH_VOICES}
        hasSearch
        onChange={(voice) => {
          set({ voice });
        }}
      />
    </InspectorSection>
  );
}

function LiveSessionSection({ live, set }: LiveSectionProps) {
  return (
    <InspectorSection title="Session" path="live.sessionResumption">
      <SwitchRow
        label="Resumption"
        path="live.sessionResumption"
        value={live.sessionResumption}
        onChange={(sessionResumption) => {
          set({ sessionResumption });
        }}
      />
      {live.sessionResumption && (
        <TextAreaRow
          label="On resume"
          path="live.resumed.prompt"
          field="resumedPrompt"
          value={live.resumedPrompt}
          rows={2}
          onChange={(resumedPrompt) => {
            set({ resumedPrompt });
          }}
        />
      )}
      {live.sessionResumption && live.resumedPrompt.trim() !== '' && (
        <NumberRow
          label="Away for"
          path="live.resumed.afterMs"
          units="ms"
          field="resumedAfterMs"
          value={live.resumedAfterMs}
          min={0}
          isIntegerOnly
          onChange={(resumedAfterMs) => {
            set({ resumedAfterMs });
          }}
        />
      )}
    </InspectorSection>
  );
}

/** What the agent is told to say when a call opens. */
function LiveGreetingSection({ live, set }: LiveSectionProps) {
  return (
    <InspectorSection path="live.greeting">
      <TextAreaRow
        label="Greeting"
        path="live.greeting"
        field="greeting"
        value={live.greeting}
        rows={2}
        onChange={(greeting) => {
          set({ greeting });
        }}
      />
    </InspectorSection>
  );
}

/** The sliding window: on lent keys its sizes are sliders, capped at what a session holds on them. */
function LiveCompressionSection({ live, set }: LiveSectionProps) {
  const keys = useLentKeys();
  return (
    <InspectorSection path="live.contextCompression">
      <SwitchRow
        label="Sliding window"
        path="live.contextCompression"
        value={live.contextCompression}
        onChange={(contextCompression) => {
          set({ contextCompression });
        }}
      />
      {live.contextCompression &&
        (keys ? (
          <CompressionSliderRows live={live} set={set} keys={keys} />
        ) : (
          <CompressionNumberRows live={live} set={set} />
        ))}
    </InspectorSection>
  );
}

/** A blank size sits where a run on the keys puts it. */
function CompressionSliderRows({ live, set, keys }: LiveSectionProps & { keys: LentKeys }) {
  const held = keys.liveInputTokens;
  const fallback = lentCompression(keys, {
    triggerTokens: live.compressionTriggerTokens ?? undefined,
    targetTokens: live.compressionTargetTokens ?? undefined,
  });
  return (
    <>
      <SliderRow
        label="Trigger"
        path="live.contextCompression.triggerTokens"
        field="compressionTriggerTokens"
        value={live.compressionTriggerTokens}
        fallback={fallback.triggerTokens}
        min={COMPRESSION_STEP}
        max={held}
        step={COMPRESSION_STEP}
        onChange={(compressionTriggerTokens) => {
          set({ compressionTriggerTokens });
        }}
      />
      <SliderRow
        label="Keep"
        path="live.contextCompression.slidingWindow.targetTokens"
        field="compressionTargetTokens"
        value={live.compressionTargetTokens}
        fallback={fallback.targetTokens}
        min={COMPRESSION_STEP}
        max={held - COMPRESSION_STEP}
        step={COMPRESSION_STEP}
        onChange={(compressionTargetTokens) => {
          set({ compressionTargetTokens });
        }}
      />
    </>
  );
}

function CompressionNumberRows({ live, set }: LiveSectionProps) {
  return (
    <>
      <NumberRow
        label="Trigger"
        path="live.contextCompression.triggerTokens"
        field="compressionTriggerTokens"
        value={live.compressionTriggerTokens}
        min={1}
        isIntegerOnly
        onChange={(compressionTriggerTokens) => {
          set({ compressionTriggerTokens });
        }}
      />
      <NumberRow
        label="Keep"
        path="live.contextCompression.slidingWindow.targetTokens"
        field="compressionTargetTokens"
        value={live.compressionTargetTokens}
        min={1}
        isIntegerOnly
        onChange={(compressionTargetTokens) => {
          set({ compressionTargetTokens });
        }}
      />
    </>
  );
}

function LiveTranscriptsSection({ live, set }: LiveSectionProps) {
  return (
    <InspectorSection title="Transcripts" path="live.transcription">
      <SwitchRow
        label="Input"
        path="live.transcription.input"
        value={live.transcriptionInput}
        onChange={(transcriptionInput) => {
          set({ transcriptionInput });
        }}
      />
      <SwitchRow
        label="Output"
        path="live.transcription.output"
        value={live.transcriptionOutput}
        onChange={(transcriptionOutput) => {
          set({ transcriptionOutput });
        }}
      />
    </InspectorSection>
  );
}

function LiveVadSection({ live, set }: LiveSectionProps) {
  return (
    <InspectorSection title="Voice activity" path="live.vad">
      <SegmentedRow
        label="Barge-in"
        path="live.vad.activityHandling"
        value={segmentOf(live.vadActivityHandling)}
        segments={BARGE_IN_SEGMENTS}
        onChange={(segment) => {
          set({ vadActivityHandling: pinOf(segment) });
        }}
      />
      <SegmentedRow
        label="Start"
        path="live.vad.startSensitivity"
        value={segmentOf(live.vadStartSensitivity)}
        segments={START_SENSITIVITY_SEGMENTS}
        onChange={(segment) => {
          set({ vadStartSensitivity: pinOf(segment) });
        }}
      />
      <SegmentedRow
        label="End"
        path="live.vad.endSensitivity"
        value={segmentOf(live.vadEndSensitivity)}
        segments={END_SENSITIVITY_SEGMENTS}
        onChange={(segment) => {
          set({ vadEndSensitivity: pinOf(segment) });
        }}
      />
      <NumberRow
        label="Padding"
        path="live.vad.prefixPaddingMs"
        field="vadPrefixPaddingMs"
        value={live.vadPrefixPaddingMs}
        min={0}
        units="ms"
        isIntegerOnly
        onChange={(vadPrefixPaddingMs) => {
          set({ vadPrefixPaddingMs });
        }}
      />
      <NumberRow
        label="Silence"
        path="live.vad.silenceDurationMs"
        field="vadSilenceDurationMs"
        value={live.vadSilenceDurationMs}
        min={0}
        units="ms"
        isIntegerOnly
        onChange={(vadSilenceDurationMs) => {
          set({ vadSilenceDurationMs });
        }}
      />
    </InspectorSection>
  );
}

function LiveEditor({ draft, setDraft }: { draft: StudioDraft; setDraft: SetDraft }) {
  const google = allGoogle(draft);
  const { live } = draft;
  const set = patch(setDraft, 'live');
  return (
    <>
      <LiveIngressSection live={live} set={set} />
      <LiveVoiceSection live={live} set={set} google={google} />
      <LiveGreetingSection live={live} set={set} />
      <LiveSessionSection live={live} set={set} />
      <LiveCompressionSection live={live} set={set} />
      <LiveTranscriptsSection live={live} set={set} />
      <LiveVadSection live={live} set={set} />
    </>
  );
}

const OUTPUT_MODE_SEGMENTS: Segment<OutputsDraft['mode']>[] = [
  { value: 'text', label: 'Free text', icon: IconAlignLeft },
  { value: 'structured', label: 'Structured', icon: IconBraces },
];

type StreamMode = Exclude<OutputsDraft['streamMode'], ''>;

/** The kernel streams over SSE when the mode is left out, so SSE stands for the unset pin. */
const STREAM_MODE_SEGMENTS: Segment<StreamMode>[] = [
  { value: 'sse', label: 'Streamed', icon: IconWaveSine },
  { value: 'buffered', label: 'Buffered', icon: IconPackage },
];

const SCHEMA_PLACEHOLDER = `{
  "type": "object",
  "properties": { "answer": { "type": "string" } },
  "required": ["answer"]
}`;

/** The outputs slice of the draft and its setter, for each outputs section. */
interface OutputsSectionProps {
  outputs: OutputsDraft;
  set: SetSection<'outputs'>;
}

/** Free text or structured, and a structured reply's schema. */
function OutputShapeSection({
  outputs,
  set,
  structured,
}: OutputsSectionProps & { structured: boolean }) {
  return (
    <InspectorSection title="Shape" path="outputs.structured">
      <SegmentedRow
        label="Mode"
        path="outputs.structured"
        value={outputs.mode}
        segments={OUTPUT_MODE_SEGMENTS}
        onChange={(mode) => {
          set({ mode });
        }}
      />
      {structured && (
        <>
          <TextRow
            label="Schema id"
            path="outputs.structured"
            meta={fieldMeta('studio.schemaId')}
            field="schemaId"
            isRequired
            value={outputs.schemaId}
            placeholder="reply"
            onChange={(schemaId) => {
              set({ schemaId });
            }}
          />
          <JsonRow
            label="JSON Schema"
            path="outputs.structured"
            meta={fieldMeta('registerStructured.jsonSchema')}
            field="schemaJson"
            isRequired
            value={outputs.schemaJson}
            placeholder={SCHEMA_PLACEHOLDER}
            onChange={(schemaJson) => {
              set({ schemaJson });
            }}
          />
        </>
      )}
    </InspectorSection>
  );
}

/** What a list's check does with an item it refuses. The check is the project's code. */
const ITEM_RULE_SEGMENTS: Segment<ItemRuleOnFail>[] = [
  { value: 'drop', label: 'Remove', icon: IconTrash },
  { value: 'fix', label: 'Rewrite', icon: IconRefresh },
];

function OutputRepairSection({ outputs, set }: OutputsSectionProps) {
  return (
    <InspectorSection title="Repair" path="outputs.validation">
      <SwitchRow
        label="Repair"
        path="outputs.validation"
        value={outputs.validationEnabled}
        onChange={(validationEnabled) => {
          set({ validationEnabled });
        }}
      />
      {outputs.validationEnabled && (
        <>
          <NumberRow
            label="Retries"
            path="outputs.validation.maxRetries"
            units="retries"
            field="maxRetries"
            value={outputs.maxRetries}
            min={0}
            isIntegerOnly
            onChange={(maxRetries) => {
              set({ maxRetries });
            }}
          />
          {Object.entries(outputs.itemRules).map(([list, onFail]) => (
            <SegmentedRow
              key={list}
              label={`A refused item of ${list}`}
              path="outputs.validation.items.*.onFail"
              value={onFail}
              segments={ITEM_RULE_SEGMENTS}
              onChange={(next) => {
                set({ itemRules: { ...outputs.itemRules, [list]: next } });
              }}
            />
          ))}
          <TextAreaRow
            label="Guidance"
            path="labels.repair.default_guidance"
            field="repairGuidance"
            value={outputs.repairGuidance}
            placeholder={labelDefault('repair.default_guidance')}
            onChange={(repairGuidance) => {
              set({ repairGuidance });
            }}
          />
        </>
      )}
    </InspectorSection>
  );
}

function OutputsEditor({ draft, setDraft }: { draft: StudioDraft; setDraft: SetDraft }) {
  const { outputs } = draft;
  const set = patch(setDraft, 'outputs');
  const shaped = draftAllows(draft, 'outputs.structured');
  const structured = shaped && outputs.mode === 'structured';
  return (
    <>
      {shaped && <OutputShapeSection outputs={outputs} set={set} structured={structured} />}
      {structured && <OutputRepairSection outputs={outputs} set={set} />}
      <InspectorSection title="Streaming" path="outputs.streaming">
        <SegmentedRow
          label="Delivery"
          path="outputs.streaming.mode"
          value={outputs.streamMode || 'sse'}
          segments={STREAM_MODE_SEGMENTS}
          onChange={(mode) => {
            set({ streamMode: mode === 'sse' ? '' : mode });
          }}
        />
        <SwitchRow
          label="Thoughts"
          path="outputs.streaming.streamThoughts"
          value={outputs.streamThoughts}
          onChange={(streamThoughts) => {
            set({ streamThoughts });
          }}
        />
      </InspectorSection>
    </>
  );
}

const STOP_KIND_LABEL: Record<ContinueStopKind, string> = {
  length: 'Length',
  stream_incomplete: 'Dropped stream',
  provider_error: 'Provider error',
  answer_missing: 'No answer',
};

/**
 * Which stops a reply is continued after: `allow` offers a Continue, `auto` continues unasked.
 *
 * @catalog studio.continueAfter Which early stops a reply is continued after. Offer shows the user a Continue button, and Auto continues without asking.
 */
interface Resumption {
  allow: ContinueStopKind[];
  auto: ContinueStopKind[];
}

/** The picks after one box of the grid changes. The two columns are picked apart. */
function pickKind(
  current: Resumption,
  kind: ContinueStopKind,
  column: 'offer' | 'auto',
  checked: boolean,
): Resumption {
  const set = (kinds: ContinueStopKind[]) =>
    CONTINUE_STOP_KINDS.filter((candidate) =>
      candidate === kind ? checked : kinds.includes(candidate),
    );
  return column === 'offer'
    ? { ...current, allow: set(current.allow) }
    : { ...current, auto: set(current.auto) };
}

/** What a picked stop does, for its token's hover. */
function resumptionSays({ allow, auto }: Resumption, kind: ContinueStopKind): string {
  if (!auto.includes(kind)) return 'Offers Continue';
  return allow.includes(kind)
    ? 'Continues on its own, and offers Continue'
    : 'Continues on its own';
}

/**
 * The trigger's tokens: each stop picked in either column, the first few shown and the rest
 * counted, as the list rows do. A token's hover says whether it continues on its own.
 */
function ResumptionTokens({ allow, auto }: Resumption) {
  const maxBadges = useContext(ListBadges);
  const picked = CONTINUE_STOP_KINDS.filter((kind) => allow.includes(kind) || auto.includes(kind));
  const rest = picked.length - maxBadges;
  return (
    <HStack gap={1} vAlign="center">
      {picked.slice(0, maxBadges).map((kind) => (
        <Token
          key={kind}
          size="sm"
          label={STOP_KIND_LABEL[kind]}
          description={resumptionSays({ allow, auto }, kind)}
        />
      ))}
      {rest > 0 && <Token size="sm" label={`+${String(rest)}`} />}
    </HStack>
  );
}

/** The picks in the open picker, and the callback that changes them. */
interface ResumptionGridProps {
  current: Resumption;
  change: (next: Resumption) => void;
}

/** One box of the grid: whether a stop kind is offered, or continues on its own. */
function ResumptionBox({
  current,
  change,
  kind,
  column,
}: ResumptionGridProps & { kind: ContinueStopKind; column: 'offer' | 'auto' }) {
  return (
    <CheckboxInput
      label={`${column === 'offer' ? 'Offer Continue' : 'Continue on its own'} after ${STOP_KIND_LABEL[kind].toLowerCase()}`}
      isLabelHidden
      value={(column === 'offer' ? current.allow : current.auto).includes(kind)}
      onChange={(checked) => {
        change(pickKind(current, kind, column, checked));
      }}
    />
  );
}

/** The picker's grid: a row per stop kind, with an Offer box and an Auto box. */
function ResumptionGrid({ current, change }: ResumptionGridProps) {
  const kinds = fieldMeta('turnBehaviour.resumption.allowContinue')?.optionDescriptions;
  const offerDoc = fieldMeta('turnBehaviour.resumption.allowContinue')?.doc;
  const autoDoc = fieldMeta('turnBehaviour.resumption.autoContinue')?.doc;
  const box = (kind: ContinueStopKind, column: 'offer' | 'auto') => (
    <ResumptionBox current={current} change={change} kind={kind} column={column} />
  );
  return (
    <VStack width={280} padding={2}>
      <Table
        density="compact"
        dividers="rows"
        idKey="kind"
        data={CONTINUE_STOP_KINDS.map((kind) => ({ kind }))}
        columns={[
          {
            key: 'kind',
            header: 'After',
            width: proportional(1),
            renderCell: ({ kind }) => (
              <Tooltip content={kinds?.[kind]} hasHoverIndication={false}>
                {STOP_KIND_LABEL[kind]}
              </Tooltip>
            ),
          },
          {
            key: 'offer',
            header: (
              <Tooltip content={offerDoc} hasHoverIndication={false}>
                Offer
              </Tooltip>
            ),
            width: pixel(64),
            align: 'center',
            renderCell: ({ kind }) => box(kind, 'offer'),
          },
          {
            key: 'auto',
            header: (
              <Tooltip content={autoDoc} hasHoverIndication={false}>
                Auto
              </Tooltip>
            ),
            width: pixel(64),
            align: 'center',
            renderCell: ({ kind }) => box(kind, 'auto'),
          },
        ]}
      />
    </VStack>
  );
}

/**
 * Resumption as one picker, a checklist per stop kind. Picking anything turns resumption on, and
 * clearing everything turns it off, so there is no separate switch.
 */
function ResumptionRow({
  value,
  onChange,
}: {
  value: Resumption;
  onChange: (next: Resumption) => void;
}) {
  return (
    <InspectorRow
      label="Continue after"
      path="turnBehaviour.resumption"
      meta={fieldMeta('studio.continueAfter')}
    >
      <StackItem size="fill">
        <ComplexSelector
          label="Continue after"
          isLabelHidden
          size="sm"
          placement="below"
          value={value}
          triggerLabel={
            value.allow.length || value.auto.length ? <ResumptionTokens {...value} /> : undefined
          }
          placeholder="Never"
          onChange={onChange}
        >
          {(current, change) => <ResumptionGrid current={current} change={change} />}
        </ComplexSelector>
      </StackItem>
    </InspectorRow>
  );
}

function ResumptionSection({
  draft,
  set,
}: {
  draft: StudioDraft;
  set: SetSection<'turnBehaviour'>;
}) {
  const turn = draft.turnBehaviour;
  return (
    <InspectorSection title="Resumption" path="turnBehaviour.resumption">
      <ResumptionRow
        value={
          turn.resumeEnabled
            ? { allow: turn.allowContinue, auto: turn.autoContinue }
            : { allow: [], auto: [] }
        }
        onChange={({ allow, auto }) => {
          set({
            resumeEnabled: allow.length > 0 || auto.length > 0,
            allowContinue: allow,
            autoContinue: auto,
            autoContinueList: 'own',
          });
        }}
      />
      {turn.resumeEnabled && (
        <>
          <NumberRow
            label="Max rounds"
            path="turnBehaviour.resumption.maxContinues"
            units="rounds"
            field="maxContinues"
            value={turn.maxContinues}
            min={1}
            isIntegerOnly
            onChange={(maxContinues) => {
              set({ maxContinues });
            }}
          />
          {draftResendsFailedCalls(draft) && (
            <ChoiceRow
              label="Failed call's words"
              path="turnBehaviour.resumption.partialReply"
              field="partialReply"
              isRequired
              hasClear={false}
              value={turn.partialReply}
              options={catalogChoices<PartialReplyMode>('turnBehaviour.resumption.partialReply')}
              onChange={(partialReply) => {
                set({ partialReply });
              }}
            />
          )}
          {takesContinueInstruction(draft) && (
            <TextAreaRow
              label="Instruction"
              path="labels.continue.instruction"
              field="continueInstruction"
              value={turn.continueInstruction}
              placeholder={labelDefault('continue.instruction')}
              onChange={(continueInstruction) => {
                set({ continueInstruction });
              }}
            />
          )}
        </>
      )}
    </InspectorSection>
  );
}

const STEP_LIMIT_SEGMENTS: Segment<StepLimitMode>[] = [
  { value: 'stop', label: 'Stop', icon: IconHandStop },
  { value: 'answer', label: 'Answer', icon: IconMessage },
];

function TurnBehaviourEditor({ draft, setDraft }: { draft: StudioDraft; setDraft: SetDraft }) {
  const turn = draft.turnBehaviour;
  const set = patch(setDraft, 'turnBehaviour');
  return (
    <>
      {draftAllows(draft, 'turnBehaviour.resumption') && (
        <ResumptionSection draft={draft} set={set} />
      )}
      {draftAllows(draft, 'turnBehaviour.allowSteering') && (
        <InspectorSection path="turnBehaviour.allowSteering">
          <SwitchRow
            label="Steering"
            path="turnBehaviour.allowSteering"
            value={turn.allowSteering}
            onChange={(allowSteering) => {
              set({ allowSteering });
            }}
          />
        </InspectorSection>
      )}
      {draftAllows(draft, 'turnBehaviour.atStepLimit') && (
        <InspectorSection path="turnBehaviour.atStepLimit">
          <SegmentedRow
            label="At the step limit"
            path="turnBehaviour.atStepLimit"
            value={turn.atStepLimit}
            segments={STEP_LIMIT_SEGMENTS}
            onChange={(atStepLimit) => {
              set({ atStepLimit });
            }}
          />
        </InspectorSection>
      )}
    </>
  );
}

/** The kernel retries when on-block is left out, so retry stands for the unset pin. */
const ON_BLOCK_SEGMENTS: Segment<BlockedReplyOnBlock>[] = [
  { value: 'retry', label: 'Retry', icon: IconRefresh },
  { value: 'refuse', label: 'Refuse', icon: IconHandStop },
];

const SPEECH_SEGMENTS: Segment<LiveSpeechMode>[] = [
  { value: 'after_check', label: 'After check', icon: IconShieldSearch },
  { value: 'as_it_arrives', label: 'As it arrives', icon: IconPlayerPlay },
];

/** When a live reply's sound plays: once its words pass the checks, or as it arrives. */
function SpeechSection({ guardrails, set }: GuardrailsSectionProps) {
  return (
    <InspectorSection path="guardrails.speech">
      <SegmentedRow
        label="Speech"
        path="guardrails.speech"
        value={guardrails.speech || 'after_check'}
        segments={SPEECH_SEGMENTS}
        onChange={(speech) => {
          set({ speech: speech === 'after_check' ? '' : speech });
        }}
      />
    </InspectorSection>
  );
}

type TaintGate = Exclude<GuardrailsDraft['taintWrite'], ''>;

/** In the kernel's order, weakest first. */
const TAINT_SEGMENTS: Segment<TaintGate>[] = [
  { value: 'off', label: 'Log', icon: IconFlag },
  { value: 'confirm', label: 'Ask', icon: IconUserCheck },
  { value: 'block', label: 'Refuse', icon: IconBan },
];

const taintRank = (gate: TaintGate) => TAINT_SEGMENTS.findIndex((s) => s.value === gate);

/** A destructive call also writes, so the picks weaker than writes are closed. */
function destructiveSegments(write: TaintGate): Segment<TaintGate>[] {
  return TAINT_SEGMENTS.map((segment) =>
    taintRank(segment.value) < taintRank(write)
      ? {
          ...segment,
          isDisabled: true,
          disabledMessage: 'A destructive call also writes, so it is held at least as writes are.',
        }
      : segment,
  );
}

/** The After a remote read rows: each access, then destinations only remote content named. */
function TaintSection({ guardrails, set }: GuardrailsSectionProps) {
  const on = useContext(RunsOn);
  const write = guardrails.taintWrite || 'off';
  const destructive = guardrails.taintDestructive || write;
  return (
    <InspectorSection
      title="After a remote read"
      path="guardrails.taint"
      note={studioTaintNote(on)}
    >
      <SegmentedRow
        label="Writes"
        path="guardrails.taint.afterRemoteRead.write"
        value={write}
        segments={TAINT_SEGMENTS}
        onChange={(gate) => {
          // why: A destructive pick no stricter than the new writes would be refused, or say nothing.
          const keeps = taintRank(destructive) > taintRank(gate) && guardrails.taintDestructive;
          set({ taintWrite: gate === 'off' ? '' : gate, taintDestructive: keeps || '' });
        }}
      />
      <SegmentedRow
        label="Destructive"
        path="guardrails.taint.afterRemoteRead.destructive"
        value={destructive}
        segments={destructiveSegments(write)}
        onChange={(gate) => {
          set({ taintDestructive: gate === write ? '' : gate });
        }}
      />
      <SegmentedRow
        label="New address"
        path="guardrails.taint.remoteDestination"
        value={guardrails.taintRemoteDestination || 'off'}
        segments={TAINT_SEGMENTS}
        onChange={(gate) => {
          set({ taintRemoteDestination: gate === 'off' ? '' : gate });
        }}
      />
    </InspectorSection>
  );
}

type UrlDetector = keyof GuardrailsDraft['allow'];
type UrlAllowDraft = GuardrailsDraft['allow'][UrlDetector];

/** The addresses an image or link detector lets through besides the ones the model was given. */
function UrlAllowRows({
  detector,
  allow,
  onChange,
}: {
  detector: UrlDetector;
  allow: UrlAllowDraft;
  onChange: (next: UrlAllowDraft) => void;
}) {
  return (
    <>
      <NamesRow
        label="Allowed hosts"
        path={`guardrails.detect.${detector}.allow.hosts`}
        field={`allow.${detector}.hosts`}
        value={allow.hosts}
        onChange={(hosts) => {
          onChange({ ...allow, hosts });
        }}
      />
      <SwitchRow
        label="Tool URLs"
        path={`guardrails.detect.${detector}.allow.fromTools`}
        value={allow.fromTools}
        onChange={(fromTools) => {
          onChange({ ...allow, fromTools });
        }}
      />
    </>
  );
}

/** The guardrails slice of the draft and its setter, for each guardrails section. */
interface GuardrailsSectionProps {
  guardrails: GuardrailsDraft;
  set: (change: Partial<GuardrailsDraft>) => void;
}

/** The note that binds the canary, on the canary leak detector's page while it reads somewhere. */
function CanarySection({ guardrails, set }: GuardrailsSectionProps) {
  return (
    <InspectorSection>
      <TextAreaRow
        label="Bind note"
        path="labels.canary.bind_note"
        field="canaryBindNote"
        value={guardrails.canaryBindNote}
        placeholder={labelDefault('canary.bind_note')}
        onChange={(canaryBindNote) => {
          set({ canaryBindNote });
        }}
      />
    </InspectorSection>
  );
}

/**
 * Retries and guidance, shown when a blocked reply goes back to the agent. At no retries nothing goes
 * back, so the row says what the visitor reads in place of the reply, and guidance has no reader.
 */
function BlockedReplyRetryRows({
  guardrails,
  withheld,
  set,
}: GuardrailsSectionProps & {
  /** The line a visitor reads when a reply is withheld. */
  withheld: string;
}) {
  const isNever = guardrails.blockedReplyMaxRetries === 0;
  return (
    <>
      <NumberRow
        label="Retries"
        path="guardrails.blockedReply.maxRetries"
        units="retries"
        field="blockedReplyMaxRetries"
        value={guardrails.blockedReplyMaxRetries}
        min={0}
        isIntegerOnly
        status={
          isNever
            ? {
                type: 'warning',
                message: `At 0 a blocked reply is not rewritten. The visitor reads: \u201c${withheld}\u201d`,
              }
            : undefined
        }
        onChange={(blockedReplyMaxRetries) => {
          set({ blockedReplyMaxRetries });
        }}
      />
      {!isNever && (
        <TextAreaRow
          label="Guidance"
          path="labels.egress.default_repair_guidance"
          field="egressRepairGuidance"
          value={guardrails.egressRepairGuidance}
          placeholder={labelDefault('egress.default_repair_guidance')}
          onChange={(egressRepairGuidance) => {
            set({ egressRepairGuidance });
          }}
        />
      )}
    </>
  );
}

/** What happens to a reply a detector blocks. */
function BlockedReplySection({
  guardrails,
  withheld,
  set,
}: GuardrailsSectionProps & { withheld: string }) {
  return (
    <InspectorSection path="guardrails.blockedReply">
      <SegmentedRow
        label="On block"
        path="guardrails.blockedReply.onBlock"
        value={guardrails.blockedReplyOnBlock || 'retry'}
        segments={ON_BLOCK_SEGMENTS}
        onChange={(onBlock) => {
          set({ blockedReplyOnBlock: onBlock === 'retry' ? '' : onBlock });
        }}
      />
      {guardrails.blockedReplyOnBlock === 'refuse' ? (
        <TextAreaRow
          label="Message"
          path="labels.egress.refusal"
          field="egressRefusal"
          value={guardrails.egressRefusal}
          placeholder={labelDefault('egress.refusal')}
          onChange={(egressRefusal) => {
            set({ egressRefusal });
          }}
        />
      ) : (
        <BlockedReplyRetryRows guardrails={guardrails} withheld={withheld} set={set} />
      )}
    </InspectorSection>
  );
}

function NetworkSection({ guardrails, set }: GuardrailsSectionProps) {
  const on = useContext(RunsOn);
  const runtime = useContext(LocalConnection)?.runtime ?? on;
  return (
    <InspectorSection title="Network" path="guardrails.network" note={studioNetworkNote(runtime)}>
      <SwitchRow
        label="Private"
        path="guardrails.network.allowPrivateNetworks"
        value={guardrails.allowPrivateNetworks}
        onChange={(allowPrivateNetworks) => {
          set({ allowPrivateNetworks });
        }}
      />
      <NamesRow
        label="Allow hosts"
        path="guardrails.network.allowedHosts"
        field="allowedHosts"
        value={guardrails.allowedHosts}
        placeholder="None: private hosts stay blocked"
        isDisabled={guardrails.allowPrivateNetworks}
        disabledMessage="Every private host is already allowed."
        onChange={(allowedHosts) => {
          set({ allowedHosts });
        }}
      />
      <NamesRow
        label="Schemes"
        path="guardrails.network.allowedSchemes"
        field="allowedSchemes"
        value={guardrails.allowedSchemes}
        onChange={(allowedSchemes) => {
          set({ allowedSchemes });
        }}
      />
    </InspectorSection>
  );
}

function QuotaSection({ guardrails, set }: GuardrailsSectionProps) {
  return (
    <InspectorSection title="Quota" path="guardrails.quota" note={sectionNote('quota')}>
      <SwitchRow
        label="Daily cap"
        path="guardrails.quota"
        value={guardrails.quotaEnabled}
        onChange={(quotaEnabled) => {
          set({ quotaEnabled });
        }}
      />
      {guardrails.quotaEnabled && (
        <>
          <NumberRow
            label="Per day"
            path="guardrails.quota.perDay"
            field="quotaPerDay"
            isRequired
            value={guardrails.quotaPerDay}
            min={1}
            units="turns"
            isIntegerOnly
            onChange={(quotaPerDay) => {
              set({ quotaPerDay });
            }}
          />
          <TextAreaRow
            label="Message"
            path="labels.quota.exhausted"
            field="quotaMessage"
            value={guardrails.quotaMessage}
            placeholder={labelDefault('quota.exhausted', {
              perDay: guardrails.quotaPerDay ?? '{perDay}',
            })}
            onChange={(quotaMessage) => {
              set({ quotaMessage });
            }}
          />
        </>
      )}
    </InspectorSection>
  );
}

/** Every action, so one the kernel adds fails the type check until it has an icon. */
const DETECT_ACTION_ICON: Record<DetectAction, IconType> = {
  ignore: IconEyeOff,
  flag: IconFlag,
  redact: IconEraser,
  block: IconBan,
};
/** Every action, with the one the kernel recommends marked. */
function detectSegments(recommended?: DetectAction): Segment<DetectAction>[] {
  return DETECT_ACTIONS.map((action) => ({
    value: action,
    label: DETECT_ACTION_META[action].label,
    icon: DETECT_ACTION_ICON[action],
    isRecommended: action === recommended,
  }));
}
/** "Mixed": the pick a detector shows while its boundaries differ. Offered only then, already picked. */
const MIXED_SEGMENT: Segment<'mixed'> = {
  value: 'mixed',
  label: 'Mixed',
  icon: IconAdjustmentsHorizontal,
  description: sectionNote('detect.mixed'),
};

type ToolKind = (typeof TOOL_KINDS)[number];
const TOOL_KIND_LABEL: Record<ToolKind, string> = {
  function: 'Function',
  http: 'HTTP',
  mcp: 'MCP',
  agent: 'Agent',
};
/** Where a tool's text crosses, with the boundary each kind of tool has there. */
const TOOL_CROSSINGS: { title: string; boundary: (kind: ToolKind) => Boundary }[] = [
  { title: 'Tool arguments', boundary: (kind) => `tool_arguments_${kind}` },
  { title: 'Tool output', boundary: (kind) => `tool_output_${kind}` },
  { title: 'Tool errors', boundary: (kind) => `tool_failure_${kind}` },
  { title: 'Shown from tools', boundary: (kind) => `tool_shown_${kind}` },
];
const TOOL_BOUNDARY_SET: ReadonlySet<Boundary> = new Set(TOOL_BOUNDARIES);

/** A detector's catalog key: Theorem's by name, and `*` for any of the builder's own. */
type DetectorPath = Detector | '*';

/** One boundary of one detector: what happens to a match there. */
function BoundaryRow({
  label,
  detector,
  boundary,
  actions,
  recommended,
  onChange,
}: {
  label: string;
  detector: DetectorPath;
  boundary: Boundary;
  actions: Record<Boundary, DetectAction>;
  recommended?: DetectAction;
  onChange: (next: Record<Boundary, DetectAction>) => void;
}) {
  return (
    <SegmentedRow
      label={label}
      path={`guardrails.detect.${detector}.at.${boundary}`}
      value={actions[boundary]}
      segments={detectSegments(recommended)}
      onChange={(action) => {
        onChange({ ...actions, [boundary]: action });
      }}
    />
  );
}

/**
 * One control for a detector's every boundary: it shows the action they share, or "Mixed" when
 * they differ, and a pick sets them all.
 */
function ActionRow({
  detector,
  label,
  defaults,
  boundaries,
  actions,
  status,
  trailing,
  onChange,
}: {
  detector: DetectorPath;
  label: string;
  /** What the kernel does at each boundary left alone; a builder's own detector has none. */
  defaults?: Readonly<Partial<Record<Boundary, DetectAction>>>;
  boundaries: readonly Boundary[];
  actions: Record<Boundary, DetectAction>;
  status?: ReturnType<ReturnType<typeof useFieldStatus>>;
  trailing?: ReactNode;
  onChange: (next: Record<Boundary, DetectAction>) => void;
}) {
  const taken = [...new Set(boundaries.map((boundary) => actions[boundary]))];
  const uniform = taken.length === 1;
  // One action is recommended for the whole detector only when every boundary recommends the same.
  const recommended = [...new Set(boundaries.map((boundary) => defaults?.[boundary]))];
  const segments = detectSegments(recommended.length === 1 ? recommended[0] : undefined);
  return (
    <SegmentedRow
      label={label}
      path={`guardrails.detect.${detector}.action`}
      value={uniform ? taken[0] : 'mixed'}
      segments={uniform ? segments : [...segments, MIXED_SEGMENT]}
      status={status}
      trailing={trailing}
      onChange={(action) => {
        if (action === 'mixed') return;
        const next = { ...actions };
        for (const boundary of boundaries) next[boundary] = action;
        onChange(next);
      }}
    />
  );
}

/** Every boundary of one detector, in the kernel's order, a tool's under the crossing it is. */
function BoundaryRows({
  detector,
  defaults,
  boundaries,
  actions,
  onChange,
}: {
  detector: DetectorPath;
  defaults?: Readonly<Partial<Record<Boundary, DetectAction>>>;
  boundaries: readonly Boundary[];
  actions: Record<Boundary, DetectAction>;
  onChange: (next: Record<Boundary, DetectAction>) => void;
}) {
  const has = new Set(boundaries);
  // The boundaries that are not a tool's, which sit either side of the tool ones in the kernel's order.
  const plain = boundaries.filter((boundary) => !TOOL_BOUNDARY_SET.has(boundary));
  const firstTool = BOUNDARIES.findIndex((boundary) => TOOL_BOUNDARY_SET.has(boundary));
  const row = (boundary: Boundary, label: string) => (
    <BoundaryRow
      key={boundary}
      label={label}
      detector={detector}
      boundary={boundary}
      actions={actions}
      recommended={defaults?.[boundary]}
      onChange={onChange}
    />
  );
  return (
    <>
      {plain
        .filter((boundary) => BOUNDARIES.indexOf(boundary) < firstTool)
        .map((boundary) => row(boundary, BOUNDARY_META[boundary].label))}
      {TOOL_CROSSINGS.filter((crossing) =>
        TOOL_KINDS.some((kind) => has.has(crossing.boundary(kind))),
      ).map((crossing) => (
        <VStack key={crossing.title} gap={2}>
          <InspectorGroupTitle title={crossing.title} />
          {TOOL_KINDS.filter((kind) => has.has(crossing.boundary(kind))).map((kind) =>
            row(crossing.boundary(kind), TOOL_KIND_LABEL[kind]),
          )}
        </VStack>
      ))}
      {plain
        .filter((boundary) => BOUNDARIES.indexOf(boundary) > firstTool)
        .map((boundary) => row(boundary, BOUNDARY_META[boundary].label))}
    </>
  );
}

/**
 * What a detector does with a match: one control for every boundary, and each boundary's own
 * under it, shut until opened. It starts open while the boundaries differ.
 */
function ActionSection({
  detector,
  defaults,
  boundaries,
  actions,
  status,
  onChange,
}: {
  detector: DetectorPath;
  defaults?: Readonly<Partial<Record<Boundary, DetectAction>>>;
  boundaries: readonly Boundary[];
  actions: Record<Boundary, DetectAction>;
  status?: ReturnType<ReturnType<typeof useFieldStatus>>;
  onChange: (next: Record<Boundary, DetectAction>) => void;
}) {
  const uniform = new Set(boundaries.map((boundary) => actions[boundary])).size === 1;
  return (
    <InspectorSection>
      <ActionRow
        detector={detector}
        label="On a match"
        defaults={defaults}
        boundaries={boundaries}
        actions={actions}
        status={status}
        onChange={onChange}
      />
      {boundaries.length > 1 && (
        <CollapsibleGroup type="multiple" density="compact" defaultValue={uniform ? [] : ['each']}>
          <Collapsible value="each" trigger={<Text type="supporting">Each boundary</Text>}>
            <VStack gap={3}>
              <BoundaryRows
                detector={detector}
                defaults={defaults}
                boundaries={boundaries}
                actions={actions}
                onChange={onChange}
              />
            </VStack>
          </Collapsible>
        </CollapsibleGroup>
      )}
    </InspectorSection>
  );
}

const PATTERN_KIND_SEGMENTS: Segment<PatternDraft['kind']>[] = [
  {
    value: 'words',
    label: 'Words',
    icon: IconAbc,
    description: 'A list of words, each matched whole, whatever its case.',
  },
  {
    value: 'pattern',
    label: 'Regular expression',
    icon: IconRegex,
    description: 'One regular expression, with its own flags.',
  },
];

/** The flags a regular expression takes, each by what it does. */
const REGEX_FLAGS = [
  { flag: 'i', label: 'Ignore case' },
  { flag: 'm', label: '^ and $ match each line' },
  { flag: 's', label: '. matches line breaks' },
  { flag: 'u', label: 'Unicode' },
];

/** A regular expression's flags as a checklist: the ones set are checked. */
function RegexFlagsRow({
  detector,
  flags,
  onChange,
}: {
  detector: DetectorPath;
  flags: string;
  onChange: (next: string) => void;
}) {
  return (
    <InspectorRow label="Options" path={`guardrails.detect.${detector}.patterns.*.flags`}>
      <StackItem size="fill">
        <CheckboxList
          label="Options"
          isLabelHidden
          density="compact"
          value={REGEX_FLAGS.filter(({ flag }) => flags.includes(flag)).map(({ flag }) => flag)}
          onChange={(checked) => {
            onChange(
              REGEX_FLAGS.filter(({ flag }) => checked.includes(flag))
                .map(({ flag }) => flag)
                .join(''),
            );
          }}
        >
          {REGEX_FLAGS.map(({ flag, label }) => (
            <CheckboxListItem key={flag} value={flag} label={label} />
          ))}
        </CheckboxList>
      </StackItem>
    </InspectorRow>
  );
}

/** One of the builder's patterns: its name, and the words or the regular expression it matches. */
function PatternRows({
  detector,
  pattern,
  index,
  status,
  onChange,
  onRemove,
}: {
  detector: DetectorPath;
  pattern: PatternDraft;
  index: number;
  status?: ReturnType<ReturnType<typeof useFieldStatus>>;
  onChange: (next: PatternDraft) => void;
  onRemove: () => void;
}) {
  const remove = `Remove ${pattern.name.trim() || `pattern ${String(index + 1)}`}`;
  return (
    <VStack gap={2}>
      <InspectorRow
        label="Name"
        path={`guardrails.detect.${detector}.patterns.*.name`}
        hasIssue={status !== undefined}
      >
        <StackItem size="fill">
          <TextInput
            label={`Pattern ${String(index + 1)} name`}
            isLabelHidden
            size="sm"
            status={status}
            value={pattern.name}
            placeholder="codenames"
            onChange={(name) => {
              onChange({ ...pattern, name });
            }}
          />
        </StackItem>
        <Tooltip content={remove}>
          <IconButton
            label={remove}
            variant="ghost"
            size="sm"
            icon={<Icon icon={IconX} size="sm" />}
            onClick={onRemove}
          />
        </Tooltip>
      </InspectorRow>
      <SegmentedRow
        label="Matches"
        path={`guardrails.detect.${detector}.patterns`}
        meta={fieldMeta('studio.patternKind')}
        value={pattern.kind}
        segments={PATTERN_KIND_SEGMENTS}
        onChange={(kind) => {
          onChange({ ...pattern, kind });
        }}
      />
      {pattern.kind === 'words' ? (
        <NamesRow
          label="Words"
          path={`guardrails.detect.${detector}.patterns.*.words`}
          value={pattern.words}
          placeholder="Bluebird"
          onChange={(words) => {
            onChange({ ...pattern, words });
          }}
        />
      ) : (
        <>
          <TextRow
            label="Expression"
            path={`guardrails.detect.${detector}.patterns.*.pattern`}
            value={pattern.pattern}
            hint="ORD-\d{6}"
            onChange={(source) => {
              onChange({ ...pattern, pattern: source });
            }}
          />
          <RegexFlagsRow
            detector={detector}
            flags={pattern.flags}
            onChange={(flags) => {
              onChange({ ...pattern, flags });
            }}
          />
        </>
      )}
    </VStack>
  );
}

/** The builder's own patterns for one detector; `field` is the draft field their issues are reported at. */
function PatternList({
  detector,
  field,
  patterns,
  onChange,
}: {
  detector: DetectorPath;
  field: string;
  patterns: PatternDraft[];
  onChange: (next: PatternDraft[]) => void;
}) {
  const status = useFieldStatus()(field);
  return (
    <>
      {patterns.map((pattern, index) => (
        <PatternRows
          // biome-ignore lint/suspicious/noArrayIndexKey: patterns have no id and are only appended or removed
          key={index}
          detector={detector}
          pattern={pattern}
          index={index}
          status={status}
          onChange={(next) => {
            onChange(patterns.map((each, at) => (at === index ? next : each)));
          }}
          onRemove={() => {
            onChange(patterns.filter((_, at) => at !== index));
          }}
        />
      ))}
      <Button
        label="Add pattern"
        variant="ghost"
        size="sm"
        icon={<Icon icon={IconPlus} size="sm" />}
        onClick={() => {
          onChange([...patterns, newPattern()]);
        }}
      />
    </>
  );
}

type PatternUse = 'theorem' | 'mine' | 'both';
const PATTERN_USE_SEGMENTS: Segment<PatternUse>[] = [
  {
    value: 'theorem',
    label: "theorem's",
    icon: IconTheorem,
    description: sectionNote('detect.source.theorem'),
  },
  {
    value: 'mine',
    label: 'Mine',
    icon: IconWriting,
    description: sectionNote('detect.source.mine'),
  },
  {
    value: 'both',
    label: 'Both',
    icon: IconLayersUnion,
    description: sectionNote('detect.source.both'),
  },
];

/**
 * Whose patterns one of Theorem's detectors reads with, and the builder's when it reads with them.
 * Patterns set aside by a move to Theorem's alone come back on a move away, while the page is open.
 */
function PatternSourceSection({
  detector,
  source,
  onChange,
}: {
  detector: Detector;
  source: PatternSourceDraft;
  onChange: (next: PatternSourceDraft) => void;
}) {
  const setAside = useRef<PatternDraft[]>([]);
  const mine = source.patterns.length > 0;
  const use: PatternUse = source.theorem ? (mine ? 'both' : 'theorem') : 'mine';
  return (
    <InspectorSection title="Patterns" hint={SECTION_HINTS.patterns}>
      <SegmentedRow
        label="Read with"
        path={`guardrails.detect.${detector}.theorem`}
        value={use}
        segments={PATTERN_USE_SEGMENTS}
        onChange={(next) => {
          if (next === 'theorem') {
            setAside.current = source.patterns;
            onChange({ ...source, theorem: true, patterns: [] });
            return;
          }
          const kept = setAside.current.length ? setAside.current : [newPattern()];
          onChange({
            ...source,
            theorem: next === 'both',
            patterns: mine ? source.patterns : kept,
          });
        }}
      />
      {use !== 'theorem' && (
        <PatternList
          detector={detector}
          field={`sources.${detector}.patterns`}
          patterns={source.patterns}
          onChange={(patterns) => {
            onChange({ ...source, patterns });
          }}
        />
      )}
      {/* A hint speaks for the builder's patterns, so it shows once there is one. */}
      {mine && (
        <TextRow
          label="Retry hint"
          path={`guardrails.detect.${detector}.hint`}
          field={`sources.${detector}.hint`}
          value={source.hint}
          onChange={(hint) => {
            onChange({ ...source, hint });
          }}
        />
      )}
    </InspectorSection>
  );
}

function isUrlDetector(detector: Detector): detector is UrlDetector {
  return DETECTOR_META[detector].allow === 'urls';
}

/** The detector the editor has open: one of Theorem's by name, or one of the builder's by position. */
type OpenDetector = { detector: Detector } | { own: number };

/** A problem with the detectors as a whole, such as a key of the builder's the kernel refuses. */
function DetectIssue() {
  const status = useFieldStatus()('detect');
  return status?.message ? <Banner status="error" title={status.message} /> : null;
}

/**
 * What a detector's row says when a field on its page has an issue, so the list shows where: the
 * issue when there is one, a count when there are more, since the page says each on its own row.
 */
function usePageIssues(): (
  onPage: (issue: StudioIssue) => boolean,
) => ReturnType<ReturnType<typeof useFieldStatus>> | undefined {
  const issues = useContext(NodeIssues);
  return (onPage) => {
    const messages = issues.filter(onPage).map((issue) => issue.message);
    if (messages.length === 0) return undefined;
    const [only] = messages;
    return {
      type: 'error',
      message: messages.length === 1 ? only : `${String(messages.length)} things to fix`,
    };
  };
}

/** The button at the end of a detector's row that opens its page. */
function OpenDetectorButton({ label, onOpen }: { label: string; onOpen: () => void }) {
  const open = `Open ${label}: patterns and boundaries`;
  return (
    <Tooltip content={open}>
      <IconButton
        label={open}
        variant="ghost"
        size="sm"
        icon={<Icon icon={IconChevronRight} size="sm" />}
        onClick={onOpen}
      />
    </Tooltip>
  );
}

/** What an own detector is called before it has a label. */
const ownName = (detector: OwnDetectorDraft) =>
  detector.label.trim() || detector.key.trim() || 'New detector';

/**
 * Every detector on one line: its name and what it does with a match, then the button that opens
 * its page. Theorem's sit under their group, the builder's own under "Custom detectors", and one that applies
 * at no boundary the profile has is left out.
 */
function DetectSection({
  guardrails,
  boundaries,
  set,
  onOpen,
}: GuardrailsSectionProps & {
  boundaries: readonly Boundary[];
  onOpen: (open: OpenDetector) => void;
}) {
  const { detect, own } = guardrails;
  const pageIssue = usePageIssues();
  const has = new Set(boundaries);
  const groups = DETECTOR_GROUPS.map((group) => ({
    group,
    rows: DETECTORS.filter((detector) => DETECTOR_META[detector].group === group)
      .map((detector) => ({
        detector,
        applies: DETECTOR_BOUNDARIES[detector].filter((boundary) => has.has(boundary)),
      }))
      .filter(({ applies }) => applies.length > 0),
  })).filter(({ rows }) => rows.length > 0);
  return (
    <InspectorSection title="Detect" path="guardrails.detect">
      <DetectIssue />
      {groups.map(({ group, rows }) => (
        <VStack key={group} gap={2}>
          <InspectorGroupTitle
            title={DETECTOR_GROUP_META[group].label}
            hint={DETECTOR_GROUP_META[group].doc}
          />
          {rows.map(({ detector, applies }) => (
            <ActionRow
              key={detector}
              detector={detector}
              label={DETECTOR_META[detector].short ?? DETECTOR_META[detector].label}
              defaults={DETECTOR_META[detector].defaults}
              boundaries={applies}
              actions={detect[detector]}
              status={pageIssue(
                ({ field }) =>
                  field?.startsWith(`sources.${detector}.`) === true ||
                  field?.startsWith(`allow.${detector}.`) === true ||
                  (field === 'innocentNames' && DETECTOR_META[detector].allow === 'names'),
              )}
              trailing={
                <OpenDetectorButton
                  label={DETECTOR_META[detector].label}
                  onOpen={() => {
                    onOpen({ detector });
                  }}
                />
              }
              onChange={(actions) => {
                set({ detect: { ...detect, [detector]: actions } });
              }}
            />
          ))}
        </VStack>
      ))}
      <VStack gap={2}>
        <InspectorGroupTitle title="Custom detectors" hint={sectionNote('detect.own')} />
        {own.map((detector, index) => (
          <ActionRow
            // biome-ignore lint/suspicious/noArrayIndexKey: detectors are keyed by text the builder is typing
            key={index}
            detector="*"
            label={ownName(detector)}
            boundaries={boundaries}
            actions={detector.at}
            status={pageIssue(
              ({ field, index: at }) =>
                (field === 'own' && at === index) ||
                field?.startsWith(`own.${String(index)}.`) === true,
            )}
            trailing={
              <OpenDetectorButton
                label={ownName(detector)}
                onOpen={() => {
                  onOpen({ own: index });
                }}
              />
            }
            onChange={(at) => {
              set({ own: own.map((each, i) => (i === index ? { ...detector, at } : each)) });
            }}
          />
        ))}
        <Button
          label="Add detector"
          variant="ghost"
          size="sm"
          icon={<Icon icon={IconPlus} size="sm" />}
          onClick={() => {
            set({ own: [...own, newOwnDetector()] });
            onOpen({ own: own.length });
          }}
        />
      </VStack>
    </InspectorSection>
  );
}

/**
 * The top of a page inside a node, such as a detector's: the way back to the list, its name, and
 * what it is, with anything wrong with the list as a whole under them.
 */
function PageHeader({
  title,
  doc,
  back,
  trailing,
  onBack,
  children,
}: {
  title: string;
  doc?: string;
  /** What the back button says, such as "Back to detectors". */
  back: string;
  trailing?: ReactNode;
  onBack: () => void;
  children?: ReactNode;
}) {
  return (
    <Section variant="transparent" padding={3}>
      <VStack gap={1}>
        <HStack gap={1} vAlign="center">
          <Tooltip content={back}>
            <IconButton
              label={back}
              variant="ghost"
              size="sm"
              icon={<Icon icon={IconArrowLeft} size="sm" />}
              onClick={onBack}
            />
          </Tooltip>
          <StackItem size="fill">
            <Text type="label" weight="semibold">
              {title}
            </Text>
          </StackItem>
          {trailing}
        </HStack>
        {doc && <Text type="supporting">{doc}</Text>}
        {children}
      </VStack>
    </Section>
  );
}

/** One of Theorem's detectors: its action, whose patterns it reads with, what it lets through, its boundaries. */
function DetectorPage({
  detector,
  boundaries,
  hasCanary,
  guardrails,
  set,
  onBack,
}: GuardrailsSectionProps & {
  detector: Detector;
  /** The boundaries of the profile the detector applies at. */
  boundaries: readonly Boundary[];
  /** The profile plants a canary, so the note that binds it can be worded. */
  hasCanary: boolean;
  onBack: () => void;
}) {
  const { detect, allow, sources, innocentNames } = guardrails;
  const meta = DETECTOR_META[detector];
  const setActions = (actions: Record<Boundary, DetectAction>) => {
    set({ detect: { ...detect, [detector]: actions } });
  };
  return (
    <>
      <PageHeader title={meta.label} doc={meta.doc} back="Back to detectors" onBack={onBack}>
        <DetectIssue />
      </PageHeader>
      <ActionSection
        detector={detector}
        defaults={meta.defaults}
        boundaries={boundaries}
        actions={detect[detector]}
        onChange={setActions}
      />
      {detector === 'canary_leak' && hasCanary && (
        <CanarySection guardrails={guardrails} set={set} />
      )}
      {meta.patterns && (
        <PatternSourceSection
          detector={detector}
          source={sources[detector]}
          onChange={(next) => {
            set({ sources: { ...sources, [detector]: next } });
          }}
        />
      )}
      {isUrlDetector(detector) && (
        <InspectorSection title="Allow" hint={SECTION_HINTS.allow}>
          <UrlAllowRows
            detector={detector}
            allow={allow[detector]}
            onChange={(next) => {
              set({ allow: { ...allow, [detector]: next } });
            }}
          />
        </InspectorSection>
      )}
      {meta.allow === 'names' && (
        <InspectorSection title="Allow" hint={SECTION_HINTS.allow}>
          <NamesRow
            label="Names"
            path={`guardrails.detect.${detector}.allow.names`}
            field="innocentNames"
            value={innocentNames}
            onChange={(names) => {
              set({ innocentNames: names });
            }}
          />
        </InspectorSection>
      )}
      <Suspense fallback={null}>
        <DetectorTester only={detector} />
      </Suspense>
    </>
  );
}

/** One detector of the builder's own: its name and key, its action, its patterns, its boundaries. */
function OwnDetectorPage({
  detector,
  index,
  boundaries,
  onChange,
  onRemove,
  onBack,
}: {
  detector: OwnDetectorDraft;
  index: number;
  boundaries: readonly Boundary[];
  onChange: (next: OwnDetectorDraft) => void;
  onRemove: () => void;
  onBack: () => void;
}) {
  const statusAt = useFieldStatus();
  const status = statusAt('own', index);
  const remove = `Remove ${ownName(detector)}`;
  const setActions = (at: Record<Boundary, DetectAction>) => {
    onChange({ ...detector, at });
  };
  return (
    <>
      <PageHeader
        title={ownName(detector)}
        doc={fieldMeta('guardrails.detect.*')?.doc}
        back="Back to detectors"
        trailing={
          <Tooltip content={remove}>
            <IconButton
              label={remove}
              variant="ghost"
              size="sm"
              icon={<Icon icon={IconTrash} size="sm" />}
              onClick={onRemove}
            />
          </Tooltip>
        }
        onBack={onBack}
      >
        <DetectIssue />
      </PageHeader>
      <InspectorSection title="Detector" hint={SECTION_HINTS.detector}>
        <TextRow
          label="Name"
          path="guardrails.detect.*.label"
          field={`own.${String(index)}.label`}
          value={detector.label}
          placeholder="Codenames"
          onChange={(label) => {
            onChange({ ...detector, label });
          }}
        />
        <TextRow
          label="Key"
          path="guardrails.detect.*"
          meta={fieldMeta('studio.detectorKey')}
          status={status}
          value={detector.key}
          placeholder="acme.codenames"
          onChange={(key) => {
            onChange({ ...detector, key });
          }}
        />
      </InspectorSection>
      <ActionSection
        detector="*"
        boundaries={boundaries}
        actions={detector.at}
        status={statusAt(`own.${String(index)}.at`)}
        onChange={setActions}
      />
      <InspectorSection>
        <SegmentedRow<OwnDetectorDraft['contentOf']['reads']>
          label="Tools’ content"
          path="guardrails.detect.*.contentOf"
          value={detector.contentOf.reads}
          segments={CONTENT_OF_SEGMENTS}
          onChange={(reads) => {
            onChange({ ...detector, contentOf: { ...detector.contentOf, reads } });
          }}
        />
        {detector.contentOf.reads !== 'everything' && (
          <NamesRow
            label="Tools"
            path="guardrails.detect.*.contentOf"
            meta={fieldMeta('studio.contentTools')}
            field={`own.${String(index)}.contentOf`}
            value={detector.contentOf.tools}
            onChange={(tools) => {
              onChange({ ...detector, contentOf: { ...detector.contentOf, tools } });
            }}
          />
        )}
        <PatternList
          detector="*"
          field={`own.${String(index)}.patterns`}
          patterns={detector.patterns}
          onChange={(patterns) => {
            onChange({ ...detector, patterns });
          }}
        />
        <TextRow
          label="Retry hint"
          path="guardrails.detect.*.hint"
          field={`own.${String(index)}.hint`}
          value={detector.hint}
          onChange={(hint) => {
            onChange({ ...detector, hint });
          }}
        />
      </InspectorSection>
      <Suspense fallback={null}>
        <DetectorTester only={detector.key} />
      </Suspense>
    </>
  );
}

/** The page for `open`, or `undefined` when what it names is gone or applies nowhere in this profile. */
function openDetectorPage(
  open: OpenDetector | null,
  { guardrails, set }: GuardrailsSectionProps,
  boundaries: readonly Boundary[],
  hasCanary: boolean,
  onBack: () => void,
): ReactNode {
  if (open === null) return undefined;
  if ('detector' in open) {
    const has = new Set(boundaries);
    const applies = DETECTOR_BOUNDARIES[open.detector].filter((boundary) => has.has(boundary));
    if (applies.length === 0) return undefined;
    return (
      <DetectorPage
        detector={open.detector}
        boundaries={applies}
        hasCanary={hasCanary}
        guardrails={guardrails}
        set={set}
        onBack={onBack}
      />
    );
  }
  const { own } = guardrails;
  const detector = own.at(open.own);
  if (!detector) return undefined;
  return (
    <OwnDetectorPage
      detector={detector}
      index={open.own}
      boundaries={boundaries}
      onChange={(next) => {
        set({ own: own.map((each, at) => (at === open.own ? next : each)) });
      }}
      onRemove={() => {
        set({ own: own.filter((_, at) => at !== open.own) });
        onBack();
      }}
      onBack={onBack}
    />
  );
}

/** The nearest element above `node` that scrolls it. */
function scrollerOf(node: HTMLElement): HTMLElement | null {
  for (let up = node.parentElement; up; up = up.parentElement) {
    if (/auto|scroll/.test(getComputedStyle(up).overflowY)) return up;
  }
  return null;
}

/** Fades `node` out at the theme's fast duration and standard curve, at once when motion is off. */
async function fadeOut(node: HTMLElement): Promise<void> {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const style = getComputedStyle(node);
  const time = style.getPropertyValue('--duration-fast').trim();
  const fade = node.animate([{ opacity: 1 }, { opacity: 0 }], {
    duration: Number.parseFloat(time) * (time.endsWith('ms') ? 1 : 1000),
    easing: style.getPropertyValue('--ease-standard').trim(),
    fill: 'forwards',
  });
  await fade.finished.catch(() => undefined);
}

/**
 * A node's list and the page one of its rows opens, one at a time: `show` fades the view out and
 * swaps it, and `frame` holds what is shown. A page opens at its top, and the list comes back
 * where it was left.
 */
function usePageSwap<T>() {
  const [open, setOpen] = useState<T | null>(null);
  const view = useRef<HTMLDivElement>(null);
  // Where the list was scrolled to when a page opened, to put it back there.
  const listScroll = useRef(0);
  const leavePage = useContext(LeavePage);
  const show = (next: T | null) => {
    const node = view.current;
    if (node && open === null) listScroll.current = scrollerOf(node)?.scrollTop ?? 0;
    const left = leavePage();
    const swap = () => {
      left();
      setOpen(next);
    };
    if (node) void fadeOut(node).then(swap);
    else swap();
  };
  /** `viewKey` is `'list'` for the list, and names the page otherwise. */
  const frame = (viewKey: string, children: ReactNode) => (
    <PageFrame viewKey={viewKey} view={view} listScroll={listScroll}>
      {children}
    </PageFrame>
  );
  return { open, show, frame };
}

/** What `usePageSwap` shows; the view that mounts fades in (`.editor-page`). */
function PageFrame({
  viewKey,
  view,
  listScroll,
  children,
}: {
  viewKey: string;
  view: RefObject<HTMLDivElement | null>;
  listScroll: RefObject<number>;
  children: ReactNode;
}) {
  const shown = useRef(viewKey);
  // Before either fades in. Scroll only the editor scroller — never scrollIntoView,
  // which walks ancestors (Goals `.home-scroll` snap would jump to the next beat).
  useLayoutEffect(() => {
    const node = view.current;
    if (!node || shown.current === viewKey) return;
    shown.current = viewKey;
    const scroller = scrollerOf(node);
    if (viewKey === 'list') scroller?.scrollTo({ top: listScroll.current });
    else scroller?.scrollTo({ top: 0 });
  }, [viewKey, view, listScroll]);
  return (
    <div key={viewKey} ref={view} className="editor-page">
      {children}
    </div>
  );
}

/** Opens the guardrail test in the preview's place, or closes it; there while an agent compiles. */
function GuardrailTestButton() {
  const test = useContext(GuardrailTest);
  if (!test) return null;
  return (
    <Section variant="transparent" paddingInline={3} paddingBlockStart={3}>
      <Button
        label={test.open ? 'Close guardrail test' : 'Test guardrails'}
        variant="ghost"
        size="sm"
        icon={<Icon icon={IconShieldSearch} size="sm" />}
        aria-pressed={test.open}
        onClick={test.toggle}
      />
    </Section>
  );
}

function GuardrailsEditor({ draft, setDraft }: { draft: StudioDraft; setDraft: SetDraft }) {
  const { guardrails } = draft;
  const set = patch(setDraft, 'guardrails');
  const boundaries = draft.identity.profileType === 'host' ? TOOL_BOUNDARIES : BOUNDARIES;
  const { open, show, frame } = usePageSwap<OpenDetector>();
  const page = openDetectorPage(open, { guardrails, set }, boundaries, plantsCanary(draft), () => {
    show(null);
  });
  if (page) return frame(JSON.stringify(open), page);
  return frame(
    'list',
    <>
      <GuardrailTestButton />
      <DetectSection guardrails={guardrails} boundaries={boundaries} set={set} onOpen={show} />
      {draftAllows(draft, 'guardrails.blockedReply') && (
        <BlockedReplySection
          guardrails={guardrails}
          withheld={labelValue(draft, 'error.safety') || labelDefault('error.safety')}
          set={set}
        />
      )}
      {draftAllows(draft, 'guardrails.speech') && (
        <SpeechSection guardrails={guardrails} set={set} />
      )}
      <NetworkSection guardrails={guardrails} set={set} />
      {draftAllows(draft, 'guardrails.taint') && <TaintSection guardrails={guardrails} set={set} />}
      <QuotaSection guardrails={guardrails} set={set} />
    </>,
  );
}

/** Traces go to the studio's store, or to the store a project's profile names, shown by its name. */
function traceSegments(destination: string): Segment<'studio' | 'off'>[] {
  const on =
    destination === STUDIO_TRACE_DESTINATION
      ? { label: 'Studio', icon: IconFlask }
      : { label: destination, icon: IconDatabase };
  return [
    { value: 'studio', ...on },
    { value: 'off', label: 'Off', icon: IconEyeOff },
  ];
}

/** One flag of a set, with what turning it on means. */
interface Flag<K extends string> {
  key: K;
  label: string;
}

const INCLUDE_FLAGS: Flag<keyof ObservabilityDraft['include']>[] = [
  { key: 'upstreamLog', label: 'Upstream log' },
  { key: 'outboundWire', label: 'Outbound wire' },
  { key: 'evidenceRaw', label: 'Raw evidence' },
  { key: 'usage', label: 'Usage' },
  { key: 'guardrailDecisions', label: 'Decisions' },
  { key: 'guardrailMatchPreview', label: 'Match preview' },
];

type ScrubName = keyof ObservabilityDraft['scrub'];
type ScrubSwitch = ObservabilityDraft['scrub'][ScrubName];
type ScrubChoice = 'on' | 'both' | 'theorem' | 'host' | 'off';

const SCRUB_ROWS: readonly { key: ScrubName; label: string }[] = [
  { key: 'sensitive', label: 'Sensitive' },
  { key: 'injection', label: 'Injection' },
  { key: 'canary', label: 'Canary' },
];

const SCRUB_CHOICES: readonly Choice<ScrubChoice>[] = [
  { value: 'on', label: 'On', description: 'With the patterns each detector reads the turn with' },
  {
    value: 'both',
    label: "Theorem's and yours",
    description: 'Both sides, whatever the turn reads with',
  },
  { value: 'theorem', label: "Theorem's only" },
  {
    value: 'host',
    label: 'Yours only',
    description: 'Your guardrails.detect patterns and detectors',
  },
  { value: 'off', label: 'Off' },
];

// why: the canary is Theorem's, so only its side means anything.
const CANARY_CHOICES: readonly Choice<ScrubChoice>[] = [
  { value: 'on', label: 'On' },
  { value: 'off', label: 'Off' },
];

/** The choice a scrub switch is: the object form names the sides, each on when left out. */
function scrubChoice(name: ScrubName, value: ScrubSwitch): ScrubChoice {
  if (typeof value === 'boolean') return value ? 'on' : 'off';
  const theorem = value.theorem ?? true;
  if (name === 'canary') return theorem ? 'on' : 'off';
  const host = value.host ?? true;
  if (theorem && host) return 'both';
  if (theorem) return 'theorem';
  return host ? 'host' : 'off';
}

const SCRUB_SWITCHES: Record<ScrubChoice, ScrubSwitch> = {
  on: true,
  both: { theorem: true, host: true },
  theorem: { theorem: true, host: false },
  host: { theorem: false, host: true },
  off: false,
};

/** A set of on-or-off flags as one checklist: the ones on are checked. */
function FlagList<K extends string>({
  label,
  path,
  flags,
  value,
  onChange,
}: {
  label: string;
  /** The schema path the flags sit under; each flag's own entry shows under it. */
  path: string;
  flags: readonly Flag<K>[];
  value: Record<K, boolean>;
  onChange: (next: Record<K, boolean>) => void;
}) {
  return (
    <CheckboxList
      label={label}
      isLabelHidden
      density="compact"
      value={flags.filter((flag) => value[flag.key]).map((flag) => flag.key)}
      onChange={(checked) => {
        const next = { ...value };
        for (const flag of flags) next[flag.key] = checked.includes(flag.key);
        onChange(next);
      }}
    >
      {flags.map((flag) => (
        <CheckboxListItem
          key={flag.key}
          value={flag.key}
          label={flag.label}
          // A node, not a string, so the kernel's whole entry wraps instead of truncating.
          description={<Text type="supporting">{fieldMeta(`${path}.${flag.key}`)?.doc}</Text>}
        />
      ))}
    </CheckboxList>
  );
}

const PERCENT = new Intl.NumberFormat('en-US', { style: 'percent' });

/** The observability slice of the draft and its setter, for each observability section. */
interface ObservabilitySectionProps {
  observability: ObservabilityDraft;
  set: SetSection<'observability'>;
}

/** Whether traces are written, and how many turns are sampled. */
function TracesSection({ observability, set }: ObservabilitySectionProps) {
  const on = observability.writeTo !== false;
  return (
    <InspectorSection title="Traces" path="observability">
      <SegmentedRow
        label="Write to"
        path="observability.writeTo"
        value={on ? 'studio' : 'off'}
        segments={traceSegments(observability.destination)}
        onChange={(segment) => {
          set({ writeTo: segment === 'off' ? false : observability.destination });
        }}
      />
      {on && (
        <SliderRow
          label="Sample"
          path="observability.sampleRate"
          field="sampleRate"
          value={observability.sampleRate}
          min={0}
          max={1}
          step={0.05}
          format={(rate) => PERCENT.format(rate)}
          onChange={(sampleRate) => {
            set({ sampleRate });
          }}
        />
      )}
    </InspectorSection>
  );
}

/** What a trace keeps, and what is scrubbed from it. */
function TraceContentSections({ observability, set }: ObservabilitySectionProps) {
  return (
    <>
      <InspectorSection path="observability.include">
        <FlagList
          label="Keep"
          path="observability.include"
          flags={INCLUDE_FLAGS}
          value={observability.include}
          onChange={(include) => {
            set({ include });
          }}
        />
      </InspectorSection>
      <InspectorSection path="observability.scrub">
        {SCRUB_ROWS.map(({ key, label }) => (
          <ChoiceRow
            key={key}
            label={label}
            path={`observability.scrub.${key}`}
            value={scrubChoice(key, observability.scrub[key])}
            options={key === 'canary' ? CANARY_CHOICES : SCRUB_CHOICES}
            onChange={(choice) => {
              if (choice) set({ scrub: { ...observability.scrub, [key]: SCRUB_SWITCHES[choice] } });
            }}
          />
        ))}
      </InspectorSection>
    </>
  );
}

function TraceStorageSection({ observability, set }: ObservabilitySectionProps) {
  return (
    <InspectorSection title="Storage" note={sectionNote('traces.storage')}>
      <NumberRow
        label="Keep for"
        path="observability.retainForDays"
        field="retainForDays"
        units="days"
        value={observability.retainForDays}
        isIntegerOnly
        onChange={(retainForDays) => {
          set({ retainForDays });
        }}
      />
      <NumberRow
        label="Rotate at"
        path="observability.rotateAfterMiB"
        field="rotateAfterMiB"
        units="MiB"
        value={observability.rotateAfterMiB}
        min={1}
        onChange={(rotateAfterMiB) => {
          set({ rotateAfterMiB });
        }}
      />
      <EntriesRow
        label="Resource"
        noun="Attribute"
        path="observability.resource"
        field="resourceJson"
        value={observability.resourceJson}
        typed
        namePlaceholder="service.name"
        valuePlaceholder="my-agent"
        onChange={(resourceJson) => {
          set({ resourceJson });
        }}
      />
    </InspectorSection>
  );
}

/** Where traces go, what they keep, and how your host stores them. */
function ObservabilityEditor({ draft, setDraft }: { draft: StudioDraft; setDraft: SetDraft }) {
  const { observability } = draft;
  const set = patch(setDraft, 'observability');
  const on = observability.writeTo !== false;
  return (
    <>
      <TracesSection observability={observability} set={set} />
      {on && (
        <>
          <TraceContentSections observability={observability} set={set} />
          <TraceStorageSection observability={observability} set={set} />
        </>
      )}
    </>
  );
}

const TOOL_TYPE_SEGMENTS: Segment<CustomToolType>[] = [
  { value: 'function', label: 'Function', icon: TOOL_TYPE_ICON.function },
  { value: 'http', label: 'HTTP', icon: TOOL_TYPE_ICON.http },
  { value: 'mcp', label: 'MCP', icon: TOOL_TYPE_ICON.mcp },
  { value: 'agent', label: 'Agent', icon: TOOL_TYPE_ICON.agent },
];

/** The agents an agent tool can run. */
const CALLABLE_TYPES = new Set(['text', 'image', 'speech']);

const ACCESS_SEGMENTS: Segment<ToolAccess>[] = [
  { value: 'read-only', label: 'Read only', icon: IconEye },
  { value: 'read-write', label: 'Read and write', icon: IconPencil },
  { value: 'destructive', label: 'Destructive', icon: IconFlame },
];

const PERMISSION_SEGMENTS: Segment<ToolPermission>[] = [
  { value: 'auto', label: 'Runs', icon: IconPlayerPlay },
  { value: 'session_consent', label: 'Once a session', icon: IconUserCheck },
  { value: 'always_confirm', label: 'Every call', icon: IconHandStop },
];

type BackgroundSegment = 'never' | 'ask' | 'always' | 'afterMs';

const BACKGROUND_SEGMENTS: Segment<BackgroundSegment>[] = [
  { value: 'never', label: 'Never', icon: IconPlayerPause },
  { value: 'ask', label: 'Model asks', icon: IconMessageQuestion },
  { value: 'always', label: 'Always', icon: IconPlayerTrackNext },
  { value: 'afterMs', label: 'After a time', icon: IconClock },
];

/** A newly picked wait, until the builder sets their own. */
const BACKGROUND_AFTER_MS = 10_000;

function backgroundSegment(background: ToolBackground | undefined): BackgroundSegment {
  if (typeof background === 'object') return 'afterMs';
  return background ?? 'never';
}

function backgroundOf(segment: BackgroundSegment, afterMs: number | null) {
  if (segment === 'afterMs') return { afterMs: afterMs ?? BACKGROUND_AFTER_MS };
  return segment === 'never' ? undefined : segment;
}

const METHOD_SEGMENTS: Segment<HttpMethod>[] = [
  { value: 'GET', label: 'GET', icon: IconHttpGet },
  { value: 'POST', label: 'POST', icon: IconHttpPost },
  { value: 'PUT', label: 'PUT', icon: IconHttpPut },
  { value: 'PATCH', label: 'PATCH', icon: IconHttpPatch },
  { value: 'DELETE', label: 'DELETE', icon: IconHttpDelete },
];

const LOAD_TIER_SEGMENTS: Segment<ToolLoadTier>[] = [
  { value: 'T0', label: 'T0', icon: IconSquareRoundedNumber0 },
  { value: 'T2', label: 'T2', icon: IconSquareRoundedNumber2 },
];

const AUTH_TYPE_SEGMENTS: Segment<StudioAuthType>[] = [
  { value: 'none', label: 'None', icon: IconLockOpen },
  { value: 'bearer', label: 'Bearer', icon: IconCertificate },
  { value: 'api_key', label: 'API key', icon: IconKey },
  { value: 'oauth2', label: 'OAuth 2', icon: IconShieldLock },
];

const UNAUTHENTICATED_SEGMENTS: Segment<AuthUnauthenticatedPolicy>[] = [
  { value: 'gate', label: 'Stop the turn', icon: IconPlayerPause },
  { value: 'report_to_model', label: 'Tell the model', icon: IconMessage },
  { value: 'fail', label: 'Fail the call', icon: IconX },
];

/** The prefix the kernel puts before the credential when none is set, by auth type. */
const AUTH_HEADER_PREFIX: Record<Exclude<StudioAuthType, 'none'>, string> = {
  bearer: 'Bearer ',
  api_key: '',
  oauth2: 'Bearer ',
};

function placeholderHint(schemas: string[]): string | undefined {
  const names = new Set<string>();
  for (const json of schemas) {
    try {
      const schema: unknown = JSON.parse(json);
      const properties: unknown =
        schema && typeof schema === 'object' && 'properties' in schema
          ? schema.properties
          : undefined;
      if (properties && typeof properties === 'object') {
        for (const name of Object.keys(properties)) names.add(`{${name}}`);
      }
    } catch {
      // A schema mid-edit names nothing yet.
    }
  }
  return names.size ? `Can use ${[...names].join(' ')}` : undefined;
}

/** Adds a new tool to the draft and opens it. */
export function addToolSpec(
  draft: StudioDraft,
  setDraft: SetDraft,
  onSelect: (id: string) => void,
) {
  const tool = newToolSpec(draft);
  setDraft((current) => ({ ...current, toolSpecs: [...current.toolSpecs, tool] }));
  onSelect(toolSpecNodeId(tool.key));
}

/** The library's tools as a checklist, the ones this agent may use checked. A row's pencil opens the tool. */
function AllowedToolsList({
  tools,
  allowed,
  workspace,
  onSelect,
}: {
  tools: ToolSpecDraft[];
  allowed: ToolSpecDraft[];
  workspace: Workspace;
  onSelect: (id: string) => void;
}) {
  return (
    <CheckboxList
      label="Allowed"
      isLabelHidden
      density="compact"
      value={allowed.map((tool) => tool.key)}
      onChange={(checked) => {
        for (const tool of tools) {
          workspace.setAllowed(tool.key, checked.includes(tool.key));
        }
      }}
    >
      {tools.map((tool) => {
        // A tool that runs this agent can't be turned on here; one already on can still be turned off.
        const runsSelf =
          tool.toolType === 'agent' &&
          tool.agentKey === workspace.self &&
          !workspace.allowed.includes(tool.key);
        const name = tool.toolName.trim() || 'Unnamed tool';
        const description = runsSelf
          ? 'Runs this agent, so this agent can’t use it.'
          : tool.description.trim();
        return (
          <CheckboxListItem
            key={tool.key}
            value={tool.key}
            label={name}
            isDisabled={runsSelf}
            endContent={
              <span className="row-reveal">
                <Tooltip content={`Edit ${name}`}>
                  <IconButton
                    label={`Edit ${name}`}
                    variant="ghost"
                    size="sm"
                    icon={<Icon icon={IconPencil} size="sm" />}
                    onClick={() => {
                      onSelect(toolSpecNodeId(tool.key));
                    }}
                  />
                </Tooltip>
              </span>
            }
            description={description ? <Text type="supporting">{description}</Text> : undefined}
          />
        );
      })}
    </CheckboxList>
  );
}

/** An agent's own tools, each opening its editor. */
function ToolList({ tools, onSelect }: { tools: ToolSpecDraft[]; onSelect: (id: string) => void }) {
  return (
    <List density="compact">
      {tools.map((tool) => (
        <ListItem
          key={tool.key}
          label={tool.toolName.trim() || 'Unnamed tool'}
          description={tool.description.trim() || undefined}
          startContent={<Icon icon={toolTypeIcon(tool.toolType)} size="sm" color="secondary" />}
          endContent={<Token label={tool.loadTier} size="sm" />}
          onClick={() => {
            onSelect(toolSpecNodeId(tool.key));
          }}
        />
      ))}
    </List>
  );
}

/** The tools, each opening its own editor, and the T2 loader. */
function ToolsEditor({
  draft,
  setDraft,
  onSelect,
}: {
  draft: StudioDraft;
  setDraft: SetDraft;
  onSelect: (id: string) => void;
}) {
  const set = patch(setDraft, 'tools');
  const workspace = useContext(WorkspaceContext);
  const isHost = draft.identity.profileType === 'host';
  const { open, show, frame } = usePageSwap<string>();
  /** In a workspace, the library's tools this agent allows; on its own, every tool it has. */
  const allowed = workspace
    ? draft.toolSpecs.filter((tool) => workspace.allowed.includes(tool.key))
    : draft.toolSpecs;
  const unused = workspace
    ? draft.toolSpecs.filter((tool) => !workspace.allowed.includes(tool.key))
    : [];
  // Any custom tool it allows can load T2 tools: one that answers with the ids to load.
  const loaders = allowed.map((tool) => tool.toolName.trim()).filter(Boolean);
  const note = isHost ? sectionNote('tools.host') : undefined;
  const backToTools = () => {
    show(null);
  };
  const openTool = (id: string) => {
    if (id === 'tools') {
      backToTools();
      return;
    }
    const key = toolSpecKeyOf(id) ?? id;
    if (draft.toolSpecs.some((tool) => tool.key === key)) {
      show(key);
      return;
    }
    onSelect(id);
  };
  const tool = open ? draft.toolSpecs.find((candidate) => candidate.key === open) : undefined;
  if (tool) {
    return frame(
      tool.key,
      <>
        <PageHeader
          title={tool.toolName.trim() || 'Unnamed tool'}
          back="Back to tools"
          onBack={backToTools}
        />
        <ToolSpecEditor draft={draft} setDraft={setDraft} toolKey={tool.key} onSelect={openTool} />
      </>,
    );
  }
  const addTool = (
    <Button
      label="Add tool"
      variant="ghost"
      size="sm"
      icon={<Icon icon={IconPlus} size="sm" />}
      onClick={() => {
        addToolSpec(draft, setDraft, openTool);
      }}
    />
  );
  return frame(
    'list',
    <>
      {workspace ? (
        // This agent's tools. Ones it does not use stay in the library, closed.
        <InspectorSection path="tools.allow" note={note}>
          {allowed.length > 0 && (
            <AllowedToolsList
              tools={allowed}
              allowed={allowed}
              workspace={workspace}
              onSelect={openTool}
            />
          )}
          {unused.length > 0 && (
            <CollapsibleGroup type="multiple" density="compact">
              <Collapsible
                value="library"
                trigger={
                  <Text type="supporting">
                    Library, not used by this agent ({String(unused.length)})
                  </Text>
                }
              >
                <AllowedToolsList
                  tools={unused}
                  allowed={[]}
                  workspace={workspace}
                  onSelect={openTool}
                />
              </Collapsible>
            </CollapsibleGroup>
          )}
          {addTool}
        </InspectorSection>
      ) : (
        <InspectorSection path={isHost ? undefined : 'tools'} note={note}>
          {draft.toolSpecs.length > 0 && <ToolList tools={draft.toolSpecs} onSelect={openTool} />}
          {addTool}
        </InspectorSection>
      )}
      {draftAllows(draft, 'tools.t2Loader') && (
        <ToolLoadingSection value={draft.tools.t2Loader} loaders={loaders} set={set} />
      )}
      {draftAllows(draft, 'tools.parallel') && (
        <InspectorSection path="tools.parallel">
          <SwitchRow
            label="Parallel"
            path="tools.parallel"
            field="parallel"
            value={draft.tools.parallel}
            onChange={(parallel) => {
              set({ parallel });
            }}
          />
        </InspectorSection>
      )}
      {draftAllows(draft, 'tools.showData') && (
        <InspectorSection path="tools.showData">
          <SwitchRow
            label="Show tool data"
            path="tools.showData"
            field="showData"
            value={draft.tools.showData}
            onChange={(showData) => {
              set({ showData });
            }}
          />
        </InspectorSection>
      )}
      {draftAllows(draft, 'tools.loopGuard.sameCall') && (
        <InspectorSection path="tools.loopGuard.sameCall">
          <SwitchRow
            label="Refuse a failed call sent again"
            path="tools.loopGuard.sameCall"
            field="sameCall"
            value={draft.tools.sameCall}
            onChange={(sameCall) => {
              set({ sameCall });
            }}
          />
        </InspectorSection>
      )}
      {draftAllows(draft, 'tools.loopGuard.toolFailures') && (
        <InspectorSection path="tools.loopGuard.toolFailures">
          <NumberRow
            label="Failed steps that close a tool"
            path="tools.loopGuard.toolFailures"
            units="steps"
            field="toolFailures"
            value={draft.tools.toolFailures}
            min={1}
            isIntegerOnly
            onChange={(toolFailures) => {
              set({ toolFailures });
            }}
          />
        </InspectorSection>
      )}
    </>,
  );
}

/** The tool that loads T2 tools, picked from the custom tools the agent allows. */
function ToolLoadingSection({
  value,
  loaders,
  set,
}: {
  value: string;
  loaders: string[];
  set: SetSection<'tools'>;
}) {
  return (
    <InspectorSection path="tools.t2Loader">
      <ChoiceRow
        label="T2 loader"
        path="tools.t2Loader"
        field="t2Loader"
        value={value}
        options={loaders}
        onChange={(t2Loader) => {
          set({ t2Loader });
        }}
      />
    </InspectorSection>
  );
}

const MS = new Intl.NumberFormat('en-US', { style: 'unit', unit: 'millisecond' });

/** The result's headline: the status line, or for an MCP server, what it offers. */
function probeTitle(result: ProbeResult, tool: ToolSpecDraft, inProject: boolean): string {
  const took = result.elapsedMs === undefined ? '' : ` · ${MS.format(result.elapsedMs)}`;
  // why: on a project the test keeps to the agent's guardrail, as its runs do; the way out is there.
  if (inProject && result.code === 'ssrf_blocked') {
    return "This agent's network guardrail doesn't allow this address, so a run couldn't call it either. Change it in Guardrails, under Network.";
  }
  if (!result.ok && result.error) return result.error;
  if (tool.toolType === 'mcp' && result.tools) {
    // The route only checks for the remote tool when one is named.
    const name = tool.mcpToolName?.trim() ?? '';
    if (result.targetToolFound === false) return `Connected, but the server has no ${name}${took}`;
    if (result.targetToolFound) return `Connected, and ${name} is there${took}`;
    return `Connected: ${String(result.tools.length)} tools${took}`;
  }
  return `${String(result.status ?? '')} ${result.statusText ?? ''}`.trim() + took;
}

/** The sample input for the tool, which follows its input schema, as JSON; blank without one. */
function defaultSampleInput(tool: ToolSpecDraft): string {
  const sample = sampleToolInput(tool.toolName, tool.inputJson);
  return sample ? JSON.stringify(sample, null, 2) : '';
}

/** What a test reaches and sends, as one comparable string. */
function probeTarget(tool: ToolSpecDraft, method: string): string {
  return JSON.stringify([
    tool.toolType,
    tool.endpoint,
    method,
    tool.serverUrl,
    tool.mcpToolName,
    tool.headersJson,
    tool.authType,
    tool.authHeaderName,
    tool.authHeaderPrefix,
    tool.authQueryParam,
  ]);
}

/** The result's banner status: a missing remote tool warns even though the server answered. */
function probeStatus(result: ProbeResult): 'warning' | 'success' | 'error' {
  if (result.ok && result.targetToolFound === false) return 'warning';
  return result.ok ? 'success' : 'error';
}

/** The result's detail: an MCP server's tools, or the start of the response. */
function probeDetails(result: ProbeResult): ReactNode {
  if (result.tools?.length)
    return (
      <HStack gap={1} wrap="wrap">
        {result.tools.map((name) => (
          <Token key={name} label={name} size="sm" />
        ))}
      </HStack>
    );
  if (!result.preview) return undefined;
  return (
    <CodeBlock
      code={result.preview}
      language={result.preview.trimStart().startsWith('{') ? 'json' : 'text'}
      hasLanguageLabel={false}
      isWrapped
      size="sm"
      maxHeight={200}
    />
  );
}

/** The test's credential, typed for this test only. */
function TestCredentialRow({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <InspectorRow label="Credential" path="studio.testCredential">
      <StackItem size="fill">
        <TextInput
          label="Credential"
          isLabelHidden
          size="sm"
          type="password"
          autoComplete="off"
          value={value}
          placeholder="Used once, never saved"
          onChange={onChange}
        />
      </StackItem>
    </InspectorRow>
  );
}

/** The input an HTTP tool's test sends. */
function SampleInputRow({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <JsonRow
      label="Sample input"
      path="studio.sampleInput"
      value={value}
      placeholder="{}"
      onChange={onChange}
    />
  );
}

function TestConnectionButton({ isLoading, onClick }: { isLoading: boolean; onClick: () => void }) {
  return (
    <HStack>
      <Button
        label="Test connection"
        variant="secondary"
        size="sm"
        icon={<Icon icon={IconPlugConnected} size="sm" />}
        isLoading={isLoading}
        onClick={onClick}
      />
    </HStack>
  );
}

/** A test already run, which a still preview of the editor shows done. */
export const ShownProbe = createContext<ProbeResult | undefined>(undefined);

/**
 * Tries the tool's endpoint or MCP server once, from the server, which reaches public hosts only.
 * The sample input and credential live here only: neither is saved to the draft.
 */
function ToolTest({ tool, guardrails }: { tool: ToolSpecDraft; guardrails: GuardrailsDraft }) {
  /** What the user typed; until then, the sample for the tool, which follows its input schema. */
  const [typedInput, setTypedInput] = useState<string>();
  const sampleInput = typedInput ?? defaultSampleInput(tool);
  const credential = useSyncExternalStore(
    subscribeToolCredentials,
    () => toolCredential(tool.key),
    () => '',
  );
  const setCredential = (value: string) => {
    setToolCredential(tool.key, value);
  };
  const [pending, setPending] = useState(false);
  const shown = useContext(ShownProbe);
  const [result, setResult] = useState(shown);
  const http = tool.toolType === 'http';
  const inProject = useProject() !== null;
  const method = tool.method ?? HTTP_METHODS[0];
  // A result answers the request as it was: once what it reaches or sends changes, it's dropped.
  const target = probeTarget(tool, method);
  const [testedTarget, setTestedTarget] = useState(target);
  if (target !== testedTarget) {
    setTestedTarget(target);
    setResult(undefined);
  }

  const run = async () => {
    setPending(true);
    try {
      setResult(await runToolProbe(tool, sampleInput, credential, guardrails));
    } finally {
      setPending(false);
    }
  };

  return (
    <InspectorSection
      title="Test"
      note={http ? sectionNote('tool.test.http', { method }) : sectionNote('tool.test.mcp')}
    >
      {http && <SampleInputRow value={sampleInput} onChange={setTypedInput} />}
      {(tool.authType ?? 'none') !== 'none' && (
        <TestCredentialRow value={credential} onChange={setCredential} />
      )}
      <TestConnectionButton
        isLoading={pending}
        onClick={() => {
          void run();
        }}
      />
      {result && (
        <Banner
          status={probeStatus(result)}
          title={probeTitle(result, tool, inProject)}
          description={probeDetails(result)}
        />
      )}
    </InspectorSection>
  );
}

type SetTool = (change: Partial<ToolSpecDraft>) => void;
type Workspace = NonNullable<ContextType<typeof WorkspaceContext>>;

/** The tool types offered: an agent tool only where there are agents to run. */
function toolTypeSegments(workspace: ContextType<typeof WorkspaceContext>) {
  return workspace
    ? TOOL_TYPE_SEGMENTS
    : TOOL_TYPE_SEGMENTS.filter((segment) => segment.value !== 'agent');
}

/** Renames a tool; the T2 loader names this tool, so it follows the rename. */
function renameToolSpec(
  draft: StudioDraft,
  toolKey: string,
  from: string,
  toolName: string,
): StudioDraft {
  return {
    ...draft,
    tools:
      draft.tools.t2Loader === from.trim()
        ? { ...draft.tools, t2Loader: toolName.trim() }
        : draft.tools,
    toolSpecs: draft.toolSpecs.map((candidate) =>
      candidate.key === toolKey ? { ...candidate, toolName } : candidate,
    ),
  };
}

/** Removes a tool, and the T2 loader with it when it names the tool. */
function removeToolSpec(draft: StudioDraft, toolKey: string, name: string): StudioDraft {
  return {
    ...draft,
    tools: draft.tools.t2Loader === name.trim() ? { ...draft.tools, t2Loader: '' } : draft.tools,
    toolSpecs: draft.toolSpecs.filter((candidate) => candidate.key !== toolKey),
  };
}

/** The tool's type, from the types on offer here. */
function ToolTypeRow({ tool, set }: { tool: ToolSpecDraft; set: SetTool }) {
  const workspace = useContext(WorkspaceContext);
  return (
    <SegmentedRow
      label="Type"
      path="registerTool.type"
      field="toolType"
      value={tool.toolType}
      segments={toolTypeSegments(workspace)}
      onChange={(toolType) => {
        set({ toolType });
      }}
    />
  );
}

/** What the tool is: its name, type, description, and category. */
function ToolSection({
  draft,
  setDraft,
  tool,
  set,
}: {
  draft: StudioDraft;
  setDraft: SetDraft;
  tool: ToolSpecDraft;
  set: SetTool;
}) {
  return (
    <InspectorSection
      note={draft.identity.profileType === 'host' ? sectionNote('tool.host') : undefined}
    >
      <TextRow
        label="Name"
        path="registerTool.name"
        field="toolName"
        isRequired
        value={tool.toolName}
        placeholder="search_flights"
        onChange={(toolName) => {
          setDraft((current) => renameToolSpec(current, tool.key, tool.toolName, toolName));
        }}
      />
      <ToolTypeRow tool={tool} set={set} />
      <TextAreaRow
        label="Description"
        path="registerTool.description"
        field="description"
        isRequired
        value={tool.description}
        placeholder="Finds flights between two airports on a date."
        onChange={(description) => {
          set({ description });
        }}
      />
      <TextRow
        label="Category"
        path="registerTool.category"
        field="category"
        value={tool.category}
        placeholder="studio"
        onChange={(category) => {
          set({ category });
        }}
      />
    </InspectorSection>
  );
}

/** The tool's input and output schemas. */
function ContractSection({ tool, set }: { tool: ToolSpecDraft; set: SetTool }) {
  return (
    <InspectorSection title="Contract" hint={SECTION_HINTS.contract}>
      <JsonRow
        label="Input"
        path="registerTool.inputSchema"
        field="inputJson"
        value={tool.inputJson}
        onChange={(inputJson) => {
          set({ inputJson });
        }}
      />
      <JsonRow
        label="Output"
        path="registerTool.outputSchema"
        field="outputJson"
        value={tool.outputJson}
        onChange={(outputJson) => {
          set({ outputJson });
        }}
      />
    </InspectorSection>
  );
}

/** One label: a line of wording, or a list with a line each, read top to bottom. */
function ActivityLabelRow({
  label,
  field,
  value,
  schemas,
  onChange,
}: {
  label: string;
  field: 'activity' | 'activityPast' | 'activityFailed' | 'request';
  value: string | undefined;
  schemas: string[];
  onChange: (next: string) => void;
}) {
  const text = value ?? '';
  return (
    <TextAreaRow
      label={label}
      path={`registerTool.labels.${field}`}
      field={field}
      value={text}
      rows={Math.max(1, text.split('\n').length)}
      hint={placeholderHint(schemas)}
      onChange={onChange}
    />
  );
}

/** What the chat says while the tool runs, once it's done, when it fails and when it asks. */
function ActivitySection({ tool, set }: { tool: ToolSpecDraft; set: SetTool }) {
  return (
    <InspectorSection title="Activity" path="registerTool.labels">
      <ActivityLabelRow
        label="Running"
        field="activity"
        value={tool.activity}
        schemas={[tool.inputJson]}
        onChange={(activity) => {
          set({ activity });
        }}
      />
      <ActivityLabelRow
        label="Done"
        field="activityPast"
        value={tool.activityPast}
        schemas={[tool.inputJson, tool.outputJson]}
        onChange={(activityPast) => {
          set({ activityPast });
        }}
      />
      <ActivityLabelRow
        label="Failed"
        field="activityFailed"
        value={tool.activityFailed}
        schemas={[tool.inputJson]}
        onChange={(activityFailed) => {
          set({ activityFailed });
        }}
      />
      <ActivityLabelRow
        label="Asking"
        field="request"
        value={tool.request}
        schemas={[tool.inputJson]}
        onChange={(request) => {
          set({ request });
        }}
      />
    </InspectorSection>
  );
}

/** What a function tool returns in the studio, and whether the page answers it on a host. */
function StubSection({ tool, set }: { tool: ToolSpecDraft; set: SetTool }) {
  return (
    <InspectorSection title="Stub" path="studio.stubOutput">
      <SwitchRow
        label="Page answers"
        path="registerTool.answeredBy"
        value={tool.answeredBy === 'page'}
        onChange={(page) => {
          set({ answeredBy: page ? 'page' : undefined });
        }}
      />
      <JsonRow
        label="Returns"
        path="studio.stubOutput"
        field="stubOutputJson"
        value={tool.stubOutputJson ?? ''}
        hint="Left blank, a stand-in built from the output schema."
        onChange={(stubOutputJson) => {
          set({ stubOutputJson });
        }}
      />
    </InspectorSection>
  );
}

/** The static headers HTTP and MCP tools both send. */
function HeadersRow({ tool, set }: { tool: ToolSpecDraft; set: SetTool }) {
  return (
    <EntriesRow
      label="Headers"
      noun="Header"
      path="registerTool.headers"
      field="headersJson"
      value={tool.headersJson ?? ''}
      namePlaceholder="Accept"
      valuePlaceholder="application/json"
      onChange={(headersJson) => {
        set({ headersJson });
      }}
    />
  );
}

/** An HTTP tool's request, and how its input maps onto it. */
function HttpSections({ tool, set }: { tool: ToolSpecDraft; set: SetTool }) {
  return (
    <>
      <HttpRequestSection tool={tool} set={set} />
      <HttpMappingSection tool={tool} set={set} />
    </>
  );
}

function HttpRequestSection({ tool, set }: { tool: ToolSpecDraft; set: SetTool }) {
  return (
    <InspectorSection title="Request" note={sectionNote('tool.headers')}>
      <TextRow
        label="Endpoint"
        path="registerTool.endpoint"
        field="endpoint"
        isRequired
        value={tool.endpoint ?? ''}
        placeholder="https://api.example.com/flights/{id}"
        onChange={(endpoint) => {
          set({ endpoint });
        }}
      />
      <SegmentedRow
        label="Method"
        path="registerTool.method"
        field="method"
        value={tool.method ?? HTTP_METHODS[0]}
        segments={METHOD_SEGMENTS}
        onChange={(method) => {
          set({ method });
        }}
      />
      <HeadersRow tool={tool} set={set} />
      <MaxResponseRow tool={tool} set={set} />
    </InspectorSection>
  );
}

function MaxResponseRow({ tool, set }: { tool: ToolSpecDraft; set: SetTool }) {
  return (
    <NumberRow
      label="Max response"
      path="registerTool.maxResponseBytes"
      units="bytes"
      field="maxResponseBytes"
      value={tool.maxResponseBytes ?? null}
      min={1}
      isIntegerOnly
      onChange={(maxResponseBytes) => {
        set({ maxResponseBytes });
      }}
    />
  );
}

function HttpMappingSection({ tool, set }: { tool: ToolSpecDraft; set: SetTool }) {
  return (
    <InspectorSection title="Mapping" path="registerTool.mapping">
      <NamesRow
        label="Path"
        path="registerTool.mapping.pathParams"
        field="pathParams"
        value={tool.pathParams ?? []}
        placeholder="Names in {braces}"
        onChange={(pathParams) => {
          set({ pathParams });
        }}
      />
      <NamesRow
        label="Query"
        path="registerTool.mapping.queryParams"
        field="queryParams"
        value={tool.queryParams ?? []}
        placeholder="None"
        onChange={(queryParams) => {
          set({ queryParams });
        }}
      />
      <TextRow
        label="Body"
        path="registerTool.mapping.bodyParam"
        field="bodyParam"
        value={tool.bodyParam ?? ''}
        hint="None"
        onChange={(bodyParam) => {
          set({ bodyParam });
        }}
      />
    </InspectorSection>
  );
}

/** The agent an agent tool runs, and how often a turn may call it. */
function AgentSection({
  tool,
  set,
  workspace,
}: {
  tool: ToolSpecDraft;
  set: SetTool;
  workspace: Workspace;
}) {
  return (
    <InspectorSection title="Agent" hint={SECTION_HINTS.agent}>
      <ChoiceRow
        label="Runs"
        path="registerTool.profile"
        field="agentKey"
        isRequired
        value={tool.agentKey ?? ''}
        options={otherAgents(workspace.agents, workspace.self, (agent) =>
          CALLABLE_TYPES.has(agent.type),
        )}
        onChange={(agentKey) => {
          const agentId = workspace.agents.find((agent) => agent.key === agentKey)?.agentId ?? '';
          set(agentToolTarget(tool, agentKey, agentId));
        }}
      />
      <NumberRow
        label="Calls per turn"
        path="registerTool.maxCallsPerTurn"
        field="maxCallsPerTurn"
        value={tool.maxCallsPerTurn ?? null}
        min={1}
        isIntegerOnly
        onChange={(maxCallsPerTurn) => {
          set({ maxCallsPerTurn });
        }}
      />
    </InspectorSection>
  );
}

/** An MCP tool's server and the tool it calls there. */
function McpServerSection({ tool, set }: { tool: ToolSpecDraft; set: SetTool }) {
  return (
    <InspectorSection title="Server" note={sectionNote('tool.headers')}>
      <TextRow
        label="Server"
        path="registerTool.serverUrl"
        field="serverUrl"
        isRequired
        value={tool.serverUrl ?? ''}
        placeholder="https://mcp.example.com/mcp"
        onChange={(serverUrl) => {
          set({ serverUrl });
        }}
      />
      <TextRow
        label="Remote tool"
        path="registerTool.mcpToolName"
        field="mcpToolName"
        isRequired
        value={tool.mcpToolName ?? ''}
        placeholder="search_flights"
        onChange={(mcpToolName) => {
          set({ mcpToolName });
        }}
      />
      <HeadersRow tool={tool} set={set} />
      <MaxResponseRow tool={tool} set={set} />
    </InspectorSection>
  );
}

function McpSessionSection({ tool, set }: { tool: ToolSpecDraft; set: SetTool }) {
  return (
    <InspectorSection title="Session" path="registerTool.session">
      <NumberRow
        label="Idle"
        path="registerTool.session.idleMs"
        units="ms"
        field="sessionIdleMs"
        value={tool.sessionIdleMs ?? null}
        min={1}
        isIntegerOnly
        onChange={(sessionIdleMs) => {
          set({ sessionIdleMs });
        }}
      />
      <NumberRow
        label="Max"
        path="registerTool.session.max"
        units="sessions"
        field="sessionMax"
        value={tool.sessionMax ?? null}
        min={1}
        isIntegerOnly
        onChange={(sessionMax) => {
          set({ sessionMax });
        }}
      />
    </InspectorSection>
  );
}

/** Where an authenticated tool's credential comes from, how it's sent, and what signed out does. */
function AuthCredentialRows({
  tool,
  authType,
  set,
}: {
  tool: ToolSpecDraft;
  authType: Exclude<NonNullable<ToolSpecDraft['authType']>, 'none'>;
  set: SetTool;
}) {
  const inUrl = authType === 'api_key' && Boolean(tool.authQueryParam?.trim());
  return (
    <>
      <TextRow
        label="Slot"
        path="registerTool.auth.slot"
        field="authSlot"
        value={tool.authSlot ?? ''}
        placeholder="default"
        onChange={(authSlot) => {
          set({ authSlot });
        }}
      />
      {authType === 'api_key' ? (
        <TextRow
          label="Query parameter"
          path="registerTool.auth.queryParam"
          field="authQueryParam"
          value={tool.authQueryParam ?? ''}
          onChange={(queryParam) => {
            // The key goes in one place: in the URL, the header rows have nothing to say.
            set(
              queryParam
                ? {
                    authQueryParam: queryParam,
                    authHeaderName: undefined,
                    authHeaderPrefix: undefined,
                  }
                : { authQueryParam: undefined },
            );
          }}
        />
      ) : null}
      {inUrl ? null : (
        <>
          <TextRow
            label="Header"
            path="registerTool.auth.headerName"
            field="authHeaderName"
            value={tool.authHeaderName ?? ''}
            placeholder="Authorization"
            onChange={(authHeaderName) => {
              set({ authHeaderName });
            }}
          />
          <TextRow
            label="Prefix"
            path="registerTool.auth.headerPrefix"
            field="authHeaderPrefix"
            value={tool.authHeaderPrefix ?? ''}
            placeholder={AUTH_HEADER_PREFIX[authType] || undefined}
            hint="None"
            onChange={(prefix) => {
              // Blank is the kernel's prefix for the type, which the placeholder shows.
              set({ authHeaderPrefix: prefix || undefined });
            }}
          />
        </>
      )}
      <SegmentedRow
        label="Signed out"
        path="registerTool.auth.onUnauthenticated"
        field="authUnauthenticated"
        value={tool.authUnauthenticated ?? 'gate'}
        segments={UNAUTHENTICATED_SEGMENTS}
        onChange={(authUnauthenticated) => {
          set({ authUnauthenticated });
        }}
      />
    </>
  );
}

/** An OAuth tool's scopes, client id, and redirect. */
function OAuthRows({ tool, set }: { tool: ToolSpecDraft; set: SetTool }) {
  return (
    <>
      <NamesRow
        label="Scopes"
        path="registerTool.auth.scopes"
        field="authScopes"
        value={tool.authScopes ?? []}
        placeholder="None"
        onChange={(authScopes) => {
          set({ authScopes });
        }}
      />
      <TextRow
        label="Client id"
        path="registerTool.auth.clientId"
        field="authClientId"
        value={tool.authClientId ?? ''}
        onChange={(authClientId) => {
          set({ authClientId });
        }}
      />
      <TextRow
        label="Redirect"
        path="registerTool.auth.redirectUri"
        field="authRedirectUri"
        value={tool.authRedirectUri ?? ''}
        placeholder="https://example.com/oauth/callback"
        onChange={(authRedirectUri) => {
          set({ authRedirectUri });
        }}
      />
    </>
  );
}

/** How a remote tool authenticates. */
function AuthSection({ tool, set }: { tool: ToolSpecDraft; set: SetTool }) {
  const authType = tool.authType ?? 'none';
  return (
    <InspectorSection path="registerTool.auth" note={sectionNote('tool.auth')}>
      <SegmentedRow
        label="Type"
        path="studio.authType"
        field="authType"
        value={authType}
        segments={AUTH_TYPE_SEGMENTS}
        onChange={(next) => {
          set({ authType: next });
        }}
      />
      {authType !== 'none' && <AuthCredentialRows tool={tool} authType={authType} set={set} />}
      {authType === 'oauth2' && <OAuthRows tool={tool} set={set} />}
    </InspectorSection>
  );
}

/** When the model gets its reply: the setting, and the time for one that waits. */
function BackgroundRows({ tool, set }: { tool: ToolSpecDraft; set: SetTool }) {
  const { background } = tool;
  const afterMs = typeof background === 'object' ? background.afterMs : null;
  return (
    <>
      <SegmentedRow
        label="Background"
        path="registerTool.background"
        field="background"
        value={backgroundSegment(background)}
        segments={BACKGROUND_SEGMENTS}
        onChange={(segment) => {
          set({ background: backgroundOf(segment, afterMs) });
        }}
      />
      {afterMs === null ? null : (
        <NumberRow
          label="After"
          path="registerTool.background.afterMs"
          field="background"
          value={afterMs}
          min={0}
          isIntegerOnly
          units="ms"
          onChange={(next) => {
            if (next !== null) set({ background: { afterMs: next } });
          }}
        />
      )}
    </>
  );
}

/** Who may call the tool, whether it asks first, when it loads and on which paths. */
function PolicySection({
  draft,
  tool,
  set,
}: {
  draft: StudioDraft;
  tool: ToolSpecDraft;
  set: SetTool;
}) {
  const workspace = useContext(WorkspaceContext);
  const isLoader = draft.tools.t2Loader.trim() === tool.toolName.trim();
  return (
    <InspectorSection title="Policy" hint={SECTION_HINTS.toolPolicy}>
      <SegmentedRow
        label="Access"
        path="registerTool.access"
        field="access"
        value={tool.access}
        segments={ACCESS_SEGMENTS}
        onChange={(access) => {
          set({ access });
        }}
      />
      <SegmentedRow
        label="Permission"
        path="registerTool.permission"
        field="permission"
        value={tool.permission}
        segments={PERMISSION_SEGMENTS}
        onChange={(permission) => {
          set({ permission });
        }}
      />
      {tool.answeredBy === 'page' || isLoader ? null : <BackgroundRows tool={tool} set={set} />}
      <SegmentedRow
        label="Load tier"
        path="registerTool.loadTier"
        field="loadTier"
        value={tool.loadTier}
        segments={LOAD_TIER_SEGMENTS}
        warning={loadTierWarning(draft, tool, workspace?.allowed)}
        onChange={(loadTier) => {
          set({ loadTier });
        }}
      />
      <NamesRow
        label="Paths"
        path="registerTool.paths"
        field="paths"
        value={tool.paths}
        placeholder="Every path (*)"
        onChange={(paths) => {
          set({ paths });
        }}
      />
    </InspectorSection>
  );
}

function ToolSpecEditor({
  draft,
  setDraft,
  toolKey,
  onSelect,
}: {
  draft: StudioDraft;
  setDraft: SetDraft;
  toolKey: string;
  onSelect: (id: string) => void;
}) {
  const workspace = useContext(WorkspaceContext);
  const tool = draft.toolSpecs.find((candidate) => candidate.key === toolKey);
  if (!tool) return null;
  const set = (change: Partial<ToolSpecDraft>) => {
    setDraft((current) => ({
      ...current,
      toolSpecs: current.toolSpecs.map((candidate) =>
        candidate.key === toolKey ? { ...candidate, ...change } : candidate,
      ),
    }));
  };
  const remote = tool.toolType === 'http' || tool.toolType === 'mcp';

  return (
    <>
      <ToolSection draft={draft} setDraft={setDraft} tool={tool} set={set} />
      <ContractSection tool={tool} set={set} />
      <ActivitySection tool={tool} set={set} />
      {tool.toolType === 'function' && <StubSection tool={tool} set={set} />}
      {tool.toolType === 'http' && <HttpSections tool={tool} set={set} />}
      {tool.toolType === 'agent' && workspace && (
        <AgentSection tool={tool} set={set} workspace={workspace} />
      )}
      {tool.toolType === 'mcp' && <McpServerSection tool={tool} set={set} />}
      {tool.toolType === 'mcp' && <McpSessionSection tool={tool} set={set} />}
      {remote && <AuthSection tool={tool} set={set} />}
      {remote && <ToolTest key={tool.key} tool={tool} guardrails={draft.guardrails} />}
      <PolicySection draft={draft} tool={tool} set={set} />
      <Section variant="transparent" padding={3}>
        <Button
          label="Remove tool"
          variant="ghost"
          size="sm"
          icon={<Icon icon={IconTrash} size="sm" />}
          onClick={() => {
            setDraft((current) => removeToolSpec(current, toolKey, tool.toolName));
            onSelect('tools');
          }}
        />
      </Section>
    </>
  );
}

/** Each labels area's icon. */
const LABEL_AREA_ICONS: Record<LabelAreaPrefix, IconType> = {
  error: IconAlertTriangle,
  attachments: IconPaperclip,
  text: IconTextSize,
  voice: IconMicrophone,
  session: IconHourglass,
  stop: IconPlayerStop,
  composer: IconAdjustmentsHorizontal,
  'detect.blocked': IconShieldOff,
  thought: IconBulb,
  live: IconHeadset,
  request: IconBan,
  quota: IconGauge,
  tool: IconTool,
  repair: IconBandage,
  egress: IconSend,
  continue: IconPlayerTrackNext,
  canary: IconFeather,
  taint: IconBiohazard,
  advisory: IconInfoCircle,
  detect: IconShieldSearch,
  sign_in: IconLogin,
  user_data: IconUser,
  context: IconLayersUnion,
  structured: IconBraces,
  compaction: IconFold,
  turn: IconFileOff,
};

const LABEL_AUDIENCES: readonly {
  value: LabelAudience;
  label: string;
  icon: IconType;
  note: string;
}[] = [
  {
    value: 'visitor',
    label: 'Visitor reads',
    icon: IconUser,
    note: 'Shown in the chat when something fails or needs a wait.',
  },
  {
    value: 'model',
    label: 'Model reads',
    icon: IconInputAi,
    note: 'Put in front of the model; the visitor never sees these.',
  },
];

/** Row names for keys whose own name reads as code. */
const LABEL_TITLES: Partial<Record<LabelKey, string>> = {
  'attachments.mime_not_allowed': 'File type not allowed',
  'attachments.limits_unconfigured': 'Files turned off',
  'quota.exhausted': 'Limit reached',
  'text.too_long': 'Text too long',
};

/** `rate_limit` → "Rate limit". */
function labelTitle(key: LabelKey): string {
  const named = LABEL_TITLES[key];
  if (named) return named;
  const words = key.slice(key.indexOf('.') + 1).replaceAll('_', ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** The kernel's line for `key`, worded with the draft's own limits where it takes them. */
function labelPlaceholder(draft: StudioDraft, key: LabelKey): string {
  const { inputs, guardrails } = draft;
  const text = labelDefault(key, {
    maxTextChars: inputs.maxTextChars ?? Number.NaN,
    maxFiles: inputs.maxFiles ?? '{maxFiles}',
    maxBytes: inputs.maxBytes ?? Number.NaN,
    maxTurnBytes: inputs.maxTurnBytes ?? Number.NaN,
    perDay: guardrails.quotaPerDay ?? '{perDay}',
  });
  // A size the draft leaves unset formats as NaN: show the placeholder the template takes instead.
  return text
    .replace('NaN MB', key === 'attachments.turn_too_large' ? '{maxTurnBytes}' : '{maxBytes}')
    .replace('NaN characters', '{maxTextChars} characters');
}

/**
 * The lines that also sit beside their setting: one value, edited from either place. `isOn` is when
 * the kernel uses the line; off, Labels links to the setting that turns it on.
 */
const SHARED_LABELS: Partial<
  Record<
    LabelKey,
    {
      setting: string;
      read: (draft: StudioDraft) => string;
      write: (setDraft: SetDraft, text: string) => void;
      isOn: (draft: StudioDraft) => boolean;
    }
  >
> = {
  'continue.instruction': {
    setting: 'Resumption',
    read: (draft) => draft.turnBehaviour.continueInstruction,
    write: (setDraft, continueInstruction) => {
      patch(setDraft, 'turnBehaviour')({ continueInstruction });
    },
    isOn: (draft) => takesContinueInstruction(draft) && draft.turnBehaviour.resumeEnabled,
  },
  'canary.bind_note': {
    setting: 'Canary',
    read: (draft) => draft.guardrails.canaryBindNote,
    write: (setDraft, canaryBindNote) => {
      patch(setDraft, 'guardrails')({ canaryBindNote });
    },
    isOn: plantsCanary,
  },
  'quota.exhausted': {
    setting: 'Daily cap',
    read: (draft) => draft.guardrails.quotaMessage,
    write: (setDraft, quotaMessage) => {
      patch(setDraft, 'guardrails')({ quotaMessage });
    },
    isOn: (draft) => draft.guardrails.quotaEnabled,
  },
  'repair.default_guidance': {
    setting: 'Repair',
    read: (draft) => draft.outputs.repairGuidance,
    write: (setDraft, repairGuidance) => {
      patch(setDraft, 'outputs')({ repairGuidance });
    },
    isOn: (draft) => draft.outputs.validationEnabled,
  },
  'egress.default_repair_guidance': {
    setting: 'Blocked reply',
    read: (draft) => draft.guardrails.egressRepairGuidance,
    write: (setDraft, egressRepairGuidance) => {
      patch(setDraft, 'guardrails')({ egressRepairGuidance });
    },
    isOn: (draft) => draft.guardrails.blockedReplyOnBlock !== 'refuse',
  },
  'egress.refusal': {
    setting: 'Blocked reply',
    read: (draft) => draft.guardrails.egressRefusal,
    write: (setDraft, egressRefusal) => {
      patch(setDraft, 'guardrails')({ egressRefusal });
    },
    isOn: (draft) => draft.guardrails.blockedReplyOnBlock === 'refuse',
  },
};

/** The text a line holds in the draft: its own setting's field, or Labels'. */
function labelValue(draft: StudioDraft, key: LabelKey): string {
  return SHARED_LABELS[key]?.read(draft) ?? draft.labels[key] ?? '';
}

/** A line that also sits beside its setting; while that setting is off, a link to turn it on. */
function SharedLabelRow({
  labelKey,
  facet,
  draft,
  setDraft,
  onSelect,
}: {
  labelKey: LabelKey;
  facet: ProfileGraphFacetId;
  draft: StudioDraft;
  setDraft: SetDraft;
  onSelect: (id: string) => void;
}) {
  const shared = SHARED_LABELS[labelKey];
  if (!shared) return null;
  return (
    <VStack gap={1}>
      <TextAreaRow
        label={labelTitle(labelKey)}
        path={`labels.${labelKey}`}
        rows={2}
        value={shared.read(draft)}
        placeholder={labelPlaceholder(draft, labelKey)}
        onChange={(text) => {
          shared.write(setDraft, text);
        }}
      />
      {!shared.isOn(draft) && (
        <HStack gap={1} align="center">
          <Text type="supporting">{shared.setting} is off.</Text>
          <Button
            label={`${draft.included.includes(facet) ? 'Open' : 'Add'} ${profileGraphFacet(facet)?.label ?? facet}`}
            variant="ghost"
            size="sm"
            onClick={() => {
              // why: a section left out of the profile has no node to open until it's added.
              setDraft((current) => includeFacet(current, facet));
              onSelect(facet);
            }}
          />
        </HStack>
      )}
    </VStack>
  );
}

/** Every line the kernel says, by area; left blank, a line keeps the kernel's own. */
function LabelsEditor({
  draft,
  setDraft,
  onSelect,
}: {
  draft: StudioDraft;
  setDraft: SetDraft;
  onSelect: (id: string) => void;
}) {
  const [audience, setAudience] = useState<LabelAudience>('visitor');
  const [query, setQuery] = useState('');
  const needle = query.trim().toLowerCase();
  const areas = labelAreas(draft, needle, audience);
  const note = LABEL_AUDIENCES.find((entry) => entry.value === audience)?.note;
  return (
    <Section variant="transparent" padding={3}>
      <VStack gap={3}>
        <TextInput
          label="Search labels"
          isLabelHidden
          placeholder="Search names, defaults, and text"
          value={query}
          onChange={setQuery}
          startIcon={IconSearch}
          hasClear
        />
        {!needle && <LabelAudiencePicker value={audience} onChange={setAudience} />}
        {!needle && <Text type="supporting">{note}</Text>}
        {needle && areas.length === 0 && (
          <Text type="supporting">No labels match “{query.trim()}”.</Text>
        )}
        <CollapsibleGroup
          // Searching opens every area with a match; clearing the search goes back to all closed.
          key={needle ? `search:${areas.map((area) => area.prefix).join()}` : audience}
          type="multiple"
          hasDividers
          density="compact"
          defaultValue={needle ? areas.map((area) => area.prefix) : undefined}
        >
          {areas.map((area) => (
            <Collapsible
              key={area.prefix}
              value={area.prefix}
              trigger={<LabelAreaTrigger area={area} />}
            >
              <LabelAreaLines
                keys={area.keys}
                draft={draft}
                setDraft={setDraft}
                onSelect={onSelect}
              />
            </Collapsible>
          ))}
        </CollapsibleGroup>
      </VStack>
    </Section>
  );
}

/**
 * The areas on show, each with its lines. A search spans both readers: a line matches on its area,
 * its name, its default, or its text.
 */
function labelAreas(draft: StudioDraft, needle: string, audience: LabelAudience) {
  return LABEL_AREAS.filter((area) => needle || area.audience === audience)
    .map((area) => {
      const all = PROFILE_LABEL_KEYS.filter((key) => labelAreaOf(key) === area);
      const keys = needle
        ? all.filter((key) =>
            [
              area.title,
              labelTitle(key),
              labelPlaceholder(draft, key),
              labelValue(draft, key),
            ].some((text) => text.toLowerCase().includes(needle)),
          )
        : all;
      const edited = all.filter((key) => labelValue(draft, key)).length;
      return { ...area, keys, edited };
    })
    .filter((area) => area.keys.length > 0);
}

/** Who reads the lines on show: the visitor, or the model. */
function LabelAudiencePicker({
  value,
  onChange,
}: {
  value: LabelAudience;
  onChange: (audience: LabelAudience) => void;
}) {
  return (
    <SegmentedControl
      label="Who reads it"
      size="sm"
      layout="fill"
      value={value}
      onChange={(next) => {
        const picked = LABEL_AUDIENCES.find((entry) => entry.value === next);
        if (picked) onChange(picked.value);
      }}
    >
      {LABEL_AUDIENCES.map((entry) => (
        <Tooltip key={entry.value} content={entry.label}>
          <SegmentedControlItem
            value={entry.value}
            label={entry.label}
            isLabelHidden
            icon={<Icon icon={entry.icon} size="sm" />}
          />
        </Tooltip>
      ))}
    </SegmentedControl>
  );
}

/** An area's heading: its icon, title and note, and how many of its lines are edited. */
function LabelAreaTrigger({ area }: { area: ReturnType<typeof labelAreas>[number] }) {
  return (
    <HStack gap={2} align="center">
      <Icon icon={LABEL_AREA_ICONS[area.prefix]} size="sm" color="secondary" />
      <StackItem size="fill">
        <VStack gap={0}>
          <Text type="supporting" weight="semibold" color="primary">
            {area.title}
          </Text>
          <Text type="supporting" color="secondary">
            {area.note}
          </Text>
        </VStack>
      </StackItem>
      {area.edited > 0 && <Badge variant="info" label={`${String(area.edited)} edited`} />}
    </HStack>
  );
}

/** An area's lines; one that also sits beside its setting edits that setting's field. */
function LabelAreaLines({
  keys,
  draft,
  setDraft,
  onSelect,
}: {
  keys: LabelKey[];
  draft: StudioDraft;
  setDraft: SetDraft;
  onSelect: (id: string) => void;
}) {
  const set = patch(setDraft, 'labels');
  return (
    <VStack gap={3} paddingBlock={2}>
      {keys.map((key) => {
        const facet = INLINE_LABELS[key];
        if (facet)
          return (
            <SharedLabelRow
              key={key}
              labelKey={key}
              facet={facet}
              draft={draft}
              setDraft={setDraft}
              onSelect={onSelect}
            />
          );
        return (
          <TextAreaRow
            key={key}
            label={labelTitle(key)}
            path={`labels.${key}`}
            field={key}
            rows={2}
            value={draft.labels[key] ?? ''}
            placeholder={labelPlaceholder(draft, key)}
            onChange={(text) => {
              set({ [key]: text });
            }}
          />
        );
      })}
    </VStack>
  );
}

const QUESTION_TYPE_SEGMENTS: Segment<DecisionQuestionType>[] = [
  { value: 'choice', label: 'Choice', icon: QUESTION_TYPE_ICON.choice },
  { value: 'score', label: 'Score', icon: QUESTION_TYPE_ICON.score },
  { value: 'noul', label: 'Noul', icon: QUESTION_TYPE_ICON.noul },
  { value: 'box', label: 'Box', icon: QUESTION_TYPE_ICON.box },
];

/** What a question's rows are called, and what a new one's text says. */
const CRITERIA_COPY = {
  choice: {
    title: 'Options',
    row: 'Option',
    note: 'Each answer it may pick, and when to pick it.',
  },
  score: { title: 'Levels', row: 'Level', note: 'The scale from 0 up, each level described.' },
  noul: { title: 'Criteria', row: 'Criterion', note: 'Optional named things the number weighs.' },
  box: { title: 'Criteria', row: 'Criterion', note: 'A box takes no criteria.' },
} satisfies Record<DecisionQuestionType, { title: string; row: string; note: string }>;

/** What a question is called in its row and on its page, before it has a name. */
const questionName = (question: DecisionQuestionDraft, index: number) =>
  question.id.trim() || `Question ${String(index + 1)}`;

/** A question's issues, wherever on its page they are. */
function useQuestionIssues(): (index: number) => string[] {
  const issues = useContext(NodeIssues);
  return (index) =>
    issues
      .filter((issue) => issue.field === 'questions' && issue.index === index)
      .map((issue) => issue.message);
}

/**
 * One question's row: its answer type's icon, its name, and its instructions, with how many options
 * or levels it has, or what is wrong with it. A click anywhere on it presses its Open button.
 */
function QuestionRow({
  question,
  name,
  issues,
  onOpen,
}: {
  question: DecisionQuestionDraft;
  name: string;
  issues: readonly string[];
  onOpen: () => void;
}) {
  const button = useRef<HTMLButtonElement>(null);
  const segment = QUESTION_TYPE_SEGMENTS.find((each) => each.value === question.type);
  const open = `Open ${name}: its answer and instructions`;
  const listed = question.type !== 'box' && question.criteria.length > 0;
  const trailing =
    issues.length > 0 ? (
      <Tooltip content={issues.join(' ')}>
        <Badge variant="error" label={String(issues.length)} />
      </Tooltip>
    ) : (
      listed && (
        <Tooltip
          content={question.criteria
            .map((criterion) => criterion.label.trim() || criterion.text.trim())
            .join(', ')}
        >
          <Token
            label={`${String(question.criteria.length)} ${CRITERIA_COPY[question.type].title.toLowerCase()}`}
            size="sm"
          />
        </Tooltip>
      )
    );
  return (
    <ListItem
      label={name}
      description={question.instructions.trim() || undefined}
      interactiveRef={button}
      startContent={
        <Tooltip
          content={`${segment?.label ?? question.type}: ${fieldMeta('decision.questions.type')?.optionDescriptions?.[question.type] ?? ''}`}
        >
          <Icon icon={QUESTION_TYPE_ICON[question.type]} size="sm" color="secondary" />
        </Tooltip>
      }
      endContent={
        <HStack gap={1} vAlign="center">
          {trailing}
          <Tooltip content={open}>
            <IconButton
              ref={button}
              label={open}
              variant="ghost"
              size="sm"
              icon={<Icon icon={IconChevronRight} size="sm" />}
              onClick={onOpen}
            />
          </Tooltip>
        </HStack>
      }
    />
  );
}

/** Every question on one line, in the order they are answered. Each opens its own page. */
function QuestionList({
  questions,
  onOpen,
}: {
  questions: readonly DecisionQuestionDraft[];
  onOpen: (key: string) => void;
}) {
  const issuesAt = useQuestionIssues();
  return (
    <List density="compact">
      {questions.map((question, index) => (
        <QuestionRow
          key={question.key}
          question={question}
          name={questionName(question, index)}
          issues={issuesAt(index)}
          onOpen={() => {
            onOpen(question.key);
          }}
        />
      ))}
    </List>
  );
}

/** One question's page: its name and answer type, what to ask, and its options or levels. */
function QuestionPage({
  question,
  index,
  count,
  onChange,
  onMove,
  onRemove,
  images,
  onBack,
}: {
  question: DecisionQuestionDraft;
  index: number;
  count: number;
  images: readonly DecisionImageDraft[];
  onChange: (change: Partial<DecisionQuestionDraft>) => void;
  onMove: (to: number) => void;
  onRemove: () => void;
  onBack: () => void;
}) {
  const status = useFieldStatus()('questions', index);
  return (
    <>
      <PageHeader
        title={questionName(question, index)}
        back="Back to questions"
        trailing={
          <QuestionActions
            name={questionName(question, index)}
            index={index}
            count={count}
            onMove={onMove}
            onRemove={onRemove}
          />
        }
        onBack={onBack}
      />
      <InspectorSection>
        <TextRow
          label="Name"
          path="decision.questions.id"
          status={status}
          value={question.id}
          placeholder="verdict"
          onChange={(id) => {
            onChange({ id });
          }}
        />
        <SegmentedRow
          label="Answer"
          path="decision.questions.type"
          value={question.type}
          segments={QUESTION_TYPE_SEGMENTS}
          selectorPast={0}
          onChange={(type) => {
            // Options carry over between choice and number; a score's levels and a box's none are different lists.
            const listed = (kind: DecisionQuestionType) => kind === 'choice' || kind === 'noul';
            const keeps = listed(type) && listed(question.type);
            onChange({ type, ...(keeps ? {} : { criteria: newCriteria(type) }) });
          }}
        />
        <TextAreaRow
          label="Instructions"
          path="decision.questions.instructions"
          rows={3}
          value={question.instructions}
          hint="What should the model decide, given the state?"
          onChange={(instructions) => {
            onChange({ instructions });
          }}
        />
        {question.type === 'box' && (
          <ChoiceRow
            label="In image"
            path="decision.questions.image"
            value={question.image ?? ''}
            options={boxImages(question, images)}
            emptyText="Add an image under Images, or name a state field in backticks."
            onChange={(image) => {
              onChange({ image: image || undefined });
            }}
          />
        )}
      </InspectorSection>
      {question.type !== 'box' && <CriteriaList question={question} onChange={onChange} />}
    </>
  );
}

/** What a box can be in: the decision's own images, then the state fields its instructions name. */
function boxImages(
  question: DecisionQuestionDraft,
  images: readonly DecisionImageDraft[],
): Choice<string>[] {
  const fields = [...question.instructions.matchAll(/\x60([^\x60\s]+)\x60/g)].map(
    ([, name]) => name,
  );
  return [
    ...images.map((image) => ({
      value: `<${image.name}>`,
      description: "One of the decision's images",
    })),
    ...[...new Set(fields)].map((name) => ({
      value: name,
      description: 'The image in this state field',
    })),
  ];
}

/** The buttons on a question's page that move it in the list and remove it. */
function QuestionActions({
  name,
  index,
  count,
  onMove,
  onRemove,
}: {
  name: string;
  index: number;
  count: number;
  onMove: (to: number) => void;
  onRemove: () => void;
}) {
  const up = `Ask ${name} one place earlier. Its answer shows earlier too.`;
  const down = `Ask ${name} one place later. Its answer shows later too.`;
  const remove = `Remove ${name}`;
  return (
    <>
      <Tooltip content={up}>
        <IconButton
          label={up}
          variant="ghost"
          size="sm"
          isDisabled={index === 0}
          icon={<Icon icon={IconArrowUp} size="sm" />}
          onClick={() => {
            onMove(index - 1);
          }}
        />
      </Tooltip>
      <Tooltip content={down}>
        <IconButton
          label={down}
          variant="ghost"
          size="sm"
          isDisabled={index === count - 1}
          icon={<Icon icon={IconArrowDown} size="sm" />}
          onClick={() => {
            onMove(index + 1);
          }}
        />
      </Tooltip>
      <Tooltip content={remove}>
        <IconButton
          label={remove}
          variant="ghost"
          size="sm"
          icon={<Icon icon={IconTrash} size="sm" />}
          onClick={onRemove}
        />
      </Tooltip>
    </>
  );
}

/** One row of a question's options, levels, or criteria, and the setter for the whole list. */
interface CriterionProps {
  question: DecisionQuestionDraft;
  row: DecisionQuestionDraft['criteria'][number];
  at: number;
  setCriteria: (criteria: DecisionQuestionDraft['criteria']) => void;
}

/** What a row leads with: a score level's number, or the label of an option or criterion. */
function CriterionLabel({ question, row, at, setCriteria }: CriterionProps) {
  const copy = CRITERIA_COPY[question.type];
  return question.type === 'score' ? (
    <StackItem size="static">
      <Text type="supporting" color="secondary" hasTabularNumbers>
        {String(at)}
      </Text>
    </StackItem>
  ) : (
    <div className="criterion-label">
      <TextInput
        label={`${copy.row} ${String(at + 1)} label`}
        isLabelHidden
        size="sm"
        value={row.label}
        placeholder="label"
        onChange={(label) => {
          setCriteria(question.criteria.map((r) => (r.key === row.key ? { ...r, label } : r)));
        }}
      />
    </div>
  );
}

function CriterionRow({ question, row, at, setCriteria }: CriterionProps) {
  const copy = CRITERIA_COPY[question.type];
  return (
    <HStack gap={1} vAlign="center">
      <CriterionLabel question={question} row={row} at={at} setCriteria={setCriteria} />
      <StackItem size="fill">
        <TextInput
          label={`${copy.row} ${String(at + 1)} description`}
          isLabelHidden
          size="sm"
          value={row.text}
          placeholder={question.type === 'score' ? 'What this level means' : 'When to pick it'}
          onChange={(text) => {
            setCriteria(question.criteria.map((r) => (r.key === row.key ? { ...r, text } : r)));
          }}
        />
      </StackItem>
      <IconButton
        label={`Remove ${copy.row.toLowerCase()} ${String(at + 1)}`}
        variant="ghost"
        size="sm"
        icon={<Icon icon={IconX} size="sm" />}
        onClick={() => {
          setCriteria(question.criteria.filter((r) => r.key !== row.key));
        }}
      />
    </HStack>
  );
}

/** A question's options, levels, or criteria, and the button that adds one. */
function CriteriaList({
  question,
  onChange,
}: {
  question: DecisionQuestionDraft;
  onChange: (change: Partial<DecisionQuestionDraft>) => void;
}) {
  const keys = useLentKeys();
  const copy = CRITERIA_COPY[question.type];
  const setCriteria = (criteria: DecisionQuestionDraft['criteria']) => {
    onChange({ criteria });
  };
  return (
    <InspectorSection title={copy.title} note={copy.note}>
      {question.criteria.map((row, at) => (
        <CriterionRow
          key={row.key}
          question={question}
          row={row}
          at={at}
          setCriteria={setCriteria}
        />
      ))}
      <HStack>
        <Button
          label={`Add ${copy.row.toLowerCase()}`}
          variant="ghost"
          size="sm"
          icon={<Icon icon={IconPlus} size="sm" />}
          isDisabled={question.criteria.length >= (keys?.decision.criteria ?? Infinity)}
          onClick={() => {
            setCriteria([...question.criteria, newCriterion()]);
          }}
        />
      </HStack>
    </InspectorSection>
  );
}

/** The decision slice of the draft and its setter, for each decision section. */
interface DecisionSectionProps {
  decision: StudioDraft['decision'];
  set: SetSection<'decision'>;
}

function DecisionContractSection({ decision, set }: DecisionSectionProps) {
  return (
    <InspectorSection path="decision.contract">
      <TextRow
        label="Contract"
        path="decision.contract"
        field="contract"
        value={decision.contract}
        placeholder="guardrails.tool_call.v1"
        onChange={(contract) => {
          set({ contract });
        }}
      />
    </InspectorSection>
  );
}

function DecisionStateSection({ decision, set }: DecisionSectionProps) {
  const keys = useLentKeys();
  return (
    <InspectorSection>
      <NumberRow
        label="Max state"
        path="inputs.maxStateBytes"
        units="bytes"
        field="maxStateBytes"
        value={decision.maxStateBytes}
        min={1}
        max={keys?.decision.stateBytes}
        isIntegerOnly
        onChange={(maxStateBytes) => {
          set({ maxStateBytes });
        }}
      />
    </InspectorSection>
  );
}

type SetQuestions = (
  change: (questions: DecisionQuestionDraft[]) => DecisionQuestionDraft[],
) => void;

/** The page for the question keyed `open`, or `undefined` when there is none or it is gone. */
function openQuestionPage(
  open: string | null,
  { questions, images }: DecisionDraft,
  setQuestions: SetQuestions,
  onBack: () => void,
): ReactNode {
  const index = questions.findIndex((question) => question.key === open);
  const question = questions[index];
  if (!question) return undefined;
  return (
    <QuestionPage
      question={question}
      index={index}
      count={questions.length}
      images={images}
      onChange={(change) => {
        setQuestions((all) => all.map((q) => (q.key === question.key ? { ...q, ...change } : q)));
      }}
      onMove={(to) => {
        setQuestions((all) => {
          const next = all.filter((q) => q.key !== question.key);
          next.splice(to, 0, question);
          return next;
        });
      }}
      onRemove={() => {
        setQuestions((all) => all.filter((q) => q.key !== question.key));
        onBack();
      }}
      onBack={onBack}
    />
  );
}

/**
 * A decision: the contract it answers to, how much state it takes, and the questions it asks of
 * it, listed one to a line. A question opens its own page.
 */
function DecisionEditor({ draft, setDraft }: { draft: StudioDraft; setDraft: SetDraft }) {
  const { decision } = draft;
  const set = patch(setDraft, 'decision');
  const listStatus = useFieldStatus()('questions');
  const { open, show, frame } = usePageSwap<string>();
  const setQuestions: SetQuestions = (change) => {
    setDraft((current) => ({
      ...current,
      decision: { ...current.decision, questions: change(current.decision.questions) },
    }));
  };
  // A project's files hold the questions outside the profile: the studio shows them and says where.
  const inFiles = useRowOrigin('decision.questions');
  const inCode = (rows: ReactNode) =>
    inFiles ? (
      <SaidOrigin value={inFiles.origin}>
        <SetInCode>{rows}</SetInCode>
      </SaidOrigin>
    ) : (
      rows
    );
  const { asked, shown } = useContext(QuestionLink);
  const askedKey = decision.questions.find((question) => question.id === asked)?.key;
  useEffect(() => {
    if (asked === undefined) return;
    shown?.();
    if (askedKey) show(askedKey);
  }, [asked, askedKey, shown, show]);
  const page = openQuestionPage(open, decision, setQuestions, () => {
    show(null);
  });
  if (page) return frame(open ?? '', inCode(page));
  return frame(
    'list',
    <>
      <DecisionContractSection decision={decision} set={set} />
      <DecisionStateSection decision={decision} set={set} />
      <InspectorSection title="Questions" note={sectionNote('decision.questions')}>
        {inFiles && !inFiles.said && <OriginLine origin={inFiles.origin} onOpen={inFiles.open} />}
        {listStatus && <Banner status="error" title={listStatus.message} />}
        {decision.questionsBuilt ? (
          <Text type="supporting" color="secondary">
            Your app builds these for each decision. A run asks the ones it builds from the state
            and its input.
          </Text>
        ) : (
          inCode(
            <>
              {decision.questions.length > 0 && (
                <QuestionList questions={decision.questions} onOpen={show} />
              )}
              <AddQuestionButton draft={draft} setDraft={setDraft} onOpen={show} />
            </>,
          )
        )}
      </InspectorSection>
      <DecisionImagesSection draft={draft} setDraft={setDraft} />
    </>,
  );
}

/** One of a decision's pictures: its thumbnail, the name its questions write it by, and a remove button. */
function DecisionImageRow({
  image,
  index,
  onRename,
  onRemove,
}: {
  image: DecisionImageDraft;
  index: number;
  onRename: (name: string) => void;
  onRemove: () => void;
}) {
  const status = useFieldStatus()('images', index);
  const label = `Image ${String(index + 1)}`;
  const reference = `<${image.name}>`;
  return (
    <InspectorRow label={label} path="decision.images.name" hasIssue={status !== undefined}>
      <Thumbnail
        src={`data:${image.mimeType};base64,${image.data}`}
        label={`Questions write it as ${reference}`}
      />
      <StackItem size="fill">
        <TextInput
          label={`${label} name`}
          isLabelHidden
          size="sm"
          status={status}
          value={image.name}
          onChange={onRename}
        />
      </StackItem>
      <Tooltip content={`Remove ${reference}. A question that names it then has no image to read.`}>
        <IconButton
          label={`Remove ${reference}`}
          variant="ghost"
          size="sm"
          icon={<Icon icon={IconX} size="sm" />}
          onClick={onRemove}
        />
      </Tooltip>
    </InspectorRow>
  );
}

/** The pictures a decision can send, each under the name its questions write, and a drop to add more. */
function DecisionImagesSection({ draft, setDraft }: { draft: StudioDraft; setDraft: SetDraft }) {
  const keys = useLentKeys();
  const { reading, changeAction } = useFilesRead(async (picked) => {
    const read = await Promise.all(
      picked.map(async (file) => ({ file: file.name, image: await fileData(file) })),
    );
    setDraft((current) => {
      let next = current;
      for (const { file, image } of read) {
        const added = newDecisionImage(next, file, image);
        next = {
          ...next,
          decision: { ...next.decision, images: [...next.decision.images, added] },
        };
      }
      return next;
    });
  });
  const listStatus = useFieldStatus()('images');
  const { images } = draft.decision;
  const setImages = (change: (images: DecisionImageDraft[]) => DecisionImageDraft[]) => {
    setDraft((current) => ({
      ...current,
      decision: { ...current.decision, images: change(current.decision.images) },
    }));
  };
  const most = keys?.decision.images ?? Infinity;
  return (
    <InspectorSection title="Images" path="decision.images">
      {listStatus && <Banner status="error" title={listStatus.message} />}
      {images.map((image, index) => (
        <DecisionImageRow
          key={image.key}
          image={image}
          index={index}
          onRename={(name) => {
            setImages((all) =>
              all.map((each) => (each.key === image.key ? { ...each, name } : each)),
            );
          }}
          onRemove={() => {
            setImages((all) => all.filter((each) => each.key !== image.key));
          }}
        />
      ))}
      <FileInput
        label="Add images"
        isLabelHidden
        mode="dropzone"
        accept="image/png,image/jpeg"
        isMultiple
        isDisabled={images.length >= most}
        maxSize={keys?.decision.imageBytes}
        isLoading={reading}
        placeholder="Drop a PNG or JPEG, or choose one. Its file name becomes the name a question writes."
        value={null}
        changeAction={changeAction}
        onChange={() => undefined}
      />
    </InspectorSection>
  );
}

/** Adds a question and opens its page, up to the most a decision takes on lent keys. */
function AddQuestionButton({
  draft,
  setDraft,
  onOpen,
}: {
  draft: StudioDraft;
  setDraft: SetDraft;
  onOpen: (key: string) => void;
}) {
  const keys = useLentKeys();
  const count = draft.decision.questions.length;
  return (
    <HStack>
      <Button
        label="Add question"
        variant="ghost"
        size="sm"
        icon={<Icon icon={IconPlus} size="sm" />}
        isDisabled={count >= (keys?.decision.questions ?? Infinity)}
        onClick={() => {
          const question = newDecisionQuestion(draft);
          setDraft((current) => ({
            ...current,
            decision: {
              ...current.decision,
              questions: [...current.decision.questions, question],
            },
          }));
          onOpen(question.key);
        }}
      />
    </HStack>
  );
}

/** The editor for a node's facet: one per section of the profile, model, and tool. */
function facetEditor(
  ref: NonNullable<ReturnType<typeof studioNodeRef>>,
  draft: StudioDraft,
  setDraft: SetDraft,
  onSelect: (id: string) => void,
): ReactNode {
  const props = { draft, setDraft };
  switch (ref.facet) {
    case 'identity':
      return <IdentityEditor {...props} />;
    case 'models':
      return <ModelsEditor {...props} onSelect={onSelect} />;
    case 'modelBinding':
      return draft.identity.profileType === 'decision' ? (
        <DecisionModelEditor {...props} bindingKey={ref.key} />
      ) : (
        <ModelBindingEditor {...props} bindingKey={ref.key} onSelect={onSelect} />
      );
    case 'tools':
      return <ToolsEditor {...props} onSelect={onSelect} />;
    case 'toolSpec':
      return <ToolSpecEditor {...props} toolKey={ref.key} onSelect={onSelect} />;
    case 'inputs':
      return <InputsEditor {...props} />;
    case 'image':
      return <ImageEditor {...props} />;
    case 'speech':
      return <SpeechEditor {...props} />;
    case 'live':
      return <LiveEditor {...props} />;
    case 'outputs':
      return <OutputsEditor {...props} />;
    case 'turnBehaviour':
      return <TurnBehaviourEditor {...props} />;
    case 'guardrails':
      return <GuardrailsEditor {...props} />;
    case 'observability':
      return <ObservabilityEditor {...props} />;
    case 'labels':
      return <LabelsEditor {...props} onSelect={onSelect} />;
    case 'decision':
      return <DecisionEditor {...props} />;
  }
}

/** A node's issues that name no field of it, over its rows. */
export function IssueBanners({ issues }: { issues: readonly StudioIssue[] }) {
  const banners = issues.filter((issue) => issue.field === undefined);
  if (banners.length === 0) return null;
  return (
    <Section variant="transparent" padding={3}>
      <VStack gap={2}>
        {banners.map((issue) => (
          <Banner key={issue.message} status="error" title={issue.message} />
        ))}
      </VStack>
    </Section>
  );
}

/**
 * The editor for the tree node `selectedId`. The compile's issues for that node show on the rows
 * of the fields they name; the rest show above it.
 * Edits go straight to the draft; the page compiles it.
 */
export function ProfileEditor({
  draft,
  setDraft,
  selectedId,
  onSelect,
  issues,
}: {
  draft: StudioDraft;
  setDraft: SetDraft;
  selectedId: string;
  /** Selects another tree node: a tool, once added or picked from the list, or Tools once removed. */
  onSelect: (id: string) => void;
  issues: readonly StudioIssue[];
}) {
  // One place in the project's files sets the whole node: the page says so over it, and no row takes an edit.
  const setInCode = useContext(RowOrigins)?.scope.section !== undefined;
  const ref = studioNodeRef(draft, selectedId);
  if (!ref) return null;
  const nodeIssues = issues.filter((issue) => issue.nodeId === selectedId);
  const editor = facetEditor(ref, draft, setDraft, onSelect);
  return (
    <NodeIssues value={nodeIssues}>
      <VStack>
        <IssueBanners issues={nodeIssues} />
        {setInCode ? <SetInCode>{editor}</SetInCode> : editor}
      </VStack>
    </NodeIssues>
  );
}

/** Local servers answer local pages only; a hosted page needs its origin allowed. */
const isLocalPage = () =>
  typeof window !== 'undefined' &&
  /^(localhost|127\.0\.0\.1|\[::1\])$/.test(globalThis.location.hostname);

/** Allows the page the builder is on, wherever it's hosted. */
const ollamaOriginsCommand = () =>
  `launchctl setenv OLLAMA_ORIGINS "${globalThis.location.origin}"`;

/** Why a hosted page can't list local models, and the one command that fixes it. */
function LocalOriginHelp() {
  return (
    <Banner
      status="warning"
      title="Your local server must allow this site"
      description={
        <VStack gap={2}>
          <Text type="supporting">
            Ollama only answers pages on your own machine. Run this, then quit and reopen Ollama. LM
            Studio: turn on CORS in its server settings.
          </Text>
          <CodeBlock
            code={ollamaOriginsCommand()}
            language="bash"
            hasLanguageLabel={false}
            isWrapped
            size="sm"
          />
        </VStack>
      }
    />
  );
}
