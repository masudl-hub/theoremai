import { type DefinedTheme, defineTheme } from '@astryxdesign/core/theme';
import { neutralTheme } from '@astryxdesign/theme-neutral/built';
import { tablerIcons } from './icons.ts';

/**
 * Default Theorem look: Astryx neutral (its radius scale, palettes, type)
 * with Tabler icons. Extend it like any Astryx theme:
 *
 * ```ts
 * defineTheme({ name: 'mine', extends: theoremTheme, tokens: { '--color-accent': '#5b5bd6' } })
 * ```
 */
/**
 * The question card's look, by the parts `useAskCard` marks. It holds on the composer's surface in
 * either layout: Astryx's composer (`chat-composer`) and the row's surface (`card`), each marked
 * `data-theorem-ask` while it is the card. Choices are Astryx's compact list rows, 4px apart: a single
 * choice's filled, a multiple choice's plain until picked, a ranking's not ranked yet dashed. Corners are square-ish. Padding is in `ASK_CARD_PADDING`, not here.
 */
const ASK_CARD = {
  ':where([data-theorem-ask]) [data-ask-heading]': {
    fontSize: '15px',
    lineHeight: '24px',
  },
  ':where([data-theorem-ask]) [data-ask-description]': {
    fontSize: '13px',
    lineHeight: '20px',
  },
  ':where([data-theorem-ask]) [data-ask-meta]': { height: '24px', flexShrink: '0' },
  ':where([data-theorem-ask]) [data-ask-progress]': {
    fontSize: '12px',
    lineHeight: '24px',
  },
  ':where([data-theorem-ask]) .astryx-button': { borderRadius: '8px' },
  ':where([data-theorem-ask]) [data-ask-close]': {
    width: '24px',
    height: '24px',
    minWidth: '24px',
    borderRadius: '4px',
  },
  // why: Back is a plain link in the main button's type: muted, brighter on hover, no fill.
  ':where([data-theorem-ask]) [data-ask-back]': {
    fontSize: '13px',
    height: 'auto',
    backgroundColor: 'transparent',
    color: 'var(--color-text-secondary)',
    borderRadius: '0',
  },
  ':where([data-theorem-ask]) [data-ask-back]:hover': {
    backgroundColor: 'transparent',
    color: 'var(--color-text-primary)',
  },
  ':where([data-theorem-ask]) [data-ask-back]:disabled': { opacity: '0.4' },
  ':where([data-theorem-ask]) [data-ask-primary]': {
    fontSize: '13px',
    height: '32px',
  },
  ':where([data-theorem-ask]) :is(.astryx-text-input, .astryx-number-input, .astryx-text-area, .astryx-file-input)':
    {
      borderColor: 'transparent',
      backgroundColor: 'var(--color-neutral)',
      borderRadius: '8px',
      // why: A field on the card shows no ring when it takes the focus; the caret says where typing goes.
      boxShadow: 'none',
    },
  ':where([data-theorem-ask]) .astryx-text-area-control': { backgroundColor: 'transparent' },
  // why: "Something else" is its placeholder alone, with no box, in the rows' type.
  ':where([data-theorem-ask]) [data-ask-bare] .astryx-text-input': {
    backgroundColor: 'transparent',
    borderStyle: 'none',
    minHeight: '36px',
    '--text-body-size': '14px',
    '--text-body-leading': '20px',
  },
  // why: A choice is a row of Astryx's list, 4px from the next.
  ':where([data-theorem-ask]) [data-ask-fill]': { borderRadius: '8px' },
  // why: Only rows down a list are spaced so; side by side, a margin would make one shorter.
  ':where([data-theorem-ask]) [role="list"] > [data-ask-fill] + [data-ask-fill]': {
    marginTop: '4px',
  },
  ':where([data-theorem-ask]) [data-ask-fill="filled"]': {
    backgroundColor: 'var(--color-neutral)',
  },
  ':where([data-theorem-ask]) [data-ask-fill="picked"]': {
    backgroundColor: 'light-dark(oklch(0 0 0 / 14%), oklch(1 0 0 / 16%))',
  },
  // why: An option not ranked yet is a dashed outline drawn inside its row, so ranking it changes
  // its fill and not its size.
  ':where([data-theorem-ask]) [data-ask-fill="open"]': {
    outline: '1px dashed var(--color-border)',
    outlineOffset: '-1px',
  },
  // why: A ranked row's Remove is its glyph, so the row keeps a one-line row's 36px.
  ':where([data-theorem-ask]) [data-ask-remove]': {
    width: '20px',
    height: '20px',
    minWidth: '20px',
    borderRadius: '4px',
  },
  ':where([data-theorem-ask]) [data-ask-rank]': {
    display: 'inline-flex',
    justifyContent: 'center',
    minWidth: '16px',
  },
  // why: What is wrong with an answer, said by its field where the person looks.
  ':where([data-theorem-ask]) [data-ask-why]': { color: 'var(--color-error)' },
  // why: A choice's number is a plain filled square, not a keyboard key.
  ':where([data-theorem-ask]) [data-ask-place]': {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: '24px',
    height: '24px',
    borderRadius: '4px',
    backgroundColor: 'light-dark(oklch(0 0 0 / 6%), oklch(1 0 0 / 8%))',
  },
  // why: Soft and Hard are one square group, not pills in a pill.
  ':where([data-theorem-ask]) [data-ask-pair]': {
    gap: '2px',
    borderRadius: '8px',
    marginTop: '0',
  },
  ':where([data-theorem-ask]) [data-ask-pair] .astryx-button': {
    borderRadius: '6px',
    height: 'auto',
    fontSize: '12px',
  },
  ':where([data-theorem-ask]) [data-ask-stops] .astryx-button': {
    height: '32px',
    borderRadius: '4px',
    fontSize: '12px',
  },
  ':where([data-theorem-ask]) [data-ask-step="md"]': {
    width: '32px',
    height: '32px',
    minWidth: '32px',
    borderRadius: '8px',
  },
  ':where([data-theorem-ask]) [data-ask-step="sm"]': {
    width: '24px',
    height: '24px',
    minWidth: '24px',
    borderRadius: '4px',
  },
  ':where([data-theorem-ask]) [data-ask-box]': {
    display: 'block',
    height: '16px',
    borderRadius: '2px',
    backgroundColor: 'var(--color-neutral)',
  },
  ':where([data-theorem-ask]) [data-ask-box="on"]': {
    backgroundColor: 'var(--color-text-secondary)',
  },
  // why: The count is a field in the figure's type, typed into as well as stepped.
  ':where([data-theorem-ask]) [data-ask-figure] .astryx-number-input': {
    width: '96px',
    backgroundColor: 'transparent',
    borderRadius: '0',
    borderBottomColor: 'var(--color-border)',
  },
  ':where([data-theorem-ask]) [data-ask-figure] input': {
    fontSize: '30px',
    lineHeight: '36px',
    fontWeight: '600',
    textAlign: 'center',
    fontVariantNumeric: 'tabular-nums',
  },
  ':where([data-theorem-ask]) [data-ask-drop] .astryx-file-input': { borderStyle: 'none' },
} as const;

