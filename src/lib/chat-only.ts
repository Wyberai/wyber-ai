// "Ask only": the person wants an answer and no change. The server gives the model no way to call a tool, and the reply is also
// stripped here, so a block the model writes anyway can never reach the project or be offered as SQL to run.

export const ASK_ONLY_RULE = '\n\n━━━ ASK ONLY ━━━\nThe person asked for an answer, not a change. Change nothing: no file or edit blocks, no SQL to run. Answer in plain words. Say that nothing was changed only if it helps, and that they can turn Ask only off to have it built.'

export function answerOnly(reply: string): string {
  return reply
    .replace(/<(file|edit)\b[\s\S]*?(<\/\1>|$)/g, '')
    .replace(/\/\*[^*]*SQL TO RUN IN SUPABASE[\s\S]*?(\*\/|$)/gi, '')
    .replace(/\n{3,}/g, '\n\n')
}
