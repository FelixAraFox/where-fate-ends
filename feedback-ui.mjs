import {FEEDBACK_TYPES,FEEDBACK_STATUSES,chapterAnchor,paragraphAnchor,fragmentAnchor,anchorMatches,revisionOf,makePayload,makeFirebaseFeedback} from './firebase-feedback.mjs?v=20261230-feedback-v1';
export function setupFeedback({getProvider,providerNow,openAccount,allowedChapter}){
 const $=id=>document.getElementById(id),dialog=$('feedback-dialog'),ownerDialog=$('feedback-owner-dialog'),float=$('feedback-float'),form=$('feedback-form'),status=$('feedback-status'),type=$('feedback-type'),note=$('feedback-note'),suggestion=$('feedback-suggestion'),label=$('feedback-label'),consent=$('feedback-consent');
 const byNode=node=>(node?.nodeType===1?node:node?.parentElement)?.closest('#prose p[data-feedback-paragraph]');
 let context=null,draft=null,currentSelection=null,picking=false,busy=false,reopening=false,loginScroll=null,ownerBusy=false,cursor=null,ownerStatus='pending',ownerKey=null,ownerRemote=null;
 const ownerButton=$('feedback-owner-open'), floatingAction=$('feedback-floating-action'), floatingCancel=$('feedback-floating-cancel'), floatingHint=$('feedback-floating-hint');
 const noteText=(s)=>status.textContent=s;
 const currentAuth=()=>providerNow()?.auth?.currentUser;
 const remote=async()=>{const p=await getProvider();return makeFirebaseFeedback({auth:p.auth,db:p.db,firestore:p.firestore,allowedChapter})};
 const closeDialog=()=>{if(dialog.open)dialog.close()};
 function drawFloat(){
  float.hidden=!picking&&!currentSelection;floatingCancel.hidden=!picking;floatingAction.hidden=picking;floatingHint.textContent=picking?'Нажмите на нужный абзац.':'';
 }
 function stopPick(){picking=false;document.querySelector('#prose')?.classList.remove('feedback-picking');drawFloat()}
 function refreshContext(next){const old=context?.chapter;context=next;if(old!==next?.chapter){draft=null;currentSelection=null;stopPick();if(dialog.open&&!busy)closeDialog()}
  if(picking)document.querySelector('#prose')?.classList.add('feedback-picking');
  if(next&&loginScroll!==null&&draft?.chapter===next.chapter){const position=loginScroll;requestAnimationFrame(()=>requestAnimationFrame(()=>window.scrollTo({top:position,behavior:'instant'})))}if(next)void checkOwner();
 }
 function captureSelection(){
  if(!context||picking||dialog.open)return;
  const sel=window.getSelection();if(!sel||sel.isCollapsed||sel.rangeCount!==1){currentSelection=null;drawFloat();return}
  const r=sel.getRangeAt(0),first=byNode(r.startContainer),last=byNode(r.endContainer);if(!first||!last){currentSelection=null;drawFloat();return}
  try{const before=(p,node,o)=>{const a=document.createRange();a.selectNodeContents(p);a.setEnd(node,o);return a.toString().length};currentSelection=fragmentAnchor(context.paragraphs,Number(first.dataset.feedbackParagraph),Number(last.dataset.feedbackParagraph),before(first,r.startContainer,r.startOffset),before(last,r.endContainer,r.endOffset));}catch{currentSelection=null}
  drawFloat();
 }
 function createDraft(anchor){return {chapter:context.chapter,paragraphs:context.paragraphs,anchor,type:'style',note:'',suggestion:'',label:'',consent:false,receipt:null,uid:null}}
 function takeForm(){if(!draft)return;Object.assign(draft,{type:type.value,note:note.value,suggestion:suggestion.value,label:label.value,consent:consent.checked})}
 function restoreForm(){type.value=draft.type;note.value=draft.note;suggestion.value=draft.suggestion;label.value=draft.label;consent.checked=draft.consent;const a=draft.anchor;
  $('feedback-location').textContent='Глава '+draft.chapter+(a.scope==='chapter'?' · заметка о главе':(a.scope==='paragraph'?' · абзац ':' · фрагмент ')+(a.startParagraph+1)+(a.endParagraph>a.startParagraph?'–'+(a.endParagraph+1):''));
  const q=$('feedback-quote');q.textContent=a.quote;q.hidden=!a.quote;
  const auth=currentAuth();$('feedback-login').hidden=Boolean(auth?.emailVerified);$('feedback-send').hidden=!auth?.emailVerified;$('feedback-login').textContent=auth?'Подтвердить почту':'Войти / создать аккаунт';
  noteText(auth?.emailVerified?'Замечание попадёт в закрытую очередь редактора.':'Чтение остаётся гостевым. Для отправки понадобится подтверждённый аккаунт.');
 }
 function open(anchor){
  if(!context||busy)return;
  if(!draft||draft.chapter!==context.chapter)draft=createDraft(anchor);
  else if(anchor.scope!=='chapter'||draft.anchor.scope==='chapter'){draft.anchor=anchor;draft.paragraphs=context.paragraphs;draft.receipt=null;draft.uid=null;}
  restoreForm();stopPick();currentSelection=null;drawFloat();if(!dialog.open)dialog.showModal();
 }
 document.addEventListener('selectionchange',captureSelection);
 document.addEventListener('pointerup',()=>{if(!dialog.open)captureSelection()});
 floatingAction.addEventListener('pointerdown',e=>e.preventDefault());
 floatingAction.addEventListener('click',()=>{const a=currentSelection;if(a){open(a);window.getSelection()?.removeAllRanges()}});
 floatingCancel.addEventListener('click',stopPick);
 document.addEventListener('click',e=>{
  if(e.target.closest('[data-feedback-open]')){open(currentSelection||chapterAnchor());return}
  if(!picking||!context)return;const p=e.target.closest('#prose p[data-feedback-paragraph]');if(!p)return;
  e.preventDefault();try{open(paragraphAnchor(context.paragraphs,Number(p.dataset.feedbackParagraph)))}catch{}
 });
 $('feedback-close').onclick=()=>{takeForm();closeDialog()};dialog.addEventListener('cancel',e=>{if(busy){e.preventDefault();return}takeForm()});
 $('feedback-pick').onclick=()=>{if(!context||busy)return;takeForm();closeDialog();currentSelection=null;picking=true;document.querySelector('#prose')?.classList.add('feedback-picking');drawFloat()};
 $('feedback-whole').onclick=()=>{if(!draft||busy)return;takeForm();draft.anchor=chapterAnchor();draft.receipt=null;restoreForm()};
 $('feedback-login').onclick=()=>{takeForm();loginScroll=window.scrollY;closeDialog();reopening=true;openAccount()};
 form.addEventListener('submit',async e=>{e.preventDefault();if(!draft||busy)return;takeForm();const d=draft,auth=currentAuth();if(!auth?.emailVerified){noteText('Войдите и подтвердите почту перед отправкой.');return}if(!d.consent){noteText('Подтвердите отправку замечания редактору.');return}
  busy=true;$('feedback-send').disabled=true;$('feedback-close').disabled=true;$('feedback-pick').disabled=true;$('feedback-whole').disabled=true;
  const beforeScroll=window.scrollY;
  try{
   if(d.uid&&d.uid!==auth.uid){d.receipt=null;d.uid=null}
   if(!context||context.chapter!==d.chapter||!anchorMatches(context.paragraphs,d.anchor))throw Error('Глава изменилась. Выберите текст снова.');
   const payload=makePayload({...d,paragraphs:context.paragraphs,revision:await revisionOf(context.paragraphs)},allowedChapter);
   const r=await remote();d.uid=auth.uid;noteText('Отправляем…');await r.send(payload,d.receipt);draft=null;form.reset();noteText('');closeDialog();currentSelection=null;
   const receipt=$('feedback-receipt');receipt.textContent='Спасибо! Замечание передано редактору.';receipt.hidden=false;setTimeout(()=>{receipt.hidden=true},5500);
   // Dialog focus restoration can shift the viewport on mobile; never re-render the reader after sending.
   requestAnimationFrame(()=>window.scrollTo({top:beforeScroll,behavior:'instant'}));
  }catch(error){if(error.feedbackId)d.receipt=error.feedbackId;noteText(error.message||'Не удалось отправить. Повторите позже.')}
  finally{busy=false;$('feedback-send').disabled=false;$('feedback-close').disabled=false;$('feedback-pick').disabled=false;$('feedback-whole').disabled=false}
 });
 document.getElementById('reader-account-dialog').addEventListener('close',()=>{if(reopening&&draft&&context?.chapter===draft.chapter){reopening=false;const position=loginScroll;loginScroll=null;restoreForm();if(!dialog.open)dialog.showModal();if(position!==null)requestAnimationFrame(()=>requestAnimationFrame(()=>window.scrollTo({top:position,behavior:'instant'})))}else{reopening=false;loginScroll=null}});
 window.addEventListener('reader-feedback-context',e=>refreshContext(e.detail));refreshContext(window.readerFeedbackCurrent||null);
 async function checkOwner(){
  const u=currentAuth();if(!u?.emailVerified){ownerKey=null;ownerRemote=null;ownerButton.hidden=true;if(ownerDialog.open){ownerDialog.close();$('feedback-owner-list').replaceChildren()}return}
  if(ownerKey===u.uid)return;ownerKey=u.uid;ownerButton.hidden=true;try{const r=await remote();if(ownerKey!==u.uid)return;if(await r.canReview()&&ownerKey===u.uid&&currentAuth()?.uid===u.uid){ownerRemote=r;ownerButton.hidden=false}}catch{if(ownerKey===u.uid)ownerKey=null}
 }
 window.addEventListener('reader-feedback-auth',()=>{void checkOwner();if(dialog.open&&draft&&!busy){takeForm();restoreForm()}});
 async function loadOwner(append=false){
  if(!ownerRemote||ownerBusy)return;ownerBusy=true;const revision=ownerKey;const target=$('feedback-owner-list'),message=$('feedback-owner-status');
  try{const response=await ownerRemote.listOwner(ownerStatus,append?cursor:null);if(ownerKey!==revision||!ownerDialog.open)return;
   if(!append)target.replaceChildren();if(!response.rows.length&&!append){const p=document.createElement('p');p.className='muted';p.textContent='Нет замечаний в этой очереди.';target.append(p)}
   for(const row of response.rows){
    const card=document.createElement('section');card.className='feedback-review-card';
    const title=document.createElement('h3');title.textContent='Глава '+row.chapter+' · '+(FEEDBACK_TYPES[row.type]||'Другое');card.append(title);
    let meta=document.createElement('p');meta.className='muted';let date='Дата неизвестна';try{date=row.createdAt?.toDate()?.toLocaleString('ru-RU')||date}catch{};meta.textContent=(row.scope==='chapter'?'Вся глава':'Абзац '+(row.startParagraph+1)+(row.endParagraph>row.startParagraph?'–'+(row.endParagraph+1):''))+' · '+date+' · '+(FEEDBACK_STATUSES[row.status]||'Новое');card.append(meta);
    const add=(name,value)=>{if(!value)return;const p=document.createElement('p'),strong=document.createElement('strong');strong.textContent=name+': ';p.append(strong,document.createTextNode(value));card.append(p)};
    // All submitted content is untrusted text, never HTML or executable instructions.
    add('Цитата',row.quote);add('Замечание',row.note);add('Вариант правки',row.suggestion);add('Подпись',row.label);
    const link=document.createElement('a');link.textContent='Открыть главу';link.className='button';link.href='#read/'+Number(row.chapter);link.onclick=()=>ownerDialog.close();card.append(link);
    const detail=document.createElement('details'),head=document.createElement('summary');head.textContent='Редакторское решение';detail.append(head);card.append(detail);
    const noteLabel=document.createElement('label');noteLabel.textContent='Короткая заметка только автору';const txt=document.createElement('textarea');txt.maxLength=1200;txt.rows=3;noteLabel.append(txt);detail.append(noteLabel);
    let loaded=false;detail.addEventListener('toggle',async()=>{if(!detail.open||loaded||row.status==='pending')return;loaded=true;try{txt.value=(await ownerRemote.reviewNote(row.id))||''}catch{loaded=false}});
    const actions=document.createElement('div');actions.className='feedback-actions';detail.append(actions);
    for(const state of ['reviewed','accepted','rejected']){const b=document.createElement('button');b.type='button';b.className='button';b.textContent=FEEDBACK_STATUSES[state];actions.append(b);
      b.onclick=async()=>{if(!ownerRemote||ownerBusy)return;if(!txt.value.trim()){message.textContent='Сначала опишите решение.';return}ownerBusy=true;Array.from(actions.children).forEach(x=>x.disabled=true);try{await ownerRemote.decide({id:row.id,status:state,note:txt.value});message.textContent='Решение сохранено. Текст новеллы не менялся.';if(ownerStatus!==state&&ownerStatus!=='all')card.remove();else meta.textContent=meta.textContent.replace(/ · [^·]+$/,' · '+FEEDBACK_STATUSES[state]);}catch(e){message.textContent='Не удалось сохранить решение.'}finally{ownerBusy=false;Array.from(actions.children).forEach(x=>x.disabled=false)}};
    }
    target.append(card)
   }
   cursor=response.next;$('feedback-owner-more').hidden=!cursor;message.textContent=response.rows.length?'Замечания показаны только автору. Поправки не применяются автоматически.':'Очередь проверена.';
  }catch{message.textContent='Не удалось получить закрытую очередь. Доступ разрешён только автору.';target.replaceChildren();ownerButton.hidden=true}finally{ownerBusy=false}
 }
 ownerButton.onclick=()=>{if(!ownerRemote)return;document.getElementById('reader-account-dialog').close();ownerDialog.showModal();void loadOwner()};
 $('feedback-owner-close').onclick=()=>ownerDialog.close();ownerDialog.addEventListener('close',()=>{$('feedback-owner-list').replaceChildren();cursor=null});
 $('feedback-owner-filter').onchange=e=>{ownerStatus=e.target.value;void loadOwner()};$('feedback-owner-refresh').onclick=()=>void loadOwner();$('feedback-owner-more').onclick=()=>void loadOwner(true);
 return {authChanged:()=>{ownerKey=null;void checkOwner()}};
}