/**
 * The card's padding, each on the component that draws the part, as `:where(...)` on that
 * component. why: Astryx turns a padding in the `card` block into the card's own padding, its
 * descendants' included, so in the row layout a padding in `ASK_CARD` would never reach its part.
 */
const ASK_CARD_PADDING = {
  button: {
    ':where([data-theorem-ask] :is([data-ask-close], [data-ask-step="sm"], [data-ask-remove]))': {
      padding: '0',
    },
    ':where([data-theorem-ask] [data-ask-back])': { padding: '8px' },
    ':where([data-theorem-ask] [data-ask-primary])': { paddingBlock: '8px', paddingInline: '16px' },
    ':where([data-theorem-ask] [data-ask-pair] *)': { paddingBlock: '4px', paddingInline: '8px' },
  },
  // why: The card's lists are compact, for Astryx's small checkbox, and their rows roomier, in the
  // card's 14px type: a row of one line is 36px, 40px with a number, as the approved frames draw
  // them. The line over the options not ranked yet sits nearer them than the ranked rows.
  item: {
    ':where([data-theorem-ask] [data-ask-fill])': {
      paddingBlock: '8px',
      '--text-body-size': '14px',
      '--text-body-leading': '20px',
      '--text-supporting-size': '12px',
      '--text-supporting-leading': '16px',
    },
    ':where([data-theorem-ask] [data-ask-line])': {
      paddingBlockStart: '12px',
      paddingBlockEnd: '4px',
    },
  },
  stack: {
    ':where([data-theorem-ask] [data-ask-pair])': { padding: '2px' },
  },
  // why: "Something else" starts its words where its kind's field starts them
  // (`SOMETHING_ELSE_INSET`): a row's 8px inset, or after a single choice's 24px number and its
  // 8px gap, or the field's edge; a typed answer's words start at the line's edge.
  'text-input': {
    ':where([data-theorem-ask] [data-ask-bare="row"] *)': { paddingInline: '8px' },
    ':where([data-theorem-ask] [data-ask-bare="place"] *)': {
      paddingInlineStart: '40px',
      paddingInlineEnd: '8px',
    },
    ':where([data-theorem-ask] [data-ask-bare="edge"] *)': { paddingInline: '0' },
  },
} as const;

