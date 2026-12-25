// Local/staged account state. Does not call a network or change the reader checkout.
const owns=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
const fields=['pct','resume','read','removed','bookmark','favorite'];
const flags=new Set(['read','removed','bookmark','favorite']);
const defaults=()=>({pct:0,resume:0,read:false,removed:false,bookmark:false,favorite:false});
export const chapterNumber=(n,allowed)=>Number.isInteger(n)&&allowed.has(n);
export function patchSafe(patch){
 if(!patch||typeof patch!=='object'||Array.isArray(patch))throw Error('Invalid patch');
 const clean={};for(const k of Object.keys(patch)){
  if(!fields.includes(k))throw Error('Unknown field');const v=patch[k];
  if(flags.has(k)){if(typeof v!=='boolean')throw Error('Invalid flag');clean[k]=v;}
  else{if(!Number.isInteger(v)||v<0||v>100)throw Error('Invalid progress');clean[k]=v;}
 }return clean;
}
export function sanitizeRecord(record){
 const clean=defaults();for(const k of fields){if(!owns(record||{},k))continue;try{Object.assign(clean,patchSafe({[k]:record[k]}))}catch{}}return clean;
}
export function knownThrough(records,allowed){let n=0;while(allowed.has(n+1)&&records[String(n+1)]?.read===true)n++;return n}
export function guestImport(guest,allowed){
 const out={};for(const n of allowed){const key=String(n),p=guest.progress?.['n'+n],read=guest.confirmed?.[key],removed=guest.removed?.[key];const q={};
  if(Number.isFinite(p?.pct))q.pct=Math.max(0,Math.min(100,Math.round(p.pct)));
  // Old progress percentages do not imply completion, ever.
  if(removed===true){q.read=false;q.removed=true}else if(read===true){q.read=true;q.removed=false}
  if(guest.bookmarks?.[key]===true)q.bookmark=true;if(guest.favorites?.[key]===true)q.favorite=true;
  if(Object.keys(q).length)out[key]=q;
 }return out;
}
export class ReadingState {
 constructor({allowed,storage,remote=null,uid=null}){
  this.allowed=new Set(allowed);this.storage=storage;this.remote=remote;this.uid=uid;this.key=uid?`wf_reader_account_v1_${encodeURIComponent(uid)}`:'wf_reader_guest_v1';
  this.state={};this.pending={};this.flushing=null;this.closed=false;this.load();
 }
 load(){try{const d=JSON.parse(this.storage.getItem(this.key)||'{}');for(const [k,v] of Object.entries(d.records||{}))if(chapterNumber(+k,this.allowed))this.state[k]=sanitizeRecord(v);for(const [k,v] of Object.entries(d.pending||{}))if(chapterNumber(+k,this.allowed))this.pending[k]=patchSafe(v)}catch{this.state={};this.pending={}}}
 persist(){this.storage.setItem(this.key,JSON.stringify({records:this.state,pending:this.pending}))}
 get(n){if(!chapterNumber(n,this.allowed))return null;return {...(this.state[String(n)]||defaults())}}
 set(n,patch){if(this.closed||!chapterNumber(n,this.allowed))throw Error('Unavailable chapter');const q=patchSafe(patch),key=String(n);const next={...this.get(n),...q};if(next.read&&next.removed)throw Error('Conflicting read state');this.state[key]=next;if(this.uid&&this.remote)this.pending[key]={...(this.pending[key]||{}),...q};this.persist();return this.get(n)}
 async hydrate(){if(!this.uid||!this.remote)return;const remote=await this.remote.list(this.uid);if(this.closed)return;const next={};for(const [key,val] of Object.entries(remote||{}))if(chapterNumber(+key,this.allowed))next[key]=sanitizeRecord(val);for(const [key,q] of Object.entries(this.pending))if(chapterNumber(+key,this.allowed))next[key]={...(next[key]||defaults()),...q};this.state=next;this.persist()}
 importGuest(guest,{consent=false}={}){if(!this.uid||consent!==true)throw Error('Explicit import consent required');const incoming=guestImport(guest,this.allowed);for(const [key,q] of Object.entries(incoming)){
  // Never overwrite an existing account mark with an ambiguous guest import.
  if(owns(this.state,key))continue;this.set(+key,q);
 }return Object.keys(incoming).length}
 async flush(){if(!this.uid||!this.remote||this.closed)return {saved:0,pending:Object.keys(this.pending).length};if(this.flushing)return this.flushing;this.flushing=(async()=>{let saved=0;for(const key of Object.keys(this.pending)){
  const q={...this.pending[key]};try{await this.remote.patch(this.uid,+key,q);saved++;for(const [k,v] of Object.entries(q))if(this.pending[key]?.[k]===v)delete this.pending[key][k];if(!Object.keys(this.pending[key]||{}).length)delete this.pending[key];this.persist()}catch{break}
 }return {saved,pending:Object.keys(this.pending).length}})();try{return await this.flushing}finally{this.flushing=null}}
 async signOut({discardPending=false}={}){const result=await this.flush();if(result.pending&&!discardPending)throw Error('Unsynced changes; retry or explicitly discard');this.closed=true;this.state={};this.pending={};this.storage.removeItem(this.key)}
}
