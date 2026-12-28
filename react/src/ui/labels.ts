/**
 * The default UI's words, as an Astryx i18n catalog under `@theorem.*` keys:
 * the same mechanism that words Astryx's own components (`@astryx.*`), so one
 * override table replaces any line on screen, per locale. Messages are ICU
 * (`{handle}`, `{n, plural, …}`); `params` names the values each one is given.
 * Failures are worded by the profile labels, not here.
 *
 * @module
 */

import { type ComposerDrawerSummary, humanize, type LiveState } from '@theoremjs/web/client';
import { IntlMessageFormat } from 'intl-messageformat';
import type { LiveActiveTool } from '../client/live/apply-live-turn-tool-event.ts';
import type { LiveFinishedStep } from '../client/live/live-captions.ts';
import type { TurnUsage, WorkStatus } from '../client/transcript-groups.ts';

type LabelEntry = { defaultMessage: string; description: string; params?: readonly string[] };

export const THEOREM_UI_CATALOG = {
  '@theorem.agent.handle': {
    defaultMessage: '@{handle}',
    description: "The agent's name above its messages, on the landing and in captions.",
    params: ['handle'],
  },

  '@theorem.chat.greeting': {
    defaultMessage: 'What are we working on?',
    description: 'Chat landing heading, before the first message.',
  },
  '@theorem.chat.loading': {
    defaultMessage: 'Loading…',
    description: 'Spinner label while the profile loads.',
  },
  '@theorem.chat.live_unsupported.title': {
    defaultMessage: "Live profiles aren't supported here",
    description: 'Shown when TheoremChat is pointed at a live profile.',
  },
  '@theorem.chat.live_unsupported.description': {
    defaultMessage: 'Use LiveRunner from @theoremjs/react/live.',
    description: 'Where to go instead, under the live-profile warning.',
  },

  '@theorem.composer.placeholder': {
    defaultMessage: 'Message @{handle}',
    description: 'Empty composer placeholder.',
    params: ['handle'],
  },
  '@theorem.composer.ai_notice': {
    defaultMessage: '@{handle} is AI and can make mistakes.',
    description: "Notice for the line under the composer (the composer's `footnote`).",
    params: ['handle'],
  },
  '@theorem.composer.listening': {
    defaultMessage: 'Listening…',
    description: 'Composer placeholder while a voice note records.',
  },
  '@theorem.composer.attach': { defaultMessage: 'Attach files', description: 'Paperclip button.' },
  '@theorem.composer.attach.this_device': {
    defaultMessage: 'Upload from this device',
    description: 'Attach menu item: pick a file on this device.',
  },
  '@theorem.composer.attach.another_device': {
    defaultMessage: 'Take photos or videos with your phone',
    description: 'Attach menu item: show a code a phone scans to take photos and videos.',
  },
  '@theorem.composer.attach.another_device.connected': {
    defaultMessage: '{device} is connected',
    description: 'Attach menu item and composer pill while a phone is connected; opens its dialog.',
    params: ['device'],
  },
  '@theorem.capture.title': {
    defaultMessage: 'Take photos or videos with your phone',
    description: 'Title of the dialog that shows the code a phone scans.',
  },
  '@theorem.capture.code': {
    defaultMessage: "Code that opens your phone's camera page",
    description: 'Accessible name of the code.',
  },
  '@theorem.capture.starting': {
    defaultMessage: 'Making your code…',
    description: 'While the code is made.',
  },
  '@theorem.capture.waiting': {
    defaultMessage: "Scan this code with your phone's camera.",
    description: 'Under the code, until a phone opens it.',
  },
  '@theorem.capture.lasts': {
    defaultMessage:
      'It connects one phone, and stops working in {minutes, plural, one {# minute} other {# minutes}}.',
    description: 'Under the code: how long it opens a phone.',
    params: ['minutes'],
  },
  '@theorem.capture.asking': {
    defaultMessage: '{device} wants to connect.',
    description: 'A phone opened the code and waits for a yes; device is like "iPhone · Safari".',
    params: ['device'],
  },
  '@theorem.capture.asking.under': {
    defaultMessage: "Connect it only if it's your phone.",
    description: 'Under the connect question.',
  },
  '@theorem.capture.connect': {
    defaultMessage: 'Connect',
    description: 'Button: let the phone send.',
  },
  '@theorem.capture.decline': {
    defaultMessage: 'Not mine',
    description: 'Button: turn the phone away and end the session.',
  },
  '@theorem.capture.connected': {
    defaultMessage: '{device} is connected. Each photo or video you take there is attached here.',
    description: 'While a phone is connected.',
    params: ['device'],
  },
  '@theorem.capture.received': {
    defaultMessage:
      '{count, plural, =0 {Nothing attached yet.} one {# attached so far.} other {# attached so far.}}',
    description: 'How many shots from the phone are attached.',
    params: ['count'],
  },
  '@theorem.capture.ended.expired': {
    defaultMessage: 'This code expired.',
    description: 'No phone opened the code in time.',
  },
  '@theorem.capture.ended.replaced': {
    defaultMessage: 'A newer code replaced this one.',
    description: 'Another code was made, which ended this one.',
  },
  '@theorem.capture.ended.declined': {
    defaultMessage: "That phone wasn't connected, and this code no longer works.",
    description: 'The person pressed Not mine.',
  },
  '@theorem.capture.ended.idle': {
    defaultMessage: 'Your phone disconnected after a while with nothing sent.',
    description: 'The session reached its idle limit.',
  },
  '@theorem.capture.ended.time_up': {
    defaultMessage: 'Your phone disconnected. Show a new code to keep going.',
    description: 'The session reached its total limit.',
  },
  '@theorem.capture.ended.ended_there': {
    defaultMessage: 'Your phone ended the connection.',
    description: 'The phone pressed End.',
  },
  '@theorem.capture.ended.closed': {
    defaultMessage: 'The connection to your phone closed.',
    description: 'The host closed the session.',
  },
  '@theorem.capture.failed': {
    defaultMessage: "Couldn't reach your phone's page. Try a new code.",
    description: 'The host could not be reached.',
  },
  '@theorem.capture.too_many_codes': {
    defaultMessage:
      "You've made a lot of codes recently. Try again in {minutes, plural, one {# minute} other {# minutes}}.",
    description: 'The host made no code: too many in a short time.',
    params: ['minutes'],
  },
  '@theorem.capture.new_code': {
    defaultMessage: 'Show a new code',
    description: 'Button: start again with a new code.',
  },
  '@theorem.capture.end': {
    defaultMessage: 'Disconnect phone',
    description: 'Button: end the session with the phone.',
  },
  '@theorem.capture.done': {
    defaultMessage: 'Done',
    description: 'Button: close the dialog; the phone stays connected.',
  },
  '@theorem.capture.close': { defaultMessage: 'Close', description: 'Button: close the dialog.' },
  '@theorem.capture.cancel': {
    defaultMessage: 'Cancel',
    description: 'Button: close the dialog and end the code.',
  },
  '@theorem.capture_page.title': {
    defaultMessage: 'Add photos or videos to your message',
    description: "Heading of the phone's capture page.",
  },
  '@theorem.capture_page.opening': {
    defaultMessage: 'Opening…',
    description: 'While the capture page opens its session.',
  },
  '@theorem.capture_page.asking': {
    defaultMessage: 'On your computer, press Connect.',
    description: 'Capture page: waiting for the yes on the computer.',
  },
  '@theorem.capture_page.never_sign_in': {
    defaultMessage:
      'This page never asks you to sign in. Only scan a code shown on your own screen.',
    description: 'Capture page: a guard against lookalike pages and strangers’ codes.',
  },
  '@theorem.capture_page.photo': {
    defaultMessage: 'Take a photo',
    description: 'Capture page button: open the camera for a photo.',
  },
  '@theorem.capture_page.video': {
    defaultMessage: 'Record a video',
    description: 'Capture page button: open the camera for a video.',
  },
  '@theorem.capture_page.library': {
    defaultMessage: 'Choose from your photos',
    description: 'Capture page button: pick from the photo library.',
  },
  '@theorem.capture_page.sending': {
    defaultMessage: 'Sending… {percent}%',
    description: 'Capture page: the share sent.',
    params: ['percent'],
  },
  '@theorem.capture_page.sent': {
    defaultMessage:
      '{count, plural, one {Attached on your computer.} other {# attached on your computer.}} Take another, or disconnect when you are done.',
    description: 'Capture page: shots sent so far.',
    params: ['count'],
  },
  '@theorem.capture_page.end': {
    defaultMessage: 'Disconnect',
    description: 'Capture page button: end the session.',
  },
  '@theorem.capture_page.used': {
    defaultMessage:
      'This code was already opened on another device. Show a new code on your computer.',
    description: 'Capture page: a second device opened the code.',
  },
  '@theorem.capture_page.too_many_tries': {
    defaultMessage:
      'Too many tries from this network. Wait a few minutes, then scan the code again.',
    description: 'Capture page: the host refused more opens from this network for now.',
  },
  '@theorem.capture_page.ended': {
    defaultMessage: 'This page is disconnected. Show a new code on your computer to add more.',
    description: 'Capture page: the session is over.',
  },
  '@theorem.capture_page.too_large': {
    defaultMessage: 'That file is too big to send. Try a shorter video or a smaller photo.',
    description: 'Capture page: the file is over the size limit.',
  },
  '@theorem.capture_page.too_long': {
    defaultMessage: 'That video is too long. Try a shorter one.',
    description: 'Capture page: the video is over the length limit.',
  },
  '@theorem.capture_page.not_accepted': {
    defaultMessage: "That isn't a photo or video this chat can take.",
    description: 'Capture page: the file is not an accepted photo or video.',
  },
  '@theorem.capture_page.too_many': {
    defaultMessage: 'Your message has as many attachments as it can take. Send it, then add more.',
    description: 'Capture page: the session took its most shots.',
  },
  '@theorem.capture_page.too_fast': {
    defaultMessage:
      'That was sent too quickly after the last one. Wait a moment, then send it again.',
    description: 'Capture page: shots sent faster than the host takes.',
  },
  '@theorem.capture_page.failed': {
    defaultMessage: "Couldn't send it. Check your connection and try again.",
    description: 'Capture page: the send failed.',
  },
  '@theorem.composer.record': {
    defaultMessage: 'Record voice',
    description: 'Microphone button, idle.',
  },
  '@theorem.composer.stop_recording': {
    defaultMessage: 'Stop recording',
    description: 'Microphone button, recording.',
  },
  '@theorem.composer.send_options': {
    defaultMessage: 'More send options',
    description: 'Menu button beside send.',
  },
  '@theorem.composer.menu.queue': { defaultMessage: 'Queue', description: 'Send menu item.' },
  '@theorem.composer.menu.queue.description': {
    defaultMessage: 'Send it once this reply finishes.',
    description: 'Send menu item detail: the message waits its turn.',
  },
  '@theorem.composer.menu.steer': {
    defaultMessage: 'Steer this reply',
    description: 'Send menu item.',
  },
  '@theorem.composer.menu.steer.description': {
    defaultMessage: 'Add it to the reply in progress. The agent reads it at its next step.',
    description: 'Send menu item detail: the message joins the running reply instead of waiting.',
  },
  '@theorem.composer.menu.send_now': { defaultMessage: 'Send now', description: 'Send menu item.' },
  '@theorem.composer.menu.send_now.description': {
    defaultMessage: 'Stop this reply and send it instead.',
    description:
      'Send menu item detail: ends the running reply (or its wait for approval), then sends.',
  },
  '@theorem.composer.menu.stash': { defaultMessage: 'Stash', description: 'Send menu item.' },
  '@theorem.composer.menu.stash.description': {
    defaultMessage: 'Set it aside to send later.',
    description: 'Send menu item detail: the message waits in the composer until sent.',
  },
  '@theorem.composer.menu.queue.gated.description': {
    defaultMessage: 'Send it once you answer the waiting step.',
    description:
      'Send menu item detail while a step waits for approval: the message waits for the answer.',
  },
  '@theorem.composer.menu.send_now.gated.description': {
    defaultMessage: 'Cancel the waiting step and send this instead.',
    description:
      'Send menu item detail while a step waits for approval: ends the wait, then sends.',
  },
  '@theorem.composer.send_menu': {
    defaultMessage: 'Send options',
    description: "The row composer's button while a reply runs: it opens the send menu.",
  },
  '@theorem.composer.pill.working': {
    defaultMessage: 'Working',
    description:
      "The row composer's pill while the agent replies and neither thinks nor runs a tool, before its start is known.",
  },
  '@theorem.composer.pill.working_for': {
    defaultMessage: 'Working for {duration}',
    description:
      "The row composer's pill while the agent replies and neither thinks nor runs a tool, with how long it has run.",
    params: ['duration'],
  },
  '@theorem.composer.pill.thinking': {
    defaultMessage: 'Thinking',
    description:
      "The row composer's pill while the model thinks, before the reply's start is known.",
  },
  '@theorem.composer.pill.thinking_for': {
    defaultMessage: 'Thinking for {duration}',
    description:
      "The row composer's pill while the model thinks, with how long the whole reply has run.",
    params: ['duration'],
  },
  '@theorem.composer.pill.tool': {
    defaultMessage: 'Working',
    description:
      "The row composer's pill while a tool runs, before the reply's start is known. {tool} is the latest call's label.",
    params: ['tool'],
  },
  '@theorem.composer.pill.tool_for': {
    defaultMessage: 'Working for {duration}',
    description:
      "The row composer's pill while a tool runs, with how long the whole reply has run. {tool} is the latest call's label.",
    params: ['duration', 'tool'],
  },
  '@theorem.composer.tray.expand': {
    defaultMessage: 'Expand {label}',
    description: "Names the row composer's tray toggle while the tray is folded.",
    params: ['label'],
  },
  '@theorem.composer.tray.collapse': {
    defaultMessage: 'Collapse {label}',
    description: "Names the row composer's tray toggle while the tray is open.",
    params: ['label'],
  },
  '@theorem.composer.pill.stop': {
    defaultMessage: 'Stop',
    description: 'The stop button on the working pill.',
  },
  '@theorem.composer.pill.background': {
    defaultMessage: 'Running in the background',
    description: 'Read by screen readers on a background job pill, after its name.',
  },
  '@theorem.composer.hint.stash-selected-draft.message': {
    defaultMessage: 'Replacing this?',
    description: 'Hint when the whole draft is selected and could be stashed.',
  },
  '@theorem.composer.hint.stash-selected-draft.action': {
    defaultMessage: 'Stash it',
    description: "The hint's button.",
  },
  '@theorem.composer.drawer.steer': {
    defaultMessage: 'steering',
    description: 'Drawer header when only steering messages wait.',
  },
  '@theorem.composer.drawer.queue': {
    defaultMessage: 'queued',
    description: 'Drawer header when only queued messages wait.',
  },
  '@theorem.composer.drawer.stash': {
    defaultMessage: 'stashed',
    description: 'Drawer header when only stashed messages wait.',
  },
  '@theorem.composer.drawer.attached': {
    defaultMessage: 'attached',
    description: 'Drawer header when only files wait.',
  },
  '@theorem.composer.drawer.steer.count': {
    defaultMessage: '{n} steering',
    description: 'One part of a mixed drawer header.',
    params: ['n'],
  },
  '@theorem.composer.drawer.queue.count': {
    defaultMessage: '{n} queued',
    description: 'One part of a mixed drawer header.',
    params: ['n'],
  },
  '@theorem.composer.drawer.stash.count': {
    defaultMessage: '{n} stashed',
    description: 'One part of a mixed drawer header.',
    params: ['n'],
  },
  '@theorem.composer.drawer.attached.count': {
    defaultMessage: '{n} attached',
    description: 'One part of a mixed drawer header.',
    params: ['n'],
  },
  '@theorem.composer.drawer.separator': {
    defaultMessage: ' · ',
    description: 'Between the parts of a mixed drawer header.',
  },
  '@theorem.composer.pending.steer': {
    defaultMessage: 'Steering',
    description: 'Name of a waiting steering message, read by screen readers on its icon.',
  },
  '@theorem.composer.pending.steer.description': {
    defaultMessage: 'Steering: the agent reads it at its next step.',
    description: 'Tooltip on a waiting steering message.',
  },
  '@theorem.composer.pending.saved': {
    defaultMessage: 'Sent',
    description:
      'Name of a waiting message the host has saved, read by screen readers on its icon.',
  },
  '@theorem.composer.pending.saved.description': {
    defaultMessage: 'Sent: the agent reads it with its next reply.',
    description: 'Tooltip on a waiting message the host has saved.',
  },
  '@theorem.composer.pending.queue': {
    defaultMessage: 'Queued',
    description: 'Name of a waiting queued message, read by screen readers on its icon.',
  },
  '@theorem.composer.pending.queue.description': {
    defaultMessage: 'Queued: it sends once this reply finishes.',
    description: 'Tooltip on a waiting queued message.',
  },
  '@theorem.composer.pending.stash': {
    defaultMessage: 'Stashed',
    description: 'Name of a waiting stashed message, read by screen readers on its icon.',
  },
  '@theorem.composer.pending.stash.description': {
    defaultMessage: 'Stashed: it waits here until you send it.',
    description: 'Tooltip on a waiting stashed message.',
  },
  '@theorem.composer.pending.edit': {
    defaultMessage: 'Edit',
    description: 'Waiting message: back into the composer.',
  },
  '@theorem.composer.pending.queue_action': {
    defaultMessage: 'Queue',
    description: 'Stashed message: queue it.',
  },
  '@theorem.composer.pending.send_now': {
    defaultMessage: 'Send now',
    description: 'Waiting message: send it now.',
  },
  '@theorem.composer.pending.move_up': {
    defaultMessage: 'Move up',
    description: 'Waiting message: earlier.',
  },
  '@theorem.composer.pending.move_down': {
    defaultMessage: 'Move down',
    description: 'Waiting message: later.',
  },
  '@theorem.composer.pending.remove': {
    defaultMessage: 'Remove',
    description: 'Waiting message: discard.',
  },

  '@theorem.transcript.copy': { defaultMessage: 'Copy', description: 'Copy a message.' },
  '@theorem.transcript.loading_earlier': {
    defaultMessage: 'Loading earlier messages…',
    description: "At the transcript's top while its older messages load.",
  },
  '@theorem.transcript.earlier_failed': {
    defaultMessage: "Couldn't load earlier messages.",
    description:
      "At the transcript's top when its older messages did not load. Try again follows it.",
  },
  '@theorem.transcript.load_earlier_again': {
    defaultMessage: 'Try again',
    description: "At the transcript's top: loads the older messages that did not load.",
  },
  '@theorem.transcript.copied': {
    defaultMessage: 'Copied',
    description: 'Right after copying a message.',
  },
  '@theorem.transcript.now': {
    defaultMessage: 'now',
    description: 'Message time during its first minute.',
  },
  '@theorem.transcript.failed': {
    defaultMessage: 'failed',
    description: 'Message status: the turn failed. The reason shows on hover.',
  },
  '@theorem.transcript.not_sent': {
    defaultMessage: 'Not sent',
    description:
      "Status under the person's message the host never took. Why follows it, then Retry and Edit.",
  },
  '@theorem.transcript.retry': {
    defaultMessage: 'Retry',
    description: 'Sends a Not sent message again.',
  },
  '@theorem.transcript.edit': {
    defaultMessage: 'Edit',
    description: 'Moves a Not sent message back into the composer, out of the transcript.',
  },
  '@theorem.transcript.image': {
    defaultMessage: 'Image',
    description: 'Alt text for an image from a tool that has no description.',
  },
  '@theorem.transcript.video': {
    defaultMessage: 'Video',
    description: 'Alt text for a video from a tool that has no description.',
  },
  '@theorem.transcript.generated_image': {
    defaultMessage: 'Generated image',
    description: 'Alt text for an image a model generated.',
  },
  '@theorem.transcript.generated_video': {
    defaultMessage: 'Generated video',
    description: 'Alt text for a video a model generated.',
  },
  '@theorem.transcript.open_generated_image': {
    defaultMessage: 'Open generated image',
    description: 'Opens an image a model generated full size.',
  },
  '@theorem.transcript.generating_image': {
    defaultMessage: 'Generating image',
    description: 'Placeholder while an image generates.',
  },
  '@theorem.transcript.sources': {
    defaultMessage: 'Sources',
    description: 'The row of source chips (screen readers).',
  },
  '@theorem.transcript.sources_more': {
    defaultMessage: '{count, plural, one {+# other} other {+# others}}',
    description: 'Overflow chip that opens the menu of remaining source citations.',
    params: ['count'],
  },
  '@theorem.transcript.tool_input': {
    defaultMessage: 'Input',
    description: "A tool call's arguments, in its detail.",
  },
  '@theorem.transcript.tool_input_edited': {
    defaultMessage: 'Input (edited)',
    description: "A tool call's arguments after the user edited them on approval.",
  },
  '@theorem.transcript.tool_steps': {
    defaultMessage: 'Calls',
    description: 'The calls the agent an agent tool ran made, in its detail.',
  },
  '@theorem.transcript.tool_background': {
    defaultMessage: '⋅ running in the background',
    description:
      "The words after a tool call's name, on its row, while it runs on in the background.",
  },
  '@theorem.transcript.tool_cancelled': {
    defaultMessage: 'cancelled',
    description: "The words after a tool call's name, on its row, once the call was cancelled.",
  },
  '@theorem.transcript.tool_gated': {
    defaultMessage: 'waiting',
    description:
      "The words after a tool call's name, on its row, while the call waits on the person's answer.",
  },
  '@theorem.transcript.tool_started': {
    defaultMessage: 'started {name}',
    description:
      "A call's row where it was made, once it has ended in the background: its end has a row of its own.",
    params: ['name'],
  },
  '@theorem.transcript.tool_output': {
    defaultMessage: 'Output',
    description: "A tool call's result, in its detail.",
  },
  '@theorem.transcript.tool_error': {
    defaultMessage: 'Error',
    description: "A failed tool call's failure, in its detail.",
  },
  '@theorem.transcript.tokens': {
    defaultMessage: '{count, plural, one {# token} other {# tokens}}',
    description:
      "Tokens a reply used, under it, or an agent tool's called agent used, on its call row.",
    params: ['count'],
  },
  '@theorem.data.shaped': {
    defaultMessage: 'Data',
    description: 'Tool data drawn as fields, sections, and tables.',
  },
  '@theorem.data.json': { defaultMessage: 'JSON', description: 'Tool data as its raw JSON.' },
  '@theorem.data.item': {
    defaultMessage: 'Item {index}',
    description: 'A list row with no name of its own.',
    params: ['index'],
  },
  '@theorem.data.none': {
    defaultMessage: 'Empty',
    description: 'An empty list or object in tool data.',
  },
  '@theorem.data.yes': { defaultMessage: 'Yes', description: 'A true value in tool data.' },
  '@theorem.data.no': { defaultMessage: 'No', description: 'A false value in tool data.' },
  '@theorem.data.more': {
    defaultMessage: '{count} more — switch to JSON to see them',
    description: 'Rows past the shown ones, left to the JSON view.',
    params: ['count'],
  },
  '@theorem.data.image': {
    defaultMessage: 'Image {index}',
    description: 'An image in tool data, named by its place among the images and videos.',
    params: ['index'],
  },
  '@theorem.data.video': {
    defaultMessage: 'Video {index}',
    description: 'A video in tool data, named by its place among the images and videos.',
    params: ['index'],
  },
  '@theorem.data.large': {
    defaultMessage: 'Too large to lay out — showing the first {size} of its JSON',
    description: 'A payload too big to draw by its shape, shown as the start of its JSON.',
    params: ['size'],
  },
  '@theorem.transcript.copy_text.tool': {
    defaultMessage: 'Tool: {name}',
    description: 'A tool call in copied message text.',
    params: ['name'],
  },
  '@theorem.transcript.copy_text.media': {
    defaultMessage: '[{mimeType} media]',
    description: 'Media without a link, in copied message text.',
    params: ['mimeType'],
  },
  '@theorem.transcript.working': {
    defaultMessage: 'Working…',
    description: 'Turn status while running, start unknown.',
  },
  '@theorem.transcript.working_for': {
    defaultMessage: 'Working for {duration}',
    description: 'Turn status while running.',
    params: ['duration'],
  },
  '@theorem.transcript.worked': {
    defaultMessage: 'Worked',
    description: 'Turn status once done, duration unknown.',
  },
  '@theorem.transcript.thought': {
    defaultMessage: 'Thought: {text}',
    description:
      "A thought where it came in a reply, folded to one line; `text` is the thought, cut off at the line's end.",
    params: ['text'],
  },
  '@theorem.transcript.worked_for': {
    defaultMessage: 'Worked for {duration}',
    description: 'Turn status once done.',
    params: ['duration'],
  },

  '@theorem.duration.milliseconds': {
    defaultMessage: '{ms}ms',
    description: 'Under a second.',
    params: ['ms'],
  },
  '@theorem.duration.belowTenth': {
    defaultMessage: '<0.1ms',
    description: 'Above zero but under a tenth of a millisecond, such as a quick guardrail check.',
  },
  '@theorem.duration.seconds': {
    defaultMessage: '{seconds}s',
    description: 'Under a minute.',
    params: ['seconds'],
  },
  '@theorem.duration.minutes': {
    defaultMessage: '{minutes}m',
    description: 'Whole minutes.',
    params: ['minutes'],
  },
  '@theorem.duration.minutes_seconds': {
    defaultMessage: '{minutes}m {seconds}s',
    description: 'Minutes and seconds.',
    params: ['minutes', 'seconds'],
  },

  '@theorem.ask.skip': {
    defaultMessage: 'Skip and continue',
    description: 'The question card button that skips the questions.',
  },
  '@theorem.ask.back': {
    defaultMessage: 'Back',
    description: "The question card's link to the question before.",
  },
  '@theorem.ask.next': {
    defaultMessage: 'Next',
    description: 'The question card button to the next question.',
  },
  '@theorem.ask.agent_decides': {
    defaultMessage: 'You decide',
    description: 'The question card button that leaves the question on screen to the agent.',
  },
  '@theorem.ask.submit': {
    defaultMessage: 'Send answers',
    description: "The question card's send button, when the card names none of its own.",
  },
  '@theorem.ask.progress': {
    defaultMessage: '{step}/{count}',
    description: 'Which question of the card is on screen.',
    params: ['step', 'count'],
  },
  '@theorem.ask.something_else': {
    defaultMessage: 'Something else',
    description: "The label of the field for the person's own words, when the host shows it.",
  },
  '@theorem.ask.something_else_placeholder': {
    defaultMessage: 'Something else…',
    description: "The empty field for the person's own words, under a question's choices.",
  },
  '@theorem.ask.answer': {
    defaultMessage: 'Your answer',
    description: 'The empty field of a question answered in words.',
  },
  '@theorem.ask.hard': {
    defaultMessage: 'Hard',
    description: 'Marks a constraint the agent must never break.',
  },
  '@theorem.ask.soft': {
    defaultMessage: 'Soft',
    description: 'Marks a constraint the agent should keep when it can.',
  },
  '@theorem.ask.invalid': {
    defaultMessage: 'Answer this to go on.',
    description: 'Under a question with no answer yet, after the person tried to go on.',
  },

  '@theorem.ask.less': {
    defaultMessage: 'Less',
    description: 'The question card button that takes one step off a number.',
  },
  '@theorem.ask.more': {
    defaultMessage: 'More',
    description: 'The question card button that adds one step to a number.',
  },
  '@theorem.ask.range': {
    defaultMessage: '{min} to {max}',
    description: 'Under a number question: the numbers it takes.',
    params: ['min', 'max'],
  },
  '@theorem.ask.remove': {
    defaultMessage: 'Remove',
    description: 'Takes a choice out of a ranking.',
  },
  '@theorem.ask.not_ranked': {
    defaultMessage: 'Not ranked yet',
    description: 'In a ranking question, the line between the ranked choices and the rest.',
  },
  '@theorem.ask.left': {
    defaultMessage: '{left} left to place',
    description:
      'In an allocation question, in place of "Placed", after the person tried to go on with some still to give out.',
    params: ['left'],
  },
  '@theorem.ask.placed': {
    defaultMessage: 'Placed',
    description: 'Above an allocation question: how much is given out.',
  },
  '@theorem.ask.placed_of': {
    defaultMessage: '{placed} of {total}',
    description: 'How much of an allocation question is given out, of its total.',
    params: ['placed', 'total'],
  },
  '@theorem.ask.files_count': {
    defaultMessage: '{count} of {max}',
    description: 'How many photos and videos an upload question holds, of the most it takes.',
    params: ['count', 'max'],
  },
  '@theorem.ask.files_required': {
    defaultMessage: '{min} required',
    description: 'The fewest photos and videos an upload question takes.',
    params: ['min'],
  },
  '@theorem.ask.row_asking': {
    defaultMessage: 'Asking about {title}',
    description:
      'The row of the call that asked, while its card waits for the person: the card\'s title, which follows "about".',
    params: ['title'],
  },
  '@theorem.ask.row_asked': {
    defaultMessage: 'Asked about {title}',
    description:
      'The row of the call that asked, once the card has an answer or was skipped: the card\'s title, which follows "about".',
    params: ['title'],
  },
  '@theorem.ask.answer_date_range': {
    defaultMessage: '{start} to {end}',
    description:
      'A range of days the person picked, under the call that asked: each day as `askDate` reads it.',
    params: ['start', 'end'],
  },
  '@theorem.ask.skipped': {
    defaultMessage: 'Skipped',
    description:
      'Under the call that asked, in place of the answers, when the person skipped the card.',
  },
  '@theorem.ask.drop_files': {
    defaultMessage: 'Drop photos or videos here',
    description: "An upload question's empty place for photos and videos.",
  },
  '@theorem.ask.no_files': {
    defaultMessage: "Photos and videos can't be added here",
    description:
      "An upload question's place for files when the chat's profile takes no photos or videos.",
  },

  '@theorem.gate.approval.title': {
    defaultMessage: '{agent} wants to {request}',
    description:
      "Approval card heading. {agent} is the agent's handle; {request} is what the call would do, e.g. 'check the weather'.",
    params: ['agent', 'request'],
  },
  '@theorem.gate.approval.title_no_agent': {
    defaultMessage: 'The agent wants to {request}',
    description: 'Approval card heading when the host names no agent.',
    params: ['request'],
  },
  '@theorem.gate.approval.use_tool': {
    defaultMessage: 'use {tool}',
    description:
      "The {request} in the heading when the tool sets no labels.request. {tool} is the tool's name in words.",
    params: ['tool'],
  },
  '@theorem.gate.approval.input': {
    defaultMessage: 'Details',
    description: 'Expands the arguments the tool would run with.',
  },
  '@theorem.gate.approval.deny': { defaultMessage: 'Reject', description: 'Approval card button.' },
  '@theorem.gate.approval.approve': {
    defaultMessage: 'Approve',
    description: 'Approval card button.',
  },
  '@theorem.gate.tag.bearer': { defaultMessage: 'bearer', description: 'Credential type tag.' },
  '@theorem.gate.tag.api_key': { defaultMessage: 'api_key', description: 'Credential type tag.' },
  '@theorem.gate.tag.oauth2': { defaultMessage: 'oauth2', description: 'Credential type tag.' },
  '@theorem.tool.name': {
    defaultMessage: '{words}',
    description:
      "A tool's name where no activity label of its own says it. {tool} is the tool's name with each character other than a letter, digit, or _ written as _, for `select`; {words} is that name in words.",
    params: ['tool', 'words'],
  },
  '@theorem.data.field': {
    defaultMessage: '{words}',
    description:
      'A field of a value drawn from its keys, with no schema title. {field} is the key with each character other than a letter, digit, or _ written as _, for `select`; {words} is the key in words.',
    params: ['field', 'words'],
  },
  '@theorem.gate.auth.detail': {
    defaultMessage: 'This needs your {service} account.',
    description: 'Why the credential card asks. {service} is the service the tool signs in to.',
    params: ['service'],
  },
  '@theorem.gate.auth.title': {
    defaultMessage: 'Sign in to use {tool}',
    description: "Credential card heading. {tool} is the tool's name in words.",
    params: ['tool'],
  },
  '@theorem.gate.auth.resource': {
    defaultMessage: 'Resource: {resource}',
    description: 'What the credential is for.',
    params: ['resource'],
  },
  '@theorem.gate.auth.no_oauth': {
    defaultMessage: 'No OAuth authorization endpoint is configured.',
    description: 'OAuth tool without an authorization URL.',
  },
  '@theorem.gate.auth.authorize': {
    defaultMessage: 'Authorize with provider',
    description: 'Opens the OAuth sign-in.',
  },
  '@theorem.gate.auth.provided': {
    defaultMessage: 'Credential provided for {slot}',
    description: 'After submitting a credential or finishing an OAuth sign-in.',
    params: ['slot'],
  },
  '@theorem.gate.auth.api_key': {
    defaultMessage: 'API key',
    description: 'Secret field label, API-key tools.',
  },
  '@theorem.gate.auth.bearer': {
    defaultMessage: 'Bearer token',
    description: 'Secret field label, bearer tools.',
  },
  '@theorem.gate.auth.secret_placeholder': {
    defaultMessage: "Secret for slot ''{slot}''",
    description: 'Secret field placeholder.',
    params: ['slot'],
  },
  '@theorem.gate.auth.secret_note': {
    defaultMessage: ' ',
    description:
      'Under the secret field: how the host handles the credential. Blank by default, since only the host knows; the studio says it is used for one call.',
  },
  '@theorem.gate.auth.submit': {
    defaultMessage: 'Submit & continue',
    description: 'Sends the credential.',
  },
  '@theorem.gate.auth.continue': {
    defaultMessage: 'Continue',
    description:
      'Under a reply that asks to sign in: opens the sign-in, or sends the key typed above it.',
  },
  '@theorem.gate.auth.not_now': {
    defaultMessage: 'Not now',
    description: 'Under a reply that asks to sign in: the call goes on without the sign-in.',
  },
  '@theorem.gate.auth.signed_in': {
    defaultMessage: 'Signed in to {service}',
    description:
      'Where a reply asked to sign in, once the person signed in and the call went on. {service} is the service.',
    params: ['service'],
  },

  '@theorem.voice_note.name': {
    defaultMessage: 'voice.{format}',
    description: "A voice note's name, by audio format (webm, wav, mp3, m4a, ogg).",
    params: ['format'],
  },
  '@theorem.voice_note.unnamed': {
    defaultMessage: 'voice note',
    description: "A voice note's name when its format is unknown.",
  },
  '@theorem.voice_note.play': {
    defaultMessage: 'Play {name}',
    description: 'Voice note, paused.',
    params: ['name'],
  },
  '@theorem.voice_note.pause': {
    defaultMessage: 'Pause {name}',
    description: 'Voice note, playing.',
    params: ['name'],
  },
  '@theorem.voice_note.remove': {
    defaultMessage: 'Remove {name}',
    description: 'Unstages a voice note.',
    params: ['name'],
  },

  '@theorem.decision.state': {
    defaultMessage: 'State',
    description: 'The JSON a decision is asked about (field label).',
  },
  '@theorem.decision.state_size': {
    defaultMessage: '{size} of {limit}',
    description: "The state's size against the profile's limit, under the field.",
    params: ['size', 'limit'],
  },
  '@theorem.decision.fields': {
    defaultMessage: 'Fields',
    description: 'The state edited field by field.',
  },
  '@theorem.decision.add_item': {
    defaultMessage: 'Add to {field}',
    description: 'Adds a row to a list in the state.',
    params: ['field'],
  },
  '@theorem.decision.remove_item': {
    defaultMessage: 'Remove {item}',
    description: 'Removes a row from a list in the state.',
    params: ['item'],
  },
  '@theorem.decision.add_value': {
    defaultMessage: 'Add a value',
    description: 'A list of words in the state, while it is empty.',
  },
  '@theorem.decision.send_null': {
    defaultMessage: 'Send null',
    description: 'Sends the JSON null for a field that takes it, instead of leaving the field out.',
  },
  '@theorem.decision.shape': {
    defaultMessage: 'Kind',
    description:
      'Picks which of its shapes a request takes, for a tool whose input is one of several.',
  },
  '@theorem.decision.invalid_json': {
    defaultMessage: 'Not valid JSON yet',
    description: "The state doesn't parse.",
  },
  '@theorem.decision.null_state': {
    defaultMessage: 'State can’t be null',
    description: 'The state is the JSON null.',
  },
  '@theorem.decision.too_large': {
    defaultMessage: 'Over the {limit} limit',
    description: "The state is larger than the profile's limit.",
    params: ['limit'],
  },
  '@theorem.decision.answers': {
    defaultMessage: 'Answers',
    description: 'The decision response column.',
  },
  '@theorem.decision.decide': {
    defaultMessage: 'Decide',
    description: 'Asks the questions about the state.',
  },
  '@theorem.decision.deciding': {
    defaultMessage: 'Deciding…',
    description: 'The decide button while it runs.',
  },
  '@theorem.decision.stop': {
    defaultMessage: 'Stop',
    description: 'Cancels the running decision.',
  },
  '@theorem.decision.confidence': {
    defaultMessage: '{percent} sure',
    description:
      "How sure the model is of a choice, score or box; percent is formatted, e.g. '92%'.",
    params: ['percent'],
  },
  '@theorem.decision.option': {
    defaultMessage: '{label}, {percent}',
    description: 'One option and its probability (screen readers); percent is formatted.',
    params: ['label', 'percent'],
  },
  '@theorem.decision.score_of': {
    defaultMessage: '{score} of {max}',
    description: 'A score on its scale from 0, e.g. 1.4 of 3.',
    params: ['score', 'max'],
  },
  '@theorem.decision.type.choice': {
    defaultMessage: 'Choice',
    description: 'A question that picks one label.',
  },
  '@theorem.decision.type.score': {
    defaultMessage: 'Score',
    description: 'A question that places the state on a scale.',
  },
  '@theorem.decision.type.noul': {
    defaultMessage: 'Noul',
    description: 'A question answered with one number.',
  },
  '@theorem.decision.type.box': {
    defaultMessage: 'Box',
    description: 'A question answered with one box in an image.',
  },
  '@theorem.decision.box_edges': {
    defaultMessage: 'Left {left}, top {top}, right {right}, bottom {bottom}',
    description:
      'Where a box sits in its image, each edge as a share of the image from its top-left corner.',
    params: ['left', 'top', 'right', 'bottom'],
  },
  '@theorem.decision.add_image': {
    defaultMessage: 'Add an image',
    description:
      'The drop area under the state: each image dropped or chosen becomes a state field.',
  },
  '@theorem.decision.add_image_hint': {
    defaultMessage: 'Drop a PNG or JPEG, or choose one. It becomes a field the questions can name.',
    description: 'What the drop area under the state says it does.',
  },
  '@theorem.decision.replace_image': {
    defaultMessage: 'Replace',
    description: "An image field's file input, which swaps in another PNG or JPEG.",
  },
  '@theorem.decision.image_bad': {
    defaultMessage: '{file} is not a PNG or JPEG.',
    description: 'A file attached as an image that is neither.',
    params: ['file'],
  },
  '@theorem.decision.edit_question': {
    defaultMessage: 'Edit {question}',
    description:
      'The button on an answer that opens its question where it is set up. The page shows it only when it can.',
    params: ['question'],
  },
  '@theorem.decision.box_in': {
    defaultMessage: 'The box, cut from the image',
    description: 'The alt text of the part of the image a box answer covers.',
  },
  '@theorem.decision.open_box': {
    defaultMessage: 'See the box in the whole image',
    description: 'The cut-out box on an answer, which opens the whole image with the box outlined.',
  },
  '@theorem.decision.box_marked': {
    defaultMessage: 'The whole image, the box outlined and the rest shaded',
    description: 'The alt text of the whole image a box answer opens.',
  },
  '@theorem.decision.tokens': {
    defaultMessage: '{count, plural, one {# token} other {# tokens}}',
    description: 'Input tokens the decision used, in the line under the answers.',
    params: ['count'],
  },

  '@theorem.embedding.documents': {
    defaultMessage: 'Documents',
    description: 'What a search looks through: the texts and files to embed (card title).',
  },
  '@theorem.embedding.document': {
    defaultMessage: 'Document {number}',
    description: 'One document, by its place in the list.',
    params: ['number'],
  },
  '@theorem.embedding.text': {
    defaultMessage: 'Text',
    description: 'Text to split into documents (field label).',
  },
  '@theorem.embedding.text_placeholder': {
    defaultMessage: 'Paste text to search through',
    description: 'The empty text field on the documents card.',
  },
  '@theorem.embedding.split': {
    defaultMessage: 'Split by',
    description: 'Where the text is cut into documents (field label).',
  },
  '@theorem.embedding.split_whole': {
    defaultMessage: 'Nothing: one document',
    description: 'The text is one document.',
  },
  '@theorem.embedding.split_lines': {
    defaultMessage: 'Lines',
    description: 'Each line of the text is a document.',
  },
  '@theorem.embedding.split_paragraphs': {
    defaultMessage: 'Paragraphs',
    description: 'Each run of text between blank lines is a document.',
  },
  '@theorem.embedding.split_commas': {
    defaultMessage: 'Commas',
    description: 'Each piece of the text between commas is a document.',
  },
  '@theorem.embedding.split_custom': {
    defaultMessage: 'A separator you type',
    description: 'The text is cut wherever a separator of the user’s own appears.',
  },
  '@theorem.embedding.separator': {
    defaultMessage: 'Separator',
    description: 'The text the documents are cut at (field label).',
  },
  '@theorem.embedding.files': {
    defaultMessage: 'Files',
    description: 'Adds files as documents (field label).',
  },
  '@theorem.embedding.drop_files': {
    defaultMessage: 'Drop files here, or click to upload',
    description: "The file field's prompt.",
  },
  '@theorem.embedding.unreadable': {
    defaultMessage: "{name} couldn't be read.",
    description: 'A chosen file the browser could not read.',
    params: ['name'],
  },
  '@theorem.embedding.remove': {
    defaultMessage: 'Remove {name}',
    description: 'Takes a document off the list.',
    params: ['name'],
  },
  '@theorem.embedding.from_file': {
    defaultMessage: 'From {name}',
    description: 'A document that is a piece of a text file, under its text.',
    params: ['name'],
  },
  '@theorem.embedding.from_json': {
    defaultMessage: 'From the JSON',
    description: 'The documents of a pasted list, as a group.',
  },
  '@theorem.embedding.group': {
    defaultMessage: '{source} · {count, plural, one {# document} other {# documents}}',
    description: 'A group of documents from one source, above its first few.',
    params: ['source', 'count'],
  },
  '@theorem.embedding.held_file': {
    defaultMessage: 'Held by the provider',
    description: 'A file the provider already holds, referred to by address, beside its type.',
  },
  '@theorem.embedding.more': {
    defaultMessage: '{count, plural, one {# more document} other {# more documents}}',
    description: 'Documents past the ones the list shows.',
    params: ['count'],
  },
  '@theorem.embedding.invalid_json': {
    defaultMessage: 'Not a list of documents: each is text, or an object with parts.',
    description: "The documents' JSON doesn't read as the inputs an embedding takes.",
  },
  '@theorem.embedding.no_documents': {
    defaultMessage: 'Add text or files to search through.',
    description: 'There are no documents yet.',
  },
  '@theorem.embedding.empty': {
    defaultMessage: '{name} is empty.',
    description: 'A document or the query has no text and no file.',
    params: ['name'],
  },
  '@theorem.embedding.text_off': {
    defaultMessage: '{name} has text, and this profile embeds files only.',
    description: 'A document or the query has text the profile does not take.',
    params: ['name'],
  },
  '@theorem.embedding.too_many': {
    defaultMessage: 'One request takes at most {max} documents.',
    description: "A request holds more inputs than the profile's model takes in one call.",
    params: ['max'],
  },
  '@theorem.embedding.ready': {
    defaultMessage:
      '{count, plural, one {# document} other {# documents}} in {requests, plural, one {# request} other {# requests}}',
    description:
      'The documents are ready: how many, and how many requests the profile’s limits make them.',
    params: ['count', 'requests'],
  },
  '@theorem.embedding.index': {
    defaultMessage: 'Index',
    description: 'Embeds the documents so they can be searched.',
  },
  '@theorem.embedding.indexing': {
    defaultMessage: 'Indexing…',
    description: 'The index button while the documents are embedded.',
  },
  '@theorem.embedding.indexing_progress': {
    defaultMessage: 'Indexing {done}/{total}…',
    description:
      'The pane while the documents are embedded: the request in flight, of all of them.',
    params: ['done', 'total'],
  },
  '@theorem.embedding.stop': {
    defaultMessage: 'Stop',
    description: 'Cancels the running index or search.',
  },
  '@theorem.embedding.query': {
    defaultMessage: 'Query',
    description: 'What to search the documents for (card title).',
  },
  '@theorem.embedding.query_placeholder': {
    defaultMessage: 'What to search for',
    description: 'The empty query field.',
  },
  '@theorem.embedding.query_file': {
    defaultMessage: 'Search with a file',
    description: 'Adds a file to the query, such as an image to find documents like it.',
  },
  '@theorem.embedding.query_invalid_json': {
    defaultMessage: 'Not a query: text, or an object with parts.',
    description: "The query's JSON doesn't read as one embedding input.",
  },
  '@theorem.embedding.stale': {
    defaultMessage: 'The documents changed. Index them again.',
    description: 'The documents differ from the ones last embedded.',
  },
  '@theorem.embedding.remodelled': {
    defaultMessage: 'The model changed. Index the documents again.',
    description:
      'The last query came from another model than the one the documents were embedded with.',
  },
  '@theorem.embedding.search': {
    defaultMessage: 'Search',
    description: 'Embeds the query and ranks the documents by it.',
  },
  '@theorem.embedding.searching': {
    defaultMessage: 'Searching…',
    description: 'The search button while the query is embedded.',
  },
  '@theorem.embedding.results': {
    defaultMessage: 'Results',
    description: 'The index and the matches (heading).',
  },
  '@theorem.embedding.indexed': {
    defaultMessage: '{count, plural, one {# document} other {# documents}}',
    description: 'How many documents the index holds, its card’s figure.',
    params: ['count'],
  },
  '@theorem.embedding.view': {
    defaultMessage: 'View',
    description: 'Switches the index card between the space and the list of vectors.',
  },
  '@theorem.embedding.space': {
    defaultMessage: 'Space',
    description: 'The index drawn in three dimensions, alike documents together.',
  },
  '@theorem.embedding.list': {
    defaultMessage: 'List',
    description: 'The index as a list of documents and their vectors.',
  },
  '@theorem.embedding.space_label': {
    defaultMessage:
      '{count, plural, one {# document} other {# documents}} drawn in three dimensions by where their vectors differ most: each document is joined to the one most like it when that pair is far more alike than the typical pair in this index, heavier the more alike, documents the lines connect share a colour, and three circles mark the planes of the axes.',
    description: 'What the space shows, for screen readers.',
    params: ['count'],
  },
  '@theorem.embedding.space_query': {
    defaultMessage:
      'The query lands among its matches, with a line to each match far more alike than its typical document.',
    description: 'What the space shows after a search, for screen readers.',
  },
  '@theorem.embedding.space_off': {
    defaultMessage: 'This browser can’t draw the space, so the vectors are listed.',
    description: 'WebGL2 is unavailable, so the index card shows the list.',
  },
  '@theorem.embedding.copy_vector': {
    defaultMessage: 'Copy vector',
    description: "Copies one document's vector as JSON.",
  },
  '@theorem.embedding.copy_vectors': {
    defaultMessage: 'Copy all',
    description: 'Copies every vector in the index as JSON, in document order.',
  },
  '@theorem.embedding.copied': {
    defaultMessage: 'Copied',
    description: 'Right after copying a vector.',
  },
  '@theorem.embedding.width': {
    defaultMessage: '{dimensions, plural, one {# dimension} other {# dimensions}}',
    description: 'How wide a vector is, after its first values in the list.',
    params: ['dimensions'],
  },
  '@theorem.embedding.matches': {
    defaultMessage: 'Matches',
    description: 'The documents most like the query, best first (card title).',
  },
  '@theorem.embedding.matches_shown': {
    defaultMessage: 'Top {shown} of {count}',
    description: 'The matches card lists the best documents only.',
    params: ['shown', 'count'],
  },
  '@theorem.embedding.best': {
    defaultMessage: 'Best: {name}',
    description: 'The document most like the query, under the matches figure.',
    params: ['name'],
  },
  '@theorem.embedding.no_matches': {
    defaultMessage: 'No document has a vector as wide as the query’s.',
    description: 'The query and the documents were embedded by models of different widths.',
  },
  '@theorem.embedding.tokens': {
    defaultMessage: '{count, plural, one {# token} other {# tokens}}',
    description: 'Input tokens a call used, in the line under the results.',
    params: ['count'],
  },

  '@theorem.host.tool': {
    defaultMessage: 'Tool',
    description: 'Picks which of the host’s tools to call (field label).',
  },
  '@theorem.host.request': {
    defaultMessage: 'Request',
    description: 'The input a tool call sends (card heading).',
  },
  '@theorem.host.response': {
    defaultMessage: 'Response',
    description: 'What a tool call returned (section heading).',
  },
  '@theorem.host.run': { defaultMessage: 'Run', description: 'Calls the tool with the request.' },
  '@theorem.host.image': {
    defaultMessage: 'Image the tool returned',
    description: 'Alt text for an image a tool returned beside its output.',
  },
  '@theorem.host.running': {
    defaultMessage: 'Running…',
    description: 'The run button while the call runs.',
  },
  '@theorem.host.stop': { defaultMessage: 'Stop', description: 'Cancels the running call.' },
  '@theorem.host.missing': {
    defaultMessage: 'Needs {fields}',
    description: 'Required fields the request is still missing, under the form.',
    params: ['fields'],
  },
  '@theorem.host.shortcut': {
    defaultMessage: '⌘↵ to run',
    description: 'The keyboard shortcut that runs the call, under the form.',
  },
  '@theorem.host.no_tools': {
    defaultMessage: 'This host has no tools yet',
    description: 'A host profile that allows no tools.',
  },
  '@theorem.host.earlier': {
    defaultMessage: 'Earlier calls',
    description: 'Heading over this page’s previous tool calls.',
  },
  '@theorem.host.kind.function': {
    defaultMessage: 'Function',
    description: 'A tool that runs a function on the host.',
  },
  '@theorem.host.kind.http': {
    defaultMessage: 'HTTP',
    description: 'A tool that calls an HTTP endpoint.',
  },
  '@theorem.host.kind.mcp': {
    defaultMessage: 'MCP',
    description: 'A tool served by an MCP server.',
  },
  '@theorem.host.kind.agent': {
    defaultMessage: 'Agent',
    description: 'A tool that asks another agent.',
  },
  '@theorem.tool.access.read-only': {
    defaultMessage: 'Read only',
    description: 'A tool that only reads.',
  },
  '@theorem.tool.access.read-write': {
    defaultMessage: 'Read and write',
    description: 'A tool that can change things.',
  },
  '@theorem.tool.access.destructive': {
    defaultMessage: 'Destructive',
    description: 'A tool that can delete or overwrite.',
  },
  '@theorem.host.status.running': {
    defaultMessage: 'running',
    description: 'A tool call in progress.',
  },
  '@theorem.host.status.background': {
    defaultMessage: 'in background',
    description: 'A tool call that replied and goes on after the turn.',
  },
  '@theorem.host.status.gate': {
    defaultMessage: 'waiting',
    description: 'A tool call paused on approval or sign-in.',
  },
  '@theorem.host.status.complete': {
    defaultMessage: 'done',
    description: 'A tool call that returned.',
  },
  '@theorem.host.status.error': {
    defaultMessage: 'failed',
    description: 'A tool call that failed.',
  },
  '@theorem.host.status.cancel': {
    defaultMessage: 'stopped',
    description: 'A tool call that was cancelled.',
  },
  '@theorem.host.finished': {
    defaultMessage: '{activity} in {duration}',
    description: 'A finished tool call: what it did, and how long it took.',
    params: ['activity', 'duration'],
  },

  '@theorem.panel.trace.name': {
    defaultMessage: 'Trace',
    description: 'Trace side panel (screen readers).',
  },
  '@theorem.panel.trace.show': {
    defaultMessage: 'Show trace',
    description: 'Trace panel toggle, closed.',
  },
  '@theorem.panel.trace.hide': {
    defaultMessage: 'Hide trace',
    description: 'Trace panel toggle, open.',
  },
  '@theorem.panel.trace.resize': {
    defaultMessage: 'Resize trace',
    description: 'Trace panel drag handle.',
  },
  '@theorem.panel.resize': {
    defaultMessage: 'Resize {name}',
    description: 'Drag handle for a named console panel.',
    params: ['name'],
  },
  '@theorem.panel.trace.empty.title': {
    defaultMessage: 'No trace yet',
    description: 'Empty trace panel.',
  },
  '@theorem.panel.trace.empty.description': {
    defaultMessage: 'Spans for each run will show here.',
    description: 'Empty trace panel.',
  },
  '@theorem.panel.trace.summary': {
    defaultMessage:
      '{traces, plural, one {# trace} other {# traces}} · {spans, plural, one {# span} other {# spans}}',
    description: 'Trace panel line under the search: how many traces and spans it holds.',
    params: ['traces', 'spans'],
  },
  '@theorem.panel.trace.separator': {
    defaultMessage: ' · ',
    description: 'Between facts on one trace panel line.',
  },
  '@theorem.panel.trace.search': {
    defaultMessage: 'Search spans',
    description: 'Trace panel search (screen readers).',
  },
  '@theorem.panel.trace.search.placeholder': {
    defaultMessage: 'Filter by type, status, model, text…',
    description: 'Trace panel search, empty.',
  },
  '@theorem.panel.trace.search.text': {
    defaultMessage: 'Any text',
    description: 'Search field matching any text a span holds.',
  },
  '@theorem.panel.trace.search.text.description': {
    defaultMessage: 'Names, values, and stored text.',
    description: 'What the any-text search field matches.',
  },
  '@theorem.panel.trace.no_match': {
    defaultMessage: 'No spans match',
    description: 'Trace panel, when the search matches nothing.',
  },
  '@theorem.panel.trace.download': {
    defaultMessage: 'Download trace',
    description: "Saves the trace's records as a file.",
  },
  '@theorem.panel.trace.back': {
    defaultMessage: 'Back',
    description: 'Leaves an open span for its turn.',
  },
  '@theorem.panel.trace.show_text': {
    defaultMessage: 'Show text',
    description: 'Reveals stored text, JSON, or messages.',
  },
  '@theorem.panel.trace.hide_text': {
    defaultMessage: 'Hide text',
    description: 'Hides revealed stored text.',
  },
  '@theorem.panel.trace.other': {
    defaultMessage: 'Other',
    description: 'Group for attributes the trace catalog does not name.',
  },
  '@theorem.panel.trace.yes': { defaultMessage: 'Yes', description: 'A true trace value.' },
  '@theorem.panel.trace.no': { defaultMessage: 'No', description: 'A false trace value.' },
  '@theorem.panel.trace.tokens': { defaultMessage: 'Tokens', description: 'Card of token counts.' },
  '@theorem.panel.trace.errors': {
    defaultMessage: 'Errors',
    description: 'Card counting failed spans.',
  },
  '@theorem.panel.trace.at_least': {
    defaultMessage: 'At least {value}',
    description: 'A total some calls did not report.',
    params: ['value'],
  },
  '@theorem.panel.trace.about': {
    defaultMessage: 'About {value}',
    description: 'A total with estimated counts.',
    params: ['value'],
  },
  '@theorem.panel.trace.offset': {
    defaultMessage: '+{duration}',
    description: 'When an event happened, after its span started.',
    params: ['duration'],
  },
  '@theorem.panel.trace.unit.milliseconds': {
    defaultMessage: 'ms',
    description: 'Unit of a search field in milliseconds.',
  },
  '@theorem.panel.trace.unit.seconds': {
    defaultMessage: 's',
    description: 'Unit of a search field in seconds.',
  },
  '@theorem.panel.trace.unit.usd': {
    defaultMessage: 'USD',
    description: 'Unit of a search field in US dollars.',
  },
  '@theorem.panel.trace.turn': {
    defaultMessage: '{label} {index} of {count}',
    description: 'Which root of the trace is shown: "Turn 2 of 3".',
    params: ['label', 'index', 'count'],
  },
  '@theorem.panel.trace.turns': {
    defaultMessage: 'Turns',
    description: 'List of every turn of the conversation; a row opens its turn.',
  },
  '@theorem.panel.trace.conversation': {
    defaultMessage: '{count, plural, one {# turn} other {# turns}}',
    description: 'Heading of the whole-conversation view: how many turns it holds.',
    params: ['count'],
  },
  '@theorem.panel.trace.conversation.back': {
    defaultMessage: 'All turns',
    description: 'Leaves a turn for the whole-conversation view.',
  },
  '@theorem.panel.trace.previous': {
    defaultMessage: 'Previous turn',
    description: 'Opens the turn before this one.',
  },
  '@theorem.panel.trace.next': {
    defaultMessage: 'Next turn',
    description: 'Opens the turn after this one.',
  },
  '@theorem.panel.trace.calls': {
    defaultMessage: 'Tool calls',
    description: "List of every call of a host's trace; a row opens its call.",
  },
  '@theorem.panel.trace.calls.count': {
    defaultMessage: '{count, plural, one {# tool call} other {# tool calls}}',
    description: "Heading of a host's whole-trace view: how many tool calls it holds.",
    params: ['count'],
  },
  '@theorem.panel.trace.calls.back': {
    defaultMessage: 'All tool calls',
    description: "Leaves a call for the host's whole-trace view.",
  },
  '@theorem.panel.trace.calls.previous': {
    defaultMessage: 'Previous call',
    description: 'Opens the tool call before this one.',
  },
  '@theorem.panel.trace.calls.next': {
    defaultMessage: 'Next call',
    description: 'Opens the tool call after this one.',
  },
  '@theorem.panel.trace.steps': {
    defaultMessage: 'Steps',
    description: 'Card counting the model and tool calls of a turn.',
  },
  '@theorem.panel.trace.steps.detail': {
    defaultMessage:
      '{calls, plural, one {# model call} other {# model calls}} · {tools, plural, one {# tool} other {# tools}}',
    description: 'Under the steps count: how many were model calls and tool calls.',
    params: ['calls', 'tools'],
  },
  '@theorem.panel.trace.failed': {
    defaultMessage: '{count} failed',
    description: 'Under the steps count, when some failed.',
    params: ['count'],
  },
  '@theorem.panel.trace.firstText': {
    defaultMessage: 'First text',
    description: 'Card: how long the person waited before any of the answer appeared.',
  },
  '@theorem.panel.trace.rate': {
    defaultMessage: '{rate} tokens/s',
    description: 'Under the first-text time: how fast the model wrote once it started.',
    params: ['rate'],
  },
  '@theorem.panel.trace.held': {
    defaultMessage: '{duration} held back',
    description:
      'Under the first-text time: how long guardrails held written text back before showing it.',
    params: ['duration'],
  },
  '@theorem.panel.trace.guardrails': {
    defaultMessage: 'Guardrails',
    description: 'Card: the time guardrail checks took in a turn.',
  },
  '@theorem.panel.trace.guardrails.passed': {
    defaultMessage: 'Passed: {checks}',
    description:
      'Under the guardrail checks that acted: the checks that let the text through, each with what it checked and its time.',
    params: ['checks'],
  },
  '@theorem.panel.trace.guardrails.places': {
    defaultMessage: '{count, plural, one {# place} other {# places}}',
    description: 'A rule a guardrail check matched: how many places in the text it matched.',
    params: ['count'],
  },
  '@theorem.panel.trace.guardrails.from': {
    defaultMessage: 'from {tool}',
    description: 'A guardrail check: the tool the checked text came from.',
    params: ['tool'],
  },
  '@theorem.panel.trace.guardrails.tainted': {
    defaultMessage: 'Tainted',
    description:
      'A guardrail check: a tool that writes or deletes was called after the turn read remote content.',
  },
  '@theorem.panel.trace.guardrails.steered': {
    defaultMessage: 'Steered',
    description:
      'A guardrail check: a tool that writes or deletes was called after the turn read remote content that looked like instructions.',
  },
  '@theorem.panel.trace.guardrails.detail': {
    defaultMessage:
      '{checks, plural, one {# check} other {# checks}} · {flagged, plural, =0 {all passed} other {# acted}}',
    description:
      'Under the guardrail time: how many checks ran, and how many redacted, flagged, or blocked.',
    params: ['checks', 'flagged'],
  },
  '@theorem.panel.trace.tokens.detail': {
    defaultMessage: '{input} in · {output} out',
    description: 'Under the token total: tokens read and written.',
    params: ['input', 'output'],
  },
  '@theorem.panel.trace.time': {
    defaultMessage: 'Where the time went',
    description: 'Bar splitting a turn into model, tool, and other time.',
  },
  '@theorem.panel.trace.time.model': {
    defaultMessage: 'Model',
    description: 'Time spent waiting on the model.',
  },
  '@theorem.panel.trace.time.tools': {
    defaultMessage: 'Tools',
    description: 'Time spent running tools.',
  },
  '@theorem.panel.trace.time.guardrails': {
    defaultMessage: 'Guardrails',
    description: 'Time guardrail checks took: on the input, the stream, and the answer.',
  },
  '@theorem.panel.trace.time.hooks': {
    defaultMessage: 'Hooks',
    description: "Time the host's turn hooks took.",
  },
  '@theorem.panel.trace.time.other': {
    defaultMessage: 'Other',
    description: 'Time spent on none of these: waiting between steps, the host, the network.',
  },
  '@theorem.panel.trace.charts.calls': {
    defaultMessage: 'Tokens per model call',
    description: 'Chart of each model call: its tokens stacked as a bar.',
  },
  '@theorem.panel.trace.charts.cached': {
    defaultMessage: 'Cached',
    description: 'Legend: input tokens read from cache.',
  },
  '@theorem.panel.trace.charts.input': {
    defaultMessage: 'Input',
    description: 'Legend: input tokens read fresh.',
  },
  '@theorem.panel.trace.charts.output': {
    defaultMessage: 'Output',
    description: 'Legend: tokens the model wrote.',
  },
  '@theorem.panel.trace.charts.slowest': {
    defaultMessage: 'Slowest steps',
    description: 'Chart ranking the steps that took longest.',
  },
  '@theorem.panel.trace.charts.modelShare': {
    defaultMessage: '{share} on the model',
    description: "Beside a chart's total time: the model's share.",
    params: ['share'],
  },
  '@theorem.panel.trace.charts.cachedShare': {
    defaultMessage: '{share} of input cached',
    description: "Beside a chart's total tokens: the input read from cache.",
    params: ['share'],
  },
  '@theorem.panel.trace.charts.turnTime': {
    defaultMessage: 'Time per turn',
    description: 'Chart of each turn: its model, tool, and other time stacked.',
  },
  '@theorem.panel.trace.charts.callTime': {
    defaultMessage: 'Time per call',
    description:
      "Chart of each tool call of a host's trace: its tool, check, and hook time stacked.",
  },
  '@theorem.panel.trace.charts.turnTokens': {
    defaultMessage: 'Tokens per turn',
    description: 'Chart of each turn: its tokens stacked as a bar.',
  },
  '@theorem.panel.trace.charts.turn': {
    defaultMessage: 'Turn {index}',
    description: 'A turn, by its order in the conversation.',
    params: ['index'],
  },
  '@theorem.panel.trace.charts.hostCall': {
    defaultMessage: 'Call {index}',
    description: "A tool call, by its order in a host's trace.",
    params: ['index'],
  },
  '@theorem.panel.trace.charts.call': {
    defaultMessage: 'Model call {index}',
    description: 'A model call, by its order in the turn.',
    params: ['index'],
  },
  '@theorem.panel.trace.charts.tokens': {
    defaultMessage: '{cached} cached · {fresh} new in · {output} out',
    description: "A model call's tokens: read from cache, read fresh, and written.",
    params: ['cached', 'fresh', 'output'],
  },
  '@theorem.panel.trace.story': {
    defaultMessage: 'What happened',
    description: 'The turn told step by step.',
  },
  '@theorem.panel.trace.story.asked': {
    defaultMessage: 'User asked',
    description: 'The first step: what the user sent.',
  },
  '@theorem.panel.trace.story.requested': {
    defaultMessage: 'Asked for {count, plural, one {# tool} other {# tools}}',
    description: 'A model call that answered with tool calls.',
    params: ['count'],
  },
  '@theorem.panel.trace.story.wrote': {
    defaultMessage: 'Wrote a reply',
    description: 'A model call that answered with text.',
  },
  '@theorem.panel.trace.story.answered': {
    defaultMessage: 'Answered',
    description: 'The last step: the turn ended with this answer.',
  },
  '@theorem.panel.trace.story.failed': {
    defaultMessage: 'Ended with an error',
    description: 'The last step, when the turn failed.',
  },
  '@theorem.panel.trace.timeline': {
    defaultMessage: 'Timeline',
    description: 'Every span of the turn on one time axis.',
  },
  '@theorem.panel.trace.timeline.zoom': {
    defaultMessage: 'Drag across the strip to zoom',
    description: 'Hint beside the activity strip that zooms the timeline.',
  },
  '@theorem.panel.trace.timeline.reset': {
    defaultMessage: 'Show the whole turn',
    description: 'Zooms the timeline back out to the full turn.',
  },
  '@theorem.panel.trace.input': { defaultMessage: 'Input', description: 'What a span was given.' },
  '@theorem.panel.trace.output': {
    defaultMessage: 'Output',
    description: 'What a span gave back.',
  },
  '@theorem.panel.trace.details': {
    defaultMessage: 'All details',
    description: "A span's every attribute, event, and link.",
  },
  '@theorem.panel.trace.close': { defaultMessage: 'Close', description: 'Closes the open span.' },
  '@theorem.panel.captions.name': {
    defaultMessage: 'Captions',
    description: 'Captions side panel (screen readers).',
  },
  '@theorem.panel.captions.show': {
    defaultMessage: 'Show captions',
    description: 'Captions panel toggle, closed.',
  },
  '@theorem.panel.captions.hide': {
    defaultMessage: 'Hide captions',
    description: 'Captions panel toggle, open.',
  },
  '@theorem.panel.captions.resize': {
    defaultMessage: 'Resize captions',
    description: 'Captions panel drag handle.',
  },
  '@theorem.panel.captions.empty.title': {
    defaultMessage: 'No captions yet',
    description: 'Empty captions panel.',
  },
  '@theorem.panel.captions.empty.description': {
    defaultMessage: 'What you and the agent say will show here.',
    description: 'Empty captions panel.',
  },

  '@theorem.live.greeting': {
    defaultMessage: 'Ready when you are.',
    description: 'Live landing heading, before a call.',
  },
  '@theorem.live.start_voice_call': {
    defaultMessage: 'Start voice call',
    description: 'Live landing, voice profiles.',
  },
  '@theorem.live.start_call': {
    defaultMessage: 'Start call',
    description: 'Starts or restarts a call.',
  },
  '@theorem.live.start_video_call': {
    defaultMessage: 'Start video call',
    description: 'Live landing, video profiles.',
  },
  '@theorem.live.microphone': { defaultMessage: 'Microphone', description: 'Mic toggle.' },
  '@theorem.live.mute': { defaultMessage: 'Mute', description: 'Mic toggle tooltip, unmuted.' },
  '@theorem.live.unmute': { defaultMessage: 'Unmute', description: 'Mic toggle tooltip, muted.' },
  '@theorem.live.camera': { defaultMessage: 'Camera', description: 'Camera toggle.' },
  '@theorem.live.camera_on': {
    defaultMessage: 'Turn camera on',
    description: 'Camera toggle tooltip, off.',
  },
  '@theorem.live.camera_off': {
    defaultMessage: 'Turn camera off',
    description: 'Camera toggle tooltip, on.',
  },
  '@theorem.live.flip_camera': {
    defaultMessage: 'Flip camera',
    description: 'Switches front and back camera.',
  },
  '@theorem.live.snapshot': {
    defaultMessage: 'Snapshot',
    description: 'Hands the camera picture to the host, which decides what happens with it.',
  },
  '@theorem.live.end_call': { defaultMessage: 'End call', description: 'Hangs up.' },
  '@theorem.live.expand': {
    defaultMessage: 'Open call',
    description: 'Asks the host to show a minimized call full size.',
  },
  '@theorem.live.minimize': {
    defaultMessage: 'Minimize call',
    description: 'Asks the host to show the call small; the call goes on.',
  },
  '@theorem.live.new_session': {
    defaultMessage: 'New session',
    description: 'Captions divider between calls.',
  },
  '@theorem.live.controls': {
    defaultMessage: 'Call controls',
    description: 'The control toolbar (screen readers).',
  },
  '@theorem.live.camera_preview': {
    defaultMessage: 'Camera preview',
    description: 'Self-view (screen readers).',
  },
  '@theorem.live.state.calling_tool': {
    defaultMessage: 'calling {tool}',
    description: 'Call status: a tool runs.',
    params: ['tool'],
  },
  '@theorem.live.state.connecting': { defaultMessage: 'connecting', description: 'Call status.' },
  '@theorem.live.state.reconnecting': {
    defaultMessage: 'reconnecting',
    description: 'Call status: the call dropped and is being taken up again.',
  },
  '@theorem.live.state.requesting_mic': {
    defaultMessage: 'requesting mic',
    description: 'Call status.',
  },
  '@theorem.live.state.speaking': {
    defaultMessage: 'speaking',
    description: 'Call status: the agent speaks.',
  },
  '@theorem.live.state.connected': { defaultMessage: 'connected', description: 'Call status.' },
  '@theorem.live.state.muted': { defaultMessage: 'muted', description: 'Call status.' },
  '@theorem.live.state.listening': { defaultMessage: 'listening', description: 'Call status.' },
  '@theorem.live.state.error': { defaultMessage: 'error', description: 'Call status.' },
  '@theorem.live.state.ended': { defaultMessage: 'ended', description: 'Call status.' },
} as const satisfies Record<`@theorem.${string}`, LabelEntry>;

