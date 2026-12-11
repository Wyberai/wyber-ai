// Searching the text of every project file from the file panel.

export interface SearchHit { path: string; line: number; text: string }

/** Lines that contain the query (case-insensitive), in file order, at most `max`. A query shorter than 2 characters finds nothing. */
export function searchFiles(files: Record<string, { content?: string }>, query: string, max = 60): SearchHit[] {
  const q = query.trim().toLowerCase();
  if (q.length < 2) return [];
  const hits: SearchHit[] = [];
  for (const path of Object.keys(files).sort()) {
    const content = files[path]?.content;
    if (!content) continue;
    const lines = content.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].toLowerCase().includes(q)) {
        hits.push({ path, line: i + 1, text: lines[i].trim().slice(0, 140) });
        if (hits.length >= max) return hits;
      }
    }
  }
  return hits;
}
