// "Ask only": the person wants an answer and no change. The server gives the model no way to call a tool, and the reply is also
// stripped here, so a block the model writes anyway can never reach the project or be offered as SQL to run.

export const ASK_ONLY_RULE = '\n\n━━━ ASK ONLY ━━━\nThe person asked for an answer, not a change. Change nothing: no file or edit blocks, no SQL to run. Answer in plain words. If their words ask for a change, never write that you will make it or have made it: the app already shows them that nothing was changed, so do not say that again: say what you would do, and that they can turn Ask only off and send it again to have it done. Otherwise just answer.'

/** The rule, added after the person's own words (or after their attachments). */
export function withAskOnlyRule<T>(content: string | T[]): string | (T | { type: 'text'; text: string })[] {
  return typeof content === 'string' ? content + ASK_ONLY_RULE : [...content, { type: 'text' as const, text: ASK_ONLY_RULE }]
}

/** The answer with the app's own "nothing was changed" line in front, unless the model already opened by saying so. */
export const withNothingChangedNote = (note: string, answer: string) =>
  /^\W*(ask only is on|nothing (was|has been) changed)/i.test(answer) ? answer : `${note}\n\n${answer}`

export function answerOnly(reply: string): string {
  return reply
    .replace(/<(file|edit)\b[\s\S]*?(<\/\1>|$)/g, '')
    .replace(/\/\*[^*]*SQL TO RUN IN SUPABASE[\s\S]*?(\*\/|$)/gi, '')
    .replace(/\n{3,}/g, '\n\n')
}