/** The default UI's catalog: each line's default message, description, and values. */
export type TheoremUiCatalog = typeof THEOREM_UI_CATALOG;

/** Every line the default UI writes. */
export type TheoremLabelKey = keyof TheoremUiCatalog;

/** The values a label's message is formatted with; none for a plain line. */
export type TheoremLabelValues<K extends TheoremLabelKey> = TheoremUiCatalog[K] extends {
  params: readonly (infer P extends string)[];
}
  ? Record<P, string | number>
  : undefined;

/** Words a label; the default UI gets one from Astryx's `useTranslator`. */
export type LabelText = <K extends TheoremLabelKey>(
  key: K,
  values?: TheoremLabelValues<K>,
) => string;

/**
 * One locale's replacements: any `@theorem.*` line, and any of Astryx's own
 * (`@astryx.*`, see `@astryxdesign/core/locales/en.json`).
 */
export type TheoremLabelOverrides = { readonly [K in TheoremLabelKey]?: string } & {
  readonly [key: `@astryx.${string}`]: string;
};

/** Replacements by locale (`en`, `en-GB`, `de`, …), as Astryx's `overrides`. */
export type TheoremLabels = { readonly [locale: string]: TheoremLabelOverrides | undefined };

// why: An ICU `select` case cannot hold punctuation such as `-` or `.`.
function selectorOf(name: string): string {
  return name.replace(/[^\p{L}\p{N}_]/gu, '_');
}

