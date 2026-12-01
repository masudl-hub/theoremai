import {
  type LiveCallInput,
  type LiveCallOptions,
  LiveRunner,
  type LiveRunnerProps,
  useLiveCall,
} from '@theoremjs/react/live';
import { useMemo } from 'react';
import { browserStudioLiveConnection, type StudioBrowserRuntime } from '../browser.ts';
import {
  type StudioRunPayload,
  studioInterface,
  studioLiveConnection,
  studioPageTools,
} from '../mod.ts';
import { useActingAs } from './lib/acting-as.ts';
import { liveSocketAddress } from './lib/project-traces.ts';
import { STUDIO_LABELS } from './lib/studio-labels.ts';
import { STUDIO_TOOL_MEDIA, studioResolveMedia } from './lib/studio-media.ts';

/** What a live call is run with, wherever it runs. */
export type StudioLiveProps = Pick<LiveRunnerProps, 'trace'> &
  Pick<LiveCallOptions, 'options' | 'stated' | 'context'> & {
    payload: StudioRunPayload;
    /** Called as each call starts. */
    note: () => void;
  };

/** A live profile's call: in the browser's runtime when there is one, else through the studio's server. */
export function StudioLive({
  runtime,
  ...props
}: StudioLiveProps & { runtime: StudioBrowserRuntime | null }) {
  const { payload } = props;
  return (
    <LiveView
      {...props}
      connect={() =>
        runtime ? browserStudioLiveConnection(payload, runtime) : studioLiveConnection(payload)
      }
    />
  );
}

/** A project's live profile: the call runs in the project, through the studio's local server. */
export function ProjectLive({ endpoint, ...props }: StudioLiveProps & { endpoint: string }) {
  const { actingAs } = useActingAs();
  return (
    <LiveView
      {...props}
      connect={() => ({
        createSocket: () => new WebSocket(liveSocketAddress(endpoint, actingAs)),
      })}
    />
  );
}

function LiveView({
  payload,
  note,
  connect,
  trace,
  options,
  stated,
  context,
}: StudioLiveProps & { connect: LiveCallInput['connection'] }) {
  const iface = useMemo(() => studioInterface(payload), [payload]);
  /** The studio's page answers each page tool with the tool's stub. */
  const pageTools = useMemo(() => studioPageTools(payload), [payload]);
  if (iface.type !== 'live') return null;
  return (
    <LiveViewCall
      iface={iface}
      connection={() => {
        note();
        return connect();
      }}
      trace={trace}
      options={options}
      stated={stated}
      context={context}
      pageTools={pageTools}
      video={STUDIO_VIDEO}
    />
  );
}

// why: The studio is a host and picks its own camera rate: Google's Live docs give 1 frame a second as the most it takes.
const STUDIO_VIDEO = { frameIntervalMs: 1000 };

/** The call lives here, below the check that the draft is a live profile. */
function LiveViewCall({ trace, ...input }: LiveCallInput & Pick<LiveRunnerProps, 'trace'>) {
  const call = useLiveCall(input);
  return (
    <LiveRunner
      labels={STUDIO_LABELS}
      call={call}
      trace={trace}
      media={STUDIO_TOOL_MEDIA}
      resolveMedia={studioResolveMedia}
    />
  );
}
