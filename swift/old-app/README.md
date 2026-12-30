# Keep installed apps working

This page is for a contributor who changes a wire schema, a route, or what the server sends. It tells you which changes are safe for apps that are already installed.

An iPhone app stays installed for months. The app that ships today must work with the server of a later day. `swift/old-app/v1/` holds the app of wire version 1, and `tests/old-app/` runs it against the code as it is now.

## Run the check

```bash
deno test -A tests/old-app/
```

If a change breaks an installed app, a test fails. The failure names the message, the field, and the change:

```text
This change breaks the installed apps of wire version 1: the schemas changed.
  ChatLine (the app reads it) (type=done).traceparent: the field is gone
Keep what the app knows, and add beside it. The rule is in swift/old-app/README.md.
```

## Which changes are safe

| Change | In a request | In a reply |
| --- | --- | --- |
| Add an optional field | Safe | Safe. The app leaves the field out |
| Add a required field | Breaks | Safe. The app leaves the field out |
| Add a word to a list of words | Safe | Safe in a saved conversation. In a line of a stream, safe only where the field is optional |
| Add a kind of block or part | Safe | Safe. The app leaves the block or part out |
| Add a kind of session event, evidence, tool event or gate | Does not apply | Breaks. The app drops the line |
| Add a type of profile | Does not apply | Breaks. The app cannot show the profile |
| Add a type of line to a chat reply | Does not apply | Safe. The app leaves the line out |
| Add a route | Safe | Does not apply |
| Remove or rename a field, a word, a kind, or a route | Breaks | Breaks |
| Make an optional field required | Breaks | Safe |
| Make a required field optional | Safe | Breaks |
| Change the type of a field | Breaks | Breaks |
| Lower a limit, such as the length of a text | Breaks | Safe |
| Raise a limit | Safe | Breaks |

"Breaks" has two forms. In a whole reply, such as a saved conversation, the app shows none of it. In a stream, the app drops the line.

A new label key that only the model reads does not go to the app. Add it to `MODEL_LABEL_KEYS` in `src/guardrails/labels.ts`. Then no error can name it.

"The app leaves it out" means that the person does not see the new part. If they must see it, send something the app knows beside it.

The last test in `tests/old-app/old-app.test.ts` counts these cases for version 1. `lost` is the number of places where an addition breaks the app.

## Make a change that breaks

1. Add the new field, word, or route beside the old one. Keep the old one.
2. Send the old form until no installed app needs it.
3. When no installed app needs the old form, raise `WIRE_VERSION` in `web/src/client/wire-version.ts`.
4. Keep the app of the new version:

   ```bash
   deno run -A tests/old-app/freeze.ts
   ```

5. Raise `OLDEST_WIRE_VERSION` to the same number. The check now leaves out the older versions.
6. Remove the old form.

Warning: step 5 shuts out each older app. The server refuses it. Its users see the label `session.app_outdated` and must update.

A new `WIRE_VERSION` alone does not let the change pass. The check runs each version from `OLDEST_WIRE_VERSION` on.

Do not edit the files in `v1/built/`. They are the installed app. You can replace them only before the first app with that version ships: delete `v1/`, then run the command in step 4.

## What the check does not cover

- It runs the TypeScript client from inside the app. It does not run Swift.
- It checks each live message by itself. It does not open a live call.
- It does not steer or stop a reply that is running. It sends both after the reply ends.
- It leaves out a sample that a custom rule refuses, such as a date that is not real.
- It has no schema for the replies of a decision, an embedding, or a host profile. It runs one example of each.
- It cannot see a change of meaning. If a field keeps its name and type but means something else, no test fails.