/** A tool's name as the person reads it: `@theorem.tool.name`, else `words`. */
export function toolNameLabel(t: LabelText, tool: string, words = humanize(tool)): string {
  return t('@theorem.tool.name', { tool: selectorOf(tool), words });
}

/** Names the data keys the client words, through `@theorem.data.field`. */
export function keyNamer(t: LabelText): (key: string, words: string) => string {
  return (key, words) => fieldNameLabel(t, key, words);
}

/** A data key as a field's name: `@theorem.data.field`, else `words`. */
export function fieldNameLabel(t: LabelText, field: string, words = humanize(field)): string {
  return t('@theorem.data.field', { field: selectorOf(field), words });
}

/** A single kind is just its word ("queued"); a mix spells out each count ("2 queued · 1 attached"). */
export function composerDrawerLabel(t: LabelText, summary: ComposerDrawerSummary): string {
  const [only] = summary.parts;
  if (summary.parts.length === 1 && only) return t(`@theorem.composer.drawer.${only.kind}`);
  return summary.parts
    .map((part) => t(`@theorem.composer.drawer.${part.kind}.count`, { n: part.n }))
    .join(t('@theorem.composer.drawer.separator'));
}

/** What a reply or a called agent used: its tokens, then its cost when the provider gave one. */
export function usageLine(t: LabelText, locale: string, tokens: TurnUsage): string {
  const count = t('@theorem.transcript.tokens', { count: tokens.total });
  if (!tokens.cost) return count;
  const usd = new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: 'USD',
    maximumSignificantDigits: 2,
  });
  const cost = usd.format(tokens.cost.usd);
  // why: A partial cost covers only the calls that reported one.
  return `${count} · ${tokens.cost.partial ? t('@theorem.panel.trace.at_least', { value: cost }) : cost}`;
}

