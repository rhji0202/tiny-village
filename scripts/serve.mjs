// 정적 파일 서버. node scripts/serve.mjs [포트]
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };

export function serve(port = 0) {
  const server = createServer(async (req, res) => {
    // GitHub Pages처럼 /tiny-village/ 아래에서도 열린다
    const path = new URL(req.url, 'http://x').pathname.replace(/^\/tiny-village(?=\/)/, '');
    const file = path === '/' ? 'index.html' : path.slice(1);
    // 페이지에 필요한 파일만 내보낸다
    if (!/^(index\.html|src\/[\w/]+\.(js|css))$/.test(file)) return res.writeHead(404).end();
    try {
      const body = await readFile(join(root, file));
      res.writeHead(200, { 'content-type': `${TYPES[extname(file)]}; charset=utf-8` }).end(body);
    } catch {
      res.writeHead(404).end();
    }
  });
  return new Promise((resolve) => server.listen(port, '127.0.0.1', () => resolve(server)));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const server = await serve(Number(process.argv[2] ?? 8080));
  console.log(`http://localhost:${server.address().port}`);
}
