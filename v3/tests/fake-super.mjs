// Entirely fake local data; no production Supabase connections.
const day = new Date(Date.now()+7*3600000).toISOString().slice(0,10);
const job={id:1,staff_id:"demo01",title:"[Fanpage] Bài thử",detail:"Chia sẻ bài: https://www.facebook.com/example/posts/123",due_at:day+"T18:00:00+07:00",status:"done",done_at:day+"T10:00:00+07:00",late_min:0,note:"Số nhóm: 3",photos:[{id:"demoPhoto0001"}],excused:false,proof:"photo"};
let email=localStorage.getItem("mock-super-email");
const session=()=>email?{access_token:"test-only",user:{email,user_metadata:{}}}:null;
const emp=()=>String(email||"").startsWith("nv");
const toolRows = ["ai", "rules", "advisor"].map(tool_id => ({
  tool_id, state: "visible", last_opened_at: null, review_since: day + "T00:00:00+07:00", needs_review: tool_id === "rules",
}));
function rpcData(name, args) {
  if (name === "v3_tools_list") return toolRows.filter(row => !emp() || row.tool_id !== "advisor");
  if (name === "v3_tool_set") {
    const tool = toolRows.find(row => row.tool_id === args.p_tool);
    if (!tool || emp()) return false;
    Object.assign(tool, { state: args.p_state, needs_review: false });
    return true;
  }
  if (name === "report_form") return { items: [], existing: [] };
  return name === "guide_get" || name === "rank_pool" ? null : [];
}
function data(t){
  if(t==="memberships")return email?[{email,role:emp()?"employee":"owner",staff_id:emp()?"demo01":null,active:true,is_admin:!emp(),stores:["Topzone"]}]:[];
  if(t==="settings")return [{key:"STORE_NAME",value:"Cửa hàng thử"},{key:"REVENUE_UNIT",value:"triệu"}];
  if(t==="staff_stars"||t==="staff")return [{id:"demo01",name:"Nhân viên mẫu",dept:"Topzone",hidden:false,sort:1,total_star:0}];
  if(t==="jobs")return [job];
  if(t==="revenue_entries")return [{staff_id:"demo01",amount:12,kind:"daily",entry_date:day}];
  if(t==="media_reports")return [{staff_id:"demo01",posts:1,line_reports:1,report_date:day}];
  return [];
}
class Q {
 constructor(t){this.t=t;this.head=false;this.filters=[];this.offset=0;this.max=1000;}
 select(c,o={}){this.head=!!o.head;return this} eq(k,v){this.filters.push(x=>x[k]===v);return this} neq(){return this} gte(){return this} lte(){return this} gt(){return this} lt(){return this} in(){return this} ilike(){return this} is(){return this} order(){return this} limit(n){this.max=n;return this} range(a,b){this.offset=a;this.max=b-a+1;return this}
 then(ok,bad){const a=data(this.t).filter(x=>this.filters.every(f=>f(x))).slice(this.offset,this.offset+this.max);return Promise.resolve({data:this.head?null:a,error:null,count:a.length}).then(ok,bad)}
}
export function createClient(){return{
 from:t=>new Q(t),rpc:async(n,a)=>({data:rpcData(n,a),error:null}),
 auth:{getSession:async()=>({data:{session:session()}}),getUser:async()=>({data:{user:session()?.user||null}}),
 signInWithPassword:async({email:e,password})=>{if(password!=="demo-only")return {error:{message:"Invalid login credentials"}};email=e;localStorage.setItem("mock-super-email",e);return {error:null}},onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}}),signOut:async()=>{email=null;localStorage.removeItem("mock-super-email");return {error:null}}},
 channel:()=>{const c={on:()=>c,subscribe:f=>{f("SUBSCRIBED");return c}};return c},removeChannel:()=>{},storage:{from:()=>({})}
}}