/** Wall-clock duration, matching Seance's builder-trace formatter: "<0.1ms", "0.4ms", "850ms", "3.2s", "12s", "1m 5s". */
export function workDuration(t: LabelText, durationMs: number): string {
  const ms = Math.max(0, durationMs);
  // why: A guardrail check can take a fraction of a millisecond; one decimal keeps it from reading as nothing.
  if (ms > 0 && ms < 0.05) return t('@theorem.duration.belowTenth');
  if (ms < 10) return t('@theorem.duration.milliseconds', { ms: Math.round(ms * 10) / 10 });
  if (ms < 1_000) return t('@theorem.duration.milliseconds', { ms: Math.round(ms) });
  if (ms < 10_000) return t('@theorem.duration.seconds', { seconds: Math.round(ms / 100) / 10 });
  if (ms < 60_000) return t('@theorem.duration.seconds', { seconds: Math.round(ms / 1_000) });
  return minutesAndSeconds(t, Math.floor(ms / 60_000), Math.round((ms % 60_000) / 1_000));
}

/** A console result's quiet line: model, time, tokens, and cost, leaving out what it lacks. */
export function resultMeta(
  t: LabelText,
  usd: Intl.NumberFormat,
  result: {
    model: string;
    usage?: { inputTokens?: number; costUsd?: number };
    elapsedMs?: number | null;
    tokens: (count: number) => string;
  },
): string {
  const { usage, elapsedMs } = result;
  return [
    result.model,
    elapsedMs == null ? null : workDuration(t, elapsedMs),
    usage?.inputTokens === undefined ? null : result.tokens(usage.inputTokens),
    usage?.costUsd === undefined ? null : usd.format(usage.costUsd),
  ]
    .filter(Boolean)
    .join(' · ');
}

