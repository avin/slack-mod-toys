# slack-mod-toys

Modular tweaks for the Slack desktop client. They are built into `script.js` and
`style.css`, which [slack-mod](https://github.com/avin/slack-mod) injects into the client
on startup.

The project lives in `slack/injection/injection-app` and always builds one level up, into
`slack/injection/`. It has no `dist` folder of its own.

## Commands

```sh
npm install
npm run dev     # rebuild on every change (with an inline sourcemap)
npm run build   # one-off build
npm run check   # typecheck + oxlint + oxfmt check
npm run format  # oxfmt
```

On commit, a pre-commit hook (husky + lint-staged) runs `oxlint --fix` and `oxfmt` on the
staged files, adds the fixes to the commit and runs `tsc --noEmit`. The commit fails if
errors remain that could not be fixed automatically.

slack-mod (v1.3.0+) picks up rebuilt files on its own and injects them into every Slack
window, so after a rebuild just reload a window with Ctrl+R. Older slack-mod versions read
the files only when Slack starts and need a Slack restart.

## Settings

Modules are switched on and off in [`src/settings.ts`](src/settings.ts):

```ts
export const settings: Settings = {
  'channel-icons': {
    enabled: true,
  },
};
```

Every module is always in the bundle; `enabled` only decides whether it runs. The
`settings` object comes first in the built `script.js`, so it can be edited there too, but
the next build overwrites the edit.

## Modules

| id                 | What it does                                                                                                                                                                                                                      |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `channel-icons`    | Right-click a channel in the sidebar → "Set channel icon…": an emoji from Slack's picker replaces the channel's `#` in the sidebar and in the header                                                                              |
| `copy-as-markdown` | "More actions" (⋮) of a message → "Copy as Markdown" / "Copy thread as Markdown"; "⋮" of the thread pane → "Copy thread as Markdown". With `selectionCopy`, Ctrl+C on text selected in messages copies Markdown too               |
| `llm-corrector`    | Holds `chat.postMessage` / `files.share` / `chat.update` requests and runs the message text through an LLM via the local [slack-llm-corrector](file:///C:/_/slack-llm-corrector) server to fix spelling, grammar and punctuation  |
| `middle-click`     | A middle click on a clickable element (channel, link, user name, …) acts as Ctrl+click (Cmd+click on macOS), e.g. opens it in a new window                                                                                        |
| `quote-selection`  | Text selected in a message gets "Quote", arrow and "@" buttons above it: the selection goes into the message box as a quote, on its own, under a link back to the original message, or under a mention of its author and the link |
| `user-avatars`     | Right-click a user's avatar or name (or a DM in the sidebar) → "Set custom avatar…": a picture from a file replaces that user's avatar everywhere, whatever they set later                                                        |

### copy-as-markdown

Options in `src/settings.ts`:

- `header`: `'author-time'` (`**Name** · 2026-12-02 14:03`), `'author'` or `'none'`: the
  header of each message in a copied thread or a selection across messages. A single
  message is copied without one.
- `emoji`: `'unicode'` (👍) or `'shortcode'` (`:+1:`). Custom emoji are always shortcodes.
- `selectionCopy`: Ctrl+C on text selected in messages puts Markdown into `text/plain` and
  `text/markdown`. Slack's own rich formats stay, so pasting back into Slack keeps the
  formatting. Set it to `false` if copying misbehaves; the menu items keep working.

Links come out as `[text](url)`, or as the bare full URL when the text is the URL itself,
including URLs that Slack shortens on screen. "(edited)" and link previews are dropped.
"Copy thread" opens the thread pane when needed and scrolls through it from the root down,
because Slack keeps only the visible messages of a long thread in the DOM and loads older
replies in batches.

### llm-corrector

Needs the slack-llm-corrector server (`C:\_\slack-llm-corrector`, a separate Go project)
running; the model, prompt and API settings live in its `config.yaml`. Options in
`src/settings.ts`:

- `serverUrl`: address of the server, `http://127.0.0.1:8787` by default.
- `methods`: Slack API methods whose `blocks` are corrected: `chat.postMessage`,
  `files.share` (a message with attached files: Slack uploads the files first and sends
  the text with them through this method) and `chat.update` (editing) by default.
- `timeoutMs`: how long to wait for the server before sending the message as written.
- `skipPrefix`: `'!'` by default: `! text` is sent as `text` without correction. An empty
  string turns it off.

How it works:

- The module adds a rule to the shared request interceptor (`src/core/requests.ts`, which
  patches `XMLHttpRequest`, through which Slack's API client sends `multipart/form-data`,
  and `fetch`). A request to one of `methods` is held: the `blocks` field (rich_text
  JSON) goes to the server, and the request leaves with the corrected blocks.
- The blocks go to the server as text with a small markup (see `markup.ts`): mentions,
  emoji, inline code, links to Slack messages (like the "Ранее писали" of
  quote-selection) and other elements become `<x id="N"/>` placeholders that must come
  back unchanged, bold/italic/strike/underline and other links become tags, several paragraphs
  or list items become `<p>…</p>`.
- Quotes and code never reach the LLM, not even as text: quote and code blocks are left
  out, inline code becomes a placeholder. Passwords and the like are safe there.
- Slack shows the message right away with the original text; the corrected text comes
  back from Slack's server.
- If the server fails, times out or the model breaks the markup, the message goes out as
  written and a red note at the bottom says so.
- Messages without letters (only emoji, links, code) go out without a request.
- A message that starts with `skipPrefix` and whitespace (`! text`) goes out without
  correction, with the prefix removed; it works for edits too. `!text` and a lone `!`
  are not the prefix.

Debugging from DevTools: `window.slackLlmCorrector.toggle()` switches it off and on (kept
in localStorage), `.last` holds the last correction, `.correct(blocks)` runs the
correction on a `blocks` array without sending anything.

### quote-selection

Options in `src/settings.ts`:

- `buttonLabel`: text of the first button, `'Цитировать'` by default. It inserts the
  quote on its own, without a header.
- `label`: text of the link to the original message that the second button (an arrow
  icon) puts above the quote, `'Ранее писали'` by default; it is also the button's
  tooltip. An empty string leaves the button out.
- `mentionButtonLabel`: text of the third button, `'@'` by default. It quotes
  under `@Author mentionLabel:`, with a real mention of the author (who gets notified).
  An empty string leaves the button out.
- `mentionLabel`: text of the link after the mention, `'ранее писал'` by default.

How it works:

- After a mouse selection (or Shift+arrows) inside the text of one message, the buttons
  appear above the end of the selection and follow it when the list scrolls. They go
  away when the selection is gone, on Escape and when the window loses focus. A selection
  across several messages gets no buttons.
- The author is the one shown above the message; a follow-up message without a name
  takes the author of the closest message above with one. Without an author the third
  button quotes like the second one.
- The quote goes to the message box next to the message: the thread's for a message in
  the thread pane, the channel's otherwise. In the Threads view, where every thread has
  its own message box, it is the closest box below the message: its thread's. It is added after any text already there,
  followed by an empty line with the cursor on it.
- The selection is converted by Slack's own paste conversion (Quill `clipboard.convert`),
  so mentions, emoji, links and inline formatting stay. Every line becomes a quote line;
  lists and code blocks turn into plain quote lines. "(edited)" is dropped.
- The link is the message's permalink (the one its time points to), so a click jumps to
  the message, in its thread for a reply.
- Slack previews a message link with a card of the whole message, which would repeat the
  quote. The client sends the links to preview in the `unfurl` field of
  `chat.postMessage` (and `chat.update`, `chat.scheduleMessage`, `files.share`); the
  module drops from it every message link whose text is `label` or `mentionLabel`.
  Previews of other links stay. The card still shows under the message box until the
  message is sent. llm-corrector never changes the text of these links: it keeps links
  to Slack messages away from the LLM.

### user-avatars

- The picture is center-cropped to a square, shrunk to a 128×128 JPEG (transparent
  parts turn white) and kept in localStorage as a data URL, around 10 KB per user.
- Avatars are replaced by a generated stylesheet: every `<img>` from
  `ca.slack-edge.com/<team>-<user>-<hash>-<size>` with the user's id gets
  `content: url(<picture>)`. The id stays in the URL when the user changes their picture,
  so the custom one keeps showing. The same picture is used at every size, scaled down in
  messages and up where Slack shows an avatar larger than 128 px.
- Pictures that Slack loads from other hosts (`avatars.slack-edge.com`, used for apps and
  bots) are not replaced.
- "Change custom avatar…" and "Remove custom avatar" appear in the same menu once a user
  has one. To keep a user's current picture, save it from their profile and set that file.

## How it works

- `src/main.ts` is the entry point: it calls `setup(options)` for every enabled module and
  writes the ids of the running modules to `<html data-smt-modules="...">`.
- `src/core/` holds shared helpers (DOM, logger, menu items, module type) and the request
  interceptor (`requests.ts`): modules add rules with `addRequestRule`, every matching
  rule runs in turn on the request body before it leaves.
- `src/modules/<id>/` is a module. Its `index.ts` exports `defineModule({ title, setup })`.
- At build time, module CSS (`src/modules/<id>/*.css`) is wrapped in
  `:root[data-smt-modules~="<id>"]` (a PostCSS plugin in `vite.config.ts`), so styles of a
  disabled module are present in `style.css` but match nothing. A selector that starts
  with `:root` or `html` gets the condition on the root itself.

Debugging from Slack's DevTools: `window.slackModToys` (settings and running modules),
`window.slackChannelIcons.list()` / `.clear()`, `window.slackUserAvatars.list()` /
`.remove(userId)` / `.clear()`, `window.slackCopyAsMarkdown.message(el)` /
`.thread(el)` / `.selection()`, `window.slackQuoteSelection.selected()` / `.quote()`.

## Adding a module

1. Create `src/modules/<id>/index.ts`:

   ```ts
   import { defineModule } from '../../core/module';
   import './style.css';

   export default defineModule<{ delayMs: number }>({
     title: 'My module',
     setup({ delayMs }) {
       // attach listeners, observers, etc.
     },
   });
   ```

2. Add it to `src/modules/index.ts` under a key equal to its folder name: the key scopes
   the module's CSS.
3. Add `'<id>': { enabled: true, delayMs: 300 }` to `src/settings.ts`. TypeScript reports a
   missing module or mismatched options.

Rules:

- Everything in the repository is in English: code, comments, docs and commit messages.
- A disabled module does nothing: no side effects at the top level of its files,
  everything starts from `setup`.
- `src/settings.ts` imports types only, otherwise the settings object stops being first in
  `script.js`.
- `build.emptyOutDir` must stay `false`: `outDir` is the parent folder, which also contains
  this project.
