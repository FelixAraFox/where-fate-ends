// Production adapter requires owner-provisioned Firebase web config and approved Firebase SDK.
// This file is NOT installed or served by the current reader website.
import {patchSafe,sanitizeRecord} from './state.mjs';
export function makeFirebaseReaderRemote({auth,db,firestore,allowedChapter=n=>Number.isInteger(n)&&n>=1&&n<=39}){
 const {collection,doc,getDocs,runTransaction,serverTimestamp,writeBatch}=firestore;
 function uidCheck(uid){const u=auth.currentUser;if(!u||u.uid!==uid||!u.emailVerified)throw Error('Verified signed-in account required');}
 function col(uid){return collection(db,'readerAccounts',uid,'chapters')}
 return {async list(uid){uidCheck(uid);const q=await getDocs(col(uid));uidCheck(uid);return Object.fromEntries(q.docs.map(d=>[d.id,sanitizeRecord(d.data())]));},
 async patch(uid,chapter,patch){uidCheck(uid);if(!allowedChapter(chapter))throw Error('Bad chapter');const q=patchSafe(patch),ref=doc(col(uid),String(chapter));await runTransaction(db,async tx=>{uidCheck(uid);const d=await tx.get(ref);const previous=sanitizeRecord(d.exists()?d.data():{});tx.set(ref,{v:1,chapter,...previous,...q,updatedAt:serverTimestamp()});});},
 async deleteReadingData(uid){uidCheck(uid);const q=await getDocs(col(uid));uidCheck(uid);for(let i=0;i<q.docs.length;i+=400){const batch=writeBatch(db);for(const d of q.docs.slice(i,i+400))batch.delete(d.ref);await batch.commit();}}
 };
}
