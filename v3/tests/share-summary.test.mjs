import assert from "node:assert/strict";
import { shareSummary } from "../js/share-summary.mjs";
const due="2026-12-03T11:00:00.000Z", now=Date.parse("2026-12-03T12:00:00.000Z");
const j=(id,staff_id,patch={})=>({id,staff_id,title:"[Fanpage] A",due_at:due,status:"done",photos:[{id:"demo"}],done_at:"2026-12-03T10:00:00Z",late_min:0,note:"Số nhóm: 5",...patch});
const data=[j(1,"a"),j(2,"b",{status:"todo",photos:[]}),j(3,"c",{status:"done",photos:[],note:"Số nhóm: 99"}),j(4,"d",{late_min:2,note:"Số nhóm: 0"}),j(5,"a",{done_at:"2026-12-03T09:00:00Z",note:"Số nhóm: 99"}),j(6,"e",{excused:true}),j(7,"f",{title:"Other"})];
let s=shareSummary(data,now);assert.equal(s.posts.length,1);assert.equal(s.assigned,4);assert.equal(s.completed,2);assert.equal(s.totalGroups,5);assert.equal(s.known,2);assert.equal(s.late,1);assert.equal(s.posts[0].overdue,2);
s=shareSummary([...data,j(8,"a",{title:"[Fanpage] B",note:""})],now);assert.equal(s.posts.length,2);assert.equal(s.assigned,5);assert.equal(s.completed,3);assert.equal(s.known,2);assert.equal(s.people.find(p=>p.id==="a").n,2);
assert.equal(shareSummary([],now).assigned,0);console.log("Fanpage summary OK");
