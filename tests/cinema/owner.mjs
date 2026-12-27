// Exercise the production route and the loopback companion without a real session.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import assert from 'node:assert/strict';

async function check(args, port, verify) {
  const proc = spawn(process.execPath,args,{
    windowsHide:true,stdio:'inherit',env:{...process.env,RECORDER_PORT:String(port)},
  });
  const origin = 'http://127.0.0.1:'+port;
  try {
    for(let i=0;i<50;i++) {
      if (proc.exitCode !== null) throw new Error('Could not start test server.');
      try {await fetch(origin+'/'); break;} catch {await delay(200);}
    }
    await verify((path,method='GET')=>fetch(origin+path,{method, headers:{origin}}));
  } finally {
    if (proc.exitCode===null) {
      const closed=once(proc,'exit');
      proc.kill();
      await closed;
    }
  }
}
await check(['node_modules/next/dist/bin/next','start','-H','127.0.0.1','-p','34781'],34781,async request=>{
  for (const method of ['GET','POST']) {
    const res=await request('/api/owner/creative?asset=studio',method);
    assert.equal(res.status,401);
    assert.match(res.headers.get('cache-control'),/no-store/);
    assert.ok(!res.headers.get('X-Gatekeep-Creative'));
  }
});
await check(['recorder/server.mjs'],34782,async request=>{
  const html=await (await request('/recorder')).text();
  assert.match(html,/Gatekeep account/);
  assert.doesNotMatch(html,/Record batch/);
  for (const route of ['status','zip','file','sample-csv']) assert.equal((await request('/api/'+route)).status,401);
  for (const route of ['excel','parse-csv','edit','start','stop']) assert.equal((await request('/api/'+route,'POST')).status,401);
});
console.log('PASS unsigned requests blocked for production and local studio.');
