import {chromium} from "playwright";
import assert from "node:assert/strict";
import {createServer} from "node:http";
import {readFile} from "node:fs/promises";
import {resolve,extname,sep} from "node:path";
import {fileURLToPath} from "node:url";
const ROOT=fileURLToPath(new URL("../../",import.meta.url)),mock=await readFile(new URL("./fake-super.mjs",import.meta.url),"utf8");
const types={".html":"text/html; charset=utf-8",".js":"text/javascript; charset=utf-8",".mjs":"text/javascript; charset=utf-8",".css":"text/css; charset=utf-8",".webmanifest":"application/manifest+json",".png":"image/png"};
const server=createServer(async(req,res)=>{try{let p=new URL(req.url,"http://local").pathname;if(!p.startsWith("/baocao/"))throw Error();p=decodeURIComponent(p.slice("/baocao/".length));if(p.endsWith("/"))p+="index.html";const f=resolve(ROOT,p);if(!f.startsWith(resolve(ROOT)+sep))throw Error();res.writeHead(200,{"Content-Type":types[extname(f)]||"application/octet-stream"});res.end(await readFile(f));}catch{if(!res.headersSent)res.writeHead(404);res.end();}});
await new Promise(r=>server.listen(0,"127.0.0.1",r));const base="http://127.0.0.1:"+server.address().port+"/baocao/";
const browser=await chromium.launch({headless:true});
try{
 for(const role of ["owner","employee"]){
  const context=await browser.newContext({viewport:role==="owner"?{width:1366,height:900}:{width:390,height:844},serviceWorkers:"block"});
  await context.route("**/*",async route=>{const u=route.request().url();if(u.startsWith(base))return route.continue();if(u.includes("@supabase/supabase-js"))return route.fulfill({contentType:"text/javascript",body:mock});if(u.includes("/functions/v1/super351")){const b=route.request().postDataJSON();return route.fulfill({contentType:"application/json",headers:{"Access-Control-Allow-Origin":"*"},body:JSON.stringify(b.mode==="status"?{status:"success",admin:true,ai_ready:true,ai_auto:false,line_configured:false,line_linked:false,line_enabled:false,line_time:"22:30"}:{status:"success",rows:[]})});}return route.abort();});
  const p=await context.newPage();const errors=[];p.on("pageerror",e=>errors.push(e.message));
  await p.goto(base+"v3/");await p.locator("#login:not([hidden])").waitFor({timeout:15000});
  await p.fill("#lEmail",role==="owner"?"admin@example.invalid":"demo01");await p.fill("#lPass","wrong");await p.click("#fPass button[type=submit]");await p.locator("#loginMsg").filter({hasText:/Sai/}).waitFor();
  await p.fill("#lPass","demo-only");await p.click("#fPass button[type=submit]");await p.locator("#app:not([hidden])").waitFor({timeout:15000});
  if(role==="owner"){await p.locator("#super351").waitFor();await p.locator("#superBody").getByText("Bài thử",{exact:false}).first().waitFor();await p.locator("#s351config").getByText("LINE Messaging API").waitFor();assert.equal(await p.locator("#super351").count(),1);}
  else{await p.locator("#tdBody").waitFor();assert.equal(await p.locator("#nav [data-page=super]").count(),0);await p.goto(base+"v3/#super");await p.locator("#tdBody").waitFor();assert.equal(await p.locator("#super351").count(),0);}
  assert.equal(errors.length,0,errors.join("\n"));
  await context.close();console.log(role+" browser mock login OK");
 }
}finally{await browser.close();server.close();}
