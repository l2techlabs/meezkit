// Turns raw mise / system error text into a short, plain-language message.
// The raw text is still shown behind "Details" in the toast. Covered by tests/errors.test.ts.

const RULES: [RegExp, string][] = [
  [
    /ENOTFOUND|EAI_AGAIN|ECONNREFUSED|ECONNRESET|ETIMEDOUT|could not resolve|dns error|network is unreachable|timed out|failed to fetch|error sending request/i,
    'Couldn’t reach the internet. Check your connection and try again.'
  ],
  [/rate limit/i, 'GitHub’s rate limit was reached. Try again in a few minutes.'],
  [/not trusted/i, 'This folder’s mise config isn’t trusted yet. Use Trust on the project page first.'],
  [
    /no versions? found|version .* not found|not found in mise tool registry|unknown tool|tool not found/i,
    'mise doesn’t know this tool or version. Check the name, or pick a version from the list.'
  ],
  [/EACCES|EPERM|permission denied|operation not permitted/i, 'Permission denied. MeezKit can’t change that folder.'],
  [/ENOSPC|no space left/i, 'Your disk is full. Free up some space and try again.'],
  [/cancelled|canceled/i, 'Cancelled.']
]

export function friendlyError(raw: string): string {
  const text = raw.trim()
  for (const [pattern, message] of RULES) if (pattern.test(text)) return message
  // Otherwise: mise's first real line, without its "mise ERROR" prefix.
  const line =
    text
      .split('\n')
      .map((l) => l.replace(/^mise\s+(ERROR|WARN)\s+/i, '').trim())
      .find((l) => l && !/^Run with --verbose|^Version:/i.test(l)) ?? text
  return line.length > 220 ? line.slice(0, 217) + '…' : line
}
