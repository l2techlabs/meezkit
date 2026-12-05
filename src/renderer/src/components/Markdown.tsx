import type { ReactNode } from 'react'
import { stripMarkup } from '@shared/text'

// A deliberately small Markdown renderer for release notes. It builds React
// elements directly (never innerHTML), so notes fetched from the internet
// can't inject markup or scripts. Supports headings, lists, code blocks,
// paragraphs, `code`, **bold** and links — enough for GitHub release notes.

const INLINE = /(`[^`]+`)|(\*\*[^*]+\*\*)|\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)|(https?:\/\/[^\s)<]+)/g

function Link({ href, children }: { href: string; children: ReactNode }): ReactNode {
  return (
    <a href={href} target="_blank" rel="noreferrer" className="text-accent hover:underline dark:text-violet-300">
      {children}
    </a>
  )
}

function inline(text: string, keyBase: string): ReactNode[] {
  const out: ReactNode[] = []
  let last = 0
  let i = 0
  for (const m of text.matchAll(INLINE)) {
    if (m.index! > last) out.push(text.slice(last, m.index))
    const key = `${keyBase}-${i++}`
    if (m[1]) {
      out.push(
        <code key={key} className="rounded bg-black/6 px-1 font-mono text-[0.92em] dark:bg-white/10">
          {m[1].slice(1, -1)}
        </code>
      )
    } else if (m[2]) {
      out.push(<strong key={key}>{m[2].slice(2, -2)}</strong>)
    } else if (m[3]) {
      out.push(
        <Link key={key} href={m[4]}>
          {inline(m[3], key)}
        </Link>
      )
    } else if (m[5]) {
      out.push(
        <Link key={key} href={m[5]}>
          {m[5]}
        </Link>
      )
    }
    last = m.index! + m[0].length
  }
  if (last < text.length) out.push(text.slice(last))
  return out
}

const clean = stripMarkup

export function Markdown({ source }: { source: string }): ReactNode {
  const blocks: ReactNode[] = []
  const lines = source.replace(/\r\n/g, '\n').split('\n')
  let para: string[] = []
  let list: { depth: number; text: string }[] = []

  const flushPara = (): void => {
    if (!para.length) return
    const k = `p${blocks.length}`
    blocks.push(
      <p key={k} className="my-2">
        {inline(para.join(' '), k)}
      </p>
    )
    para = []
  }
  const flushList = (): void => {
    if (!list.length) return
    const k = `l${blocks.length}`
    blocks.push(
      <ul key={k} className="my-2 space-y-1">
        {list.map((item, i) => (
          <li key={i} className="flex gap-2" style={{ paddingLeft: item.depth * 14 }}>
            <span className="mt-[0.55em] size-1 shrink-0 rounded-full bg-neutral-400" />
            <span className="min-w-0">{inline(item.text, `${k}-${i}`)}</span>
          </li>
        ))}
      </ul>
    )
    list = []
  }

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i]
    if (raw.trimStart().startsWith('```')) {
      flushPara()
      flushList()
      const code: string[] = []
      while (++i < lines.length && !lines[i].trimStart().startsWith('```')) code.push(lines[i])
      blocks.push(
        <pre
          key={`c${blocks.length}`}
          className="selectable my-2 overflow-x-auto rounded-md bg-black/6 p-2.5 font-mono text-[11px] dark:bg-black/40"
        >
          {code.join('\n')}
        </pre>
      )
      continue
    }

    const line = clean(raw)
    const heading = line.match(/^(#{1,6})\s+(.*)$/)
    const item = line.match(/^(\s*)(?:[-*+]|\d+[.)])\s+(.*)$/)

    if (!line.trim()) {
      flushPara()
      flushList()
    } else if (heading) {
      flushPara()
      flushList()
      const k = `h${blocks.length}`
      blocks.push(
        <div key={k} className={heading[1].length <= 2 ? 'mt-4 mb-1 text-[14px] font-semibold' : 'mt-3 mb-1 font-semibold'}>
          {inline(heading[2], k)}
        </div>
      )
    } else if (item) {
      flushPara()
      list.push({ depth: Math.min(Math.floor(item[1].length / 2), 4), text: item[2] })
    } else if (/^\s*(-{3,}|\*{3,})\s*$/.test(line)) {
      flushPara()
      flushList()
      blocks.push(<hr key={`r${blocks.length}`} className="my-3 border-black/10 dark:border-white/10" />)
    } else {
      flushList()
      para.push(line.trim())
    }
  }
  flushPara()
  flushList()

  return <div className="selectable text-[12.5px] leading-relaxed text-neutral-700 dark:text-neutral-300">{blocks}</div>
}
