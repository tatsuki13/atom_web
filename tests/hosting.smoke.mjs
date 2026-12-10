import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';

// Run through `npm run test:hosting`: this reads only the temporary local server.
// No sign-in, administrator API call, or user data access is performed.
const cases=[['/','index.html','text/html'],['/app.js','app.js','javascript'],
  ['/state-trend.js','state-trend.js','javascript'],['/styles.css','styles.css','text/css']];
await Promise.all(cases.map(async([path,file,type])=>{
  const response=await fetch(`http://127.0.0.1:5002${path}`,{signal:AbortSignal.timeout(10000)});
  assert.equal(response.status,200,path);
  assert.ok(response.headers.get('content-type')?.includes(type),`content type: ${path}`);
  assert.equal(response.headers.get('cache-control'),'no-store',`cache policy: ${path}`);
  assert.equal(response.headers.get('x-content-type-options'),'nosniff',`MIME protection: ${path}`);
  assert.equal(response.headers.get('referrer-policy'),'no-referrer',`referrer policy: ${path}`);
  assert.ok(response.headers.get('content-security-policy')?.includes("frame-ancestors 'none'"),`CSP: ${path}`);
  const served=Buffer.from(await response.arrayBuffer());
  const local=await readFile(new URL(`../admin-web/${file}`,import.meta.url));
  const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
  assert.equal(hash(served),hash(local),`stale content at ${path}`);
  console.log(`${path}: current content and configured headers verified`);
}));
const response=await fetch('http://127.0.0.1:5002/__/firebase/init.json',{signal:AbortSignal.timeout(10000)});
assert.equal(response.status,200);
const config=await response.json();
assert.equal(config.projectId,'challenge-atom-1c763');
assert.equal(typeof config.apiKey,'string');
console.log('Firebase client configuration: available for expected project');
