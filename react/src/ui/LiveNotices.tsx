import { Banner } from '@astryxdesign/core/Banner';
import type { LiveCall } from '../components/live/use-live-call.ts';

/**
 * The call's failure and its session-ended line, as banners: `LiveRunner`'s and `LiveCallTile`'s
 * `notices`. A call view of your own draws it to show them as they do.
 */
export function LiveNotices({ call }: { call: LiveCall }) {
  return (
    <>
      {call.failure ? <Banner status="error" role="alert" title={call.failure.error} /> : null}
      {call.sessionEnded ? <Banner status="info" role="status" title={call.sessionEnded} /> : null}
    </>
  );
}
