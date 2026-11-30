import http from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { canEditCategories } from './category-auth.mjs';
import { readTools, saveTools, saveCategories } from './tool-store.mjs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readPlan, savePlan, PlanError } from './plan-store.mjs';
import { NAV_GROUPS } from '../motorola-project-schedule/pdc-program-management/src/lib/nav.ts';
const directory = dirname(fileURLToPath(import.meta.url));
const port = 8766;
const assets = new Map([['/', ['index.html', 'text/html; charset=utf-8']], ['/index.html', ['index.html', 'text/html; charset=utf-8']], ['/app.js', ['app.js', 'text/javascript; charset=utf-8']], ['/style.css', ['style.css', 'text/css; charset=utf-8']], ['/navigation.js', ['navigation.js', 'text/javascript; charset=utf-8']], ['/navigation.css', ['navigation.css', 'text/css; charset=utf-8']], ['/motorola-logo.png', ['motorola-logo.png', 'image/png']]]);
for (const name of ['gsap.min.js', 'ScrollTrigger.min.js']) assets.set('/vendor/' + name, ['vendor/' + name, 'text/javascript; charset=utf-8']);
assets.set('/fonts/InterVariable.woff2',['fonts/InterVariable.woff2','font/woff2']);
assets.set('/title-motion.js',['title-motion.js','text/javascript; charset=utf-8']);
for (const name of ['catalog.js','catalog.css']) assets.set('/'+name,[name,name.endsWith('.js')?'text/javascript; charset=utf-8':'text/css; charset=utf-8']);
let queue = Promise.resolve();
function json(res, code, payload) { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(payload)); }
function publicPlan(result) { return { tasks: result.tasks, revision: result.revision, source: result.source }; }
async function body(req, maxBytes = 120000) {
  const chunks = []; let length = 0;
  for await (const chunk of req) { length += chunk.length; if (length > maxBytes) throw new PlanError('The request is too large.', 413); chunks.push(chunk); }
  try { return JSON.parse(Buffer.concat(chunks).toString()); } catch { throw new PlanError('Invalid request format.'); }
}
http.createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  const host = req.headers.host;
  if (!['localhost:8766', '127.0.0.1:8766'].includes(host)) return json(res, 403, { error: 'This preview is only available locally.' });
  try {
    const path = new URL(req.url, `http://${host}`).pathname;
    if (path === '/api/navigation' && req.method === 'GET') {
      const siteOrigin = new URL(process.env.AUTH_URL || 'http://localhost:3000').origin;
      return json(res, 200, { groups: NAV_GROUPS, siteOrigin });
    }
    if (path === '/api/tools' && req.method === 'GET') {
      const [result,canEdit] = await Promise.all([readTools(),canEditCategories(req)]); return json(res,200,{tools:result.tools,revision:result.revision,categories:result.categories,canEditCategories:canEdit});
    }
    if (path === '/api/tools' && req.method === 'PUT') {
      if (req.headers.origin !== `http://${host}` || !req.headers['content-type']?.startsWith('application/json')) return json(res,403,{error:'Invalid save origin.'});
      const payload = await body(req, 1100000);
      const operation = queue.then(()=>saveTools(payload.tools,payload.revision)); queue = operation.catch(()=>{});
      const result = await operation; return json(res,200,{tools:result.tools,revision:result.revision});
    }
    if (path === '/api/categories' && req.method === 'PUT') {
      if (req.headers.origin !== `http://${host}` || !req.headers['content-type']?.startsWith('application/json')) return json(res,403,{error:'Invalid save origin.'});
      if (!await canEditCategories(req)) return json(res,403,{error:'Sign in with the PDC owner account to edit categories.'});
      const payload = await body(req,12000);
      const operation = queue.then(()=>saveCategories(payload.categories,payload.revision)); queue = operation.catch(()=>{});
      const result = await operation; return json(res,200,{categories:result.categories,tools:result.tools,revision:result.revision});
    }
    if (path === '/api/covers' && req.method === 'POST') {
      if (req.headers.origin !== `http://${host}`) return json(res,403,{error:'Invalid upload origin.'});
      const chunks=[]; let length=0;
      for await (const chunk of req) { length+=chunk.length; if(length>4*1024*1024) throw new PlanError('Choose an image smaller than 4 MB.',413); chunks.push(chunk); }
      const bytes=Buffer.concat(chunks), type=req.headers['content-type'];
      const ext=type==='image/png' && bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])) ? 'png' : type==='image/jpeg' && bytes.subarray(0,3).equals(Buffer.from([255,216,255])) ? 'jpg' : type==='image/webp' && bytes.toString('ascii',0,4)==='RIFF' && bytes.toString('ascii',8,12)==='WEBP' ? 'webp' : null;
      if(!ext) throw new PlanError('Choose a PNG, JPEG or WebP image.');
      const name=randomUUID()+'.'+ext; await mkdir(resolve(directory,'.uploads'),{recursive:true}); await writeFile(resolve(directory,'.uploads',name),bytes);
      return json(res,201,{url:'/covers/'+name});
    }
    const cover=path.match(/^\/covers\/([a-f0-9-]{36}\.(png|jpg|webp))$/);
    if(cover && ['GET','HEAD'].includes(req.method)) {
      let content; try {content=await readFile(resolve(directory,'.uploads',cover[1]));} catch {return json(res,404,{error:'Cover not found.'});}
      res.writeHead(200,{'Content-Type':'image/'+(cover[2]==='jpg'?'jpeg':cover[2]),'Cache-Control':'public, max-age=86400'});return res.end(req.method==='HEAD'?undefined:content);
    }
    if (path === '/api/plan' && req.method === 'GET') return json(res, 200, publicPlan(await readPlan()));
    if (path === '/api/plan' && req.method === 'PUT') {
      if (!await canEditCategories(req)) return json(res,403,{error:'Sign in with the PDC owner account to edit the delivery plan.'});
      if (req.headers.origin !== `http://${host}` || !req.headers['content-type']?.startsWith('application/json')) return json(res, 403, { error: 'Invalid save origin. Please retry from this page.' });
      const payload = await body(req);
      const operation = queue.then(() => savePlan(payload.tasks, payload.revision));
      queue = operation.catch(() => {});
      return json(res, 200, publicPlan(await operation));
    }
    const asset = assets.get(path);
    if (asset && (req.method === 'GET' || req.method === 'HEAD')) {
      const content = await readFile(resolve(directory, asset[0]));
      res.writeHead(200, { 'Content-Type': asset[1], 'Cache-Control': 'no-store' }); return res.end(req.method === 'HEAD' ? undefined : content);
    }
    return json(res, 404, { error: 'Content not found.' });
  } catch (error) {
    const code = error instanceof PlanError ? error.status : error.response?.status;
    const message = error instanceof PlanError ? error.message : code === 403 ? 'The service account needs Editor access to this spreadsheet.' : code === 404 ? 'Spreadsheet not found. Please check sharing settings.' : 'Unable to connect to Google Sheets. Please try again later.';
    // Never log Google request objects, credentials or complete authentication errors.
    json(res, code === 409 || code === 400 || code === 413 ? code : 502, { error: message });
  }
}).listen(port, '127.0.0.1', () => console.log(`PDC preview: http://localhost:${port}`));
