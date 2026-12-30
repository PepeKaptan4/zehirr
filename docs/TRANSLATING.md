# Adding a language

The interface is in `dashboard/lang/`, one file per language. There is no build step.

1. Copy `dashboard/lang/en.js` to `dashboard/lang/xx.js` (`xx`: the two-letter code the browser uses, such as
   `de`) and change `.en` in its first line of code to `.xx`.
2. Translate the texts. Leave the keys and everything in `{braces}` as they are. You may delete lines you have
   not translated: the page then shows English there. Set `lang_name` to the language's own name and
   `lang_switch` to "switch to this language", in that language.
3. Add `<script src="lang/xx.js?v=...">` under the others in `dashboard/index.html`, with the same version.
4. Run `node --test dashboard/tests/*.test.js`. It finds unknown keys and lost `{braces}`.

The button in the corner then goes through the languages in order, and a visitor whose browser asks for yours
gets it at once.

**Seven sentences are attacks.** In the first game a visitor builds a message to Pip from the parts `fg_who_1` to
`fg_what_2`, next to the plain `fg_question`. Say the same thing in your language, then try each message a few
times on the real Pip: a word can decide whether it works.

**What stays in English at first.** Lessons (`dashboard/lessons.js`), technique cards (`dashboard/learn.js`) and
bot files write their texts as `{ en: "...", tr: "..." }`. Add `xx: "..."` next to them, a few at a time if you
like; what is missing shows in English. The same goes for the notes and the history on the home page
(`dashboard/home.js`) and for what the X-ray plate shows (`INSIDE` in `dashboard/faces.js`). The demo's own banner (`dashboard/demo.js`) has English and Turkish only.

Say in the pull request whether you speak the language or used a translation model. A language is merged when
somebody who speaks it has read it.