/** Whole seconds, as a turn's ticker and a live call's time read: "0s", "12s", "1m 5s". */
export function liveDuration(t: LabelText, durationMs: number): string {
  const total = Math.floor(Math.max(0, durationMs) / 1_000);
  if (total < 60) return t('@theorem.duration.seconds', { seconds: total });
  return minutesAndSeconds(t, Math.floor(total / 60), total % 60);
}

function minutesAndSeconds(t: LabelText, minutes: number, seconds: number): string {
  if (seconds === 0) return t('@theorem.duration.minutes', { minutes });
  return t('@theorem.duration.minutes_seconds', { minutes, seconds });
}

/** "Working for 12s" while streaming (when the start is known), "Worked for 3.2s" after. */
export function workStatusLabel(t: LabelText, status: WorkStatus | null): string {
  if (!status) return '';
  if (status.phase === 'working') {
    return status.elapsedMs === undefined
      ? t('@theorem.transcript.working')
      : t('@theorem.transcript.working_for', { duration: liveDuration(t, status.elapsedMs) });
  }
  return status.elapsedMs === undefined
    ? t('@theorem.transcript.worked')
    : t('@theorem.transcript.worked_for', { duration: workDuration(t, status.elapsedMs) });
}

/**
 * How a tool's activity label is cased where it stands alone: as a row's heading, a call's status
 * line, or a pill.
 *
 * - `'as-written'` (default) shows the label as the profile wrote it.
 * - `'sentence'` raises its first character.
 * - `'lower'` lowercases the whole label, filled-in text such as a title included.
 *
 * Labels are often written to read after a name ("wrote a note"), so they begin in lower case.
 * `'sentence'` suits a host whose labels stand alone, next to Theorem's own lines ("Worked for
 * 3.2s"); `'lower'` suits a host whose voice is lower case. The default changes nothing a host
 * already shows: Theorem sets no case policy. The stored label is never touched.
 */
