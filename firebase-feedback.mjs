const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
export const FEEDBACK_TYPES=Object.freeze({style:'Опечатка / стиль',logic:'Сюжет / логика',praise:'Понравилось',other:'Другое'});
export const FEEDBACK_STATUSES=Object.freeze({pending:'Новое',reviewed:'Разобрано',accepted:'Принято к правке',rejected:'Не менять'});
const asInt=n=>Number.isSafeInteger(n);
const safeText=(v,max)=>typeof v==='string'&&v.length<=max&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/u.test(v);
const MAX_QUOTE=1000,MAX_NOTE=1200;
export const chapterAnchor=()=>({scope:'chapter',startParagraph:-1,endParagraph:-1,startOffset:-1,endOffset:-1,quote:''});
export function paragraphAnchor(paragraphs,i){
 if(!asInt(i)||typeof paragraphs[i]!=='string'||!paragraphs[i].trim())throw Error('Выберите непустой абзац');
 let end=Math.min(paragraphs[i].length,MAX_QUOTE);if(end<paragraphs[i].length&&/[\uD800-\uDBFF]/.test(paragraphs[i][end-1]))end--;
 return {scope:'paragraph',startParagraph:i,endParagraph:i,startOffset:0,endOffset:end,quote:paragraphs[i].slice(0,end)};
}
export function fragmentAnchor(paragraphs,first,last,start,end){
 if(![first,last,start,end].every(asInt)||first<0||last<first||last>=paragraphs.length||start<0||end<0||start>paragraphs[first].length||end>paragraphs[last].length||(first===last&&end<=start))throw Error('Сначала выделите нужный текст');
 const quote=first===last?paragraphs[first].slice(start,end):[paragraphs[first].slice(start),...paragraphs.slice(first+1,last),paragraphs[last].slice(0,end)].join('\n');
 if(!quote.trim())throw Error('Сначала выделите нужный текст');
 if(quote.length>MAX_QUOTE)throw Error('Выделите фрагмент покороче, до 1000 символов');
 return {scope:'fragment',startParagraph:first,endParagraph:last,startOffset:start,endOffset:end,quote};
}
export function anchorMatches(paragraphs,a){
 if(!a||typeof a!=='object')return false;
 try{const x=a.scope==='chapter'?chapterAnchor():a.scope==='paragraph'?paragraphAnchor(paragraphs,a.startParagraph):a.scope==='fragment'?fragmentAnchor(paragraphs,a.startParagraph,a.endParagraph,a.startOffset,a.endOffset):null;
 return Boolean(x)&&Object.keys(x).every(k=>x[k]===a[k]);}catch{return false}
}
export async function revisionOf(paragraphs){
 const bytes=new TextEncoder().encode(JSON.stringify(paragraphs));const raw=await globalThis.crypto.subtle.digest('SHA-256',bytes);
 return Array.from(new Uint8Array(raw),b=>b.toString(16).padStart(2,'0')).join('');
}
export function makePayload({chapter,paragraphs,anchor,type,note,suggestion='',label='',revision},allowedChapter){
 if(!asInt(chapter)||!allowedChapter(chapter)||!anchorMatches(paragraphs,anchor)||!own(FEEDBACK_TYPES,type)||!/^\w{64}$/.test(revision)||!/^[a-f0-9]{64}$/.test(revision))throw Error('Глава или фрагмент изменились. Откройте замечание заново.');
 if(!safeText(note,MAX_NOTE)||!safeText(suggestion,MAX_NOTE)||!safeText(label,60))throw Error('Комментарий слишком длинный либо содержит неподдерживаемые символы');
 note=note.trim();suggestion=suggestion.trim();label=label.trim();if(!note&&!suggestion)throw Error('Напишите замечание или предложенную правку');
 return {v:1,chapter,revision,scope:anchor.scope,startParagraph:anchor.startParagraph,endParagraph:anchor.endParagraph,startOffset:anchor.startOffset,endOffset:anchor.endOffset,quote:anchor.quote,type,note,suggestion,label};
}
export function makeFirebaseFeedback({auth,db,firestore,allowedChapter}){
 const {collection,doc,query,where,limit,startAfter,orderBy,documentId,getDocs,getDocFromServer,writeBatch,serverTimestamp,deleteDoc}=firestore;
 const inbox=collection(db,'readerFeedback'),reviews=collection(db,'readerFeedbackReviews');
 const session=uid=>{const u=auth.currentUser;if(!u?.emailVerified||(uid&&uid!==u.uid))throw Error('Войдите в подтверждённый аккаунт');return u};
 function getRate(uid){return doc(db,'readerFeedbackRate',uid)}
 function refFor(receipt){return doc(inbox,receipt)}
 return {
  async send(payload,receipt=null){const u=session(),uid=u.uid;if(!allowedChapter(payload.chapter))throw Error('Глава не опубликована');const ref=receipt?refFor(receipt):doc(inbox),id=ref.id;
   const content={...payload,uid,status:'pending',createdAt:serverTimestamp(),reviewedAt:null};
   const batch=writeBatch(db);batch.set(ref,content);batch.set(getRate(uid),{lastAt:serverTimestamp(),feedbackId:id});
   try{session(uid);await batch.commit();session(uid);return {id,status:'sent'}}
   catch(error){try{session(uid);const read=await getDocFromServer(ref);if(read.exists()){const d=read.data();if(d.uid===uid&&Object.entries(payload).every(([k,v])=>d[k]===v))return {id,status:'sent'};}}
    catch{} const e=new Error('Не удалось подтвердить отправку. Повторите через 20 секунд.');e.feedbackId=id;throw e;
   }
  },
  async canReview(){const u=session();try{await getDocs(query(inbox,limit(1)));session(u.uid);return true}catch(error){if(error?.code==='permission-denied')return false;throw error}},
  async listOwner(status='pending',cursor=null){const u=session();if(!own(FEEDBACK_STATUSES,status)&&status!=='all')throw Error('Некорректный фильтр');const clauses=status==='all'?[]:[where('status','==',status)];
   const q=query(inbox,...clauses,orderBy(documentId()),...(cursor?[startAfter(cursor)]:[]),limit(50)),snap=await getDocs(q);session(u.uid);
   const rows=snap.docs.map(d=>({...d.data(),id:d.id})).map(({uid,...d})=>d);
   return {rows,next:snap.docs.length===50?snap.docs[snap.docs.length-1]:null};
  },
  async reviewNote(id){session();const snap=await getDocFromServer(doc(reviews,id));return snap.exists()?snap.data().note:''},
  async decide({id,status,note}){const u=session();if(!['reviewed','accepted','rejected'].includes(status)||!safeText(note,1200)||!note.trim())throw Error('Добавьте короткое редакторское решение');
   const batch=writeBatch(db);batch.update(refFor(id),{status,reviewedAt:serverTimestamp()});batch.set(doc(reviews,id),{v:1,status,note:note.trim(),reviewedAt:serverTimestamp()});session(u.uid);await batch.commit();session(u.uid);return true},
  async deleteOwned(uid){session(uid);const rate=getRate(uid);const r=await getDocFromServer(rate);
   // The rate record remains until its server-side cooldown has passed. This also prevents delete-then-spam.
   if(r.exists()&&Date.now()-r.data().lastAt.toMillis()<20000)throw Error('Подождите 20 секунд после последнего замечания и повторите удаление');
   if(r.exists()){await deleteDoc(rate);session(uid)}
   while(true){const snap=await getDocs(query(inbox,where('uid','==',uid),limit(100)));session(uid);if(snap.empty)break;const b=writeBatch(db);for(const d of snap.docs)b.delete(d.ref);await b.commit();}
   return true
  }
 };
}
