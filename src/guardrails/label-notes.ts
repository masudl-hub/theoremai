/** labels-exempt-file: authoring docs for each label — not runtime user or model copy (P2) */
/**
 * The doc of each label: when the kernel uses it, who reads it, and the placeholders it takes. The
 * field catalog reads them. The wording itself is `labels.ts`, which a page loads without these docs.
 *
 * @module
 */

import { OPTION_DOCS } from '../kernel/field-docs.ts';
import type { LabelKey } from './labels.ts';
import { ERROR_KINDS, type ErrorKind } from './theorem-error.ts';

/** What an error kind's label note adds to the kind's doc: by default, that it takes {tool}. */
const ERROR_NOTE_EXTRAS: Partial<Record<ErrorKind, string>> = {
  conflict: 'HTTP 409. Takes {tool} when one step failed.',
  not_found: 'HTTP 404. Takes {tool} when one step failed.',
  busy: 'HTTP 503 or 529. Takes {tool} when one step failed.',
  network: 'A tool that could not be reached shows tool.unreachable.',
};

/** Each `error.<kind>` label's note: the kind's doc, from the JSDoc on its `ERROR_KINDS` member. */
const ERROR_LABEL_NOTES = Object.fromEntries(
  ERROR_KINDS.map((kind) => [
    `error.${kind}`,
    `Shown to the user for this failure: ${OPTION_DOCS.ERROR_KINDS[kind]} ${ERROR_NOTE_EXTRAS[kind] ?? 'Takes {tool} when one step failed.'}`,
  ]),
) as Record<`error.${ErrorKind}`, string>;

/**
 * What each key is: when the kernel uses it, who reads it, and the placeholders it takes. For the
 * builders who replace the wording; the field catalog reads it for `labels.<key>`.
 */
