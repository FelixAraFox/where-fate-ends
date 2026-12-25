// Guest-only signup milestones. No tracking/remote writes; state is local to this browser.
export function createSignupReminders({storage,enabled,allowed,key='novella_v1_signupMilestonesV1'}){
 let state=null;const valid=n=>Number.isInteger(n)&&allowed(n);const threshold=n=>Number.isInteger(n)&&n>=10&&n%10===0;
 function save(){try{storage?.setItem(key,JSON.stringify(state))}catch{}}
 function before(confirmed={},removed={}){
  if(!enabled())return false;if(state)return true;
  try{const parsed=JSON.parse(storage?.getItem(key)||'null');if(parsed?.v===1&&Array.isArray(parsed.ever)&&Array.isArray(parsed.handled)&&Array.isArray(parsed.pending))state={v:1,ever:[...new Set(parsed.ever.filter(valid))],handled:[...new Set(parsed.handled.filter(threshold))],pending:[...new Set(parsed.pending.filter(threshold))]};}catch{}
  if(!state){const ever=[...new Set([...Object.keys(confirmed||{}).filter(k=>confirmed[k]===true),...Object.keys(removed||{}).filter(k=>removed[k]===true)].map(Number).filter(valid))];const handled=Array.from({length:Math.floor(ever.length/10)},(_,i)=>(i+1)*10);state={v:1,ever,handled,pending:[]};save()}
  return true;
 }
 function complete(n){if(!enabled()||!state||!valid(n))return false;if(!state.ever.includes(n)){state.ever.push(n);const count=state.ever.length;if(threshold(count)&&!state.handled.includes(count)&&!state.pending.includes(count))state.pending.push(count);save()}return state.pending.length>0}
 // Only called after a genuine chapter-end or dismissal of the higher-priority notice.
 function take({storyActive=false,atChapterEnd=false}={}){if(!enabled()||!state||storyActive||!atChapterEnd)return null;const m=state.pending.shift();if(m===undefined)return null;state.handled=[...new Set([...state.handled,m])];save();return m}
 function discardPending(){if(!state){try{const p=JSON.parse(storage?.getItem(key)||'null');if(p?.v===1&&Array.isArray(p.ever)&&Array.isArray(p.handled)&&Array.isArray(p.pending))state={v:1,ever:p.ever.filter(valid),handled:p.handled.filter(threshold),pending:p.pending.filter(threshold)}}catch{}}if(state){state.handled=[...new Set([...state.handled,...state.pending])];state.pending=[];save()}}
 return {before,complete,take,discardPending};
}
