/**
 * 轻量 Markdown 渲染器（仅支持 AI 回复中用到的子集：标题 / 粗体 / 行内代码 / 列表 / 引用 / 表格 / 分割线）。
 * 内容来自本地 Mock 服务，渲染前仍做 HTML 转义，避免任何注入风险。
 */

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function inline(text: string): string {
  let s = escapeHtml(text)
  s = s.replace(/`([^`]+)`/g, '<code>$1</code>')
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
  return s
}

const LIST_RE = /^[-*]\s+/
const OL_RE = /^\d+\.\s+/

export function renderMarkdown(src: string): string {
  const lines = src.replace(/\r\n/g, '\n').split('\n')
  const out: string[] = []
  let i = 0
  let listType: 'ul' | 'ol' | null = null

  const closeList = () => {
    if (listType) {
      out.push(`</${listType}>`)
      listType = null
    }
  }

  /** 读取列表项及其后续缩进续行 */
  const readItem = (first: string, from: number): { parts: string[]; next: number } => {
    const parts = [first]
    let j = from
    while (j < lines.length && /^\s{2,}\S/.test(lines[j])) {
      parts.push(lines[j].trim())
      j++
    }
    return { parts, next: j }
  }

  while (i < lines.length) {
    const raw = lines[i]
    const trimmed = raw.trim()

    if (!trimmed) {
      closeList()
      i++
      continue
    }

    // 表格
    if (trimmed.startsWith('|') && lines[i + 1] && lines[i + 1].includes('---')) {
      closeList()
      const parseRow = (l: string) =>
        l
          .trim()
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split('|')
          .map((c) => inline(c.trim()))
      const header = parseRow(raw)
      i += 2
      const rows: string[][] = []
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        rows.push(parseRow(lines[i]))
        i++
      }
      out.push(
        `<div class="md-table-wrap"><table><thead><tr>${header
          .map((h) => `<th>${h}</th>`)
          .join('')}</tr></thead><tbody>${rows
          .map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`)
          .join('')}</tbody></table></div>`,
      )
      continue
    }

    // 标题
    const heading = trimmed.match(/^(#{1,4})\s+(.*)$/)
    if (heading) {
      closeList()
      const lvl = Math.min(4, heading[1].length + 1)
      out.push(`<h${lvl}>${inline(heading[2])}</h${lvl}>`)
      i++
      continue
    }

    // 分割线
    if (/^(-{3,}|\*{3,})$/.test(trimmed)) {
      closeList()
      out.push('<hr/>')
      i++
      continue
    }

    // 引用
    if (trimmed.startsWith('>')) {
      closeList()
      const buf: string[] = []
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        buf.push(inline(lines[i].trim().replace(/^>\s?/, '')))
        i++
      }
      out.push(`<blockquote>${buf.join('<br/>')}</blockquote>`)
      continue
    }

    // 无序列表
    const ul = trimmed.match(/^[-*]\s+(.*)$/)
    if (ul) {
      if (listType !== 'ul') {
        closeList()
        out.push('<ul>')
        listType = 'ul'
      }
      const { parts, next } = readItem(ul[1], i + 1)
      out.push(`<li>${parts.map((p) => inline(p)).join('<br/>')}</li>`)
      i = next
      continue
    }

    // 有序列表
    const ol = trimmed.match(/^(\d+)\.\s+(.*)$/)
    if (ol) {
      if (listType !== 'ol') {
        closeList()
        out.push('<ol>')
        listType = 'ol'
      }
      const { parts, next } = readItem(ol[2], i + 1)
      out.push(`<li>${parts.map((p) => inline(p)).join('<br/>')}</li>`)
      i = next
      continue
    }

    // 段落（合并连续普通行）
    closeList()
    const buf: string[] = [inline(trimmed)]
    i++
    while (i < lines.length) {
      const nx = lines[i].trim()
      if (
        !nx ||
        nx.startsWith('#') ||
        nx.startsWith('|') ||
        nx.startsWith('>') ||
        LIST_RE.test(nx) ||
        OL_RE.test(nx) ||
        /^(-{3,}|\*{3,})$/.test(nx)
      ) {
        break
      }
      buf.push(inline(nx))
      i++
    }
    out.push(`<p>${buf.join('<br/>')}</p>`)
  }

  closeList()
  return out.join('\n')
}
