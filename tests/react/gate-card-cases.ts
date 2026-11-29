// why: The cards ApprovalCard and AuthChallengeCard draw, one per case, so a change to their shared
// frame is checked against the markup they drew before it.
const base = { tool: 'share_doc' };

export const GATE_CARD_CASES: Record<
  string,
  { card: 'approval' | 'auth'; props: Record<string, unknown> }
> = {
  'approval, bare': {
    card: 'approval',
    props: { gate: { ...base, kind: 'confirmation' }, toolName: 'share_doc' },
  },
  'approval, access, summary and input': {
    card: 'approval',
    props: {
      gate: {
        ...base,
        kind: 'permission',
        access: 'destructive',
        summary: 'Shares the doc with Ana.',
      },
      toolName: 'share_doc',
      input: { doc: 'd1', with: 'ana' },
    },
  },
  'approval, prepared arguments and agent': {
    card: 'approval',
    props: {
      gate: {
        ...base,
        kind: 'confirmation',
        access: 'read-only',
        preparedArguments: { doc: 'd2' },
        request: 'share d2',
      },
      toolName: 'share_doc',
      agent: '@concierge',
      input: { doc: 'ignored' },
    },
  },
  'approval, allow on its way': {
    card: 'approval',
    props: {
      gate: { ...base, kind: 'confirmation', access: 'read-write' },
      toolName: 'share_doc',
      decided: 'allow',
    },
  },
  'approval, deny on its way': {
    card: 'approval',
    props: {
      gate: { ...base, kind: 'confirmation' },
      toolName: 'share_doc',
      input: 'plain text',
      decided: 'deny',
    },
  },
  'auth, api key': {
    card: 'auth',
    props: {
      gate: {
        ...base,
        kind: 'auth',
        authChallenge: {
          service: 'Docs',
          message: 'Needs access.',
          slot: 'docs',
          authType: 'api_key',
          resource: 'drive',
          requiredScopes: ['read', 'write'],
        },
      },
      toolName: 'share_doc',
    },
  },
  'auth, oauth with url': {
    card: 'auth',
    props: {
      gate: {
        ...base,
        kind: 'auth',
        authChallenge: {
          service: 'Docs',
          message: 'Needs access.',
          slot: 'docs',
          authType: 'oauth2',
          authorizationUrl: 'https://example.com/auth',
        },
      },
      toolName: 'share_doc',
    },
  },
  'auth, oauth without url': {
    card: 'auth',
    props: {
      gate: {
        ...base,
        kind: 'auth',
        authChallenge: {
          service: 'Docs',
          message: 'Needs access.',
          slot: 'docs',
          authType: 'oauth2',
        },
      },
      toolName: 'share_doc',
    },
  },
  'auth, submitted': {
    card: 'auth',
    props: {
      gate: {
        ...base,
        kind: 'auth',
        authChallenge: {
          service: 'Docs',
          message: 'Needs access.',
          slot: 'docs',
          authType: 'bearer',
        },
      },
      toolName: 'share_doc',
      submitted: true,
    },
  },
};
