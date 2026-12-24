/** A line that starts a list item ("(a) …", "1. …", "a) …", "- …", "* …"): it starts on its own line. */
const LIST_ITEM = /^(\(\w{1,3}\)|\d{1,2}\.|[a-z]\)|[-*•])\s/;
/** One of a list of copyright holders, or "All rights reserved.": never the rest of the line above it. */
const HOLDER = /^(Copyright\s+(\([cC]\)|©|\d{4})|©|All rights reserved)/;
/**
 * Lines that are laid out, not written: a rule under a title, a library with its version
 * ("androidx.core:core 1.18.0 (Google Play build only)", "…:billing 9.1.0: AndroidX…"), a table row (words set apart by three or more spaces) and a
 * commented block ("# …", "| …", "> …"). They keep their line and nothing is joined to them.
 */
const LAID_OUT = /^[-=_*~#+.]{3,}$|^\S+ \d[\w.+-]*($| \(|,|:)|\S {3,}\S|^[#|>]/;
/** A line that ends in a colon announces what follows (a list, a library's parts): the next line starts anew. */
const ANNOUNCES = /:$/;
/** A line shorter than this was ended by its author (a title, a paragraph's last line), not by the file's wrap. */
const WRAPPED_FROM = 40;

/**
 * A licence text as the screen shows it (M-002): the files are wrapped at 70 to 80 columns and
 * indented for a terminal, and a phone wrapped each of those lines again, which left short
 * ragged lines and stray indents. Lines the file's own wrap broke are joined back into their
 * paragraph and the indent is dropped, so the text flows to the card's width. Only white space
 * changes: every word stays, in order. Blank lines, titles, copyright lines, list items and
 * laid-out lines keep their own lines; where a break is in doubt it stays. The bundled
 * notices.json keeps each text as its author wrote it.
 */
export const flowLicenceText = (text: string): string => {
  const out: string[] = [];
  // The line before, when more text may be joined to it.
  let open: string | null = null;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    const last = out.length - 1;
    if (line === '') {
      // One blank line between paragraphs, none at the start.
      if (last >= 0 && out[last] !== '') {
        out.push('');
      }
      open = null;
      continue;
    }
    const laidOut = LAID_OUT.test(line);
    if (open !== null && open.length >= WRAPPED_FROM && !laidOut && !LIST_ITEM.test(line) && !HOLDER.test(line)) {
      out[last] = `${out[last]} ${line}`;
    } else {
      out.push(line);
    }
    open = laidOut || ANNOUNCES.test(line) ? null : line;
  }
  while (out.length > 0 && out[out.length - 1] === '') {
    out.pop();
  }
  return out.join('\n');
};
