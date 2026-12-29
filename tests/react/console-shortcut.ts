/// <reference lib="dom" />
/** Types a number into a console's request, presses ⌘Enter, and prints what the request ran with. */
import { installChatDom, loadReact, mountPage } from '../fixtures/react-page.ts';

installChatDom();
const react = await loadReact();
const { React } = react;
const { RequestCard } = await react.source('ui/ConsoleFrame.tsx');
const { StateFields } = await react.source('ui/StateFields.tsx');
const { TheoremLabelsProvider } = await react.source('ui/labels-provider.tsx');

const ran: number[] = [];
let stopped = 0;
let setRunning: (next: boolean) => void = () => {};

function Page() {
  const [state, setState] = React.useState({ count: 5 });
  const [isRunning, setIsRunning] = React.useState(false);
  setRunning = setIsRunning;
  return React.createElement(
    TheoremLabelsProvider,
    null,
    React.createElement(
      RequestCard,
      {
        title: 'State',
        view: 'fields',
        hasFields: true,
        onView: () => {},
        onRun: () => ran.push(state.count),
        onStop: isRunning ? () => stopped++ : undefined,
      },
      React.createElement(StateFields, { label: 'State', value: state, onChange: setState }),
    ),
  );
}

const { host, root } = await mountPage(react, Page);
const field = host.querySelector('input') as HTMLInputElement;
const write = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;

const type = (text: string) =>
  React.act(() => {
    field.focus();
    write?.call(field, text);
    field.dispatchEvent(new Event('input', { bubbles: true }));
  });
const press = (key: string, metaKey = false) =>
  React.act(async () => {
    field.dispatchEvent(new KeyboardEvent('keydown', { key, metaKey, bubbles: true }));
    await new Promise((done) => setTimeout(done, 5));
  });

await type('120');
await press('Enter', true);
const typed = [...ran];
await React.act(() => setRunning(true));
await press('Enter', true);
const whileRunning = [...ran];
await press('Escape');
await React.act(() => root.unmount());
console.log(JSON.stringify({ typed, whileRunning, stopped }));
Deno.exit(0);
