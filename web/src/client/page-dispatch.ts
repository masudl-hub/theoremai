import { clientFailure } from './failure.ts';
import type { HostTransport } from './host-transport.ts';
import { type PageTools, pageToolAnswer } from './live/live-page-tool.ts';
import type { PagePart } from './tool-resume.ts';
import type { ChatLineSink, TheoremTransport, TurnEventSink } from './transport.ts';

export type PageDispatchResult = {
  callId: string;
  operationId: string;
  grantId: string;
  page: PagePart;
};

export function withPageToolDispatch(
  transport: TheoremTransport,
  tools?: PageTools,
): TheoremTransport;
export function withPageToolDispatch(transport: HostTransport, tools?: PageTools): HostTransport;
export function withPageToolDispatch(
  transport: TheoremTransport | HostTransport,
  tools?: PageTools,
): TheoremTransport | HostTransport {
  const sink = (onEvent: TurnEventSink, signal?: AbortSignal): TurnEventSink => {
    const dispatched = new Set<string>();
    /** Page tools' `afterHeard` steps: a chat has no sound, so they run when its reply ends. */
    let heard: Array<() => void> = [];
    const runHeard = () => {
      const steps = heard;
      heard = [];
      for (const step of steps) step();
    };
    signal?.addEventListener('abort', runHeard, { once: true });
    return (event) => {
      onEvent(event);
      // why: a turn that ended in a call waits for its answer; the reply to it is still to come.
      if (
        event.type === 'done' &&
        (event.interrupted ||
          (event.stop.kind !== 'tool' && event.stop.kind !== 'generation_complete'))
      )
        runHeard();
      if (event.type !== 'tool' || event.tool.phase !== 'dispatch') return;
      const { tool } = event;
      if (!transport.pageResult || !tool.operationId || signal?.aborted) return;
      const key = JSON.stringify([tool.operationId, tool.grantId]);
      if (dispatched.has(key)) return;
      dispatched.add(key);
      const callback = tools && Object.hasOwn(tools, tool.name) ? tools[tool.name] : undefined;
      const reference = {
        callId: tool.callId,
        operationId: tool.operationId,
        grantId: tool.grantId,
      };
      void Promise.resolve()
        .then(async () => {
          if (signal?.aborted) return;
          const result = callback
            ? await Promise.resolve()
                .then(() => callback(tool.arguments, reference))
                .catch(() => undefined)
            : undefined;
          const page = result ? pageToolAnswer(result) : ({ unanswered: true } as const);
          await transport.pageResult?.({ ...reference, page }, signal);
          result?.afterDelivered?.();
          if (result?.afterHeard) heard.push(result.afterHeard);
        })
        .catch((error: unknown) => {
          if (signal?.aborted) return;
          const { errorKind, error: words } = clientFailure(error);
          onEvent({ type: 'error', errorKind, error: words });
        });
    };
  };
  // why: A chat's stream also carries the conversation's ref, which no page tool reads.
  const chatSink = (onLine: ChatLineSink, signal?: AbortSignal): ChatLineSink => {
    const events = sink(onLine, signal);
    return (line) => (line.type === 'conversation' ? onLine(line) : events(line));
  };
  if ('call' in transport) {
    const host: HostTransport = {
      ...transport,
      describe: transport.describe.bind(transport),
      invoke: (request, onEvent, signal) =>
        transport.invoke(request, sink(onEvent, signal), signal),
      call: (request, onEvent, signal) => transport.call(request, sink(onEvent, signal), signal),
    };
    return host;
  }
  const chat: TheoremTransport = {
    ...transport,
    describe: transport.describe.bind(transport),
    invoke: (request, onLine, signal) =>
      transport.invoke(request, chatSink(onLine, signal), signal),
    turn: (request, onLine, signal) => transport.turn(request, chatSink(onLine, signal), signal),
    ...(transport.wake
      ? {
          wake: (request, onLine, signal) =>
            transport.wake?.(request, chatSink(onLine, signal), signal) ?? Promise.resolve(),
        }
      : {}),
    steer: transport.steer.bind(transport),
    stop: transport.stop.bind(transport),
    conversation: transport.conversation.bind(transport),
    rewind: transport.rewind.bind(transport),
  };
  return chat;
}
