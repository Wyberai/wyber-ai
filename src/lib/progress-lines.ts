// What the chat shows while a build is running. A build of a few files shows its steps as they happen. A big build, which now includes the
// whole launch kit (about 40 files), shows ONE line with the number of files so far, never a line per file.

/** Builds with more files than this show a single counter line. */
export const COMPACT_ABOVE = 5

export function compactProgress(steps: string[], fileCount: number, counterText: (n: number) => string): string[] {
  if (fileCount <= COMPACT_ABOVE) return steps
  return [counterText(fileCount)]
}