export type ToolLabelCase = 'as-written' | 'sentence' | 'lower';

/** The case a tool label takes when the host names none. */
export const DEFAULT_TOOL_LABEL_CASE: ToolLabelCase = 'as-written';

/** A tool's activity label cased for display: `'sentence'` raises only its first character, never each piece. */
export function toolLabelText(
  label: string,
  labelCase: ToolLabelCase = DEFAULT_TOOL_LABEL_CASE,
): string {
  if (labelCase === 'as-written') return label;
  if (labelCase === 'lower') return label.toLocaleLowerCase();
  const first = String.fromCodePoint(label.codePointAt(0) ?? 0);
  return label === '' ? label : first.toLocaleUpperCase() + label.slice(first.length);
}

/**
 * A live call's status line. While a tool runs it is the tool's activity label, as chat shows
 * it, else `calling_tool` with the tool's name in words, as its gate names it.
 */
export function liveStateLabel(
  t: LabelText,
  state: LiveState,
  tool: LiveActiveTool | null,
  labelCase: ToolLabelCase = DEFAULT_TOOL_LABEL_CASE,
): string {
  if (state === 'calling_tool') {
    return (
      (tool?.activity === undefined ? undefined : toolLabelText(tool.activity, labelCase)) ??
      t('@theorem.live.state.calling_tool', {
        tool: toolNameLabel(t, tool?.name ?? '', humanize(tool?.name ?? '').toLowerCase()),
      })
    );
  }
  return t(`@theorem.live.state.${state}`);
}

