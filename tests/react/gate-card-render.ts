import { GATE_CARD_CASES } from './gate-card-cases.ts';

// why: Specifiers held in values keep the type check off the React tree, which has its own.
const load = (path: string) => import(path);
const react = '../../react/node_modules';
const React = await load(`${react}/react/index.js`);
const { renderToStaticMarkup } = await load(`${react}/react-dom/server.node.js`);
const { ApprovalCard, AuthChallengeCard } = await load('../../react/src/ui/ToolGateCard.tsx');
const { createElement } = React.default ?? React;
// why: The .tsx under test transpiles to the classic JSX runtime, which reads this global.
Object.assign(globalThis, { React: React.default ?? React });

/** Each case's markup, as the gate cards draw it now. */
export function drawGateCards(): Record<string, string> {
  return Object.fromEntries(
    Object.entries(GATE_CARD_CASES).map(([name, { card, props }]) => [
      name,
      renderToStaticMarkup(
        createElement(card === 'approval' ? ApprovalCard : AuthChallengeCard, props),
      ),
    ]),
  );
}

/** The approval card of one call with this access and, where its tool says, this kind. */
export function drawGateCard(access: string, actionKind?: string): string {
  const gate = {
    tool: 'share_doc',
    kind: 'permission',
    access,
    ...(actionKind ? { actionKind } : {}),
  };
  return renderToStaticMarkup(createElement(ApprovalCard, { gate, toolName: 'share_doc' }));
}

if (import.meta.main) console.log(JSON.stringify(drawGateCards(), null, 2));
