// Minimal Markdown to Atlassian Document Format converter for the brief text (headings, paragraphs, bullet and
// numbered lists, checkboxes, tables, fenced code, bold, inline code). Node only, no dependencies.
'use strict';
function inline(text) {
  const out = [];
  const re = /(`[^`]+`)|(\*\*[^*]+\*\*)/g;
  let last = 0, m;
  const push = (t, marks) => { if (t) out.push(marks ? { type: 'text', text: t, marks } : { type: 'text', text: t }); };
  while ((m = re.exec(text))) {
    push(text.slice(last, m.index));
    if (m[1]) push(m[1].slice(1, -1), [{ type: 'code' }]); else push(m[2].slice(2, -2), [{ type: 'strong' }]);
    last = re.lastIndex;
  }
  push(text.slice(last));
  return out.length ? out : [{ type: 'text', text: ' ' }];
}
const para = t => ({ type: 'paragraph', content: inline(t) });
function cells(line) {
  const out = []; let cur = '', tick = false;
  const s = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === '`') tick = !tick;
    if (ch === '|' && !tick && s[i - 1] !== '\\') { out.push(cur.trim()); cur = ''; } else cur += ch;
  }
  out.push(cur.trim());
  return out.map(c => c.replace(/\\\|/g, '|'));
}
function convert(md) {
  const lines = md.replace(/\r/g, '').split('\n');
  const doc = []; let i = 0;
  while (i < lines.length) {
    const l = lines[i];
    if (!l.trim()) { i++; continue; }
    if (/^```/.test(l)) {
      const lang = l.slice(3).trim(); const buf = []; i++;
      while (i < lines.length && !/^```/.test(lines[i])) buf.push(lines[i++]); i++;
      doc.push({ type: 'codeBlock', attrs: lang ? { language: lang } : {}, content: [{ type: 'text', text: buf.join('\n') || ' ' }] }); continue;
    }
    let m = l.match(/^(#{1,6})\s+(.*)$/);
    if (m) { doc.push({ type: 'heading', attrs: { level: Math.min(m[1].length, 6) }, content: inline(m[2]) }); i++; continue; }
    if (/^---+$/.test(l.trim())) { doc.push({ type: 'rule' }); i++; continue; }
    if (/^\|/.test(l) && i + 1 < lines.length && /^\|[\s:|-]+\|?\s*$/.test(lines[i + 1])) {
      const head = cells(l); i += 2; const rows = [];
      while (i < lines.length && /^\|/.test(lines[i])) rows.push(cells(lines[i++]));
      const mk = (c, h) => ({ type: h ? 'tableHeader' : 'tableCell', attrs: {}, content: [para(c)] });
      doc.push({ type: 'table', attrs: { isNumberColumnEnabled: false, layout: 'default' }, content: [
        { type: 'tableRow', content: head.map(c => mk(c, true)) },
        ...rows.map(r => ({ type: 'tableRow', content: head.map((_, k) => mk(r[k] || '', false)) }))] });
      continue;
    }
    if (/^\s*([-*]|\d+\.)\s+/.test(l)) {
      const ordered = /^\s*\d+\./.test(l); const items = [];
      while (i < lines.length && /^\s*([-*]|\d+\.)\s+/.test(lines[i])) {
        let t = lines[i].replace(/^\s*([-*]|\d+\.)\s+/, ''); i++;
        while (i < lines.length && /^\s{2,}\S/.test(lines[i]) && !/^\s*([-*]|\d+\.)\s+/.test(lines[i])) t += ' ' + lines[i++].trim();
        t = t.replace(/^\[( |x)\]\s+/, (x, c) => c === 'x' ? '☑ ' : '☐ ');
        items.push({ type: 'listItem', content: [para(t)] });
      }
      doc.push({ type: ordered ? 'orderedList' : 'bulletList', content: items }); continue;
    }
    const buf = [l.trim()]; i++;
    while (i < lines.length && lines[i].trim() && !/^(#{1,6}\s|```|\||---+$|\s*([-*]|\d+\.)\s+)/.test(lines[i])) buf.push(lines[i++].trim());
    { const c = []; buf.forEach((t, k) => { if (k) c.push({ type: 'hardBreak' }); c.push(...inline(t)); }); doc.push({ type: 'paragraph', content: c }); }
  }
  return { type: 'doc', version: 1, content: doc };
}
module.exports = { convert };