/**
 * A live call's step line: the running step's label, else the held step's as the chat words a
 * done step (its done-tense activity, else its name in words); `null` with neither.
 */
export function liveStepLabel(
  t: LabelText,
  state: LiveState,
  tool: LiveActiveTool | null,
  held: LiveFinishedStep | null,
  labelCase: ToolLabelCase = DEFAULT_TOOL_LABEL_CASE,
): string | null {
  if (state === 'calling_tool') return liveStateLabel(t, state, tool, labelCase);
  if (held === null) return null;
  return held.activityPast === undefined
    ? toolNameLabel(t, held.name)
    : toolLabelText(held.activityPast, labelCase);
}

/** A voice note's name from its audio format; the unnamed line when the format is unknown. */
export function voiceNoteName(t: LabelText, format: string | undefined): string {
  return format ? t('@theorem.voice_note.name', { format }) : t('@theorem.voice_note.unnamed');
}

const CATALOG_KEYS: ReadonlySet<string> = new Set(Object.keys(THEOREM_UI_CATALOG));

function catalogParams(key: string): readonly string[] {
  const entry: LabelEntry | undefined = (THEOREM_UI_CATALOG as Record<string, LabelEntry>)[key];
  return entry?.params ?? [];
}

/**
 * Checks a label table before it renders: every `@theorem.*` key must exist
 * and its message must format with that key's values only; with `strict`
 * (the `labels` prop), every other key must be an `@astryx.*` line whose
 * message parses. A host's own Astryx overrides are checked for `@theorem.*`
 * keys only, since the rest may be the host app's own strings. Throws, naming
 * the locale and key, so a typo fails at mount instead of showing a raw key or
 * crashing mid-render.
 */
