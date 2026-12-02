import assert from "node:assert/strict";
import {isFanpage,photoIds,canReview,normalizeAI,parseLineCommand,lineMessage,lineCommandForEvent,summarizeLineJobs} from "../../supabase/functions/super351/core.mjs";
import {shareSummary} from "../../supabase/functions/super351/share-summary.mjs";
const j={id:1,staff_id:"demo",title:"[Fanpage] Bài A",status:"done",photos:[{id:"abcdefghijk"},{id:"abcdefghijk"}],due_at:"2026-12-03T11:00:00Z",note:"Số nhóm: 4"};
assert.equal(canReview(j),true);assert.equal(photoIds(j).length,1);assert.equal(canReview({...j,excused:true}),false);assert.equal(canReview({...j,status:"todo"}),false);
assert.equal(normalizeAI({verdict:"likely",post_match:true,shared_visible:false,visible_group_count:"8"},1).verdict,"unclear");
assert.equal(normalizeAI({verdict:"likely",post_match:true,shared_visible:true,visible_group_count:3},1).visible_group_count,3);
assert.equal(normalizeAI({verdict:"needs_review",visible_group_count:2000},1).visible_group_count,null);
assert.equal(parseLineCommand("@Fanpage"),"fanpage");assert.equal(parseLineCommand("/doanhthu"),"doanhthu");assert.equal(parseLineCommand("fanpage"),null);assert.equal(parseLineCommand("/fanpage x"),null);
const now=Date.parse("2026-12-03T12:00:00Z");
const command={type:"message",timestamp:now,replyToken:"mock",source:{type:"group",groupId:"group"},message:{type:"text",text:"/quahan"}};
assert.equal(lineCommandForEvent(command,"group",now),"quahan");
assert.equal(lineCommandForEvent({...command,deliveryContext:{isRedelivery:true}},"group",now),null);
assert.equal(lineCommandForEvent({...command,message:{...command.message,text:"Tin nhắn thường"}},"group",now),null);
assert.equal(lineCommandForEvent(command,"another group",now),null);
assert.equal(lineCommandForEvent(command,"group",now+61000),null);
assert.equal(parseLineCommand("/lich"),"lich");
assert.deepEqual(summarizeLineJobs([j,{...j,status:"done",late_min:5},{...j,status:"todo"},{...j,status:"missed"},
  {...j,status:"todo",due_at:"2026-12-03T14:00:00Z"},{...j,excused:true},{...j,info:true}],now),
  {all:5,done:2,late:1,open:1,overdue:1,missed:1});
assert.equal(lineMessage("😀".repeat(5000)).length,4500);assert.equal(shareSummary([j]).totalGroups,4);
console.log("Super351 AI/LINE pure tests OK");
