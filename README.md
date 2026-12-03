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

| id                 | What it does                                                                                                                                                                                                                     |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `channel-icons`    | Right-click a channel in the sidebar → "Set channel icon…": an emoji from Slack's picker replaces the channel's `#` in the sidebar and in the header                                                                             |
| `copy-as-markdown` | "More actions" (⋮) of a message → "Copy as Markdown" / "Copy thread as Markdown"; "⋮" of the thread pane → "Copy thread as Markdown". With `selectionCopy`, Ctrl+C on text selected in messages copies Markdown too              |
| `llm-corrector`    | Holds `chat.postMessage` / `files.share` / `chat.update` requests and runs the message text through an LLM via the local [slack-llm-corrector](file:///C:/_/slack-llm-corrector) server to fix spelling, grammar and punctuation |
| `middle-click`     | A middle click on a clickable element (channel, link, user name, …) acts as Ctrl+click (Cmd+click on macOS), e.g. opens it in a new window                                                                                       |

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

- The module patches `XMLHttpRequest` (Slack's API client sends `multipart/form-data`
  through it) and `fetch`. A request to one of `methods` is held: the `blocks` field
  (rich_text JSON) goes to the server, and the request leaves with the corrected blocks.
- The blocks go to the server as text with a small markup (see `markup.ts`): mentions,
  emoji, inline code and other elements become `<x id="N"/>` placeholders that must come
  back unchanged, bold/italic/strike/underline and links become tags, several paragraphs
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

## How it works

- `src/main.ts` is the entry point: it calls `setup(options)` for every enabled module and
  writes the ids of the running modules to `<html data-smt-modules="...">`.
- `src/core/` holds shared helpers (DOM, logger, menu items, module type).
- `src/modules/<id>/` is a module. Its `index.ts` exports `defineModule({ title, setup })`.
- At build time, module CSS (`src/modules/<id>/*.css`) is wrapped in
  `:root[data-smt-modules~="<id>"]` (a PostCSS plugin in `vite.config.ts`), so styles of a
  disabled module are present in `style.css` but match nothing. A selector that starts
  with `:root` or `html` gets the condition on the root itself.

Debugging from Slack's DevTools: `window.slackModToys` (settings and running modules),
`window.slackChannelIcons.list()` / `.clear()`, `window.slackCopyAsMarkdown.message(el)` /
`.thread(el)` / `.selection()`.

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
