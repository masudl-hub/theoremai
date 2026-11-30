/**
 * Optional host-application helpers, not part of the turn kernel: HTTP reply status, cutout-trace
 * flush, live structured-output preview, and a tool's input and output as a model reads them.
 *
 * @module
 */

export { inputSchemaForModel, markedFieldsIn, outputForModel } from '../kernel/tools/model-view.ts';
export type { ClientError, ClientTurnOptions } from './client-turn.ts';
export { clientError, forClient, forClientEvents } from './client-turn.ts';
export type { CutoutTape } from './mint-trace.ts';
export { flushMintTrace } from './mint-trace.ts';
export { readStreamingJsonStringField } from './readStreamingJsonStringField.ts';
export {
  caughtStatus,
  HTTP_BUSY,
  HTTP_METHOD,
  HTTP_NOT_FOUND,
  HTTP_OK,
  json,
} from './reply.ts';
