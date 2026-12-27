import { randomUUID } from 'node:crypto';
import { build } from 'esbuild';
import env from '@next/env';

env.loadEnvConfig(process.cwd());

// Bundle the app's verifier for this Node-only process. Next supplies the
// server-only marker in its own build, so omit that marker here.
const bundle = await build({
  stdin: { contents: `export { requireOwner } from './src/lib/account/requireOwner';
    export { OWNER_EMAIL } from './src/lib/account/ownerAuth';`, resolveDir: process.cwd() },
  format: 'esm', platform: 'node', write: false, bundle: true,
  plugins: [{ name: 'node-server', setup(api) {
    api.onResolve({filter: /^server-only$/}, () => ({path: 'empty', namespace: 'server'}));
    api.onResolve({filter: /^@supabase\/supabase-js$/}, () => ({
      path:import.meta.resolve('@supabase/supabase-js'), external:true,
    }));
    api.onLoad({filter: /.*/, namespace: 'server'}, () => ({contents:''}));
  } }],
});
const { requireOwner, OWNER_EMAIL } = await import('data:text/javascript;base64,' +
  Buffer.from(bundle.outputFiles[0].contents).toString('base64'));

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const sessions = new Map();
const cookie = (value, ttl) => `gatekeep_batch=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${ttl}`;
const login = `<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Gatekeep Cinema · Desktop</title><style>
body{background:#0a0b10;color:#f3ede3;font:14px system-ui;margin:auto;max-width:340px;padding:14vh 20px}
small{font:10px monospace;color:#c5bbaa;letter-spacing:.19em}h1{letter-spacing:-.045em}
form,label{display:grid;gap:12px}input,button{border-radius:20px;border:1px solid #ffffff1f;background:#1b1c21;color:inherit;padding:12px}
button{background:#f3ede3;color:#101116;font-weight:650;cursor:pointer}</style></head>
<body><small>PRODUCTION HOUSE</small><h1>Gatekeep Cinema</h1>
<form><label>Gatekeep account<input type="email" autocomplete="username" required></label>
<label>Password<input type="password" autocomplete="current-password" required></label>
<button>Open desktop studio</button><output role="alert"></output></form>
<script type="module">
const form=document.querySelector('form');
form.onsubmit=async e=>{
  e.preventDefault();
  const [email,password,button,info]=form.elements;
  button.disabled=true;
  try {
    if(email.value.trim().toLowerCase()!==${JSON.stringify(OWNER_EMAIL)}) throw Error();
    const response=await fetch(${JSON.stringify(url + '/auth/v1/token?grant_type=password')},{
      method:'POST',redirect:'error',headers:{apikey:${JSON.stringify(key)},'Content-Type':'application/json'},
      body:JSON.stringify({email:email.value.trim(),password:password.value})
    });
    if(!response.ok) throw Error();
    const {access_token,user}=await response.json();
    if(!access_token || user?.email?.toLowerCase()!==${JSON.stringify(OWNER_EMAIL)}) throw Error();
    const check=await fetch('/session',{method:'POST',headers:{Authorization:'Bearer '+access_token}});
    if(!check.ok) throw Error();
    location.replace('/recorder');
  } catch {info.textContent='Use the confirmed primary Gatekeep account.'}
  finally {password.value='';button.disabled=false;}
};
</script></body></html>`;

// No passwords pass through localhost. Keep the Gatekeep token only in memory.
// Each API request is verified independently, including downloads and job controls.
export async function authorize(req, res, origin, pathname) {
  res.setHeader('Cache-Control','private, no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('X-Frame-Options','DENY');
  res.setHeader('Referrer-Policy','no-referrer');
  if (req.headers.host !== new URL(origin).host ||
      (req.method !== 'GET' && req.headers.origin !== origin) ||
      req.headers['sec-fetch-site'] === 'cross-site') {
    res.writeHead(403).end();
    return false;
  }
  const sid = req.headers.cookie?.match(/(?:^|; *)gatekeep_batch=([a-f0-9-]+)/)?.[1];
  const opening = pathname === '/session' && req.method === 'POST';
  if (pathname === '/logout' && req.method === 'POST') {
    sessions.delete(sid);
    res.writeHead(303, {'Set-Cookie':cookie('',0), Location:'/recorder'}).end();
    return false;
  }
  for (const [id,session] of sessions) if (session.expires <= Date.now()) sessions.delete(id);
  const auth = opening ? req.headers.authorization : sessions.get(sid)?.auth;
  const denied = await requireOwner(new Request(origin, { headers: auth ? {Authorization:auth} : {} }), true);
  if (denied) {
    if (req.method === 'GET' && ['/', '/recorder'].includes(pathname)) {
      res.writeHead(200, {'Content-Type':'text/html; charset=utf-8'}).end(login);
    } else res.writeHead(denied.status, {'Content-Type':'application/json'}).end('{"error":"Primary owner sign-in required."}');
    return false;
  }
  if (opening) {
    const id = randomUUID();
    sessions.delete(sid);
    sessions.set(id, {auth,expires:Date.now()+3600_000});
    res.writeHead(204,{'Set-Cookie':cookie(id,3600)}).end();
    return false;
  }
  return true;
}
