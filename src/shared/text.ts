/**
 * Drops raw HTML tags from release-note text and undoes Markdown backslash escapes.
 * Tags are removed repeatedly so nested fragments like `<<b>script>` can't survive,
 * while plain comparisons such as "a < b and c > d" are kept.
 */
export function stripMarkup(s: string): string {
  let text = s
  for (let prev = ''; prev !== text; ) {
    prev = text
    text = text.replace(/<\/?[A-Za-z!][^<>]*>/g, '')
  }
  return text.replace(/\\([\\[\]*_`#()-])/g, '$1')
}
