/**
 * The words of the screens, as React's `labels-provider.tsx` settles them, with no React: an app's
 * replacements, the most exact locale first, and then the words Theorem and Astryx ship.
 *
 * @module
 */

import { IntlMessageFormat } from 'intl-messageformat';
import astryxWords from '../../react/node_modules/@astryxdesign/core/locales/en.json' with {
  type: 'json',
};
import {
  assertLabelOverrides,
  DEFAULT_TOOL_LABEL_CASE,
  keyNamer,
  type LabelText,
  THEOREM_UI_CATALOG,
  type TheoremLabels,
  type ToolLabelCase,
} from '../../react/src/ui/labels.ts';

/** The app's labels: its locale, its words for each locale, and how a tool's activity reads. */
export type LabelSettings = {
  locale: string;
  labels: TheoremLabels;
  toolLabelCase?: ToolLabelCase;
};

export type ShippedLabel = { readonly defaultMessage: string; readonly params?: readonly string[] };

/** Every line the screens have, as Theorem and Astryx ship it. */
export const SHIPPED_LABELS: Readonly<Record<string, ShippedLabel>> = {
  ...astryxWords,
  ...THEOREM_UI_CATALOG,
};

const SHIPPED: Readonly<Record<string, string>> = Object.fromEntries(
  Object.entries(SHIPPED_LABELS).map(([key, { defaultMessage }]) => [key, defaultMessage]),
);

/** `en-GB` → `en-GB`, `en`. */
function localeChain(locale: string): string[] {
  let name = locale;
  try {
    name = new Intl.Locale(locale).baseName;
  } catch {
    // why: A name that is no locale still finds the words an app keeps under it.
  }
  const parts = name.split('-');
  return parts.map((_, at) => parts.slice(0, parts.length - at).join('-'));
}

export class Words {
  readonly locale: string;
  readonly toolLabelCase: ToolLabelCase;
  readonly t: LabelText;
  readonly keyName: (key: string, words: string) => string;
  readonly usd: Intl.NumberFormat;
  readonly #lines: Record<string, string>;
  readonly #formats = new Map<string, IntlMessageFormat>();

  constructor({ locale, labels, toolLabelCase = DEFAULT_TOOL_LABEL_CASE }: LabelSettings) {
    assertLabelOverrides(labels, true);
    this.locale = locale;
    this.toolLabelCase = toolLabelCase;
    this.#lines = { ...SHIPPED };
    for (const tag of localeChain(locale).reverse()) Object.assign(this.#lines, labels[tag]);
    this.t = (key, values) => this.text(key, values as Record<string, unknown> | undefined);
    this.keyName = keyNamer(this.t);
    this.usd = new Intl.NumberFormat(locale, {
      style: 'currency',
      currency: 'USD',
      maximumSignificantDigits: 2,
    });
  }

  text(key: string, values: Record<string, unknown> | undefined): string {
    const line = this.#lines[key] ?? key;
    if (values === undefined) return line;
    let format = this.#formats.get(line);
    if (!format) {
      format = new IntlMessageFormat(line, this.locale);
      this.#formats.set(line, format);
    }
    return String(format.format(values));
  }

  /** Every line as it is written, for Swift to keep: one with no value to fill in needs no call. */
  lines(): Readonly<Record<string, string>> {
    return this.#lines;
  }
}

let current = new Words({ locale: 'en', labels: {} });
export const words = (): Words => current;

const listeners = new Set<() => void>();

/** Hears each change of the words, for state that holds some. Returns the unsubscribe. */
export function onWords(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function setWords(settings: LabelSettings): Readonly<Record<string, string>> {
  current = new Words(settings);
  for (const listener of listeners) listener();
  return current.lines();
}
