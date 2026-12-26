import { z } from 'zod';
import { type LabelOverrides, labelText } from '../../guardrails/labels.ts';
import type { RenderedItem, ToolFailure } from '../turn-events.ts';
import { schemaIssueDetails } from './schema-issues.ts';

/**
 * The fields of a tool's call that are made for the person: in what the model wrote (`input`), or
 * in what the tool returned (`output`).
 */
export type ClientRenderable =
  | { input: readonly [string, ...string[]] }
  | { output: readonly [string, ...string[]] };

/** One call's content for the person: the declared fields it has, by name. */
export type ClientRenderableContent = Record<string, unknown>;

/** The field the kernel adds to a tool whose arguments are for the person. */
export const REPLACES_FIELD = 'replaces';

/** The part of a tool that says what it makes for the person. */
export type DeclaresRenderable = { type?: string; clientRenderable?: ClientRenderable };

/** The argument fields a tool declares for the person; empty for any other tool. */
export function renderedInputFields(tool: DeclaresRenderable): readonly string[] {
  const declared = tool.clientRenderable;
  return declared && 'input' in declared ? declared.input : [];
}

/** The output fields a tool declares for the person; empty for any other tool. */
export function renderedOutputFields(tool: DeclaresRenderable): readonly string[] {
  const declared = tool.clientRenderable;
  return declared && 'output' in declared ? declared.output : [];
}

/** Whether the model writes the tool's content, so a later call can redraw it. */
export function rendersInput(tool: DeclaresRenderable): boolean {
  return renderedInputFields(tool).length > 0;
}

/** The `replaces` argument, as the model reads it. */
export function replacesField() {
  return z.number().int().min(0).describe(labelText('tool.replaces_field'));
}

/** The call's input without `replaces`, and the number it held. */
export function splitReplaces(
  tool: DeclaresRenderable,
  input: unknown,
): { input: unknown; replaces?: number } {
  if (!rendersInput(tool) || typeof input !== 'object' || input === null) return { input };
  const { [REPLACES_FIELD]: replaces, ...rest } = input as Record<string, unknown>;
  return typeof replaces === 'number' ? { input: rest, replaces } : { input: rest };
}

/** Why a model's `replaces` draws no item: it is not a number the field takes, or it names none. */
export function replacesFailure(
  tool: DeclaresRenderable & { name: string },
  input: unknown,
  labels?: LabelOverrides,
): ToolFailure {
  const { replaces } = splitReplaces(tool, input);
  const read = replacesField().safeParse(replaces);
  if (!read.success) {
    return {
      code: 'invalid_input',
      kind: 'bad_response',
      message: labelText('tool.input_invalid', {}, labels),
      details: schemaIssueDetails(
        read.error.issues.map((issue) => ({ ...issue, path: [REPLACES_FIELD, ...issue.path] })),
      ),
    };
  }
  return {
    code: 'unknown_item',
    kind: 'request',
    message: labelText(
      'tool.replaces_unknown',
      { tool: tool.name, number: String(read.data) },
      labels,
    ),
  };
}

/** The declared fields `value` has. */
export function contentOf(fields: readonly string[], value: unknown): ClientRenderableContent {
  if (typeof value !== 'object' || value === null) return {};
  const held = value as Record<string, unknown>;
  return Object.fromEntries(
    fields.filter((field) => held[field] !== undefined).map((field) => [field, held[field]]),
  );
}

/**
 * The items one reply has shown, numbered from 1 in the order their calls arrived. A call that
 * failed keeps its number, so the call that corrects it takes the same place.
 */
export class RenderedItems {
  /** The call that first drew each item, at its number less one. */
  private readonly first: { tool: string; callId: string }[] = [];

  /**
   * The item `call` draws: a new one for `replaces: 0`, else the one it names. `undefined` when it
   * names none this tool drew in this reply, or the tool's content takes no number.
   */
  take(
    tool: DeclaresRenderable & { name: string },
    args: unknown,
    callId: string,
  ): RenderedItem | undefined {
    const { replaces } = splitReplaces(tool, args);
    if (replaces === 0) return { number: this.first.push({ tool: tool.name, callId }) };
    const first = this.firstCall(tool.name, replaces);
    return replaces === undefined || !first ? undefined : { number: replaces, replaces: first };
  }

  /** The callId of the call that first drew item `number`, when `tool` drew it. */
  firstCall(tool: string, number: number | undefined): string | undefined {
    const first = number === undefined ? undefined : this.first[number - 1];
    return first?.tool === tool ? first.callId : undefined;
  }
}