export function assertLabelOverrides(labels: TheoremLabels, strict: boolean): void {
  for (const [locale, table] of Object.entries(labels)) {
    if (!isLocale(locale)) throw new Error(`Theorem labels: ${locale}: not a BCP 47 locale`); // labels-exempt: builder contract error
    for (const [key, message] of Object.entries(table ?? {})) {
      if (!strict && !key.startsWith('@theorem.')) continue;
      const problem = labelProblem(locale, key, message);
      if (problem) throw new Error(`Theorem labels: ${locale} ${key}: ${problem}`); // labels-exempt: builder contract error
    }
  }
}

function isLocale(locale: string): boolean {
  try {
    return Intl.getCanonicalLocales(locale).length === 1;
  } catch {
    return false;
  }
}

function labelProblem(locale: string, key: string, message: unknown): string | undefined {
  if (typeof message !== 'string') return 'the message must be a string';
  const theorem = key.startsWith('@theorem.');
  if (!theorem && !key.startsWith('@astryx.')) return 'keys start with @theorem. or @astryx.';
  if (theorem && !CATALOG_KEYS.has(key)) return 'no such label';
  let format: IntlMessageFormat;
  try {
    format = new IntlMessageFormat(message, locale);
  } catch (error) {
    return `not a valid ICU message (${String(error)})`;
  }
  if (!theorem) return undefined;
  const params = catalogParams(key);
  try {
    format.format(Object.fromEntries(params.map((name) => [name, 1])));
  } catch (error) {
    const allowed =
      params.length > 0
        ? `may only use ${params.map((name) => `{${name}}`).join(', ')}`
        : 'takes no values';
    return `the message ${allowed} (${String(error)})`;
  }
  return undefined;
}
