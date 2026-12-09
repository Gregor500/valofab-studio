import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { resolve, extname } from 'node:path';

export async function browserHarness() {
  const { chromium } = await import(process.env.VALOFAB_PLAYWRIGHT_MODULE || 'playwright');
  const root = resolve('dist');
  const server = createServer(async (req, res) => {
    try {
      const file = resolve(root, '.' + (req.url === '/' ? '/index.html' : req.url.split('?')[0]));
      if (!file.startsWith(root + '/')) { res.writeHead(403); res.end(); return; }
      const types = {'.html':'text/html','.js':'application/javascript','.wasm':'application/wasm','.woff2':'font/woff2'};
      res.setHeader('content-type',types[extname(file)] || 'application/octet-stream');
      res.end(await readFile(file));
    } catch { res.writeHead(404); res.end(); }
  });
  await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
  const binary = process.env.VALOFAB_BROWSER_PATH || await readFile('../browser-path.txt','utf8').then(s=>s.trim()).catch(()=>undefined);
  const browser = await chromium.launch({...(binary?{executablePath:binary}:{}),headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--no-zygote','--single-process','--disable-gpu']});
  return {browser,url:`http://127.0.0.1:${server.address().port}`,close:async()=>{await browser.close();await new Promise(r=>server.close(r));}};
}
