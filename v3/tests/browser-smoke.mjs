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
  const sender = "U" + "a".repeat(32);
  const testGroup = { id: "C" + "b".repeat(32), name: "Nhóm LINE mẫu", count: 12, current: false };
  let pickerExpires = 0;
  let lineCommands = true;
  await context.route("**/*",async route=>{
    const u=route.request().url();
    if(u.startsWith(base))return route.continue();
    if(u.includes("@supabase/supabase-js"))return route.fulfill({contentType:"text/javascript",body:mock});
    if(u.includes("/functions/v1/super351")){
      const b=route.request().postDataJSON(), replies={
        status:{admin:true,ai_ready:true,ai_auto:false,line_configured:true,line_linked:true,line_enabled:false,line_time:"22:30",
          line_digest_enabled:true,line_digest_started:"2026-12-01T00:00:00Z",line_picker_ready:true,line_commands_enabled:lineCommands},
        line_digest_people:{people:[{id:sender,name:"Người gửi mẫu",messages:2}]},
        line_digest:{total:2,sampled:2,active_days:1,authors:1,from:"2026-11-04",to:"2026-12-03",
          sections:[{title:"Việc đã chốt / kết quả",items:[{day:"2026-12-03",text:"Đã gửi báo cáo thử."}]}]},
      };
      if(b.mode==="line_commands"){lineCommands=b.enabled;replies[b.mode]={enabled:lineCommands};}
      if(b.mode==="line_quota")replies[b.mode]={limited:true,limit:500,used:12};
      if(b.mode==="line_group_start"){pickerExpires=Date.now()+600000;replies[b.mode]={expires:pickerExpires};}
      if(b.mode==="line_group_candidates") replies[b.mode]={expires:pickerExpires,groups:pickerExpires?[testGroup]:[]};
      if(b.mode==="line_group_select"){
        assert.equal(b.group,testGroup.id);assert.equal(b.name,testGroup.name);assert.equal(b.url,undefined);
        replies[b.mode]={group:{name:testGroup.name}};pickerExpires=0;
      }
      if(b.mode==="line_digest"){assert.equal(b.period,"month");assert.equal(b.author,sender);}
      return route.fulfill({contentType:"application/json",headers:{"Access-Control-Allow-Origin":"*"},
        body:JSON.stringify({status:"success",...(replies[b.mode]||{rows:[]})})});
    }
    return route.abort();
  });
  const p=await context.newPage();const errors=[];p.on("pageerror",e=>errors.push(e.message));
  await p.goto(base+"v3/");await p.locator("#login:not([hidden])").waitFor({timeout:15000});
  await p.fill("#lEmail",role==="owner"?"admin@example.invalid":"demo01");await p.fill("#lPass","wrong");await p.click("#fPass button[type=submit]");await p.locator("#loginMsg").filter({hasText:/Sai/}).waitFor();
  await p.fill("#lPass","demo-only");await p.click("#fPass button[type=submit]");await p.locator("#app:not([hidden])").waitFor({timeout:15000});
  if(role==="owner"){
    await p.locator("#qlK").waitFor();await p.locator("#nav [data-page=qlrev]").click();await p.locator("#qrBody .qlring, #qrBody .empty").first().waitFor();await p.locator("#nav [data-more]").click();await p.locator(".sheet").first().waitFor();assert.ok((await p.locator(".sheet").count())>=2,"☰ Thêm của QL chia nhóm");assert.ok((await p.locator(".modal, dialog, #modal").first().innerText()).includes("Điều hành"),"có nhóm Điều hành");await p.keyboard.press("Escape");await p.locator("#nav [data-page=qlcv]").click();await p.locator("#cvF").waitFor();await p.locator("#cvSeg [data-t=drive]").click();await p.locator("#cvBody").waitFor();await p.locator("#cvSeg [data-t=note]").click();await p.locator("#cvNew").waitFor();await p.locator("#nav [data-page=qlrev]").click();await p.locator("#view [data-page=super]").click();await p.locator("#super351").waitFor();
    await p.locator("#superFanpage").click();
    await p.getByRole("button",{name:"Bài thử",exact:true}).click();
    const evidence = p.getByRole("region",{name:"Minh chứng theo bài"});
    await evidence.getByText("Đã nộp ảnh").waitFor();
    assert.match(await evidence.getByRole("link",{name:"Ảnh 1"}).getAttribute("href"),/^https:\/\/drive\.google\.com\//);
    await p.getByText("Thêm lối mở Studio và bảng theo dõi").click();
    await p.getByLabel("TopZone Content Studio",{exact:true}).fill("https://script.google.com/macros/s/fake-studio/exec");
    await p.getByRole("button",{name:"Lưu liên kết"}).click();
    await p.getByRole("link",{name:"TopZone Content Studio",exact:true}).waitFor();
    await p.locator('[data-fanpage-tab=integrations]').click();
    await p.locator("#s351config").getByText("LINE Messaging API").waitFor();
    await p.getByLabel("Khoảng thời gian",{exact:true}).selectOption("month");
    await p.getByLabel("Phạm vi",{exact:true}).selectOption("person");
    await p.getByLabel("Tài khoản LINE",{exact:true}).selectOption(sender);
    await p.getByRole("button",{name:"Tạo tóm tắt"}).click();
    await p.getByText("Đã gửi báo cáo thử.",{exact:false}).waitFor();
    await p.getByLabel("Link mời nhóm (tùy chọn)").fill("https://line.me.attacker.invalid/R/ti/g/mockGroup");
    assert.equal(await p.getByRole("link",{name:"Mở link LINE"}).count(),0);
    await p.getByLabel("Link mời nhóm (tùy chọn)").fill("https://line.me/R/ti/g/mockGroup?tracking=1");
    assert.equal(await p.getByRole("link",{name:"Mở link LINE"}).getAttribute("href"),"https://line.me/R/ti/g/mockGroup");
    await p.getByRole("button",{name:"Tìm nhóm",exact:true}).click();
    await p.getByText("Nhóm LINE mẫu",{exact:true}).waitFor();
    p.once("dialog", async dialog=>{assert.match(dialog.message(),/Nhóm LINE mẫu/);await dialog.accept();});
    await p.getByRole("button",{name:"Xác nhận nhóm",exact:true}).click();
    await p.getByText("Đã liên kết nhóm Nhóm LINE mẫu.",{exact:true}).waitFor();
    await p.getByRole("button",{name:"Tắt lệnh trong nhóm"}).click();
    await p.getByRole("button",{name:"Bật lệnh trong nhóm"}).waitFor();
    await p.getByRole("button",{name:"Kiểm tra hạn mức LINE"}).click();
    await p.getByText("Tháng này đã dùng 12/500 tin theo LINE.",{exact:true}).waitFor();
    await p.locator('[data-fanpage-tab=overview]').click();
    const tomorrow = new Date(Date.now() + 31 * 3600000).toISOString().slice(0,10);
    await p.getByLabel("Tên bài",{exact:true}).fill("Giao Fanpage mẫu");
    await p.getByLabel("Link bài Facebook",{exact:true}).fill("https://www.facebook.com/example/posts/123");
    await p.getByLabel("Ngày hạn",{exact:true}).fill(tomorrow);
    await p.getByRole("button",{name:"Soạn giao việc",exact:true}).click();
    await p.waitForFunction(() => document.querySelector('#asForm [name="title"]')?.value === "[Fanpage] Giao Fanpage mẫu");
    assert.equal(await p.locator('#asForm [name="due_date"]').inputValue(),tomorrow);
    await p.locator("#nav [data-page=qlrev]").click();await p.locator("#view [data-page=super]").click();
    await p.locator(".v3-masthead [data-page=performance]").click();
    await p.locator("#v3Performance [data-groups]").getByRole("button",{name:"[Fanpage] Bài thử"}).click();
    await p.locator("#v3Performance [data-details]").getByText("Đã nộp",{exact:true}).waitFor();
    await p.getByLabel("Xem theo").selectOption("staff");
    await p.getByRole("button",{name:"Nhân viên mẫu",exact:true}).waitFor();
    await p.getByLabel("Tìm nhanh").fill("khong ton tai");
    await p.getByText("Không có công việc phù hợp.").waitFor();
    await p.evaluate(()=>{location.hash="#tools"});
    await p.getByRole("button",{name:"Cần xem lại 1"}).click();
    await p.locator('[data-tool=rules][data-state=hidden]').click();
    await p.getByRole("button",{name:"Đã ẩn",exact:true}).click();
    await p.locator('[data-tool=rules][data-state=visible]').click();
    await p.getByRole("button",{name:"Đang hiện",exact:true}).click();
    await p.locator('[data-tool=rules][data-state=archived]').click();
    await p.locator("#modalBody").getByRole("button",{name:"Gỡ khỏi V3",exact:true}).click();
    await p.getByRole("button",{name:"Đã gỡ",exact:true}).click();
    await p.locator('[data-tool=rules][data-state=visible]').click();
    await p.locator('[data-open-tool=rules]').waitFor({state:"hidden"});
  }
  else{
    await p.locator("#tdBody").waitFor();
    await p.locator("#v3EmployeeActions [data-page=report]").click();
    await p.getByRole("heading",{name:"Báo cáo ca ngày"}).waitFor({timeout:5000}).catch(async error => {
      throw new Error((await p.locator("#view").innerText()).slice(0, 700), { cause: error });
    });
    await p.goto(base+"v3/#performance");
    await p.locator("#tdBody").waitFor();
    assert.equal(await p.locator("#v3Performance, #super351").count(),0);
    await p.goto(base+"v3/#fanpage");
    await p.locator("#tdBody").waitFor();
    assert.equal(await p.locator("#v3Fanpage").count(),0);
    await p.locator("#btnMore").click();
    await p.locator("#modalBody").getByRole("button",{name:/Công cụ/}).click();
    await p.getByRole("button",{name:"Mở Trung tâm AI"}).waitFor();
    assert.equal(await p.locator('[data-open-tool=advisor], [data-tool]').count(),0);
  }
  assert.equal(errors.length,0,errors.join("\n"));
  await context.close();console.log(role+" browser mock login OK");
 }
}finally{await browser.close();server.close();}