/** Where a calendar band's first and last day end it: at the day's circle, not its cell. */
const CALENDAR_BAND_ENDS = {
  'start:start': { insetInlineStart: 'calc(50% - var(--size-element-sm) / 2)' },
  'end:end': { insetInlineEnd: 'calc(50% - var(--size-element-sm) / 2)' },
} as const;

export const theoremTheme: DefinedTheme = defineTheme({
  name: 'theorem',
  extends: neutralTheme,
  icons: tablerIcons,
  tokens: {
    // why: neutral's shadows carry a 1px white ring in dark mode. Surfaces lift by shadow alone.
    '--shadow-low':
      '0 2px 4px light-dark(oklch(0 0 0 / 5%), oklch(0 0 0 / 25%)), 0 4px 8px light-dark(oklch(0 0 0 / 10%), oklch(0 0 0 / 40%))',
    '--shadow-med':
      '0 2px 4px light-dark(oklch(0 0 0 / 5%), oklch(0 0 0 / 35%)), 0 4px 12px light-dark(oklch(0 0 0 / 10%), oklch(0 0 0 / 50%))',
    '--shadow-high':
      '0 4px 6px light-dark(oklch(0 0 0 / 10%), oklch(0 0 0 / 50%)), 0 12px 24px light-dark(oklch(0 0 0 / 15%), oklch(0 0 0 / 70%))',
  },
  components: {
    // why: A range's band, and the band a hover previews, begin and end at their day's circle
    // (--size-element-sm wide). Astryx insets them 2px from the day's cell, which is the circle only
    // while the calendar keeps its own width; a wider calendar, as on the ask card, widens the cells
    // and the band ran past the circles.
    'calendar-range': CALENDAR_BAND_ENDS,
    'calendar-range-preview': CALENDAR_BAND_ENDS,
    // why: Media keeps a margin from the viewport edges, over a lighter scrim than
    // Astryx's shared --color-overlay (dialogs keep theirs).
    lightbox: {
      base: {
        padding: 'var(--spacing-12)',
        '::backdrop': { backgroundColor: 'light-dark(#00000059, #00000099)' },
      },
    },
    // why: Collapsible shows and hides without motion; ease its height with the
    // same --duration-medium / --ease-standard as ChatToolCalls and the
    // composer drawer. Closed = the trigger before it reads aria-expanded="false".
    'collapsible-content': {
      base: {
        display: 'block',
        overflow: 'clip',
        interpolateSize: 'allow-keywords',
        transition:
          'height var(--duration-medium) var(--ease-standard), padding-top var(--duration-medium) var(--ease-standard), content-visibility var(--duration-medium) allow-discrete',
        ':where([aria-expanded="false"] + *)': {
          height: '0',
          paddingTop: '0',
          contentVisibility: 'hidden',
        },
      },
    },
    // why: A source's favicon sits bare beside its title, without the ring
    // Astryx draws around a citation icon. Nested keys must open with a
    // pseudo-class, so `:where(*)` (the citation itself) leads the child rules.
    citation: {
      base: {
        ':where(*) > [aria-hidden="true"]': {
          backgroundColor: 'transparent',
          borderWidth: '0',
          borderRadius: '0',
        },
        ':where(*) > [aria-hidden="true"] > img': { width: '100%', height: '100%' },
      },
    },
    // why: A call row's name is code type and its target or error note is body type;
    // centered, their different metrics sit their text on different lines.
    // Share a baseline instead (the status icon and chevron stay centered).
    'chat-tool-calls': {
      base: {
        ':where(*) [role="button"][aria-expanded] > span:not(:first-child):not(:has(svg))': {
          alignSelf: 'baseline',
        },
      },
    },
    // why: A card's answers hang under the call that asked (`AskAnswersList`), on a quiet rule
    // under the middle of the row's 16px icon, their words in line with the row's name, 6px
    // after the icon.
    'chat-message': {
      base: {
        ':where(*) [data-ask-answers]': {
          borderInlineStart: '1px solid var(--color-border)',
          marginInlineStart: '8px',
          paddingInlineStart: '13px',
          paddingBlock: '4px',
        },
      },
    },
    button: { base: ASK_CARD_PADDING.button },
    item: { base: ASK_CARD_PADDING.item },
    stack: { base: ASK_CARD_PADDING.stack },
    'text-input': { base: ASK_CARD_PADDING['text-input'] },
    // why: A card that waits on the user sits in the transcript as a turn of its
    // own, so it takes the surface of the user's message bubble.
    card: {
      base: ASK_CARD,
      'variant:bubble': {
        backgroundColor: 'var(--color-neutral)',
        borderRadius: 'var(--radius-chat)',
        paddingBlock: 'var(--spacing-3)',
        paddingInline: 'var(--spacing-4)',
      },
    },
    // why: The composer is one surface whose states swap its content (`ComposerMorph`); its
    // padding, gaps and corner ease on the same clock, so it grows into the question card and back.
    'chat-composer': {
      base: {
        ':where(*) > div': {
          transitionProperty: 'box-shadow, border-color, padding, gap, border-radius',
          transitionDuration: 'var(--duration-medium)',
          transitionTimingFunction: 'var(--ease-standard)',
        },
        ':where(*) > div > div': {
          transition: 'padding var(--duration-medium) var(--ease-standard)',
        },
        // why: The card (`useAskCard`, marked `data-theorem-ask`) keeps the approved round-two
        // spacing: content on a 16px line from the surface's edges, the footer inset 8px.
        ':where([data-theorem-ask]) > div': {
          padding: '0',
          gap: '0',
          borderRadius: '16px',
        },
        ':where([data-theorem-ask]) > div > div:first-child': { padding: '16px 16px 8px' },
        ':where([data-theorem-ask]) > div > div:last-child': { padding: '8px' },
        ...ASK_CARD,
      },
    },
    // why: A code block sits among cards and panels, so it takes a card's corner
    // (--radius-container) rather than the smaller element radius Astryx gives it.
    'code-block': {
      'container:card': { borderRadius: 'var(--radius-container)' },
    },
    'layout-panel': {
      base: {
        ':where([role="complementary"])': {
          transition: 'width var(--duration-medium) var(--ease-standard)',
        },
        // why: While its ResizeHandle drags, follow the pointer. An end panel's
        // handle is the sibling before it; a start panel's handle is the sibling after it.
        ':where([data-resizing] + [role="complementary"], [role="complementary"]:has(+ [data-resizing]))':
          {
            transition: 'none',
          },
      },
    },
  },
  adaptations: {
    rules: [
      {
        when: { motion: 'reduce' },
        value: {
          components: {
            'collapsible-content': { base: { transition: 'none' } },
            'layout-panel': { base: { ':where([role="complementary"])': { transition: 'none' } } },
          },
        },
      },
    ],
  },
});
