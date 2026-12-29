/**
 * The functions and constants Swift calls by name. `ClientTypes.swift` holds a Swift function for
 * each, so this list and the entries of `scripts/gen-swift-client.ts` are the same.
 *
 * @module
 */

import * as anotherDevice from '../../react/src/client/another-device-capture.ts';
import * as attachments from '../../react/src/client/composer-attachments.ts';
import * as decisionImages from '../../react/src/client/decision-images.ts';
import * as imageOutput from '../../react/src/client/image-output.ts';
import * as inkWaveform from '../../react/src/client/ink-waveform.ts';
import * as qrCode from '../../react/src/client/qr-code.ts';
import * as stateFields from '../../react/src/client/state-fields.ts';
import * as traceStory from '../../react/src/client/trace-story.ts';
import * as traceView from '../../react/src/client/trace-view.ts';
import * as voiceLabel from '../../react/src/client/voice-label.ts';
import * as anotherDeviceStatus from '../../react/src/ui/another-device-status.ts';
import * as approvalHeading from '../../react/src/ui/approval-heading.ts';
import * as askRules from '../../react/src/ui/ask-rules.ts';
import * as chartRules from '../../react/src/ui/chart-rules.ts';
import * as composerRules from '../../react/src/ui/composer-rules.ts';
import * as consoleRules from '../../react/src/ui/console-rules.ts';
import * as detectedLanguage from '../../react/src/ui/detected-language.ts';
import * as labels from '../../react/src/ui/labels.ts';
import * as liveRules from '../../react/src/ui/live-rules.ts';
import * as payloadRules from '../../react/src/ui/payload-rules.ts';
import * as replyRows from '../../react/src/ui/reply-rows.ts';
import * as signInRules from '../../react/src/ui/sign-in-rules.ts';
import * as toolMediaShown from '../../react/src/ui/tool-media-shown.ts';
import * as traceRules from '../../react/src/ui/trace-rules.ts';
import * as transcriptCalls from '../../react/src/ui/transcript-calls.ts';
import * as copyText from '../../react/src/ui/transcript-copy-text.ts';
import * as transcriptRows from '../../react/src/ui/transcript-rows.ts';
import * as wallColumns from '../../react/src/ui/wall-columns.ts';
import * as client from '../../web/src/client/index.ts';
import { withFiles } from './files.ts';
import * as functions from './functions.ts';
import { words } from './words.ts';

const NAMED: Readonly<Record<string, unknown>> = {
  ...transcriptCalls,
  ...replyRows,
  ...transcriptRows,
  ...toolMediaShown,
  ...detectedLanguage,
  ...wallColumns,
  ...copyText,
  ...anotherDeviceStatus,
  ...approvalHeading,
  ...askRules,
  ...composerRules,
  ...liveRules,
  ...signInRules,
  ...consoleRules,
  ...traceRules,
  ...chartRules,
  ...payloadRules,
  ...labels,
  ...imageOutput,
  ...voiceLabel,
  ...inkWaveform,
  ...qrCode,
  ...stateFields,
  ...decisionImages,
  ...attachments,
  ...anotherDevice,
  ...traceView,
  ...traceStory,
  ...client,
  ...functions,
};

/** What Swift has no value for: nothing at all, and what the app's labels fill in. */
type Placeholder = { $theorem: 'undefined' | 'words' | 'keyName' | 'usd' | 'locale' };

const FILLED: Record<Placeholder['$theorem'], () => unknown> = {
  undefined: () => undefined,
  words: () => words().t,
  keyName: () => words().keyName,
  usd: () => words().usd,
  locale: () => words().locale,
};

const isPlaceholder = (argument: unknown): argument is Placeholder =>
  typeof argument === 'object' && argument !== null && '$theorem' in argument;

function filled(argument: unknown): unknown {
  if (!isPlaceholder(argument) || !Object.hasOwn(FILLED, argument.$theorem)) return argument;
  return FILLED[argument.$theorem]();
}

/** `marked`: the arguments hold a placeholder or a file. Most hold none, and are not searched. */
export function helper(name: string, args: unknown[], marked: boolean): unknown {
  const made = NAMED[name];
  // labels-exempt: internal diagnostic; the names are generated
  if (typeof made !== 'function') throw new Error(`The core has no function ${name}`);
  return made(...(marked ? withFiles(args.map(filled)) : args));
}

export function value(name: string): unknown {
  // labels-exempt: internal diagnostic; the names are generated
  if (!(name in NAMED)) throw new Error(`The core has no value ${name}`);
  return NAMED[name];
}
