// Real authentication bridge; SDK modules are passed by a future, explicitly configured UI.
// This module performs no calls at import; no real backend has been provisioned.
export function makeFirebaseReaderAuth({auth,api,remote}){
 const emailValue=v=>{const s=String(v??'').trim();if(!s||s.length>254||!s.includes('@'))throw Error('Введите корректную почту');return s};
 const passwordValue=v=>{if(typeof v!=='string'||v.length<8||v.length>128)throw Error('Пароль: минимум 8 символов');return v};
 return {
  async register({email,password,consent=false}){if(!consent)throw Error('Сначала подтвердите согласие с обработкой данных');const result=await api.createUserWithEmailAndPassword(auth,emailValue(email),passwordValue(password));try{await api.sendEmailVerification(result.user);return {requiresVerification:true,emailSent:true}}catch{return {requiresVerification:true,emailSent:false}};},
  async login({email,password}){const result=await api.signInWithEmailAndPassword(auth,emailValue(email),String(password??''));return {uid:result.user.uid,verified:result.user.emailVerified};},
  async refreshVerification(){if(!auth.currentUser)return false;await api.reload(auth.currentUser);await api.getIdToken(auth.currentUser,true);return auth.currentUser.emailVerified===true;},
  async resendVerification(){if(!auth.currentUser||auth.currentUser.emailVerified)return false;await api.sendEmailVerification(auth.currentUser);return true;},
  async resetPassword(email){await api.sendPasswordResetEmail(auth,emailValue(email));return true;},
  async signOut(state,options){await state.signOut(options);await api.signOut(auth);},
  async deleteAccount({password,confirmed=false,state}){
   if(!confirmed||!auth.currentUser)throw Error('Подтвердите удаление');const u=auth.currentUser;const credential=api.EmailAuthProvider.credential(u.email,String(password??''));await api.reauthenticateWithCredential(u,credential);
   // Clear all stored reading docs first. If auth deletion fails, surface the actual status.
   if(u.emailVerified&&remote.deleteFeedbackData)await remote.deleteFeedbackData(u.uid);await state?.signOut({discardPending:true});if(u.emailVerified)await remote.deleteReadingData(u.uid);await api.deleteUser(u);return true;
  }
 };
}
