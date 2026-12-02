// Pure helpers; used by both Edge integration and tests. Evidence is advisory.
export const isFanpage = j => !j.excused && /^\[fanpage\]\s*/i.test(String(j.title||""));
export const photoIds = j => [...new Set((Array.isArray(j.photos)?j.photos:[]).map(p=>String(p?.id||"")).filter(x=>/^[\w-]{10,100}$/.test(x)))].sort();
export const canReview = j => isFanpage(j) && j.status==="done" && photoIds(j).length>0;
export const normalizeAI = (o, n) => {
  const match=o?.post_match===true, shared=o?.shared_visible===true;
  const verdict=o?.verdict==="likely"&&match&&shared?"likely":o?.verdict==="needs_review"?"needs_review":"unclear";
  const g=o?.visible_group_count;
  return {verdict,post_match:match,shared_visible:shared,visible_group_count:Number.isInteger(g)&&g>=0&&g<=1000?g:null,photo_count:n,reason:String(o?.reason||"Không đủ dữ liệu để kết luận.").replace(/\s+/g," ").slice(0,240)};
};
export function parseLineCommand(s) {
  const t=String(s||"").trim().toLowerCase();
  return /^(?:\/|@)(fanpage|doanhthu|thidua|help)$/.exec(t)?.[1]||null;
}
export function lineMessage(s) {return String(s).slice(0,4500).replace(/[\uD800-\uDBFF]$/,"");}
