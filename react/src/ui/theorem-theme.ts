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
    // why: A card that waits on the user sits in the transcript as a turn of its
    // own, so it takes the surface of the user's message bubble.
    card: {
      'variant:bubble': {
        backgroundColor: 'var(--color-neutral)',
        borderRadius: 'var(--radius-chat)',
        paddingBlock: 'var(--spacing-3)',
        paddingInline: 'var(--spacing-4)',
      },
    },
    // why: The question card's fields sit on the composer's own surface, filled and without an
    // outline, as the composer's text field does; the composer marks the card `data-theorem-ask`.
    'chat-composer': {
      base: {
        ':where([data-theorem-ask]) :is(.astryx-text-input, .astryx-number-input, .astryx-text-area, .astryx-date-input, .astryx-file-input)':
          {
            borderColor: 'transparent',
            backgroundColor: 'var(--color-neutral)',
          },
        ':where([data-theorem-ask]) .astryx-text-area-control': { backgroundColor: 'transparent' },
        // why: "Something else" is its placeholder alone, and a one-line answer sits on a rule.
        ':where([data-theorem-ask]) [data-ask-bare] .astryx-text-input': {
          backgroundColor: 'transparent',
          paddingInline: '0',
        },
        ':where([data-theorem-ask]) [data-ask-underline] .astryx-text-input': {
          backgroundColor: 'transparent',
          paddingInline: '0',
          borderRadius: '0',
          borderBottomColor: 'var(--color-border)',
        },
        // why: A choice is a filled row; the picked one fills deeper. No row has an outline.
        ':where([data-theorem-ask]) [data-ask-fill]': { borderRadius: 'var(--radius-element)' },
        ':where([data-theorem-ask]) [data-ask-fill="filled"]': {
          backgroundColor: 'var(--color-neutral)',
        },
        ':where([data-theorem-ask]) [data-ask-fill="picked"]': {
          backgroundColor: 'light-dark(oklch(0 0 0 / 14%), oklch(1 0 0 / 16%))',
        },
        ':where([data-theorem-ask]) [data-ask-pad]': {
          paddingBlock: 'var(--spacing-2)',
          paddingInline: 'var(--spacing-3)',
        },
        ':where([data-theorem-ask]) [data-ask-pair]': { padding: 'var(--spacing-1)' },
        // why: A choice's number is a plain filled square, not a keyboard key.
        ':where([data-theorem-ask]) [data-ask-place]': {
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          minWidth: '24px',
          height: '24px',
          borderRadius: 'var(--radius-element)',
          backgroundColor: 'light-dark(oklch(0 0 0 / 6%), oklch(1 0 0 / 8%))',
        },
        ':where([data-theorem-ask]) [data-ask-box]': {
          display: 'block',
          height: '16px',
          borderRadius: '4px',
          backgroundColor: 'var(--color-neutral)',
        },
        ':where([data-theorem-ask]) [data-ask-box="on"]': {
          backgroundColor: 'var(--color-text-secondary)',
        },
        ':where([data-theorem-ask]) [data-ask-figure]': {
          minWidth: '64px',
          textAlign: 'center',
        },
        ':where([data-theorem-ask]) [data-ask-drop] .astryx-file-input': { borderStyle: 'none' },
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