export const LABEL_NOTES: Record<LabelKey, string> = {
  'protocol.history_needed':
    'Refusal when a turn changes key, provider, or model under provider-kept history and the host sent none.',
  'protocol.not_served': 'Protocol and provider check. Takes {provider}, {protocol}.',
  'protocol.profile_type': 'Protocol and provider check. Takes {protocol}, {profileType}.',
  'protocol.options': 'Protocol and provider check. Takes {apiId}, {protocol}, {issues}.',
  'protocol.option_clash': 'Protocol and provider check. Takes {protocol}, {option}, {base}.',
  'protocol.base_options': 'Protocol and provider check. Takes {protocol}, {base}.',
  'protocol.id_clash': 'Protocol and provider check. Takes {protocol}.',
  'protocol.ws_headers': 'Protocol and provider check. Takes {provider}.',
  'protocol.builtin_unwritten': 'Protocol and provider check. Takes {protocol}, {tool}.',
  'protocol.provider_missing': 'Protocol and provider check. Takes {provider}, {apiId}.',
  'protocol.connection': 'Protocol and provider check. Takes {provider}, {issues}.',
  'protocol.part_schema': 'Protocol and provider check. Takes {protocol}, {kind}.',
  'protocol.part_invalid': 'Protocol and provider check. Takes {protocol}, {kind}.',
  'protocol.key_invalid': 'Protocol and provider check. Takes {slot}, {provider}.',
  'protocol.no_key': 'Protocol and provider check. Takes {provider}.',
  'protocol.reply_shape': 'Protocol and provider check. Takes {protocol}, {issues}.',
  'protocol.endpoint_url': 'Protocol and provider check, on a connection URL.',
  'protocol.endpoint_host': 'Provider connection check, for a field that takes a host only.',
  'protocol.http': 'Protocol and provider check. Takes {provider}, {status}.',
  'protocol.no_operation': 'Protocol and provider check. Takes {protocol}, {operation}.',
  'protocol.definition': 'Protocol and provider check. Takes {id}, {issues}.',
  'protocol.provider_id_clash': 'Protocol and provider check. Takes {provider}.',
  'provider.decision_failed': 'Provider validation diagnostic.',
  'provider.decision_unavailable': 'Provider validation diagnostic.',
  'provider.decision_model_missing': 'Provider validation diagnostic.',
  'provider.decision_ended': 'Provider validation diagnostic.',
  'provider.decision_images_off': 'Provider validation diagnostic.',
  'provider.budget_exhausted': 'Provider response budget exhaustion.',
  'provider.adapter_version': 'Provider validation diagnostic.',
  'provider.adapter_methods': 'Provider validation diagnostic.',
  'provider.adapter_schemas': 'Provider validation diagnostic.',
  'provider.fallback_slot': 'Provider validation diagnostic.',
  'provider.model_fallback_slot': 'Provider validation diagnostic.',
  'provider.host_model': 'Provider validation diagnostic.',
  'turn.media_refused_image': 'Model-visible note where a refused photo was.',
  'turn.media_refused_video': 'Model-visible note where a refused video was.',
  'turn.media_refused_file': 'Model-visible note where a refused file was.',
  'turn.media_refused_tool': 'Model-visible note where a refused file a tool returned was.',
  'provider.turn_profile': 'Provider validation diagnostic.',
  'provider.model_binding_missing': 'Provider validation diagnostic.',
  'provider.session_closed': 'Provider validation diagnostic.',
  'provider.settled_call': 'Provider validation diagnostic.',
  'provider.session_unavailable': 'Provider validation diagnostic.',
  'provider.live_input': 'Provider validation diagnostic.',
  'provider.tool_cancel_missing': 'Provider validation diagnostic.',
  'provider.kernel_gate': 'Provider validation diagnostic.',
  'provider.event_invalid': 'Provider validation diagnostic.',
  'provider.response_identity': 'Provider validation diagnostic.',
  'provider.credential_resolution': 'Provider validation diagnostic.',
  'provider.credential_shape': 'Provider validation diagnostic.',
  'provider.stored_continuation': 'Provider validation diagnostic.',
  'provider.continuation_mismatch': 'Provider validation diagnostic.',
  'provider.continuation_contract': 'Provider validation diagnostic.',
  'provider.stateless_history': 'Provider validation diagnostic.',
  'provider.events_after_completion': 'Provider validation diagnostic.',
  'provider.duplicate_call': 'Provider validation diagnostic.',
  'provider.tool_cancel_live': 'Provider validation diagnostic.',
  'provider.complete_unavailable': 'Provider validation diagnostic.',
  'provider.parallel_tools': 'Provider validation diagnostic.',
  'provider.binding_identity': 'Provider validation diagnostic.',
  'provider.profile_type': 'Provider validation diagnostic. Takes {provider}, {profileType}.',
  'provider.event_type': 'Provider validation diagnostic. Takes {type}.',
  'provider.feature': 'Provider validation diagnostic. Takes {provider}, {feature}.',
  'provider.input_kind': 'Provider validation diagnostic. Takes {provider}, {kind}.',
  'provider.output_kind': 'Provider validation diagnostic. Takes {provider}, {kind}.',
  'provider.builtin': 'Provider validation diagnostic. Takes {provider}, {builtin}.',
  'provider.credential_missing': 'Provider validation diagnostic. Takes {slot}.',
  'provider.profile_configuration': 'Provider validation diagnostic. Takes {profile}, {field}.',
  'continue.instruction':
    "The user message on a resumed turn: sent to the model in place of the user's text when a text reply that was cut off is continued.",
  'canary.bind_note':
    'Added to the end of the system prompt when the canary is on, naming the canary token. Must keep {canary}.',
  'user_data.note':
    "Added to the system prompt of every text, image, and live turn, telling the model what the <user_data> tags around the user's message mean. An empty override leaves it out.",
  'context.note':
    'Added to the system prompt of a profile that sets inputs.context, telling the model what the <turn_context> tags mean. An empty override leaves it out.',
  'taint.blocked':
    'Returned to the model in place of a tool call the taint gate refused, after the turn read untrusted remote content. Takes {access}, {sources}, and {reason}.',
  'taint.confirm':
    'The summary on the approval card for a tool call held under taint.afterRemoteRead. Takes {access}, {sources}, and {reason}.',
  'taint.reason_steered':
    "taint.blocked's and taint.confirm's reason when the content read tried to direct the agent toward an external destination.",
  'taint.reason_tainted':
    "taint.blocked's and taint.confirm's reason when the content read was not suspicious, but the call could still have come from it.",
  'taint.destination_blocked':
    'Returned to the model in place of a tool call refused under taint.remoteDestination: an argument carried a destination only remote content named. Takes {destination} and {sources}.',
  'taint.destination_confirm':
    'The summary on the approval card for a tool call held under taint.remoteDestination. Takes {destination} and {sources}.',
  'advisory.notice_elevated':
    'Put in front of the model beside tool output that tries to direct it toward an external destination.',
  'advisory.notice_high':
    'Put in front of the model beside tool output that names a tool it can call, or repeatedly tries to direct it elsewhere.',
  'advisory.guidance':
    'Your own guidance, added to the model after either advisory notice. Empty by default, which adds nothing.',
  'text.too_long':
    "Shown to the user when a message's text is longer than Max characters. Takes {maxTextChars}.",
  'attachments.too_many_files':
    'Shown to the user when a message carries more files than Max files allows. Takes {maxFiles}.',
  'attachments.too_many_of_kind':
    'Shown to the user when one embedding input holds more of one kind of media than its model takes, such as a second PDF. Takes {maxFiles} and {kind}.',
  'attachments.file_too_large':
    'Shown to the user when one file is larger than Max bytes. Takes {maxBytes}, and {fileName} when the file has one.',
  'attachments.turn_too_large':
    "Shown to the user when a message's files together are larger than Turn bytes. Takes {maxTurnBytes}.",
  'attachments.not_accepted':
    "Shown to the user who sends files or a voice note to an agent that takes none. Takes {channel}: 'voice' or 'attachment'.",
  'attachments.mime_not_allowed':
    "Shown to the user when a file's type is not in the agent's accepted types. Takes {mimeType}, {channel} ('voice' or 'attachment'), and {fileName} when the file has one.",
  'attachments.limits_unconfigured':
    'Shown to the user who sends a file to an agent whose file limits are not set.',
  'quota.exhausted': 'Shown to the user who has used up the daily message cap. Takes {perDay}.',
  'quota.busy':
    'Shown to the user who sends a message while their last one is still being answered (`quotaBusy`).',
  'request.refused':
    'Shown to the user when your app refuses a request with a `reason.<name>` key that has no words in `labels`.',
  ...ERROR_LABEL_NOTES,
  'repair.default_guidance':
    "Sent to the model when a validator rejects its output and the host gives no guidance of its own; also the Repair guidance setting's default.",
  'repair.items_guidance':
    'Sent to the model when an item rule rejects some items of a list in its structured reply and asks for those items alone to be rewritten.',
  'repair.items_instructions':
    'The numbered steps at the end of the repair request that asks for rejected list items alone.',
  'repair.answer_tool':
    'The last line of the request for rejected list items alone, on a turn that answers through the answer tool: it names the tool the corrected items go through. Takes {tool}.',
  'repair.rewrite_unreadable':
    'The `cause.message` on a removed list item whose rewrite could not be read: no answer or JSON in the text came back, or the returned list was neither the rejected items alone (at least as many as were rejected) nor the whole list. The host reads it on the removed item, and a model that called this agent reads it in the tool result.',
  'repair.cut_off_guidance':
    'Sent to the model when its answer was cut off at the output limit and it is asked to give it again, shorter.',
  'repair.reply_cut_off':
    'The validator rejection in the repair request when a text reply was cut off at the output limit.',
  'repair.call_cut_off':
    "The validator rejection in the repair request when a tool call's arguments were cut off at the output limit. Takes {tool}.",
  'repair.call_cut_off_guidance':
    "Sent to the model when a tool call's arguments were cut off at the output limit and it is asked to make the call again, shorter or split. Takes {tool}.",
  'repair.nothing_written':
    'The validator rejection in the repair request when the output limit was reached before the model wrote a reply or a tool call.',
  'repair.nothing_written_guidance':
    'Sent to the model when it reached the output limit before writing anything, asking it to think less and answer.',
  'resume.partial_reply':
    "Sent to the model after the words of its call that failed part-way, when the profile's turnBehaviour.resumption.partialReply is continue, asking it to go on from where they stop.",
  'resume.reply_continued':
    "Shown to the user at a reply whose model call failed part-way and went on from its words (turnBehaviour.resumption.partialReply continue): the resend event's notice.",
  'repair.prompt_header':
    'The heading that opens the repair request sent to the model after a validator or the egress check rejects its output.',
  'repair.prompt_intro':
    'The first line of the repair request, saying why the model is asked to revise.',
  'repair.prompt_instructions':
    'The numbered steps at the end of the repair request, except one for rejected list items, which ends with repair.items_instructions.',
  'repair.history_heading':
    'The heading over the recent conversation in the repair request. Takes {count}, the number of messages shown.',
  'repair.section_previous_output':
    "The heading over the model's rejected output in the repair request; in the request for rejected list items alone, over one line for each item.",
  'repair.section_validator_rejection':
    "The heading over the validator's or egress check's reason in the repair request.",
  'repair.section_repair_guidance': 'The heading over the repair guidance in the repair request.',
  'repair.section_instructions': 'The heading over the numbered steps in the repair request.',
  'turn.last_step':
    "Tells the model to answer now, on the last step that turnBehaviour.atStepLimit 'answer' leaves without tools. Sent after the conversation on that step alone, and left out of the history.",
  'structured.answer_tool':
    "The description of the answer tool: on a structured turn that has tools, the model calls it with its final answer, and the tool's input is the structured output.",
  'structured.answer_missing':
    'The validator rejection in the repair request when a structured turn with tools ended without calling the answer tool. Takes {tool}.',
  'structured.cut_off':
    'The validator rejection in the repair request when a structured reply was cut off at the output limit before its JSON ended.',
  'structured.not_json':
    'The validator rejection in the repair request when a structured reply ended but was not valid JSON.',
  'compaction.request':
    'Sent to the compactor after the messages it compacts, asking for the summary.',
  'compaction.provider_request':
    "Sent to the provider when it writes the summary itself (a compaction's writer 'provider'), with the agent's own instructions and tools.",
  'compaction.tool_call':
    'How a tool call reads to the compactor. Takes {tool} and {arguments}, the call as JSON.',
  'compaction.tool_result':
    'How a tool result reads to the compactor. Takes {tool} and {result}, the output as sent to the model.',
  'compaction.tool_files':
    "Leads the user message that carries a tool result's files to the compactor, after the result. Takes {tool}.",
  'decision.box_image':
    "Added to a box question's instructions to say which image the box is in. Takes {image}, a reference such as <ghs02> or a state field in backticks.",
  'detect.blocked':
    'Shown to the user when a detector set to block matched something in what they sent, so the turn was refused.',
  'detect.call_blocked':
    'Told to the model in place of a tool call a detector set to block stopped at its arguments.',
  'detect.output_blocked':
    "Told to the model in place of a tool's output or error text that a detector set to block matched.",
  'detect.shown_blocked':
    "Shown to the person in place of a tool's output or error that a detector set to block matched at its `tool_shown` boundary.",
  'egress.default_repair_guidance':
    'Sent to the model, under the rejection, when a detector blocks a reply and the model is asked to write it again.',
  'detect.hint.ids':
    'What the model is told to leave out when `ids` blocks a reply that is then retried.',
  'detect.hint.financial':
    'What the model is told to leave out when `financial` blocks a reply that is then retried.',
  'detect.hint.network':
    'What the model is told to leave out when `network` blocks a reply that is then retried.',
  'detect.hint.credentials':
    'What the model is told to leave out when `credentials` blocks a reply that is then retried.',
  'detect.hint.email':
    'What the model is told to leave out when `email` blocks a reply that is then retried.',
  'detect.hint.phone':
    'What the model is told to leave out when `phone` blocks a reply that is then retried.',
  'detect.hint.bank_account':
    'What the model is told to leave out when `bank_account` blocks a reply that is then retried.',
  'detect.hint.injection':
    'What the model is told to leave out for `injection`. The detector does not read replies, so no reply is blocked for it today.',
  'detect.hint.canary_leak':
    'What the model is told to leave out when `canary_leak` blocks a reply that is then retried.',
  'detect.hint.prompt_leak':
    'What the model is told to leave out when `prompt_leak` blocks a reply that is then retried.',
  'detect.hint.marker_leak':
    'What the model is told to leave out when `marker_leak` blocks a reply that is then retried.',
  'detect.hint.ungiven_images':
    'What the model is told to leave out when `ungiven_images` blocks a reply that is then retried.',
  'detect.hint.ungiven_links':
    'What the model is told to leave out when `ungiven_links` blocks a reply that is then retried.',
  'detect.hint.tool_leak':
    'What the model is told to leave out when `tool_leak` blocks a reply that is then retried.',
  'detect.hint.own':
    'What the model is told to leave out when a detector of your own that sets no hint blocks a reply. Takes {label}, the label of the detector.',
  'egress.refusal':
    'Shown to the user in place of a reply the egress check blocked, when it is set to refuse rather than retry.',
  'egress.refusal_cut':
    'Ends a reply the egress check blocked after the user already has part of it, when it is set to refuse. It follows that part with no space.',
  'egress.rejection':
    'Given to the model when a blocked reply is retried. Takes {found}: a line for each detector that matched, with its hint.',
  'egress.rejection_found':
    "A detector's line in the rejection when it can show what it matched. Takes {hint} and {matches}, the matched text in quotes.",
  'egress.hint_unscannable':
    'The line in the rejection when structured output could not be read for checking.',
  'egress.hint_provider_tool_leak':
    "The line in the rejection when a provider's built-in tool was passed the canary or the system instruction.",
  'thought.omitted_image':
    'Shown in a thought in place of an image from an address the model was not given. Start it with a space and leave out brackets, so it neither runs into nor opens a link.',
  'thought.omitted_link':
    'Shown in a thought in place of a link to an address the model was not given. Start it with a space and leave out brackets.',
  'thought.omitted_instructions':
    'Shown in a thought in place of the canary, words repeated from the system prompt, or the user-data markers.',
  'session.abandon_gated':
    'Told to the model when the user sends a new message instead of answering a step waiting for approval. Takes {tool}.',
  'session.gate_lapsed':
    'Told to the model when nobody answers a step waiting for approval before its time limit. Takes {tool}.',
  'session.tool_denied':
    'Told to the model when the user declines a step that needed approval. Takes {tool}.',
  'session.tool_aborted':
    'Told to the model when a step waiting to run is stopped before it runs. Takes {tool}.',
  'session.said_before_result':
    'Told to the model on a live call, after a tool result that arrives when the model has already spoken. Takes {said}, its words since the user last spoke.',
  'session.sign_in': 'Shown to the user when the agent needs them signed in to carry on.',
  'sign_in.link':
    'Sent to the user on a channel with no sign-in card, such as text messages or a call. Takes {service} and {link}, the secure page they sign in on.',
  'sign_in.pending':
    'Told to the model while a step waits for the user to sign in to a service. Takes {service}.',
  'sign_in.done':
    'Told to the model before the result of a call the user signed in for. Takes {service}.',
  'sign_in.declined':
    'Told to the model when the user chooses not to sign in to a service. Takes {service}.',
  'sign_in.expired':
    'Told to the model when the sign-in link expires before the user uses it. Takes {service}.',
  'sign_in.out_of_scope':
    'Told to the model when a service asks for more access than the tool declares, so no sign-in is offered. Takes {service}.',
  'session.provider_state_unowned': 'Unowned or unavailable provider checkpoint.',
  'session.conversation_unknown':
    'Shown to the user whose conversation the host no longer has, or whose saved conversation does not open in this session.',
  'session.full':
    "Shown to the user when the conversation's open work does not fit in what its session store holds.",
  'session.busy':
    'Shown to the user when the conversation could not be saved because other work on it was in the way.',
  'session.gate_expired':
    'Shown to the user who answers a step that is no longer waiting for approval.',
  'session.answers_closed':
    'Shown to the user who sends answers to questions the conversation no longer waits on.',
  'session.turn_ended': 'Shown to the user who tries to steer a reply that has already finished.',
  'session.reply_unreachable':
    'Shown to the user who stops or steers a reply that runs elsewhere, on a host that has no way to reach it.',
  'session.reply_lost':
    'Shown to the user whose reply lost the conversation before it was saved: a newer message took it over, or the reply could not keep its hold.',
  'session.send_interrupted':
    "The reason on a Not sent message that was still on its way when the page closed, once the page that opens next finds the host doesn't have it.",
  'session.gate_pending':
    'Shown to the user who sends a message while a step is still waiting for their approval.',
  'session.part_skipped':
    "Shown to the user when part of a reply didn't arrive, so it may be incomplete.",
  'session.app_outdated':
    'Shown to the user of an installed app so old that the host no longer speaks its wire version.',
  'live.session_ended': 'Shown to the user when a live call has ended.',
  'voice.unsupported': "Shown to the user when their browser can't record voice notes.",
  'voice.permission': 'Shown to the user when the browser was refused use of the microphone.',
  'voice.unavailable': "Shown to the user when the microphone can't be used just now.",
  'voice.failed': 'Shown to the user when a recording fails.',
  'voice.empty': 'Shown to the user when a recording captured nothing.',
  'stop.cancelled': 'Status on a reply or message the person stopped.',
  'stop.interrupted': 'Status on a Live reply the person spoke over.',
  'stop.length': 'Status on a reply the model ended at its output limit.',
  'stop.filtered':
    "Status on a reply the provider's content filter ended. A reply Theorem's own guardrails stopped shows its error or refusal instead.",
  'stop.provider_error': 'Status on a reply the provider ended with an error and no error message.',
  'stop.stream_incomplete': 'Status on a reply whose stream ended before the model finished.',
  'stop.step_limit': 'Status on a turn that made its last allowed model call and got no answer.',
  'stop.answer_missing':
    'Status on a turn whose model finished without calling the answer tool, with no repair left.',
  'composer.model': 'Title of the model picker beside the composer.',
  'composer.effort': 'Title of the effort picker beside the composer.',
  'ask.agent_decides':
    'Told to the model for an ask_user_question answer the user left to it ("You decide").',
  'ask.something_else':
    'Told to the model for an ask_user_question answer the user gave in their own words. Takes {text}.',
  'ask.hard': 'Told to the model for the options a constraint answer marks hard. Takes {options}.',
  'ask.soft': 'Told to the model for the options a constraint answer marks soft. Takes {options}.',
  'ask.files':
    'Told to the model for the photos and videos an upload answer holds: which files of the message they are, by number. Takes {count} and {files}.',
  'ask.scale':
    'Told to the model for a scale answer. Takes {value}, {stops}, {minLabel} and {maxLabel}.',
  'ask.date_range':
    'Told to the model for a date answer that spans days. Takes {start} and {end}, each YYYY-MM-DD.',
  'ask.skipped': 'Told to the model when the user skipped an ask_user_question card.',
  'ask.unknown_ref':
    'Told to the model when ask_user_question names an option by an id its resolver does not give. Takes {kind} and {id}.',
  'ask.kind_textarea':
    "What the model reads on ask_user_question's textarea question kind. Read when the tool registers, so a profile's labels do not change it.",
  'ask.kind_select':
    "What the model reads on ask_user_question's select question kind. Read when the tool registers, so a profile's labels do not change it.",
  'ask.kind_scale':
    "What the model reads on ask_user_question's scale question kind. Read when the tool registers, so a profile's labels do not change it.",
  'ask.kind_number':
    "What the model reads on ask_user_question's number question kind. Read when the tool registers, so a profile's labels do not change it.",
  'ask.kind_date':
    "What the model reads on ask_user_question's date question kind. Read when the tool registers, so a profile's labels do not change it.",
  'ask.kind_ranking':
    "What the model reads on ask_user_question's ranking question kind. Read when the tool registers, so a profile's labels do not change it.",
  'ask.kind_allocation':
    "What the model reads on ask_user_question's allocation question kind. Read when the tool registers, so a profile's labels do not change it.",
  'ask.kind_constraint_list':
    "What the model reads on ask_user_question's constraint_list question kind. Read when the tool registers, so a profile's labels do not change it.",
  'ask.kind_media_upload':
    "What the model reads on ask_user_question's media_upload question kind. Read when the tool registers, so a profile's labels do not change it.",
  'ask.written_option':
    "What the model reads on an option it writes in words. Read when the tool registers, so a profile's labels do not change it.",
  'ask.ref_option':
    "What the model reads on an option that names one of the host's objects by id, offered only with resolvers. Read when the tool registers, so a profile's labels do not change it.",
  'ask.questions_field':
    "What the model reads on ask_user_question's questions field. Read when the tool registers, so a profile's labels do not change it.",
  'ask.field_title':
    "What the model reads on the title field of the ask_user_question card. Read when the tool registers, so a profile's labels do not change it.",
  'ask.field_prompt':
    "What the model reads on the prompt field of the ask_user_question card. Read when the tool registers, so a profile's labels do not change it.",
  'ask.field_submit_label':
    "What the model reads on the submitLabel field of the ask_user_question card. Read when the tool registers, so a profile's labels do not change it.",
  'ask.field_question_id':
    "What the model reads on the id field of a question in ask_user_question. Read when the tool registers, so a profile's labels do not change it.",
  'ask.field_question_label':
    "What the model reads on the label field of a question in ask_user_question. Read when the tool registers, so a profile's labels do not change it.",
  'ask.field_question_description':
    "What the model reads on the description field of a question in ask_user_question. Read when the tool registers, so a profile's labels do not change it.",
  'ask.field_options':
    "What the model reads on the options field of a question in ask_user_question. Read when the tool registers, so a profile's labels do not change it.",
  'ask.field_option_id':
    "What the model reads on the id field of a written option in ask_user_question. Read when the tool registers, so a profile's labels do not change it.",
  'ask.field_option_label':
    "What the model reads on the label field of a written option in ask_user_question. Read when the tool registers, so a profile's labels do not change it.",
  'ask.field_option_description':
    "What the model reads on the description field of a written option in ask_user_question. Read when the tool registers, so a profile's labels do not change it.",
  'ask.field_ref':
    "What the model reads on the ref field of an option in ask_user_question. Read when the tool registers, so a profile's labels do not change it.",
  'ask.field_ref_kind':
    "What the model reads on the ref.kind field of an option in ask_user_question. Read when the tool registers, so a profile's labels do not change it.",
  'ask.field_ref_id':
    "What the model reads on the ref.id field of an option in ask_user_question. Read when the tool registers, so a profile's labels do not change it.",
  'ask.field_textarea_placeholder':
    "What the model reads on the placeholder field of a textarea question in ask_user_question. Read when the tool registers, so a profile's labels do not change it.",
  'ask.field_multiple':
    "What the model reads on the multiple field of a select question in ask_user_question. Read when the tool registers, so a profile's labels do not change it.",
  'ask.field_min_label':
    "What the model reads on the minLabel field of a scale question in ask_user_question. Read when the tool registers, so a profile's labels do not change it.",
  'ask.field_max_label':
    "What the model reads on the maxLabel field of a scale question in ask_user_question. Read when the tool registers, so a profile's labels do not change it.",
  'ask.field_number_min':
    "What the model reads on the min field of a number question in ask_user_question. Read when the tool registers, so a profile's labels do not change it.",
  'ask.field_number_max':
    "What the model reads on the max field of a number question in ask_user_question. Read when the tool registers, so a profile's labels do not change it.",
  'ask.field_number_step':
    "What the model reads on the step field of a number question in ask_user_question. Read when the tool registers, so a profile's labels do not change it.",
  'ask.field_number_placeholder':
    "What the model reads on the placeholder field of a number question in ask_user_question. Read when the tool registers, so a profile's labels do not change it.",
  'ask.field_date_min':
    "What the model reads on the min field of a date question in ask_user_question. Read when the tool registers, so a profile's labels do not change it.",
  'ask.field_date_max':
    "What the model reads on the max field of a date question in ask_user_question. Read when the tool registers, so a profile's labels do not change it.",
  'ask.field_range':
    "What the model reads on the range field of a date question in ask_user_question. Read when the tool registers, so a profile's labels do not change it.",
  'ask.field_total':
    "What the model reads on the total field of an allocation question in ask_user_question. Read when the tool registers, so a profile's labels do not change it.",
  'ask.field_allocation_step':
    "What the model reads on the step field of an allocation question in ask_user_question. Read when the tool registers, so a profile's labels do not change it.",
  'ask.field_slots':
    "What the model reads on the slots field of a media_upload question in ask_user_question. Read when the tool registers, so a profile's labels do not change it.",
  'ask.field_upload_min':
    "What the model reads on the min field of a media_upload question in ask_user_question. Read when the tool registers, so a profile's labels do not change it.",
  'ask.field_upload_max':
    "What the model reads on the max field of a media_upload question in ask_user_question. Read when the tool registers, so a profile's labels do not change it.",
  'ask.answer':
    'Told to the model for each answer of an ask_user_question card. Takes {question} and {answer}.',
  'tool.awaiting_user':
    'Told to the model when a tool is waiting on the user. Takes {kind} and {prompt}.',
  'tool.completed_hidden':
    'Told to the model in place of the result of a tool whose output is hidden from it.',
  'tool.media_not_kept':
    'Told to the model in place of a picture, a sound or a file a tool with keepsMedia: false returned, when the call is read again from its saved outcome. Takes {kind} (picture, sound, video or file) and {tool}.',
  'tool.t2_loader_needs_snapshot':
    'Told to the model when the T2 loader is called on a turn with no tool snapshot. Takes {tool}.',
  'tool.t2_loader_shape':
    'Told to the model when the T2 loader returns something other than { loaded: string[] }. Takes {tool}.',
  'tool.t2_loader_output_invalid':
    "Told to the model when the T2 loader's output fails its schema after promotion.",
  'tool.execution_uncertain':
    'Shown when a tool operation has no confirmed outcome and cannot execute again.',
  'tool.input_invalid': "Told to the model when a tool call's input fails the tool's input schema.",
  'tool.input_host_fields':
    'Told to the model when its call sends input fields marked exposeToModel: false, which the host fills. Takes {tool} and {fields}.',
  'tool.same_call':
    'Told to the model when tools.loopGuard.sameCall refuses a call that repeats one that failed, with no other tool having succeeded since. Takes {tool}.',
  'tool.failing':
    "Told to the model when tools.loopGuard.toolFailures refuses a tool that has failed in that many steps in a row. The tool is off the model's list by then, so this answers a call made from memory. Takes {tool} and {count}.",
  'tool.hook_failed':
    "Told to the model when a host hook threw before a tool call could start. The hook's own error goes to the host as hook_failed.",
  'tool.did_not_run':
    'Given by runTool and runToolStep for a call that never settled when the invoke gave no error of its own. Takes {tool}.',
  'tool.unreachable': 'Shown to the user when a tool call never reached its host. Takes {tool}.',
  'tool.input_invalid_after_mutate':
    "Told to the model when a tool call's input fails its schema after a guardrail changed it.",
  'tool.output_invalid_after_mutate':
    "Told to the model when a tool's output fails its schema after a guardrail changed it.",
  'tool.handler_no_output': "Told to the model when a tool's handler returns nothing.",
  'tool.page_no_answer':
    'Told to the model when a tool the page answers is run with no answer from the page. Takes {tool}.',
  'tool.page_timed_out': 'Told to the model when the page does not answer a tool call in time.',
  'tool.output_invalid': "Told to the model when a tool's output fails the tool's output schema.",
  'tool.not_loaded_t2':
    'Told to the model when it calls a T2 tool the T2 loader has not loaded yet. Takes {tool} and {loader}, the loader tool.',
  'tool.wait_unknown':
    "Told to the model when a call's pre_tool waitFor names calls that are not in its step. Takes {tool} and {calls}.",
  'tool.after_unknown':
    "Told to the model when a call's after field names tools with no other call in its step, as a call id sent in place of a tool name. Takes {tool} and {calls}.",
  'tool.wait_cycle':
    "Told to the model when a call's pre_tool waitFor names calls that cannot settle before it, because they wait for it or run after it. Takes {tool} and {calls}.",
  'tool.background_field':
    "What the model reads on the background field of a tool that sets registerTool.background to ask. Read when the tool registers, so a profile's labels do not change it.",
  'tool.background_started':
    'Told to the model when a call goes on after its reply: the call runs in the background and its result comes later. Takes {tool}.',
  'tool.late_result':
    'Put in front of a tool call result that a host gives from runTurn.lateResults. Takes {tool}.',
  'tool.after_field':
    "What the model reads on the after field of a tool that sets registerTool.after. Read when the tool registers, so a profile's labels do not change it.",
  'tool.replaces_field':
    "What the model reads on the replaces field of a tool that names input fields in registerTool.clientRenderable. Read when the tool registers, so a profile's labels do not change it.",
  'tool.replaces_unknown':
    'Told to the model when a call asks to replace something this tool did not make in this reply. Takes {tool} and {number}.',
  'tool.renderable_number':
    'Put after the result of a call that showed the person something the model can replace. Takes {tool} and {number}.',
  'tool.not_visible':
    'Told to the model when it calls a tool it cannot see this turn. Takes {tool}.',
  'tool.builtin_not_enabled':
    'Told to the model when it calls a provider builtin not turned on this turn. Takes {tool}.',
  'tool.provider_native':
    'Told to the model when the kernel is asked to run a provider builtin, which the provider runs itself. Takes {tool}.',
  'tool.not_registered':
    'Told to the model when it calls a tool that was never registered. Takes {tool}.',
  'tool.builtin_needs_snapshot':
    'Told to the model when a provider builtin is called on a turn with no tool snapshot. Takes {tool}.',
  'tool.not_allowed':
    "Told to the model when it calls a tool the profile's allow list leaves out. Takes {tool} and {profile}.",
  'tool.not_eligible':
    "Told to the model when it calls a tool that is not eligible on this turn's path. Takes {tool}.",
  'tool.not_offered':
    "Told to the model when it calls a tool on the last step that turnBehaviour.atStepLimit 'answer' leaves without tools. Takes {tool}.",
  'tool.unsupported_type':
    'Told to the model when a tool has a type the kernel cannot run. Takes {tool}.',
  'tool.agent_call_limit':
    "Told to the model when it calls an agent tool more times this turn than the tool's maxCallsPerTurn. Takes {tool}.",
  'tool.agent_failed':
    'Told to the model when the agent an agent tool runs ends without a reply. Takes {tool}.',
  'tool.activity_failed':
    "Shown in the transcript for a failed call when its tool has no failed label. Takes {tool}, the tool's name in words.",
};
