/**
 * What the composer lets the person pick, in the host's order: a Swift dictionary keeps none, so
 * the menus come as lists.
 *
 * @module
 */

import {
  effortSelectEnabled,
  interfaceEffortOptions,
  interfaceModelOptions,
  modelSelectEnabled,
  type ProfileInterface,
} from '../../src/interface/mod.ts';
import type { ChatState } from '../../web/src/client/index.ts';

export type PickerChoice = { value: string; description?: string };
/** One of the profile's options, with what is picked now. */
export type OptionPicker = {
  name: string;
  title: string;
  choices: PickerChoice[];
  value: string | null;
};
/** The composer's menus. An empty list has no menu. */
export type ComposerPickers = {
  models: PickerChoice[];
  model: string | null;
  /** The effort levels of the picked model. */
  efforts: PickerChoice[];
  effort: string | null;
  options: OptionPicker[];
};

const NONE: ComposerPickers = { models: [], model: null, efforts: [], effort: null, options: [] };

function pickers(
  iface: ProfileInterface | null,
  session: ChatState['session'],
  options: ChatState['options'],
): ComposerPickers {
  if (!iface || iface.type === 'live') return NONE;
  const { selectedModel: model, selectedEffort: effort } = session;
  return {
    models: modelSelectEnabled(iface)
      ? interfaceModelOptions(iface).map(({ id, label }) => ({
          value: id,
          ...(label === id ? {} : { description: label }),
        }))
      : [],
    model: model ?? null,
    efforts:
      model && effortSelectEnabled(iface, model)
        ? interfaceEffortOptions(iface, model).map(({ alias, level }) => ({
            value: alias,
            description: level,
          }))
        : [],
    effort: effort ?? null,
    options: Object.entries(options?.declared ?? {}).map(([name, { label, choices }]) => ({
      name,
      title: label?.trim() || name,
      choices: choices.map(({ value, description }) => ({
        value,
        ...(description === undefined ? {} : { description }),
      })),
      value: options?.values[name] ?? null,
    })),
  };
}

/** Gives the same object until something it says changes, so that Swift hears of it only then. */
export function pickersKeeper(): typeof pickers {
  let kept = NONE;
  let text = JSON.stringify(NONE);
  let read: unknown[] = [];
  return (iface, session, options) => {
    const reads = [iface, session.selectedModel, session.selectedEffort, options];
    if (reads.every((one, at) => one === read[at])) return kept;
    read = reads;
    const next = pickers(iface, session, options);
    const nextText = JSON.stringify(next);
    if (nextText !== text) [kept, text] = [next, nextText];
    return kept;
  };
}
