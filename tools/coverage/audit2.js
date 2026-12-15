// Rigorous v1 -> v2 route coverage audit.
// 1. Every live v1 route; classify STUB when the handler body is empty, throws 'Not implemented', or calls a service
//    method whose body returns the Nest scaffold string 'This action ...' or throws 'Not implemented'.
// 2. Every v2 endpoint row (METHOD /path) in specs 01-05.
// 3. For each real v1 route: covered when a v2 endpoint with the same method exists on a mapped v2 resource
//    (resource map below), with an id parameter when the v1 route ends in a parameter.
const fs = require('fs'), path = require('path');
const V1 = 'C:/Users/Mobius_N/Downloads/softwater/softwater-backend/src';
const V2 = 'C:/Users/Mobius_N/Downloads/softwater/softwater-backend-v2/specs';
const strip = s => s.split(/\r?\n/).filter(l => !/^\s*\/\//.test(l)).join('\n');

function methodBody(src, name) {
  const re = new RegExp('(?:async\\s+)?\\b' + name + '\\s*\\([^)]*\\)[^{;]*\\{', 'g');
  let m, best = null;
  while ((m = re.exec(src))) {
    let i = m.index + m[0].length, depth = 1;
    while (i < src.length && depth) { if (src[i] === '{') depth++; else if (src[i] === '}') depth--; i++; }
    const body = src.slice(m.index + m[0].length, i - 1);
    if (!best || body.length > best.length) best = body;
  }
  return best;
}
const isStubBody = b => b !== null && (/This action/.test(b) || /Not implemented/i.test(b) || b.trim() === '');

const routes = [];
(function walk(d) {
  for (const f of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, f.name);
    if (f.isDirectory()) walk(p);
    else if (f.name.endsWith('.controller.ts')) {
      const s = strip(fs.readFileSync(p, 'utf8'));
      const dir = path.dirname(p);
      const services = fs.readdirSync(dir).filter(x => x.endsWith('.service.ts')).map(x => strip(fs.readFileSync(path.join(dir, x), 'utf8')));
      const pre = (s.match(/@Controller\(\s*(?:['"`]([^'"`]*)['"`])?/) || [])[1] || '';
      const re = /@(Get|Post|Put|Patch|Delete)\(\s*(?:['"`]([^'"`]*)['"`])?\s*\)/g;
      let m;
      while ((m = re.exec(s))) {
        const after = s.slice(m.index);
        const h = after.match(/\n\s*(?:public\s+|async\s+)*(\w+)\s*\(/);
        const handler = h ? h[1] : '?';
        const hb = handler !== '?' ? methodBody(after, handler) : null;
        let stub = isStubBody(hb);
        let svcMethod = null;
        if (!stub && hb) {
          const c = hb.match(/this\.\w+\.(\w+)\s*\(/);
          if (c) {
            svcMethod = c[1];
            const sb = services.map(sv => methodBody(sv, c[1])).find(x => x !== null);
            if (sb !== undefined && isStubBody(sb)) stub = true;
          }
        }
        const full = ('/' + pre + '/' + (m[2] || '')).replace(/\/+/g, '/').replace(/\/$/, '') || '/';
        routes.push({ file: path.relative(V1, p).split(path.sep).join('/'), method: m[1].toUpperCase(), path: full, handler, svcMethod, stub });
      }
    }
  }
})(V1);

// v2 endpoints
const v2 = [];
for (const f of fs.readdirSync(V2).filter(x => /^0[1-5]-.*\.md$/.test(x))) {
  const s = fs.readFileSync(path.join(V2, f), 'utf8');
  for (const line of s.split(/\r?\n/)) {
    if (!line.startsWith('|')) continue;
    const re = /\b(GET|POST|PUT|PATCH|DELETE)\s+`?(\/[^\s`|,;)]+)/g;
    let m;
    while ((m = re.exec(line))) {
      const p = m[2].replace(/^\/v1\/orgs\/\{orgId\}/, '').replace(/^\/v1/, '');
      for (const meth of m[1].split('/')) v2.push({ spec: f.slice(0, 2), method: meth, path: p.split('?')[0], line: line.slice(0, 120) });
    }
    // rows like "| `PATCH /customers/{cusId}`; `PUT /customers/{cusId}/images/{kind}`" are caught; also "GET /a, /b" second paths
    const multi = line.match(/`(GET|POST|PUT|PATCH|DELETE) [^`]*`/g) || [];
    for (const mm of multi) {
      const meth = mm.slice(1).split(' ')[0];
      for (const extra of mm.matchAll(/,\s*(\/[\w\-{}\/]+)/g)) v2.push({ spec: f.slice(0, 2), method: meth, path: extra[1], line: line.slice(0, 120) });
    }
  }
}
fs.writeFileSync(path.join(__dirname, 'v2endpoints.json'), JSON.stringify(v2, null, 1));
fs.writeFileSync(path.join(__dirname, 'v1routes2.json'), JSON.stringify(routes, null, 1));
const real = routes.filter(r => !r.stub);
console.log('v1 live routes', routes.length, '| stubs', routes.length - real.length, '| real', real.length, '| v2 endpoint mentions', v2.length);
const res = {};
for (const r of real) { const k = r.path.split('/').filter(x => x && !x.startsWith(':'))[0] || '/'; res[k] = (res[k] || 0) + 1; }
console.log(Object.entries(res).sort().map(([k, v]) => k + ':' + v).join('  '));
