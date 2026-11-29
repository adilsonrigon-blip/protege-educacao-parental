// Protege build V13.14.0 - produtividade, auditoria, segurança e paginação
console.info("Protege build V13.9.1 - hotfix celular Quero Participar");
const ProtegeApp = (() => {
  const config = window.PROTEGE_CONFIG || {};
  const configured = Boolean(config.SUPABASE_URL && config.SUPABASE_ANON_KEY && window.supabase?.createClient);
  const db = configured ? window.supabase.createClient(config.SUPABASE_URL, config.SUPABASE_ANON_KEY) : null;
  const LOCAL_LEADS_KEY = 'protegeFamiliasInteressadas';

  function getLocalLeads() {
    try { return JSON.parse(localStorage.getItem(LOCAL_LEADS_KEY) || '[]'); } catch { return []; }
  }
  function setLocalLeads(items) { localStorage.setItem(LOCAL_LEADS_KEY, JSON.stringify(items)); }
  function uid() { return crypto.randomUUID ? crypto.randomUUID() : `local-${Date.now()}-${Math.random().toString(16).slice(2)}`; }
  function esc(v='') { return String(v).replace(/[&<>'"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c])); }
  function statusLabel(s) { return ({novo:'Novo',em_contato:'Em contato',aprovado:'Aprovado',nao_aprovado:'Não aprovado',convertido:'Convertido'})[s] || s; }
  function formatDate(v) { if (!v) return '—'; return new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'short'}).format(new Date(v)); }
  function onlyDigits(v='') { return String(v).replace(/\D/g,''); }
  function validCpf(value) {
    const cpf=onlyDigits(value);
    if(!/^\d{11}$/.test(cpf)||/^(\d)\1{10}$/.test(cpf))return false;
    for(const size of [9,10]){let sum=0;for(let i=0;i<size;i++)sum+=Number(cpf[i])*(size+1-i);let digit=(sum*10)%11;if(digit===10)digit=0;if(digit!==Number(cpf[size]))return false;}
    return true;
  }
  function cpfPatch(cpf1,cpf2){
    const a=onlyDigits(cpf1),b=onlyDigits(cpf2);
    if(!validCpf(a)||b&&!validCpf(b)||a===b)throw new Error('Informe CPF válido para o responsável 1 e CPF diferente e válido para o responsável 2, quando preenchido.');
    return {cpf_responsavel1:a,cpf_responsavel2:b||null};
  }

  async function currentSession() {
    if (!configured) return localStorage.getItem('protegeLoggedIn') === 'true' ? { user: { email: 'modo@demonstracao.local' } } : null;
    const { data } = await db.auth.getSession();
    return data.session;
  }

  async function requireAuth() {
    if (!document.body.dataset.requiresAuth) return;
    const session = await currentSession();
    if (!session) window.location.href = 'login.html';
  }

  async function loadLeads() {
    if (!configured) return getLocalLeads().sort((a,b)=>new Date(b.created_at)-new Date(a.created_at));
    const { data, error } = await db.from('familias_interessadas').select('*, filhos_interesse(*)').order('created_at',{ascending:false});
    if (error) throw error;
    return data || [];
  }

  async function updateLead(id, patch) {
    if (!configured) {
      const items = getLocalLeads();
      const i = items.findIndex(x => x.id === id);
      if (i >= 0) { items[i] = {...items[i], ...patch, updated_at:new Date().toISOString()}; setLocalLeads(items); }
      return;
    }
    const { error } = await db.from('familias_interessadas').update({...patch,updated_at:new Date().toISOString()}).eq('id',id);
    if (error) throw error;
  }

  async function loadOngs(activeOnly=false) {
    if (!configured) return [];
    let q = db.from('ongs').select('*').order('nome',{ascending:true});
    if (activeOnly) q = q.eq('status','ativa');
    const { data, error } = await q;
    if (error) throw error;
    return data || [];
  }

  async function saveOng(payload) {
    if (!configured) throw new Error('Supabase não configurado.');
    const body = {...payload, updated_at:new Date().toISOString()};
    const { data, error } = await db.from('ongs').insert(body).select().single();
    if (error) throw error;
    return data;
  }

  async function updateOng(id, patch) {
    if (!configured) throw new Error('Supabase não configurado.');
    const { data, error } = await db.from('ongs').update({...patch,updated_at:new Date().toISOString()}).eq('id',id).select().single();
    if (error) throw error;
    return data;
  }

  async function loadFamilies() {
    if (!configured) return [];
    const { data, error } = await db.from('familias').select('*, filhos(*), ongs(id,nome,status)').order('created_at',{ascending:false});
    if (error) throw error;
    return data || [];
  }

  async function loadAdolescents() {
    if (!configured) return [];
    const { data, error } = await db.from('cadastros_adolescentes').select('id,nome,data_nascimento,cpf,celular,email,created_at').order('nome',{ascending:true});
    if (error) throw error;
    return data || [];
  }

  async function loadFamiliesPage({page=1,pageSize=25,q='',ong_id=''}={}) {
    if (!configured) return {rows:[],count:0,page,pageSize};
    let query=db.from('familias').select('*, filhos(*), ongs(id,nome,status)',{count:'exact'}).order('created_at',{ascending:false});
    if(ong_id) query=query.eq('ong_id',ong_id);
    const term=String(q||'').trim().replace(/[,%()]/g,' ');
    if(term) query=query.or(`responsavel1.ilike.%${term}%,responsavel2.ilike.%${term}%,telefone.ilike.%${term}%,email.ilike.%${term}%,cidade.ilike.%${term}%`);
    const from=(Math.max(1,page)-1)*pageSize;
    const {data,error,count}=await query.range(from,from+pageSize-1);
    if(error) throw error;
    return {rows:data||[],count:count||0,page,pageSize};
  }

  async function loadAttendancesPage({page=1,pageSize=25,status=''}={}) {
    if (!configured) return {rows:[],count:0,page,pageSize};
    let query=db.from('atendimentos').select('*, profissionais(nome,ong_id,ongs(id,nome)), filhos(nome), familias(responsavel1,responsavel2,ong_id,ongs(id,nome)), cadastros_adolescentes(id,nome,data_nascimento,celular,email)',{count:'exact'}).order('data_hora',{ascending:false});
    if(status) query=query.eq('status',status);
    const from=(Math.max(1,page)-1)*pageSize;
    const {data,error,count}=await query.range(from,from+pageSize-1);
    if(error) throw error;
    return {rows:data||[],count:count||0,page,pageSize};
  }

  async function auditPatch(patch={}) {
    const session=await currentSession();
    return {...patch,updated_at:new Date().toISOString(),updated_by:session?.user?.id||null,updated_by_email:session?.user?.email||null};
  }

  async function updateFamilyOng(id, ong_id) {
    if (!configured) throw new Error('Supabase não configurado.');
    const body=await auditPatch({ong_id:ong_id||null});
    const { data, error } = await db.from('familias').update(body).eq('id',id).select('*, filhos(*), ongs(id,nome,status)').single();
    if (error) throw error;
    return data;
  }

  async function updateFamily(id, patch) {
    if (!configured) throw new Error('Supabase não configurado.');
    const body=await auditPatch(patch);
    const {data,error}=await db.from('familias').update(body).eq('id',id).select('*, filhos(*), ongs(id,nome,status)').single();
    if(error) throw error;
    return data;
  }

  async function updateChild(id, patch) {
    if (!configured) throw new Error('Supabase não configurado.');
    const body=await auditPatch(patch);
    const {data,error}=await db.from('filhos').update(body).eq('id',id).select().single();
    if(error) throw error;
    return data;
  }

  async function saveChild(payload) {
    if (!configured) throw new Error('Supabase não configurado.');
    const body=await auditPatch(payload);
    const {data,error}=await db.from('filhos').insert(body).select().single();
    if(error) throw error;
    return data;
  }

  async function convertLead(id) {
    if (!configured) throw new Error('Supabase não configurado.');
    const { data, error } = await db.rpc('converter_interesse_em_familia',{p_interesse_id:id});
    if (error) throw error;
    return data;
  }

  async function loadProfessionals() {
    if (!configured) return [];
    const { data, error } = await db.from('profissionais').select('*, ongs(id,nome,status)').order('nome',{ascending:true});
    if (error) throw error;
    return data || [];
  }

  async function saveProfessional(payload) {
    if (!configured) throw new Error('Supabase não configurado.');
    const session = await currentSession();
    const body = {...payload, updated_at:new Date().toISOString()};
    if (session?.user && payload.email && session.user.email && payload.email.toLowerCase() === session.user.email.toLowerCase()) body.auth_user_id = session.user.id;
    const { data, error } = await db.from('profissionais').insert(body).select().single();
    if (error) throw error;
    return data;
  }

  async function manageProfessionalAccess(payload) {
    if (!configured) throw new Error('Supabase não configurado.');
    const session = await currentSession();
    if (!session?.access_token) throw new Error('Sessão expirada. Entre novamente.');
    const response = await fetch(`${config.SUPABASE_URL}/functions/v1/administrar-profissional`, {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${session.access_token}`, 'apikey': config.SUPABASE_ANON_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result?.error || `Falha ao administrar profissional (${response.status}).`);
    return result;
  }

  async function loadProfessionalsWithAccess(params={}) {
    const result = await manageProfessionalAccess({action:'list', ...params});
    return params?.paginated ? result : (result?.profissionais || []);
  }

  async function createProfessionalWithAccess(payload) {
    return manageProfessionalAccess({action:'create', ...payload});
  }

  async function updateProfessionalAccess(profissional_id, perfil, status) {
    return manageProfessionalAccess({
      action:'set-profile',
      profissional_id,
      perfil,
      ativo: status !== 'inativo'
    });
  }

  async function resetProfessionalPassword(profissional_id, password) {
    return manageProfessionalAccess({action:'reset-password', profissional_id, password});
  }

  async function updateProfessionalOng(profissional_id, ong_id) {
    return manageProfessionalAccess({action:'set-ong', profissional_id, ong_id:ong_id||null});
  }

  async function updateProfessionalDetails(profissional_id, patch) {
    return manageProfessionalAccess({action:'update-details', profissional_id, ...patch});
  }

  async function loadAttendances(familyId=null, limit=100) {
    if (!configured) return [];
    let q = db.from('atendimentos').select('*, profissionais(nome,ong_id,ongs(id,nome)), filhos(nome), familias(responsavel1,responsavel2,ong_id,ongs(id,nome)), cadastros_adolescentes(id,nome,data_nascimento,celular,email)').order('data_hora',{ascending:false}).limit(limit);
    if (familyId) q = q.eq('familia_id',familyId);
    const { data, error } = await q;
    if (error) throw error;
    return data || [];
  }

  async function saveAttendance(payload) {
    if (!configured) throw new Error('Supabase não configurado.');
    const session = await currentSession();
    const body = {...payload, created_by: session?.user?.id || null, updated_at:new Date().toISOString()};
    const { data, error } = await db.from('atendimentos').insert(body).select().single();
    if (error) throw error;
    return data;
  }

  async function loadAttendanceEvolutions(attendanceId) {
    if (!configured) return [];
    const { data, error } = await db.from('atendimento_evolucoes').select('*, profissionais(nome)').eq('atendimento_id',attendanceId).order('created_at',{ascending:true});
    if (error) throw error;
    return data || [];
  }

  async function saveAttendanceEvolution(payload) {
    if (!configured) throw new Error('Supabase não configurado.');
    const session = await currentSession();
    const body = {...payload, created_by:session?.user?.id || null};
    const { data, error } = await db.from('atendimento_evolucoes').insert(body).select('*, profissionais(nome)').single();
    if (error) throw error;
    return data;
  }

  async function loadSchedules(start=null,end=null) {
    if (!configured) return [];
    let q=db.from('agenda').select('*, profissionais(nome,ong_id,ongs(id,nome)), filhos(nome), familias(responsavel1,responsavel2,ong_id,ongs(id,nome)), cadastros_adolescentes(id,nome,data_nascimento,celular,email)').order('data_inicio',{ascending:true});
    if(start) q=q.gte('data_inicio',start);
    if(end) q=q.lt('data_inicio',end);
    const {data,error}=await q; if(error) throw error; return data||[];
  }

  async function getSchedule(id) {
    if (!configured) return null;
    const {data,error}=await db.from('agenda').select('*, profissionais(nome,ong_id,ongs(id,nome)), filhos(nome), familias(responsavel1,responsavel2,ong_id,ongs(id,nome)), cadastros_adolescentes(id,nome,data_nascimento,celular,email)').eq('id',id).single();
    if(error) throw error; return data;
  }

  async function saveSchedule(payload) {
    if (!configured) throw new Error('Supabase não configurado.');
    const session=await currentSession();
    const body={...payload,created_by:session?.user?.id||null,updated_at:new Date().toISOString()};
    const {data,error}=await db.from('agenda').insert(body).select().single(); if(error) throw error; return data;
  }

  async function updateSchedule(id,patch) {
    if (!configured) throw new Error('Supabase não configurado.');
    const {data,error}=await db.from('agenda').update({...patch,updated_at:new Date().toISOString()}).eq('id',id).select().single(); if(error) throw error; return data;
  }

  async function countNewLeads() {
    try {
      let n = 0;
      if (!configured) {
        n = getLocalLeads().filter(x=>x.status==='novo').length;
      } else {
        const { count, error } = await db.from('familias_interessadas').select('id',{count:'exact',head:true}).eq('status','novo');
        if (error) throw error;
        n = count || 0;
      }
      document.querySelectorAll('#sidebarLeadCount').forEach(el=>el.textContent=n);
      const dash = document.getElementById('dashboardNewLeads'); if (dash) dash.textContent=n;
      return n;
    } catch (e) {
      console.warn(e);
      return 0;
    }
  }

  return {configured,db,esc,statusLabel,formatDate,onlyDigits,validCpf,cpfPatch,uid,getLocalLeads,setLocalLeads,currentSession,requireAuth,loadLeads,updateLead,loadOngs,saveOng,updateOng,loadFamilies,loadAdolescents,loadFamiliesPage,updateFamilyOng,updateFamily,updateChild,saveChild,convertLead,loadProfessionals,saveProfessional,manageProfessionalAccess,loadProfessionalsWithAccess,createProfessionalWithAccess,updateProfessionalAccess,resetProfessionalPassword,updateProfessionalOng,updateProfessionalDetails,loadAttendances,loadAttendancesPage,saveAttendance,loadAttendanceEvolutions,saveAttendanceEvolution,loadSchedules,getSchedule,saveSchedule,updateSchedule,countNewLeads};
})();

// =========================================================
// V13.9 — Máscaras e validações brasileiras
// Telefone/Celular, CPF e CNPJ
// =========================================================
function protegeDigits(value=''){return String(value).replace(/\D/g,'');}
function protegeMaskPhone(value=''){
  const d=protegeDigits(value).slice(0,11);
  if(!d)return '';
  if(d.length<=2)return `(${d}`;
  if(d.length<=6)return `(${d.slice(0,2)}) ${d.slice(2)}`;
  if(d.length<=10)return `(${d.slice(0,2)}) ${d.slice(2,6)}-${d.slice(6)}`;
  return `(${d.slice(0,2)}) ${d.slice(2,7)}-${d.slice(7)}`;
}
function protegeMaskCpf(value=''){
  const d=protegeDigits(value).slice(0,11);
  return d.replace(/^(\d{3})(\d)/,'$1.$2').replace(/^(\d{3})\.(\d{3})(\d)/,'$1.$2.$3').replace(/\.(\d{3})(\d)/,'.$1-$2');
}
function protegeMaskCnpj(value=''){
  const d=protegeDigits(value).slice(0,14);
  return d.replace(/^(\d{2})(\d)/,'$1.$2').replace(/^(\d{2})\.(\d{3})(\d)/,'$1.$2.$3').replace(/\.(\d{3})(\d)/,'.$1/$2').replace(/(\/\d{4})(\d)/,'$1-$2');
}
function protegeValidCpf(value=''){
  const cpf=protegeDigits(value);
  if(cpf.length!==11||/^(\d)\1{10}$/.test(cpf))return false;
  let sum=0;for(let i=0;i<9;i++)sum+=Number(cpf[i])*(10-i);
  let d1=(sum*10)%11;if(d1===10)d1=0;if(d1!==Number(cpf[9]))return false;
  sum=0;for(let i=0;i<10;i++)sum+=Number(cpf[i])*(11-i);
  let d2=(sum*10)%11;if(d2===10)d2=0;return d2===Number(cpf[10]);
}
function protegeValidCnpj(value=''){
  const cnpj=protegeDigits(value);
  if(cnpj.length!==14||/^(\d)\1{13}$/.test(cnpj))return false;
  const calc=(weights)=>{let sum=0;for(let i=0;i<weights.length;i++)sum+=Number(cnpj[i])*weights[i];const r=sum%11;return r<2?0:11-r;};
  if(calc([5,4,3,2,9,8,7,6,5,4,3,2])!==Number(cnpj[12]))return false;
  return calc([6,5,4,3,2,9,8,7,6,5,4,3,2])===Number(cnpj[13]);
}
function protegeFieldKind(input){
  const key=`${input.name||''} ${input.id||''} ${input.dataset.mask||''}`.toLowerCase();
  if(/cnpj/.test(key))return 'cnpj';
  if(/cpf/.test(key))return 'cpf';
  if(/celular|whatsapp|whats/.test(key))return 'celular';
  if(/telefone|phone|fone/.test(key))return 'telefone';
  return '';
}
function protegeValidateBrField(input,showMessage=true){
  const kind=protegeFieldKind(input);if(!kind)return true;
  const value=input.value.trim(),d=protegeDigits(value);
  let valid=true,message='';
  if(!value){valid=!input.required;message=input.required?'Este campo é obrigatório.':'';}
  else if(kind==='cpf'){valid=protegeValidCpf(value);message='Informe um CPF válido.';}
  else if(kind==='cnpj'){valid=protegeValidCnpj(value);message='Informe um CNPJ válido.';}
  else if(kind==='celular'){valid=d.length===11&&d[2]==='9';message='Informe um celular válido com DDD. Use 11 dígitos e o número deve começar com 9 após o DDD, por exemplo (11) 99999-9999.';}
  else if(kind==='telefone'){valid=(d.length===10||d.length===11);message='Informe um telefone válido com DDD.';}
  input.setCustomValidity(valid?'':message);
  input.classList.toggle('field-invalid',!valid);
  input.classList.toggle('field-valid',valid&&!!value);
  let feedback=input.parentElement?.querySelector(':scope > .field-validation-message');
  if(!valid&&showMessage){if(!feedback){feedback=document.createElement('small');feedback.className='field-validation-message';input.insertAdjacentElement('afterend',feedback);}feedback.textContent=message;}
  else if(feedback)feedback.remove();
  return valid;
}
function protegeApplyBrMask(input){
  const kind=protegeFieldKind(input);if(!kind)return;
  if(kind==='cpf'){input.value=protegeMaskCpf(input.value);input.maxLength=14;input.inputMode='numeric';if(!input.placeholder)input.placeholder='000.000.000-00';}
  else if(kind==='cnpj'){input.value=protegeMaskCnpj(input.value);input.maxLength=18;input.inputMode='numeric';if(!input.placeholder)input.placeholder='00.000.000/0000-00';}
  else {input.value=protegeMaskPhone(input.value);input.maxLength=15;input.inputMode='tel';if(!input.placeholder)input.placeholder='(11) 99999-9999';}
}
function initBrazilianFieldValidation(){
  const bind=()=>document.querySelectorAll('input[name],input[id]').forEach(input=>{
    if(!protegeFieldKind(input)||input.dataset.brValidationBound==='1')return;
    input.dataset.brValidationBound='1';protegeApplyBrMask(input);
    input.addEventListener('input',()=>{protegeApplyBrMask(input);input.setCustomValidity('');input.classList.remove('field-invalid','field-valid');const m=input.parentElement?.querySelector(':scope > .field-validation-message');if(m)m.remove();});
    input.addEventListener('blur',()=>protegeValidateBrField(input,true));
  });
  bind();
  // cobre campos que sejam adicionados dinamicamente no futuro
  const observer=new MutationObserver(bind);observer.observe(document.body,{childList:true,subtree:true});
  // captura o submit antes dos handlers das telas: inválido não chega ao Supabase
  document.addEventListener('submit',e=>{
    const fields=[...e.target.querySelectorAll('input[name],input[id]')].filter(i=>protegeFieldKind(i));
    let firstInvalid=null;
    fields.forEach(i=>{if(!protegeValidateBrField(i,true)&&!firstInvalid)firstInvalid=i;});
    if(firstInvalid){e.preventDefault();e.stopImmediatePropagation();firstInvalid.focus();firstInvalid.reportValidity();}
  },true);
}


// V13.9.6 — controle genérico dos modais de criação
function initCreateRecordDialogs(){
  const openButtons = document.querySelectorAll('[data-open-create-dialog]');
  const closeButtons = document.querySelectorAll('[data-close-create-dialog]');

  openButtons.forEach(button => {
    if (button.dataset.createDialogBound === '1') return;
    button.dataset.createDialogBound = '1';

    button.addEventListener('click', () => {
      const dialogId = button.dataset.openCreateDialog;
      const dialog = dialogId ? document.getElementById(dialogId) : null;
      if (!dialog) {
        console.error(`Protege: diálogo de criação não encontrado: ${dialogId || '(sem id)'}`);
        return;
      }

      if (dialog.open) return;

      try {
        if (typeof dialog.showModal === 'function') {
          dialog.showModal();
        } else {
          dialog.setAttribute('open', '');
        }
      } catch (err) {
        console.error('Protege: não foi possível abrir o diálogo.', err);
        dialog.setAttribute('open', '');
      }

      requestAnimationFrame(() => {
        dialog.querySelector('input:not([type="hidden"]), select, textarea, button')?.focus();
      });
    });
  });

  closeButtons.forEach(button => {
    if (button.dataset.createDialogCloseBound === '1') return;
    button.dataset.createDialogCloseBound = '1';

    button.addEventListener('click', () => {
      const dialog = button.closest('dialog');
      if (!dialog) return;
      if (typeof dialog.close === 'function') dialog.close();
      else dialog.removeAttribute('open');
    });
  });

  document.querySelectorAll('dialog.create-record-dialog').forEach(dialog => {
    if (dialog.dataset.createDialogBackdropBound === '1') return;
    dialog.dataset.createDialogBackdropBound = '1';

    dialog.addEventListener('click', event => {
      if (event.target !== dialog) return;
      const rect = dialog.getBoundingClientRect();
      const inside =
        event.clientX >= rect.left &&
        event.clientX <= rect.right &&
        event.clientY >= rect.top &&
        event.clientY <= rect.bottom;

      if (!inside) {
        if (typeof dialog.close === 'function') dialog.close();
        else dialog.removeAttribute('open');
      }
    });

    dialog.addEventListener('cancel', event => {
      event.preventDefault();
      if (typeof dialog.close === 'function') dialog.close();
      else dialog.removeAttribute('open');
    });
  });
}


async function updateProfessionalGreeting() {
  const greeting = document.getElementById('professionalGreeting');
  if (!greeting) return;

  try {
    const session = await ProtegeApp.currentSession();
    const user = session?.user;
    if (!user) return;

    let fullName =
      user.user_metadata?.nome ||
      user.user_metadata?.name ||
      user.user_metadata?.full_name ||
      '';

    if (!fullName && ProtegeApp.configured) {
      const professionals = await ProtegeApp.loadProfessionals();
      const email = String(user.email || '').trim().toLowerCase();

      const professional = professionals.find(p =>
        (p.auth_user_id && p.auth_user_id === user.id) ||
        (email && String(p.email || '').trim().toLowerCase() === email)
      );

      fullName = professional?.nome || '';
    }

    const firstName = String(fullName || '').trim().split(/\s+/)[0];
    if (firstName) greeting.textContent = `Olá, ${firstName} 👋`;
  } catch (error) {
    console.warn('Protege: não foi possível personalizar a saudação.', error);
  }
}

document.addEventListener('DOMContentLoaded', async () => {
  initBrazilianFieldValidation();
  initCreateRecordDialogs();
  document.querySelectorAll('form').forEach(bindCepAutoFill);
  await ProtegeApp.requireAuth();
  const currentAccessProfile = await initAdminNavigationAndGuard();
  if (currentAccessProfile?.perfil === 'admin' && currentAccessProfile?.ativo !== false) {
    window.PROTEGE_ADMIN_READY = true;
    window.ProtegeRefreshPendingBadges = ()=>protegeLoadAdminPendingCounts(currentAccessProfile);
    window.addEventListener('pageshow',()=>protegeLoadAdminPendingCounts(currentAccessProfile));
  }
  if (document.body.dataset.requiresAdmin && currentAccessProfile?.perfil !== 'admin') return;
  if (document.getElementById('professionalGreeting')) await updateProfessionalGreeting();

  const year = document.getElementById('year');
  if (year) year.textContent = new Date().getFullYear();

  // Menu público controlado pelo script compartilhado.


  const loginPasswordInput = document.getElementById('password');
  const toggleLoginPassword = document.getElementById('toggleLoginPassword');
  toggleLoginPassword?.addEventListener('click', () => {
    const showing = loginPasswordInput?.type === 'text';
    if (loginPasswordInput) loginPasswordInput.type = showing ? 'password' : 'text';
    toggleLoginPassword.textContent = showing ? 'Mostrar' : 'Ocultar';
    toggleLoginPassword.setAttribute('aria-pressed', showing ? 'false' : 'true');
    toggleLoginPassword.setAttribute('aria-label', showing ? 'Mostrar senha' : 'Ocultar senha');
  });

  // LOGIN REAL COM SUPABASE; fallback demonstrativo enquanto o projeto não estiver configurado.
  const loginForm = document.getElementById('loginForm');
  if (loginForm) {
    const message = document.getElementById('loginMessage');
    if (!ProtegeApp.configured) {
      const hint = document.createElement('p');
      hint.className = 'setup-hint';
      hint.innerHTML = '<strong>Modo de configuração:</strong> o Supabase ainda não foi conectado. O login funciona em modo demonstrativo neste navegador.';
      loginForm.before(hint);
    }
    loginForm.addEventListener('submit', async e => {
      e.preventDefault();
      const email = document.getElementById('email').value.trim();
      const password = document.getElementById('password').value;
      message.textContent = 'Entrando...';
      try {
        if (!ProtegeApp.configured) {
          localStorage.setItem('protegeLoggedIn','true');
        } else {
          const { error } = await ProtegeApp.db.auth.signInWithPassword({email,password});
          if (error) throw error;
        }
        message.textContent = 'Acesso realizado. Abrindo painel...';
        setTimeout(()=>window.location.href='dashboard.html',350);
      } catch (err) {
        const authMessage=String(err?.message||'').toLowerCase();
        message.textContent = authMessage.includes('banned') ? 'Seu pré-cadastro ainda não está liberado. Aguarde a aprovação da equipe Protege.' : 'Não foi possível entrar. Confira e-mail e senha.';
        console.error(err);
      }
    });
  }

  document.getElementById('logoutBtn')?.addEventListener('click', async () => {
    if (ProtegeApp.configured) await ProtegeApp.db.auth.signOut();
    localStorage.removeItem('protegeLoggedIn');
    window.location.href='index.html';
  });

  // CADASTRO PÚBLICO DE INTERESSE
  initInterestForm();

  // DASHBOARD E FILA DE FAMÍLIAS
  if (document.getElementById('recentLeads')) await initDashboardLeads();
  if (document.getElementById('leadsTable')) await initLeadsPage();
  if (document.getElementById('familiesTable')) await initFamiliesPage();
  if (document.getElementById('ongsTable')) await initOngsPage();
  if (document.getElementById('professionalsTable')) await initProfessionalsPage();
  if (document.getElementById('dashboardAttendances')) await initDashboardCore();
  if (document.getElementById('attendancesTable')) await initAttendancesPage();
  if (document.getElementById('agendaDayList')) await initAgendaPage();
  if (document.getElementById('reportsTable')) await initReportsPage();
  if (document.getElementById('testimonialsAdminList')) await initContentAdminPage();
  if (document.body.dataset.requiresAuth) await ProtegeApp.countNewLeads();

  // WIZARD DE ATENDIMENTO
  initAttendanceWizard();
});

async function lookupBrazilianCep(rawCep){
  const cep=ProtegeApp.onlyDigits(rawCep||'');
  if(cep.length!==8) return null;
  const response=await fetch(`https://viacep.com.br/ws/${cep}/json/`,{headers:{Accept:'application/json'}});
  if(!response.ok) throw new Error('Não foi possível consultar o CEP.');
  const data=await response.json();
  if(data?.erro) throw new Error('CEP não encontrado.');
  return data;
}

function bindCepAutoFill(form){
  if(!form)return;
  const cepInput=form.elements?.cep;
  if(!cepInput||cepInput.dataset.cepAutofillBound==='true')return;
  cepInput.dataset.cepAutofillBound='true';
  cepInput.setAttribute('inputmode','numeric');
  cepInput.setAttribute('autocomplete','postal-code');
  let feedback=form.querySelector('.cep-feedback');
  if(!feedback){
    feedback=document.createElement('small');
    feedback.className='cep-feedback';
    feedback.setAttribute('aria-live','polite');
    cepInput.insertAdjacentElement('afterend',feedback);
  }
  const setValue=(name,value)=>{const el=form.elements?.[name];if(el&&value)el.value=value;};
  const run=async()=>{
    const cep=ProtegeApp.onlyDigits(cepInput.value);
    if(cep.length!==8){feedback.textContent=cep.length?'Informe um CEP com 8 dígitos.':'';return;}
    feedback.textContent='Buscando endereço...';
    try{
      const address=await lookupBrazilianCep(cep);
      setValue('logradouro',address.logradouro);
      setValue('bairro',address.bairro);
      setValue('cidade',address.localidade);
      setValue('estado',address.uf);
      cepInput.value=`${cep.slice(0,5)}-${cep.slice(5)}`;
      feedback.textContent='Endereço preenchido pelo CEP.';
      form.elements?.numero?.focus();
    }catch(err){feedback.textContent=err?.message||'CEP não encontrado.';}
  };
  cepInput.addEventListener('input',()=>{const d=ProtegeApp.onlyDigits(cepInput.value).slice(0,8);cepInput.value=d.length>5?`${d.slice(0,5)}-${d.slice(5)}`:d;feedback.textContent='';});
  cepInput.addEventListener('blur',run);
}

function initInterestForm() {
  const form = document.getElementById('interestForm');
  if (!form) return;
  const rows = document.getElementById('interestChildren');
  const add = document.getElementById('addInterestChild');
  const message = document.getElementById('interestMessage');
  const submit = document.getElementById('interestSubmitBtn');
  bindCepAutoFill(form);

  function updateRemoveButtons() {
    const buttons = rows.querySelectorAll('.remove-child');
    buttons.forEach(btn => btn.disabled = buttons.length === 1);
  }
  add?.addEventListener('click', () => {
    const row = document.createElement('div');
    row.className='child-row';
    row.innerHTML=`<label><span class="mobile-label">Nome do filho(a)</span><input name="childName[]" type="text" required placeholder="Nome"></label><label><span class="mobile-label">Idade</span><input name="childAge[]" type="number" required min="0" max="99" placeholder="Idade"></label><button class="small-btn remove-child" type="button" aria-label="Excluir filho">Excluir</button>`;
    rows.appendChild(row); updateRemoveButtons(); row.querySelector('input')?.focus();
  });
  rows.addEventListener('click',e=>{ const btn=e.target.closest('.remove-child'); if(!btn||btn.disabled)return; btn.closest('.child-row').remove(); updateRemoveButtons(); });

  form.addEventListener('submit', async e => {
    e.preventDefault();
    if (!form.reportValidity()) return;
    submit.disabled=true; submit.textContent='Enviando...'; message.textContent=''; message.removeAttribute('data-state');
    const fd=new FormData(form);
    const id=ProtegeApp.uid();
    const cpf1=String(fd.get('cpf_responsavel1')||'').replace(/\D/g,'');
    const cpf2=String(fd.get('cpf_responsavel2')||'').replace(/\D/g,'');
    const cpfValid=ProtegeApp.validCpf;
    if(!cpfValid(cpf1)|| (cpf2&&!cpfValid(cpf2)) || (cpf2===cpf1)){
      message.textContent='Informe CPF válido para o responsável 1 e, se preenchido, CPF diferente e válido para o responsável 2.';
      message.scrollIntoView({behavior:'smooth',block:'center'});
      submit.disabled=false;submit.textContent='Enviar cadastro';return;
    }
    const family={
      id,
      cpf_responsavel1:cpf1,cpf_responsavel2:cpf2||null,
      responsavel1:String(fd.get('responsavel1')).trim(), responsavel2:String(fd.get('responsavel2')||'').trim()||null,
      telefone:String(fd.get('telefone')).trim(), email:String(fd.get('email')||'').trim()||null,
      cep:String(fd.get('cep')).trim(), logradouro:String(fd.get('logradouro')).trim(), numero:String(fd.get('numero')).trim(),
      complemento:String(fd.get('complemento')||'').trim()||null, bairro:String(fd.get('bairro')).trim(), cidade:String(fd.get('cidade')).trim(),
      estado:String(fd.get('estado')).trim().toUpperCase(), status:'novo', observacoes:null, origem:'site', consentimento:true,
      created_at:new Date().toISOString(), updated_at:new Date().toISOString()
    };
    const names=fd.getAll('childName[]'), ages=fd.getAll('childAge[]');
    const children=names.map((nome,i)=>({id:ProtegeApp.uid(),familia_interesse_id:id,nome:String(nome).trim(),idade:Number(ages[i]),created_at:new Date().toISOString()}));
    try {
      if (!ProtegeApp.configured) {
        family.filhos_interesse=children;
        const list=ProtegeApp.getLocalLeads(); list.push(family); ProtegeApp.setLocalLeads(list);
        message.textContent='Cadastro salvo com sucesso no modo de teste. Após conectar o Supabase, os novos cadastros ficarão disponíveis para toda a equipe.';
      } else {
        let res=await ProtegeApp.db.from('familias_interessadas').insert(family);
        if(res.error) throw res.error;
        res=await ProtegeApp.db.from('filhos_interesse').insert(children);
        if(res.error) throw res.error;
        message.textContent='Cadastro enviado com sucesso! A equipe Protege entrará em contato com você.';
      }
      message.dataset.state='success';
      form.reset(); rows.innerHTML=`<div class="child-row"><label><span class="mobile-label">Nome do filho(a)</span><input name="childName[]" type="text" required placeholder="Nome"></label><label><span class="mobile-label">Idade</span><input name="childAge[]" type="number" required min="0" max="99" placeholder="Idade"></label><button class="small-btn remove-child" type="button" aria-label="Excluir filho" disabled>Excluir</button></div>`;
      message.scrollIntoView({behavior:'smooth',block:'center'});
    } catch(err) {
      console.error(err); message.removeAttribute('data-state'); message.textContent=(err?.code==='23505')?'Este CPF já possui cadastro. Entre em contato com a equipe PROTEGE.':'Não foi possível enviar agora. Verifique os dados e tente novamente.';
      message.scrollIntoView({behavior:'smooth',block:'center'});
    } finally { submit.disabled=false; submit.textContent='Enviar cadastro'; updateRemoveButtons(); }
  });
  updateRemoveButtons();
}

async function initDashboardLeads() {
  const box=document.getElementById('recentLeads');
  try {
    const leads=await ProtegeApp.loadLeads();
    const familyMetric=document.getElementById('dashboardFamilies');
    if(familyMetric){ try{ const families=await ProtegeApp.loadFamilies(); familyMetric.textContent=families.length; }catch(e){ familyMetric.textContent='0'; } }
    const recent=leads.slice(0,4);
    box.innerHTML=recent.length?recent.map(x=>`<a class="recent-lead" href="familias-interessadas.html?id=${encodeURIComponent(x.id)}"><div><b>${ProtegeApp.esc(x.responsavel1)}</b><small>${ProtegeApp.esc(x.cidade)}/${ProtegeApp.esc(x.estado)} · ${ProtegeApp.formatDate(x.created_at)}</small></div><span class="status-pill status-${ProtegeApp.esc(x.status)}">${ProtegeApp.statusLabel(x.status)}</span></a>`).join(''):'<div class="empty-state">Nenhum cadastro recebido ainda.</div>';
  } catch(e) { box.innerHTML='<div class="empty-state">Não foi possível carregar os cadastros.</div>'; console.error(e); }
}

async function initLeadsPage() {
  const tbody=document.querySelector('#leadsTable tbody');
  const search=document.getElementById('leadSearch');
  const filter=document.getElementById('leadStatusFilter');
  const dialog=document.getElementById('leadDialog');
  const editForm=document.getElementById('leadEditForm');
  let leads=[]; let active=null;

  async function refresh() {
    try { leads=await ProtegeApp.loadLeads(); render(); metrics(); await ProtegeApp.countNewLeads(); openFromQuery(); }
    catch(e){ tbody.innerHTML='<tr><td colspan="7" class="empty-state">Não foi possível carregar. Confira a conexão com o Supabase e o login.</td></tr>'; console.error(e); }
  }
  function metrics(){
    const set=(id,n)=>{const el=document.getElementById(id);if(el)el.textContent=n;};
    set('metricNew',leads.filter(x=>x.status==='novo').length); set('metricContact',leads.filter(x=>x.status==='em_contato').length); set('metricApproved',leads.filter(x=>x.status==='aprovado').length); set('metricTotal',leads.length);
  }
  function childrenOf(x){ return x.filhos_interesse || []; }
  function render(){
    const q=(search.value||'').toLowerCase().trim(), st=filter.value;
    const items=leads.filter(x=>(!st||x.status===st)&&(!q||[x.responsavel1,x.responsavel2,x.telefone,x.email,x.cidade].filter(Boolean).join(' ').toLowerCase().includes(q)));
    tbody.innerHTML=items.length?items.map(x=>`<tr><td>${ProtegeApp.formatDate(x.created_at)}</td><td><b>${ProtegeApp.esc(x.responsavel1)}</b>${x.responsavel2?`<small>${ProtegeApp.esc(x.responsavel2)}</small>`:''}</td><td>${ProtegeApp.esc(x.telefone)}${x.email?`<small>${ProtegeApp.esc(x.email)}</small>`:''}</td><td>${childrenOf(x).length}</td><td>${ProtegeApp.esc(x.cidade)}/${ProtegeApp.esc(x.estado)}</td><td><span class="status-pill status-${ProtegeApp.esc(x.status)}">${ProtegeApp.statusLabel(x.status)}</span></td><td><button class="small-btn view-lead" data-id="${ProtegeApp.esc(x.id)}">Abrir</button></td></tr>`).join(''):'<tr><td colspan="7" class="empty-state">Nenhum cadastro encontrado.</td></tr>';
  }
  function openLead(id){
    active=leads.find(x=>x.id===id); if(!active)return;
    document.getElementById('dialogFamilyName').textContent=active.responsavel1;
    document.getElementById('leadEditStatus').value=active.status;
    editForm.elements.cpf_responsavel1.value=active.cpf_responsavel1||'';
    editForm.elements.cpf_responsavel2.value=active.cpf_responsavel2||'';
    document.getElementById('leadNotes').value=active.observacoes||'';
    document.getElementById('leadWhatsapp').href=`https://wa.me/55${ProtegeApp.onlyDigits(active.telefone)}?text=${encodeURIComponent(`Olá, ${active.responsavel1}! Aqui é da equipe Protege Educação Parental. Recebemos seu cadastro de interesse no programa.`)}`;
    const ch=childrenOf(active);
    document.getElementById('leadDetails').innerHTML=`
      <div class="detail-card"><span>Responsáveis</span><b>${ProtegeApp.esc(active.responsavel1)}</b>${active.responsavel2?`<small>${ProtegeApp.esc(active.responsavel2)}</small>`:''}</div>
      <div class="detail-card"><span>CPFs</span><b>${ProtegeApp.esc(active.cpf_responsavel1||'Não informado')}</b><small>${ProtegeApp.esc(active.cpf_responsavel2||'')}</small></div>
      <div class="detail-card"><span>Contato</span><b>${ProtegeApp.esc(active.telefone)}</b><small>${ProtegeApp.esc(active.email||'Sem e-mail')}</small></div>
      <div class="detail-card detail-wide"><span>Endereço</span><b>${ProtegeApp.esc(active.logradouro)}, ${ProtegeApp.esc(active.numero)}${active.complemento?' · '+ProtegeApp.esc(active.complemento):''}</b><small>${ProtegeApp.esc(active.bairro)} · ${ProtegeApp.esc(active.cidade)}/${ProtegeApp.esc(active.estado)} · CEP ${ProtegeApp.esc(active.cep)}</small></div>
      <div class="detail-card detail-wide"><span>Filhos</span>${ch.length?ch.map(c=>`<div class="child-chip"><b>${ProtegeApp.esc(c.nome)}</b><small>${ProtegeApp.esc(c.idade)} ano(s)</small></div>`).join(''):'<small>Nenhum filho cadastrado.</small>'}</div>`;
    dialog.showModal();
  }
  function openFromQuery(){ const id=new URLSearchParams(location.search).get('id'); if(id&&leads.some(x=>x.id===id)){openLead(id); history.replaceState({},'',location.pathname);} }
  tbody.addEventListener('click',e=>{const b=e.target.closest('.view-lead');if(b)openLead(b.dataset.id);});
  search.addEventListener('input',render); filter.addEventListener('change',render);
  editForm.addEventListener('submit',async e=>{
    e.preventDefault();if(!active)return;
    const msg=document.getElementById('leadDialogMessage');
    const status=document.getElementById('leadEditStatus').value;
    const observacoes=document.getElementById('leadNotes').value.trim()||null;
    let cpfs;try{cpfs=ProtegeApp.cpfPatch(editForm.elements.cpf_responsavel1.value,editForm.elements.cpf_responsavel2.value);}catch(err){msg.textContent=err.message;return;}
    const saveButton=editForm.querySelector('button[type="submit"]');
    if(status==='convertido'&&active.status!=='convertido'){
      msg.textContent='Para converter, selecione Aprovado ou use o botão Converter em família.';return;
    }
    if(active.status==='convertido'&&status!=='convertido'){
      msg.textContent='Uma família convertida não pode voltar a um status anterior por esta tela.';return;
    }
    if(status==='aprovado'&&!confirm(`Aprovar ${active.responsavel1} e cadastrar a família e seus filhos?`))return;
    if(saveButton)saveButton.disabled=true;
    msg.textContent=status==='aprovado'?'Aprovando e cadastrando família e filhos...':'Salvando...';
    try{
      if(status==='aprovado'){
        // A RPC faz a inserção de família/filhos e a mudança para "convertido" na mesma transação.
        // Não marcar "aprovado" isoladamente: isso deixaria a família fora da tabela familias.
        await ProtegeApp.updateLead(active.id,{observacoes,...cpfs});
        const familyId=await ProtegeApp.convertLead(active.id);
        if(!familyId)throw new Error('A conversão não retornou o identificador da família.');
        msg.textContent='Família e filhos cadastrados com sucesso.';
        await refresh();
        window.location.href=`familias.html?id=${encodeURIComponent(familyId)}`;
      }else{
        await ProtegeApp.updateLead(active.id,{status,observacoes,...cpfs});
        msg.textContent='Alterações salvas.';await refresh();
        setTimeout(()=>dialog.close(),450);
      }
    }catch(err){
      console.error(err);
      msg.textContent=`Não foi possível concluir a operação: ${err?.message||'erro inesperado'}. Nenhuma aprovação foi confirmada nesta tela.`;
    }finally{if(saveButton)saveButton.disabled=false;}
  });
  document.getElementById('convertLeadBtn').addEventListener('click',async()=>{
    if(!active)return;
    const btn=document.getElementById('convertLeadBtn');
    const msg=document.getElementById('leadDialogMessage');
    if(active.status==='convertido'){ msg.textContent='Esta família já foi convertida.'; return; }
    if(!confirm(`Converter o cadastro de ${active.responsavel1} em família atendida?`)) return;
    let cpfs;try{cpfs=ProtegeApp.cpfPatch(editForm.elements.cpf_responsavel1.value,editForm.elements.cpf_responsavel2.value);}catch(err){msg.textContent=err.message;return;}
    btn.disabled=true; msg.textContent='Convertendo família e filhos...';
    try{
      await ProtegeApp.updateLead(active.id,cpfs);
      const familyId=await ProtegeApp.convertLead(active.id);
      msg.textContent='Família convertida com sucesso. Abrindo cadastro...';
      await refresh();
      setTimeout(()=>{ window.location.href=`familias.html?id=${encodeURIComponent(familyId)}`; },500);
    }catch(err){
      console.error(err);
      msg.textContent=err?.message?.includes('converter_interesse_em_familia')
        ? 'A função de conversão ainda não existe no banco. Execute o arquivo supabase-v8-conversao.sql no Supabase.'
        : `Não foi possível converter: ${err?.message || 'erro inesperado'}`;
    }finally{ btn.disabled=false; }
  });
  await refresh();
}



function ProtegePrintDocument({title, subtitle='', sections='', footer='Protege · Educação Parental'}){
  const logoUrl=new URL('logo-protege.jpeg',location.href).href;
  const emittedAt=new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'short'}).format(new Date());
  const doc=`<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>${ProtegeApp.esc(title)}</title>
  <style>
    @page{size:A4 portrait;margin:11mm 11mm 14mm}
    *{box-sizing:border-box}
    body{margin:0;font-family:Arial,Helvetica,sans-serif;color:#241c2a;font-size:9.5px;line-height:1.32;background:#fff}
    .print-head{display:grid;grid-template-columns:82px 1fr 185px;gap:14px;align-items:center;border-bottom:2px solid #6f2c91;padding:0 0 10px;margin:0 0 10px}
    .print-brand img{width:74px;height:auto;display:block}
    .print-title h1{margin:0;color:#4f2476;font-size:20px;line-height:1.05;text-transform:uppercase;letter-spacing:-.3px}
    .print-title p{margin:5px 0 0;color:#746a79;font-size:9px}
    .print-meta{text-align:right;border-left:1px solid #ded3e5;padding-left:12px;color:#6f6474;font-size:8px;line-height:1.55}
    .print-meta b{display:block;color:#2b2230;font-size:9px}
    .print-confidential{margin-top:3px;font-weight:700;color:#6f2c91}
    .print-section{border:1px solid #e5dce9;border-radius:10px;padding:10px 11px;margin:0 0 9px;break-inside:auto}
    .print-section>h2{display:flex;align-items:center;gap:6px;margin:0 0 8px;padding:0 0 6px;border-bottom:1px solid #d9c8e2;color:#5d2684;font-size:11px;text-transform:uppercase;letter-spacing:.15px}
    .print-grid{display:grid;grid-template-columns:1fr 1fr;gap:7px}
    .print-card{border:1px solid #e8e1eb;border-radius:8px;padding:7px 9px;background:#fff;min-height:42px;break-inside:avoid}
    .print-card.wide{grid-column:1/-1}
    .print-card span,.print-field span{display:block;color:#735589;text-transform:uppercase;letter-spacing:.04em;font-size:6.8px;margin-bottom:2px}
    .print-card b{font-size:10px;color:#1f1824}
    .print-card small{display:block;color:#746a79;margin-top:2px;font-size:8px}
    .print-chip{display:inline-block;background:#f5eff8;border-radius:999px;padding:3px 7px;margin:2px 4px 1px 0}
    .print-step{display:grid;grid-template-columns:25px 118px 1fr;column-gap:8px;align-items:start;border:0;border-bottom:1px solid #eee8f1;border-radius:0;padding:6px 2px;margin:0;break-inside:avoid}
    .print-step:last-child{border-bottom:0}
    .print-step h3{grid-column:1/3;margin:0;color:#52217a;font-size:9.5px}
    .print-step h3:before{content:'›';display:inline-flex;align-items:center;justify-content:center;width:18px;height:18px;border-radius:50%;background:#f0e8f5;margin-right:7px;color:#632b88;font-weight:700}
    .print-step .print-field{grid-column:3;margin:0 0 4px;display:grid;grid-template-columns:145px 1fr;gap:8px}
    .print-step .print-field span{margin:0}
    .print-field p{margin:0;white-space:pre-wrap;color:#251e29}
    .print-timeline{border-left:2px solid #d9c2e5;padding-left:13px;margin:2px 0 0 5px}
    .print-evolution{position:relative;margin:0 0 10px;break-inside:avoid}
    .print-evolution:before{content:'';position:absolute;width:7px;height:7px;border-radius:50%;background:#6f2c91;left:-18px;top:3px}
    .print-evolution h3{font-size:9px;color:#52217a;margin:0 0 2px}
    .print-evolution p{white-space:pre-wrap;margin:3px 0}
    .print-evolution small{color:#756a79;font-size:7.5px}
    .print-table{width:100%;border-collapse:collapse}
    .print-table th,.print-table td{padding:5px;border-bottom:1px solid #ece6ee;text-align:left;vertical-align:top}
    .print-table th{font-size:7px;text-transform:uppercase;color:#735589;background:#faf7fb}
    .print-empty{color:#817484;font-style:italic}
    .print-footer{position:fixed;bottom:0;left:0;right:0;border-top:1px solid #e4dbe8;padding-top:4px;text-align:center;color:#837789;font-size:7px;background:#fff}
    .print-footer:after{content:"  •  Documento de uso interno"}
    @media print{
      body{-webkit-print-color-adjust:exact;print-color-adjust:exact}
      .print-section{box-shadow:none}
      .no-print{display:none!important}
    }
  </style></head><body>
  <header class="print-head">
    <div class="print-brand"><img src="${logoUrl}" alt="Protege"></div>
    <div class="print-title"><h1>${ProtegeApp.esc(title)}</h1><p>${ProtegeApp.esc(subtitle)}</p></div>
    <div class="print-meta"><span>EMITIDO EM</span><b>${ProtegeApp.esc(emittedAt)}</b><div class="print-confidential">DOCUMENTO DE USO INTERNO</div></div>
  </header>
  ${sections}
  <footer class="print-footer">${ProtegeApp.esc(footer)}</footer>
  <script>window.addEventListener('load',()=>setTimeout(()=>window.print(),350));<\/script></body></html>`;
  return doc;
}

function openProtegePrintWindow(initialTitle='Preparando documento...'){
  const w=window.open('','_blank');
  if(!w){alert('O navegador bloqueou a janela de impressão. Permita pop-ups para este site e tente novamente.');return null;}
  w.document.open();w.document.write(`<!DOCTYPE html><html><head><title>${initialTitle}</title></head><body style="font-family:Arial;padding:30px">Preparando documento...</body></html>`);w.document.close();
  return w;
}

function writeProtegePrintWindow(w,content){
  if(!w)return;w.document.open();w.document.write(content);w.document.close();
}

async function initFamiliesPage() {
  const tbody=document.querySelector('#familiesTable tbody');
  const search=document.getElementById('familySearch');
  const ongFilter=document.getElementById('familyOngFilter');
  const dialog=document.getElementById('familyDialog');
  const familyPager=document.getElementById('familyPagination');
  let families=[],ongs=[],activeFamily=null,familyPage=1,familyTotal=0; const familyPageSize=25;

  function childrenOf(x){return x.filhos||[];}
  function familyName(f){return [f.responsavel1,f.responsavel2].filter(Boolean).join(' / ')||'Família';}
  function filtered(){
    const q=(search?.value||'').trim().toLowerCase(),oid=ongFilter?.value||'';
    return families.filter(f=>{
      if(oid&&f.ong_id!==oid)return false;
      if(!q)return true;
      return [f.responsavel1,f.responsavel2,f.telefone,f.email,f.cidade,f.estado,f.ongs?.nome,...childrenOf(f).map(c=>c.nome)]
        .filter(Boolean).join(' ').toLowerCase().includes(q);
    });
  }
  function render(){
    const rows=filtered();
    tbody.innerHTML=rows.length?rows.map(f=>`<tr>
      <td>${ProtegeApp.formatDate(f.created_at)}</td>
      <td><b>${ProtegeApp.esc(f.responsavel1)}</b>${f.responsavel2?`<small>${ProtegeApp.esc(f.responsavel2)}</small>`:''}</td>
      <td>${ProtegeApp.esc(f.telefone||'—')}${f.email?`<small>${ProtegeApp.esc(f.email)}</small>`:''}</td>
      <td>${childrenOf(f).length}</td>
      <td>${ProtegeApp.esc(f.cidade||'—')}${f.estado?'/'+ProtegeApp.esc(f.estado):''}</td>
      <td>${ProtegeApp.esc(f.ongs?.nome||'—')}</td>
      <td><span class="status-pill status-aprovado">${ProtegeApp.esc(f.status||'ativa')}</span></td>
      <td><button class="small-btn view-family" data-id="${ProtegeApp.esc(f.id)}">Abrir</button></td>
    </tr>`).join(''):'<tr><td colspan="8" class="empty-state">Nenhuma família encontrada.</td></tr>';
  }
  function renderDetails(f){
    const ch=childrenOf(f);
    document.getElementById('familyDetails').innerHTML=`
      <div class="detail-card"><span>Responsáveis</span><b>${ProtegeApp.esc(f.responsavel1)}</b>${f.responsavel2?`<small>${ProtegeApp.esc(f.responsavel2)}</small>`:''}</div>
      <div class="detail-card"><span>CPFs</span><b>${ProtegeApp.esc(f.cpf_responsavel1||'Não informado')}</b><small>${ProtegeApp.esc(f.cpf_responsavel2||'')}</small></div>
      <div class="detail-card"><span>Contato</span><b>${ProtegeApp.esc(f.telefone||'—')}</b><small>${ProtegeApp.esc(f.email||'Sem e-mail')}</small></div>
      <div class="detail-card"><span>ONG vinculada</span><b>${ProtegeApp.esc(f.ongs?.nome||'Nenhuma')}</b></div>
      <div class="detail-card detail-wide"><span>Endereço</span><b>${ProtegeApp.esc(f.logradouro||'')}${f.numero?', '+ProtegeApp.esc(f.numero):''}${f.complemento?' · '+ProtegeApp.esc(f.complemento):''}</b><small>${ProtegeApp.esc(f.bairro||'')} · ${ProtegeApp.esc(f.cidade||'')}${f.estado?'/'+ProtegeApp.esc(f.estado):''} · CEP ${ProtegeApp.esc(f.cep||'')}</small></div>
      <div class="detail-card"><span>Data de cadastro</span><b>${ProtegeApp.formatDate(f.created_at)}</b></div>
      <div class="detail-card"><span>Última alteração</span><b>${ProtegeApp.formatDate(f.updated_at)}</b><small>${ProtegeApp.esc(f.updated_by_email||'—')}</small></div>
      <div class="detail-card detail-wide"><span>Filhos</span>${ch.length?ch.map(c=>`<div class="child-chip"><b>${ProtegeApp.esc(c.nome)}</b><small>${c.idade??'—'} ano(s) · cadastro ${ProtegeApp.formatDate(c.created_at)}</small></div>`).join(''):'<small>Nenhum filho cadastrado.</small>'}</div>`;
  }
  function familyChildEditRow(c=null){
    const isNew=!c?.id;
    return `<div class="child-edit-row ${isNew?'child-edit-row-new':''}" data-child-id="${ProtegeApp.esc(c?.id||'')}">
      <div class="child-edit-fields">
        <label>Nome do filho(a)<input class="child-edit-name" value="${ProtegeApp.esc(c?.nome||'')}" placeholder="Nome completo"></label>
        <label>Idade<input class="child-edit-age" type="number" min="0" max="99" value="${ProtegeApp.esc(c?.idade??'')}" placeholder="Idade"></label>
      </div>
      <div class="child-edit-meta">
        <small>${isNew?'Novo filho — será cadastrado ao salvar':`Cadastrado em ${ProtegeApp.formatDate(c.created_at)}`}</small>
        ${isNew?'<button class="small-btn remove-new-family-child" type="button">Remover</button>':''}
      </div>
    </div>`;
  }
  function fillFamilyEdit(f){
    const form=document.getElementById('familyEditForm'); if(!form)return;
    ['responsavel1','responsavel2','cpf_responsavel1','cpf_responsavel2','telefone','email','cep','logradouro','numero','complemento','bairro','cidade','estado','status','observacoes'].forEach(k=>{
      const el=form.elements[k]; if(el) el.value=f[k]??'';
    });
    const box=document.getElementById('familyChildrenEdit');
    box.innerHTML=childrenOf(f).length
      ? childrenOf(f).map(c=>familyChildEditRow(c)).join('')
      : '<div class="empty-state family-no-children">Nenhum filho cadastrado. Clique em “+ Adicionar filho”.</div>';
  }
  function setFamilyEditMode(editing){
    const details=document.getElementById('familyDetails');
    const section=document.getElementById('familyEditSection');
    const editButton=document.getElementById('editFamilyBtn');
    if(details)details.hidden=editing;
    if(section)section.hidden=!editing;
    if(editButton)editButton.hidden=editing;
    if(editing&&section){
      requestAnimationFrame(()=>{
        section.scrollIntoView({behavior:'smooth',block:'start'});
        section.querySelector('input,select,textarea')?.focus({preventScroll:true});
      });
    }
  }
  async function renderHistory(f){
    const box=document.getElementById('familyHistory');
    box.innerHTML='<div class="empty-state">Carregando histórico...</div>';
    try{
      const items=await ProtegeApp.loadAttendances(f.id,30);
      box.innerHTML=items.length?items.map(a=>`<div class="history-item"><div><b>${ProtegeApp.formatDate(a.data_hora)}</b><small>${ProtegeApp.esc(a.profissionais?.nome||'Profissional não informado')} · ${ProtegeApp.esc(a?.dados?.membro_atendido||a.filhos?.nome||a.tipo_alvo||'família')}</small></div><span class="status-pill">${ProtegeApp.esc(a.status)}</span></div>`).join(''):'<div class="empty-state">Nenhum atendimento registrado para esta família.</div>';
    }catch(err){console.error(err);box.innerHTML='<div class="empty-state">Histórico indisponível.</div>';}
  }
  async function openFamily(id){
    const f=families.find(x=>x.id===id);if(!f)return;activeFamily=f;
    document.getElementById('familyDialogName').textContent=familyName(f);
    renderDetails(f);
    document.getElementById('familyOngSelect').value=f.ong_id||'';
    document.getElementById('familyOngMessage').textContent='';
    document.getElementById('familyWhatsapp').href=`https://wa.me/55${ProtegeApp.onlyDigits(f.telefone||'')}`;
    document.getElementById('newAttendanceForFamily').href=`atendimento.html?familia=${encodeURIComponent(f.id)}`;
    dialog.showModal();await renderHistory(f);
  }

  function renderFamilyPager(){if(!familyPager)return;const pages=Math.max(1,Math.ceil(familyTotal/familyPageSize));familyPager.innerHTML=`<button type="button" class="small-btn" data-family-page="prev" ${familyPage<=1?'disabled':''}>← Anterior</button><span>Página <strong>${familyPage}</strong> de ${pages} · ${familyTotal} família(s)</span><button type="button" class="small-btn" data-family-page="next" ${familyPage>=pages?'disabled':''}>Próxima →</button>`;}
  async function reloadFamiliesPage(){const result=await ProtegeApp.loadFamiliesPage({page:familyPage,pageSize:familyPageSize,q:search?.value||'',ong_id:ongFilter?.value||''});families=result.rows||[];familyTotal=Number(result.count||0);document.getElementById('metricFamilies').textContent=familyTotal;render();renderFamilyPager();}

  try{
    const [pageData,loadedOngs,childCountRes]=await Promise.all([ProtegeApp.loadFamiliesPage({page:1,pageSize:familyPageSize}),ProtegeApp.loadOngs(),ProtegeApp.db.from('filhos').select('id',{count:'exact',head:true})]);families=pageData.rows||[];familyTotal=Number(pageData.count||0);ongs=loadedOngs;
    document.getElementById('metricFamilies').textContent=familyTotal;
    document.getElementById('metricChildren').textContent=childCountRes.count||0;
    const activeOptions=ongs.filter(o=>o.status==='ativa').map(o=>`<option value="${ProtegeApp.esc(o.id)}">${ProtegeApp.esc(o.nome)}</option>`).join('');
    document.getElementById('familyOngSelect').innerHTML='<option value="">Nenhuma ONG</option>'+activeOptions;
    if(ongFilter)ongFilter.innerHTML='<option value="">Todas as ONGs</option>'+ongs.map(o=>`<option value="${ProtegeApp.esc(o.id)}">${ProtegeApp.esc(o.nome)}</option>`).join('');
    render();renderFamilyPager();
    const id=new URLSearchParams(location.search).get('id');
    if(id&&families.some(f=>f.id===id)){await openFamily(id);history.replaceState({},'',location.pathname);}
  }catch(err){console.error(err);tbody.innerHTML='<tr><td colspan="8" class="empty-state">Não foi possível carregar as famílias. Execute o SQL da V13.6.</td></tr>';}

  document.getElementById('saveFamilyOng')?.addEventListener('click',async()=>{
    if(!activeFamily)return;
    const b=document.getElementById('saveFamilyOng'),m=document.getElementById('familyOngMessage');
    b.disabled=true;m.textContent='Salvando...';
    try{
      const updated=await ProtegeApp.updateFamilyOng(activeFamily.id,document.getElementById('familyOngSelect').value||null);
      const idx=families.findIndex(x=>x.id===activeFamily.id);if(idx>=0)families[idx]=updated;
      activeFamily=updated;renderDetails(updated);render();m.textContent='ONG vinculada atualizada.';
    }catch(err){console.error(err);m.textContent='Não foi possível atualizar: '+(err?.message||'erro inesperado');}
    finally{b.disabled=false;}
  });

  bindCepAutoFill(document.getElementById('familyEditForm'));
  document.getElementById('editFamilyBtn')?.addEventListener('click',()=>{
    if(!activeFamily)return;
    fillFamilyEdit(activeFamily);
    document.getElementById('familyEditMessage').textContent='';
    setFamilyEditMode(true);
  });
  document.getElementById('cancelFamilyEdit')?.addEventListener('click',()=>setFamilyEditMode(false));
  document.getElementById('addFamilyChild')?.addEventListener('click',()=>{
    const box=document.getElementById('familyChildrenEdit');
    box.querySelector('.family-no-children')?.remove();
    box.insertAdjacentHTML('beforeend',familyChildEditRow());
    box.lastElementChild?.querySelector('.child-edit-name')?.focus();
  });
  document.getElementById('familyChildrenEdit')?.addEventListener('click',e=>{
    const btn=e.target.closest('.remove-new-family-child');
    if(!btn)return;
    btn.closest('.child-edit-row')?.remove();
    const box=document.getElementById('familyChildrenEdit');
    if(!box.querySelector('.child-edit-row')){
      box.innerHTML='<div class="empty-state family-no-children">Nenhum filho cadastrado. Clique em “+ Adicionar filho”.</div>';
    }
  });
  document.getElementById('familyEditForm')?.addEventListener('submit',async e=>{
    e.preventDefault(); if(!activeFamily)return;
    const m=document.getElementById('familyEditMessage'),b=document.getElementById('saveFamilyEdit'),fd=new FormData(e.currentTarget);
    b.disabled=true;m.textContent='Salvando alterações...';
    try{
      const patch={};
      ['responsavel1','responsavel2','cpf_responsavel1','cpf_responsavel2','telefone','email','cep','logradouro','numero','complemento','bairro','cidade','estado','status','observacoes'].forEach(k=>patch[k]=String(fd.get(k)||'').trim()||null);
      if(!patch.responsavel1||!patch.telefone) throw new Error('Mãe/responsável 1 e telefone são obrigatórios.');
      // Famílias legadas sem CPF: não incluir campos de CPF vazios no UPDATE.
      // Novos CPFs informados continuam sujeitos à validação e ao gatilho do banco.
      const cpfPrincipal=ProtegeApp.onlyDigits(fd.get('cpf_responsavel1'));
      const cpfSecundario=ProtegeApp.onlyDigits(fd.get('cpf_responsavel2'));
      const legadoSemCpf=!ProtegeApp.onlyDigits(activeFamily.cpf_responsavel1);
      if(legadoSemCpf && !cpfPrincipal && !cpfSecundario){
        delete patch.cpf_responsavel1;
        delete patch.cpf_responsavel2;
      }else{
        Object.assign(patch,ProtegeApp.cpfPatch(cpfPrincipal,cpfSecundario));
      }
      patch.estado=patch.estado?patch.estado.toUpperCase():null;
      await ProtegeApp.updateFamily(activeFamily.id,patch);
      for(const row of document.querySelectorAll('#familyChildrenEdit .child-edit-row')){
        const nome=row.querySelector('.child-edit-name').value.trim();
        const age=row.querySelector('.child-edit-age').value;
        if(!nome) throw new Error('Informe o nome de todos os filhos adicionados.');
        const childPatch={nome,idade:age===''?null:Number(age)};
        if(row.dataset.childId){
          await ProtegeApp.updateChild(row.dataset.childId,childPatch);
        }else{
          await ProtegeApp.saveChild({familia_id:activeFamily.id,...childPatch});
        }
      }
      families=await ProtegeApp.loadFamilies(); activeFamily=families.find(x=>x.id===activeFamily.id);
      render();renderDetails(activeFamily);fillFamilyEdit(activeFamily);setFamilyEditMode(false);m.textContent='Dados atualizados com sucesso.';
    }catch(err){m.textContent='Não foi possível salvar: '+(err?.message||'erro inesperado');}
    finally{b.disabled=false;}
  });

  document.getElementById('printFamilyPdf')?.addEventListener('click',async()=>{
    if(!activeFamily)return;
    const printWindow=openProtegePrintWindow('Cadastro da Família');if(!printWindow)return;
    try{
      const f=activeFamily,ch=childrenOf(f),historyItems=await ProtegeApp.loadAttendances(f.id,100);
      const familyTitle=familyName(f);
      const address=[`${f.logradouro||''}${f.numero?', '+f.numero:''}${f.complemento?' · '+f.complemento:''}`,[f.bairro,f.cidade&&f.estado?`${f.cidade}/${f.estado}`:f.cidade||f.estado].filter(Boolean).join(' · '),f.cep?`CEP ${f.cep}`:''].filter(Boolean);
      const childrenHtml=ch.length?ch.map(c=>`<span class="print-chip"><b>${ProtegeApp.esc(c.nome)}</b> · ${ProtegeApp.esc(c.idade??'—')} ano(s)</span>`).join(''):'<span class="print-empty">Nenhum filho cadastrado.</span>';
      const historyHtml=historyItems.length?`<table class="print-table"><thead><tr><th>Data</th><th>Atendimento para</th><th>Profissional</th><th>Status</th></tr></thead><tbody>${historyItems.map(a=>`<tr><td>${ProtegeApp.esc(ProtegeApp.formatDate(a.data_hora))}</td><td>${ProtegeApp.esc(a?.dados?.membro_atendido||a?.filhos?.nome||(a.tipo_alvo==='familia'?'Família completa':a.tipo_alvo==='responsaveis'?'Responsável(is)':'—'))}</td><td>${ProtegeApp.esc(a.profissionais?.nome||'—')}</td><td>${ProtegeApp.esc(a.status||'—')}</td></tr>`).join('')}</tbody></table>`:'<p class="print-empty">Nenhum atendimento registrado para esta família.</p>';
      const sections=`
        <section class="print-section"><h2>Dados da família</h2><div class="print-grid">
          <div class="print-card"><span>Responsáveis</span><b>${ProtegeApp.esc(f.responsavel1||'—')}</b>${f.responsavel2?`<small>${ProtegeApp.esc(f.responsavel2)}</small>`:''}</div>
          <div class="print-card"><span>Contato</span><b>${ProtegeApp.esc(f.telefone||'—')}</b><small>${ProtegeApp.esc(f.email||'Sem e-mail')}</small></div>
          <div class="print-card"><span>Status</span><b>${ProtegeApp.esc(f.status||'ativa')}</b><small>Cadastrada em ${ProtegeApp.esc(ProtegeApp.formatDate(f.created_at))}</small></div>
          <div class="print-card"><span>ONG vinculada</span><b>${ProtegeApp.esc(f.ongs?.nome||'Nenhuma')}</b></div>
          <div class="print-card wide"><span>Endereço</span><b>${ProtegeApp.esc(address[0]||'—')}</b><small>${ProtegeApp.esc(address.slice(1).join(' · ')||'')}</small></div>
          <div class="print-card wide"><span>Filhos</span>${childrenHtml}</div>
        </div></section>
        <section class="print-section"><h2>Resumo de acompanhamento</h2><div class="print-grid"><div class="print-card"><span>Filhos vinculados</span><b>${ch.length}</b></div><div class="print-card"><span>Atendimentos registrados</span><b>${historyItems.length}</b></div></div></section>
        <section class="print-section"><h2>Histórico de atendimentos</h2>${historyHtml}</section>`;
      writeProtegePrintWindow(printWindow,ProtegePrintDocument({title:'Cadastro da Família',subtitle:familyTitle,sections}));
    }catch(err){console.error(err);printWindow.document.body.innerHTML='<p>Não foi possível preparar o documento para impressão.</p>';}
  });

  let familySearchTimer;search?.addEventListener('input',()=>{clearTimeout(familySearchTimer);familySearchTimer=setTimeout(async()=>{familyPage=1;try{await reloadFamiliesPage()}catch(err){console.error(err)}},300)});
  ongFilter?.addEventListener('change',async()=>{familyPage=1;try{await reloadFamiliesPage()}catch(err){console.error(err)}});
  familyPager?.addEventListener('click',async e=>{const b=e.target.closest('[data-family-page]');if(!b||b.disabled)return;const pages=Math.max(1,Math.ceil(familyTotal/familyPageSize));if(b.dataset.familyPage==='prev'&&familyPage>1)familyPage--;if(b.dataset.familyPage==='next'&&familyPage<pages)familyPage++;try{await reloadFamiliesPage()}catch(err){console.error(err)}});
  tbody.addEventListener('click',async e=>{const b=e.target.closest('.view-family');if(b)await openFamily(b.dataset.id);});
}

async function initOngsPage(){
  const tbody=document.querySelector('#ongsTable tbody'), form=document.getElementById('ongForm');
  const search=document.getElementById('ongSearch'), statusFilter=document.getElementById('ongStatusFilter');
  const msg=document.getElementById('ongMessage'), dialog=document.getElementById('ongDetailDialog');
  let items=[],active=null;

  const norm=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  function filtered(){
    const q=norm(search?.value).trim(),st=statusFilter?.value||'';
    return items.filter(o=>{
      if(st&&o.status!==st)return false;
      if(!q)return true;
      return norm([o.nome,o.cnpj,o.responsavel,o.telefone,o.email,o.cidade].join(' ')).includes(q);
    });
  }
  function render(){
    const rows=filtered();
    document.getElementById('ongResultCount').textContent=`${rows.length} ${rows.length===1?'ONG':'ONGs'}`;
    tbody.innerHTML=rows.length?rows.map(o=>`<tr>
      <td><b>${ProtegeApp.esc(o.nome)}</b></td><td>${ProtegeApp.esc(o.cnpj||'—')}</td>
      <td>${ProtegeApp.esc(o.responsavel||'—')}</td><td>${ProtegeApp.esc(o.telefone||'—')}</td>
      <td>${ProtegeApp.esc(o.email||'—')}</td><td>${ProtegeApp.formatDate(o.created_at)}</td><td><span class="status-pill ${o.status==='ativa'?'status-aprovado':'status-nao_aprovado'}">${ProtegeApp.esc(o.status)}</span></td>
      <td><button class="small-btn view-ong" data-id="${ProtegeApp.esc(o.id)}">Abrir</button></td>
    </tr>`).join(''):'<tr><td colspan="8" class="empty-state">Nenhuma ONG encontrada.</td></tr>';
  }
  async function refresh(){items=await ProtegeApp.loadOngs();render();}
  function open(id){
    const o=items.find(x=>x.id===id);if(!o)return;active=o;
    document.getElementById('ongDetailName').textContent=o.nome;
    document.getElementById('ongDetailGrid').innerHTML=`
      <div class="detail-card"><span>CNPJ</span><b>${ProtegeApp.esc(o.cnpj||'—')}</b></div>
      <div class="detail-card"><span>Responsável</span><b>${ProtegeApp.esc(o.responsavel||'—')}</b></div>
      <div class="detail-card"><span>Telefone</span><b>${ProtegeApp.esc(o.telefone||'—')}</b></div>
      <div class="detail-card"><span>E-mail</span><b>${ProtegeApp.esc(o.email||'—')}</b></div>
      <div class="detail-card detail-wide"><span>Endereço</span><b>${ProtegeApp.esc([o.logradouro,o.numero].filter(Boolean).join(', ')||'—')}</b><small>${ProtegeApp.esc([o.bairro,o.cidade&&o.estado?o.cidade+'/'+o.estado:o.cidade||o.estado,o.cep].filter(Boolean).join(' · '))}</small></div>
      <div class="detail-card detail-wide"><span>Observações</span><b>${ProtegeApp.esc(o.observacoes||'—')}</b></div>
      <div class="detail-card"><span>Data de cadastro</span><b>${ProtegeApp.formatDate(o.created_at)}</b></div>
      <div class="detail-card"><span>Última alteração</span><b>${ProtegeApp.formatDate(o.updated_at)}</b><small>${ProtegeApp.esc(o.updated_by_email||'—')}</small></div>`;
    document.getElementById('ongDetailStatus').value=o.status||'ativa';
    const ef=document.getElementById('ongEditForm');
    if(ef){['nome','cnpj','responsavel','telefone','email','cep','logradouro','numero','complemento','bairro','cidade','estado','observacoes','status'].forEach(k=>{if(ef.elements[k])ef.elements[k].value=o[k]??'';});}
    document.getElementById('ongEditSection').hidden=true; document.getElementById('ongDetailGrid').hidden=false; const editBtn=document.getElementById('editOngBtn'); if(editBtn){editBtn.hidden=false;editBtn.style.display='inline-flex';}
    document.getElementById('ongDetailMessage').textContent='';
    dialog.showModal();
  }
  form?.addEventListener('submit',async e=>{
    e.preventDefault();const fd=new FormData(form),btn=document.getElementById('saveOngButton');
    const nome=String(fd.get('nome')||'').trim();if(!nome){msg.textContent='Informe o nome da ONG.';return;}
    btn.disabled=true;msg.textContent='Salvando...';
    try{
      await ProtegeApp.saveOng({
        nome,cnpj:String(fd.get('cnpj')||'').trim()||null,responsavel:String(fd.get('responsavel')||'').trim()||null,
        telefone:String(fd.get('telefone')||'').trim()||null,email:String(fd.get('email')||'').trim().toLowerCase()||null,
        cep:String(fd.get('cep')||'').trim()||null,logradouro:String(fd.get('logradouro')||'').trim()||null,
        numero:String(fd.get('numero')||'').trim()||null,complemento:String(fd.get('complemento')||'').trim()||null,
        bairro:String(fd.get('bairro')||'').trim()||null,cidade:String(fd.get('cidade')||'').trim()||null,
        estado:String(fd.get('estado')||'').trim().toUpperCase()||null,observacoes:String(fd.get('observacoes')||'').trim()||null,
        status:String(fd.get('status')||'ativa')
      });
      form.reset();msg.textContent='ONG cadastrada com sucesso.';await refresh();document.getElementById('ongCreateDialog')?.close();
    }catch(err){console.error(err);msg.textContent='Não foi possível salvar: '+(err?.message||'erro inesperado');}
    finally{btn.disabled=false;}
  });
  [search,statusFilter].forEach(el=>el?.addEventListener(el===search?'input':'change',render));
  tbody?.addEventListener('click',e=>{const b=e.target.closest('.view-ong');if(b)open(b.dataset.id);});
  document.getElementById('closeOngDetail')?.addEventListener('click',()=>dialog.close());
  document.getElementById('saveOngStatus')?.addEventListener('click',async()=>{
    if(!active)return;const b=document.getElementById('saveOngStatus'),m=document.getElementById('ongDetailMessage');
    b.disabled=true;m.textContent='Salvando...';
    try{await ProtegeApp.updateOng(active.id,{status:document.getElementById('ongDetailStatus').value});m.textContent='Status atualizado.';await refresh();setTimeout(()=>dialog.close(),350);}
    catch(err){m.textContent='Não foi possível atualizar: '+(err?.message||'erro');}
    finally{b.disabled=false;}
  });

  document.getElementById('editOngBtn')?.addEventListener('click',()=>{document.getElementById('ongDetailGrid').hidden=true;document.getElementById('ongEditSection').hidden=false;document.getElementById('editOngBtn').hidden=true;});
  document.getElementById('cancelOngEdit')?.addEventListener('click',()=>{document.getElementById('ongDetailGrid').hidden=false;document.getElementById('ongEditSection').hidden=true;document.getElementById('editOngBtn').hidden=false;});
  document.getElementById('ongEditForm')?.addEventListener('submit',async e=>{
    e.preventDefault();if(!active)return;const fd=new FormData(e.currentTarget),m=document.getElementById('ongDetailMessage'),b=document.getElementById('saveOngEdit');
    const patch={};['nome','cnpj','responsavel','telefone','email','cep','logradouro','numero','complemento','bairro','cidade','estado','observacoes','status'].forEach(k=>patch[k]=String(fd.get(k)||'').trim()||null);
    if(!patch.nome){m.textContent='Informe o nome da ONG.';return;} patch.estado=patch.estado?patch.estado.toUpperCase():null;
    b.disabled=true;m.textContent='Salvando alterações...';
    try{await ProtegeApp.updateOng(active.id,patch);await refresh();active=items.find(x=>x.id===active.id);m.textContent='ONG atualizada com sucesso.';setTimeout(()=>dialog.close(),450);}
    catch(err){m.textContent='Não foi possível atualizar: '+(err?.message||'erro');}finally{b.disabled=false;}
  });

  try{await refresh();}catch(err){console.error(err);tbody.innerHTML='<tr><td colspan="8" class="empty-state">Não foi possível carregar as ONGs. Execute o SQL da V13.6.</td></tr>';}
}

async function initProfessionalsPage(){
  const tbody=document.querySelector('#professionalsTable tbody');
  const form=document.getElementById('professionalForm');
  const msg=document.getElementById('professionalMessage');
  const search=document.getElementById('professionalSearch');
  // O filtro só pode ser preenchido por interação explícita, nunca pelo autofill do navegador.
  if(search){
    search.value='';
    search.readOnly=true;
    const unlockSearch=()=>{search.readOnly=false;};
    search.addEventListener('pointerdown',unlockSearch,{once:true});
    search.addEventListener('focus',unlockSearch,{once:true});
    window.addEventListener('pageshow',event=>{
      if(event.persisted){search.value='';search.readOnly=true;}
    });
  }
  const profileFilter=document.getElementById('professionalProfileFilter');
  const statusFilter=document.getElementById('professionalStatusFilter');
  const resultCount=document.getElementById('professionalResultCount');
  const dialog=document.getElementById('professionalDetailDialog');
  const professionalPager=document.getElementById('professionalPagination');
  let items=[],ongs=[],activeProfessional=null,professionalPage=1,professionalTotal=0; const professionalPageSize=25;

  function normalized(v=''){
    return String(v).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  }

  function filteredItems(){
    const q=normalized(search?.value||'').trim();
    const perfil=profileFilter?.value||'';
    const status=statusFilter?.value||'';
    const ong=document.getElementById('professionalOngFilter')?.value||'';
    return items.filter(p=>{
      if(perfil && p.perfil!==perfil) return false;
      if(status && p.status!==status) return false;
      if(ong && p.ong_id!==ong) return false;
      if(!q) return true;
      return normalized([p.nome,p.email,p.telefone,p.especialidade].filter(Boolean).join(' ')).includes(q);
    });
  }

  function render(){
    const rows=filteredItems();
    if(resultCount) resultCount.textContent=`${rows.length} ${rows.length===1?'profissional':'profissionais'}`;
    tbody.innerHTML=rows.length?rows.map(p=>`<tr>
      <td><b>${ProtegeApp.esc(p.nome)}</b></td>
      <td>${ProtegeApp.esc(p.email||'—')}</td>
      <td>${ProtegeApp.esc(p.telefone||'—')}</td>
      <td>${ProtegeApp.esc(p.especialidade||'—')}</td>
      <td>${ProtegeApp.esc(p.ongs?.nome||'—')}</td>
      <td>${ProtegeApp.formatDate(p.created_at)}</td>
      <td><span class="access-pill ${p.perfil==='admin'?'access-admin':'access-professional'}">${p.perfil==='admin'?'Administrador':'Profissional'}</span></td>
      <td><span class="status-pill ${p.status==='ativo'?'status-aprovado':'status-nao_aprovado'}">${ProtegeApp.esc(p.status)}</span></td>
      <td><button type="button" class="small-btn view-professional" data-id="${ProtegeApp.esc(p.id)}">Abrir</button></td>
    </tr>`).join(''):'<tr><td colspan="9" class="empty-state">Nenhum profissional encontrado.</td></tr>';
  }

  function renderProfessionalPager(){
    if(!professionalPager)return;const pages=Math.max(1,Math.ceil(professionalTotal/professionalPageSize));
    professionalPager.innerHTML=`<button type="button" class="small-btn" data-prof-page="prev" ${professionalPage<=1?'disabled':''}>← Anterior</button><span>Página <strong>${professionalPage}</strong> de ${pages} · ${professionalTotal} profissional(is)</span><button type="button" class="small-btn" data-prof-page="next" ${professionalPage>=pages?'disabled':''}>Próxima →</button>`;
  }
  async function refresh(){
    try{
      const result=await ProtegeApp.loadProfessionalsWithAccess({paginated:true,page:professionalPage,page_size:professionalPageSize,q:search?.value||'',perfil:profileFilter?.value||'',status:statusFilter?.value||'',ong_id:document.getElementById('professionalOngFilter')?.value||''});
      items=result?.profissionais||[];professionalTotal=Number(result?.count||items.length);
      render();renderProfessionalPager();
    }catch(err){
      console.error(err);
      tbody.innerHTML=`<tr><td colspan="9" class="empty-state">${ProtegeApp.esc(err?.message||'Não foi possível carregar os profissionais.')}</td></tr>`;
    }
  }

  function openProfessional(id){
    const p=items.find(x=>x.id===id);
    if(!p)return;
    activeProfessional=p;
    document.getElementById('professionalDetailName').textContent=p.nome||'Profissional';
    document.getElementById('professionalDetailEmail').textContent=p.email||'Sem e-mail';
    document.getElementById('professionalDetailCards').innerHTML=`
      <div class="detail-card"><span>Telefone</span><b>${ProtegeApp.esc(p.telefone||'—')}</b></div>
      <div class="detail-card"><span>Especialidade / função</span><b>${ProtegeApp.esc(p.especialidade||'—')}</b></div>
      <div class="detail-card"><span>ONG vinculada</span><b>${ProtegeApp.esc(p.ongs?.nome||'Nenhuma')}</b></div>
      <div class="detail-card"><span>Perfil atual</span><b>${p.perfil==='admin'?'Administrador':'Profissional'}</b></div>
      <div class="detail-card"><span>Status atual</span><b>${ProtegeApp.esc(p.status||'—')}</b></div>
      <div class="detail-card"><span>Data de cadastro</span><b>${ProtegeApp.formatDate(p.created_at)}</b></div>
      <div class="detail-card"><span>Última alteração</span><b>${ProtegeApp.formatDate(p.updated_at)}</b><small>${ProtegeApp.esc(p.updated_by_email||'—')}</small></div>`;
    const df=document.getElementById('professionalEditForm');if(df){df.elements.nome.value=p.nome||'';df.elements.email.value=p.email||'';df.elements.telefone.value=p.telefone||'';df.elements.especialidade.value=p.especialidade||'';df.elements.atende_familia.checked=p.atende_familia===true;df.elements.atende_adolescente.checked=p.atende_adolescente===true;df.elements.ong_id.value=p.ong_id||'';}
    document.getElementById('professionalEditSection').hidden=true;document.getElementById('professionalDetailCards').hidden=false;document.getElementById('editProfessionalBtn').hidden=false;
    document.getElementById('detailProfessionalProfile').value=p.perfil==='admin'?'admin':'profissional';
    document.getElementById('detailProfessionalStatus').value=p.status==='inativo'?'inativo':'ativo';
    document.getElementById('detailProfessionalOng').value=p.ong_id||'';
    document.getElementById('detailProfessionalPassword').value='';
    document.getElementById('professionalAccessMessage').textContent='';
    document.getElementById('professionalPasswordMessage').textContent='';
    if(typeof dialog.showModal==='function')dialog.showModal(); else dialog.setAttribute('open','');
  }

  const passwordInput=document.getElementById('professionalPassword');
  const togglePassword=document.getElementById('toggleProfessionalPassword');
  togglePassword?.addEventListener('click',()=>{
    const showing=passwordInput.type==='text';
    passwordInput.type=showing?'password':'text';
    togglePassword.textContent=showing?'Mostrar':'Ocultar';
  });

  const professionalEmailInput=document.getElementById('professionalEmail');
  const professionalClearBtn=document.getElementById('professionalClearBtn');
  const professionalCancelBtn=document.getElementById('professionalCancelBtn');
  const professionalCreateDialog=document.getElementById('professionalCreateDialog');
  const professionalAlertDialog=document.getElementById('professionalAlertDialog');
  const professionalAlertTitle=document.getElementById('professionalAlertTitle');
  const professionalAlertMessage=document.getElementById('professionalAlertMessage');
  const professionalAlertEyebrow=document.getElementById('professionalAlertEyebrow');
  const professionalAlertConfirm=document.getElementById('professionalAlertConfirm');
  const professionalAlertCancel=document.getElementById('professionalAlertCancel');
  const professionalAlertClose=document.getElementById('professionalAlertClose');

  function normalizeProfessionalEmail(value){
    return String(value||'').trim().toLowerCase();
  }

  function getProfessionalByEmail(value){
    const email=normalizeProfessionalEmail(value);
    const matches=items
      .filter(p=>normalizeProfessionalEmail(p.email)===email)
      .sort((a,b)=>String(b.created_at||'').localeCompare(String(a.created_at||'')));
    return {
      email,
      active:matches.find(p=>p.status==='ativo')||null,
      inactive:matches.find(p=>p.status==='inativo')||null
    };
  }

  function showProfessionalAlert({title='Atenção',message='',eyebrow='AVISO',confirmText='Entendi',showCancel=false,cancelText='Cancelar'}={}){
    return new Promise(resolve=>{
      if(!professionalAlertDialog){
        window.alert(message);
        resolve(true);
        return;
      }
      professionalAlertTitle.textContent=title;
      professionalAlertMessage.textContent=message;
      professionalAlertEyebrow.textContent=eyebrow;
      professionalAlertConfirm.textContent=confirmText;
      professionalAlertCancel.textContent=cancelText;
      professionalAlertCancel.hidden=!showCancel;

      let settled=false;
      const cleanup=()=>{
        professionalAlertConfirm.removeEventListener('click',onConfirm);
        professionalAlertCancel.removeEventListener('click',onCancel);
        professionalAlertClose.removeEventListener('click',onCancel);
        professionalAlertDialog.removeEventListener('cancel',onDialogCancel);
      };
      const done=value=>{
        if(settled)return;
        settled=true;
        if(professionalAlertDialog.open)professionalAlertDialog.close();
        cleanup();
        resolve(value);
      };
      const onConfirm=()=>done(true);
      const onCancel=()=>done(false);
      const onDialogCancel=e=>{e.preventDefault();done(false);};

      professionalAlertConfirm.addEventListener('click',onConfirm);
      professionalAlertCancel.addEventListener('click',onCancel);
      professionalAlertClose.addEventListener('click',onCancel);
      professionalAlertDialog.addEventListener('cancel',onDialogCancel);
      professionalAlertDialog.showModal();
    });
  }

  function resetProfessionalCreateForm(){
    form?.reset();
    const profile=document.getElementById('professionalProfile');
    if(profile)profile.value='profissional';
    const status=form?.elements?.status;
    if(status)status.value='ativo';
    if(passwordInput){
      passwordInput.type='password';
      passwordInput.value='';
    }
    if(togglePassword)togglePassword.textContent='Mostrar';
    if(msg)msg.textContent='';
    professionalEmailInput?.classList.remove('field-invalid','field-warning','field-valid');
  }

  professionalClearBtn?.addEventListener('click',()=>{
    resetProfessionalCreateForm();
    form?.querySelector('input[name="nome"]')?.focus();
  });

  professionalCancelBtn?.addEventListener('click',()=>{
    resetProfessionalCreateForm();
    professionalCreateDialog?.close();
  });

  form?.addEventListener('submit',async e=>{
    e.preventDefault();
    const fd=new FormData(form);
    const saveBtn=document.getElementById('saveProfessionalButton');
    const nome=String(fd.get('nome')||'').trim();
    const email=String(fd.get('email')||'').trim().toLowerCase();
    const password=String(fd.get('password')||'');
    if(!nome||!email){
      await showProfessionalAlert({
        title:'Campos obrigatórios',
        message:'Informe o nome completo e o e-mail de acesso do profissional.',
        eyebrow:'CADASTRO'
      });
      (!nome?form.querySelector('input[name="nome"]'):professionalEmailInput)?.focus();
      return;
    }

    if(!fd.has("atende_familia")&&!fd.has("atende_adolescente")){msg.textContent="Selecione pelo menos um público de atendimento.";return;}
    const emailCheck=getProfessionalByEmail(email);
    if(emailCheck.active){
      await showProfessionalAlert({
        title:'E-mail já cadastrado',
        message:'Já existe um profissional ativo com este e-mail. Abra o cadastro existente para editar os dados ou inative-o antes de criar outro acesso.',
        eyebrow:'E-MAIL EM USO'
      });
      professionalEmailInput?.focus();
      return;
    }

    if(emailCheck.inactive){
      const proceed=await showProfessionalAlert({
        title:'Cadastro inativo encontrado',
        message:'Este e-mail pertence a um cadastro inativo. Deseja reutilizar esse cadastro e atualizar o acesso com os dados informados?',
        eyebrow:'REATIVAÇÃO',
        confirmText:'Reutilizar cadastro',
        showCancel:true,
        cancelText:'Voltar'
      });
      if(!proceed){
        professionalEmailInput?.focus();
        return;
      }
    }

    if(password.length<8){
      await showProfessionalAlert({
        title:'Senha muito curta',
        message:'A senha inicial deve ter pelo menos 8 caracteres.',
        eyebrow:'SEGURANÇA'
      });
      passwordInput?.focus();
      return;
    }

    msg.textContent='Criando profissional e acesso...';
    saveBtn.disabled=true;
    try{
      const result=await ProtegeApp.createProfessionalWithAccess({
        nome,email,password,atende_familia:fd.has("atende_familia"),atende_adolescente:fd.has("atende_adolescente"),
        telefone:String(fd.get('telefone')||'').trim()||null,
        especialidade:String(fd.get('especialidade')||'').trim()||null,
        perfil:String(fd.get('perfil')||'profissional'),
        status:String(fd.get('status')||'ativo'),
        ong_id:String(fd.get('ong_id')||'')||null
      });
      professionalCreateDialog?.close();
      resetProfessionalCreateForm();
      await refresh();
      await showProfessionalAlert({
        title:result?.reativado?'Cadastro reativado':'Profissional criado',
        message:result?.reativado?'O cadastro inativo foi reutilizado e o acesso foi atualizado com sucesso.':'Profissional e usuário de acesso criados com sucesso.',
        eyebrow:'SUCESSO'
      });
    }catch(err){
      console.error(err);
      await showProfessionalAlert({
        title:'Não foi possível concluir',
        message:err?.message||'Não foi possível criar o profissional.',
        eyebrow:'ERRO'
      });
    }finally{saveBtn.disabled=false;}
  });

  let professionalSearchTimer;
  search?.addEventListener('input',()=>{clearTimeout(professionalSearchTimer);professionalSearchTimer=setTimeout(()=>{professionalPage=1;refresh();},300)});
  [profileFilter,statusFilter,document.getElementById('professionalOngFilter')].forEach(el=>el?.addEventListener('change',()=>{professionalPage=1;refresh()}));
  professionalPager?.addEventListener('click',e=>{const b=e.target.closest('[data-prof-page]');if(!b||b.disabled)return;const pages=Math.max(1,Math.ceil(professionalTotal/professionalPageSize));if(b.dataset.profPage==='prev'&&professionalPage>1)professionalPage--;if(b.dataset.profPage==='next'&&professionalPage<pages)professionalPage++;refresh();});

  tbody?.addEventListener('click',e=>{
    const b=e.target.closest('.view-professional');
    if(b)openProfessional(b.dataset.id);
  });

  document.getElementById('closeProfessionalDetail')?.addEventListener('click',()=>dialog.close());
  dialog?.addEventListener('click',e=>{if(e.target===dialog)dialog.close();});


  document.getElementById('editProfessionalBtn')?.addEventListener('click',()=>{document.getElementById('professionalDetailCards').hidden=true;document.getElementById('professionalEditSection').hidden=false;document.getElementById('editProfessionalBtn').hidden=true;});
  document.getElementById('cancelProfessionalEdit')?.addEventListener('click',()=>{document.getElementById('professionalDetailCards').hidden=false;document.getElementById('professionalEditSection').hidden=true;document.getElementById('editProfessionalBtn').hidden=false;});
  document.getElementById('professionalEditForm')?.addEventListener('submit',async e=>{
    e.preventDefault();if(!activeProfessional)return;const fd=new FormData(e.currentTarget),m=document.getElementById('professionalEditMessage'),b=document.getElementById('saveProfessionalEdit');
    if(!fd.has("atende_familia")&&!fd.has("atende_adolescente")){m.textContent="Selecione pelo menos um público de atendimento.";return;}
    const patch={atende_familia:fd.has("atende_familia"),atende_adolescente:fd.has("atende_adolescente"),nome:String(fd.get('nome')||'').trim(),email:String(fd.get('email')||'').trim().toLowerCase(),telefone:String(fd.get('telefone')||'').trim()||null,especialidade:String(fd.get('especialidade')||'').trim()||null,ong_id:String(fd.get('ong_id')||'')||null};
    if(!patch.nome||!patch.email){m.textContent='Nome e e-mail são obrigatórios.';return;}b.disabled=true;m.textContent='Salvando alterações...';
    try{await ProtegeApp.updateProfessionalDetails(activeProfessional.id,patch);m.textContent='Dados atualizados com sucesso.';await refresh();setTimeout(()=>dialog.close(),450);}
    catch(err){m.textContent='Não foi possível atualizar: '+(err?.message||'erro');}finally{b.disabled=false;}
  });

  document.getElementById('saveProfessionalAccess')?.addEventListener('click',async()=>{
    if(!activeProfessional)return;
    const button=document.getElementById('saveProfessionalAccess');
    const accessMsg=document.getElementById('professionalAccessMessage');
    const perfil=document.getElementById('detailProfessionalProfile').value;
    const status=document.getElementById('detailProfessionalStatus').value;
    button.disabled=true; accessMsg.textContent='Salvando...';
    try{
      await ProtegeApp.updateProfessionalAccess(activeProfessional.id,perfil,status);
      accessMsg.textContent='Perfil e status atualizados com sucesso.';
      await refresh();
      activeProfessional=items.find(x=>x.id===activeProfessional.id)||activeProfessional;
      setTimeout(()=>{if(dialog.open)dialog.close();},450);
    }catch(err){
      console.error(err);
      accessMsg.textContent='Não foi possível salvar: '+(err?.message||'erro inesperado');
    }finally{button.disabled=false;}
  });

  document.getElementById('resetProfessionalPassword')?.addEventListener('click',async()=>{
    if(!activeProfessional)return;
    const field=document.getElementById('detailProfessionalPassword');
    const passMsg=document.getElementById('professionalPasswordMessage');
    const password=field.value;
    if(password.length<8){passMsg.textContent='A nova senha deve ter pelo menos 8 caracteres.';return;}
    const button=document.getElementById('resetProfessionalPassword');
    button.disabled=true; passMsg.textContent='Redefinindo senha...';
    try{
      await ProtegeApp.resetProfessionalPassword(activeProfessional.id,password);
      passMsg.textContent='Senha redefinida com sucesso.';
      field.value='';
    }catch(err){
      console.error(err);
      passMsg.textContent='Não foi possível redefinir: '+(err?.message||'erro inesperado');
    }finally{button.disabled=false;}
  });

  try{
    ongs=await ProtegeApp.loadOngs();
    const options='<option value="">Nenhuma ONG</option>'+ongs.filter(o=>o.status==='ativa').map(o=>`<option value="${ProtegeApp.esc(o.id)}">${ProtegeApp.esc(o.nome)}</option>`).join('');
    document.getElementById('professionalOng').innerHTML=options;
    document.getElementById('detailProfessionalOng').innerHTML=options; document.getElementById('editProfessionalOng').innerHTML=options;
    document.getElementById('professionalOngFilter').innerHTML='<option value="">Todas as ONGs</option>'+ongs.map(o=>`<option value="${ProtegeApp.esc(o.id)}">${ProtegeApp.esc(o.nome)}</option>`).join('');
  }catch(err){console.warn('ONGs indisponíveis',err);}
  document.getElementById('saveProfessionalOng')?.addEventListener('click',async()=>{
    if(!activeProfessional)return;
    const b=document.getElementById('saveProfessionalOng'),m=document.getElementById('professionalOngMessage');
    b.disabled=true;m.textContent='Salvando...';
    try{await ProtegeApp.updateProfessionalOng(activeProfessional.id,document.getElementById('detailProfessionalOng').value||null);m.textContent='ONG atualizada.';await refresh();setTimeout(()=>dialog.close(),350);}
    catch(err){m.textContent='Não foi possível atualizar: '+(err?.message||'erro');}
    finally{b.disabled=false;}
  });
  await refresh();
}

async function initDashboardCore(){
  try{
    if(!ProtegeApp.configured){
      const [families,attendances,schedules]=await Promise.all([ProtegeApp.loadFamilies(),ProtegeApp.loadAttendances(null,500),ProtegeApp.loadSchedules()]);
      document.getElementById('dashboardFamilies').textContent=families.length;
      document.getElementById('dashboardAttendances').textContent=attendances.length;
      const now=new Date(),localKey=d=>{const x=new Date(d);return `${x.getFullYear()}-${String(x.getMonth()+1).padStart(2,'0')}-${String(x.getDate()).padStart(2,'0')}`;},todayKey=localKey(now);
      const today=schedules.filter(a=>localKey(a.data_inicio)===todayKey&&a.status!=='cancelado').sort((a,b)=>new Date(a.data_inicio)-new Date(b.data_inicio));
      document.getElementById('dashboardToday').textContent=today.length;
      const future=schedules.filter(a=>new Date(a.data_inicio)>=now&&!['cancelado','realizado'].includes(a.status)).sort((a,b)=>new Date(a.data_inicio)-new Date(b.data_inicio));
      renderDashboardAgenda((today.length?today:future).slice(0,4),todayKey,localKey);
      return;
    }
    const db=ProtegeApp.db,now=new Date();
    const localKey=d=>{const x=new Date(d);return `${x.getFullYear()}-${String(x.getMonth()+1).padStart(2,'0')}-${String(x.getDate()).padStart(2,'0')}`;};
    const todayKey=localKey(now),startLocal=new Date(now.getFullYear(),now.getMonth(),now.getDate()),endLocal=new Date(now.getFullYear(),now.getMonth(),now.getDate()+1);
    const [familyCountRes,attendanceCountRes,todayCountRes,todayRowsRes,futureRowsRes]=await Promise.all([
      db.from('familias').select('id',{count:'exact',head:true}),
      db.from('atendimentos').select('id',{count:'exact',head:true}),
      db.from('agenda').select('id',{count:'exact',head:true}).gte('data_inicio',startLocal.toISOString()).lt('data_inicio',endLocal.toISOString()).neq('status','cancelado'),
      db.from('agenda').select('id,data_inicio,atendimento_para,status,familias(responsavel1,responsavel2)').gte('data_inicio',startLocal.toISOString()).lt('data_inicio',endLocal.toISOString()).neq('status','cancelado').order('data_inicio',{ascending:true}).limit(4),
      db.from('agenda').select('id,data_inicio,atendimento_para,status,familias(responsavel1,responsavel2)').gte('data_inicio',now.toISOString()).not('status','in','(cancelado,realizado)').order('data_inicio',{ascending:true}).limit(4)
    ]);
    for(const r of [familyCountRes,attendanceCountRes,todayCountRes,todayRowsRes,futureRowsRes]) if(r.error) throw r.error;
    document.getElementById('dashboardFamilies').textContent=familyCountRes.count||0;
    document.getElementById('dashboardAttendances').textContent=attendanceCountRes.count||0;
    document.getElementById('dashboardToday').textContent=todayCountRes.count||0;
    const display=(todayRowsRes.data?.length?todayRowsRes.data:futureRowsRes.data)||[];
    renderDashboardAgenda(display,todayKey,localKey);
  }catch(err){console.error(err);}
}
function renderDashboardAgenda(display,todayKey,localKey){
  const box=document.getElementById('dashboardAttendanceList'); if(!box)return;
  box.innerHTML=display.length?display.map(a=>{const fam=a.familias?[a.familias.responsavel1,a.familias.responsavel2].filter(Boolean).join(' / '):'Família';const d=new Date(a.data_inicio);const time=d.toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'}),day=localKey(a.data_inicio)===todayKey?'Hoje':d.toLocaleDateString('pt-BR');return `<a class="agenda-item" href="agenda.html?data=${localKey(a.data_inicio)}"><strong>${time}</strong><div><b>${ProtegeApp.esc(fam)}</b><small>${ProtegeApp.esc(a.atendimento_para)} · ${day}</small></div><span class="agenda-dot"></span></a>`;}).join(''):'<div class="empty-state">Nenhum compromisso agendado.</div>';
}

async function initAttendancesPage(){
  const tbody=document.querySelector('#attendancesTable tbody');
  const search=document.getElementById('attendanceSearch');
  const statusFilter=document.getElementById('attendanceStatusFilter');
  const ongFilter=document.getElementById('attendanceOngFilter');
  const dialog=document.getElementById('attendanceDetailDialog');
  const close1=document.getElementById('closeAttendanceDetail');
  const close2=document.getElementById('closeAttendanceDetailBottom');
  const evolutionForm=document.getElementById('attendanceEvolutionForm');
  const evolutionList=document.getElementById('attendanceEvolutionList');
  const evolutionProfessional=document.getElementById('evolutionProfessional');
  const evolutionMessage=document.getElementById('evolutionMessage');
  const attendancePager=document.getElementById('attendancePagination');
  let items=[],professionals=[],ongs=[],activeAttendance=null,attendancePage=1,attendanceTotal=0; const attendancePageSize=25;
  const labels={demanda:'Demanda / motivo',objetivo:'Objetivo do encontro',participantes:'Participantes',contexto:'Contexto atual',sessao_relato:'Relato da sessão',sessao_conclusao:'Conclusões / combinados',dinamica_parental:'Perfil e dinâmica parental',estrategia:'Estratégia',orientacao:'Orientação',tecnica:'Técnica',observacoes:'Observações',encaminhamentos:'Encaminhamentos',proximo_passo:'Próximo passo',data_revisao:'Data da revisão',pontos_revisao:'Pontos para revisão',data_falta:'Data da ocorrência',falta_observacoes:'Falta / remarcação / contato',duvidas:'Dúvidas para supervisão',evolucao:'Evolução observada'};
  const stepGroups=[
    ['1 · Demanda',['demanda','objetivo']],['2 · Contexto',['participantes','contexto']],['3 · Sessão',['sessao_relato','sessao_conclusao']],['4 · Dinâmica',['dinamica_parental']],['5 · Ferramenta',['estrategia','orientacao','tecnica']],['6 · Observações',['observacoes']],['7 · Registro',['encaminhamentos','proximo_passo']],['8 · Revisão',['data_revisao','pontos_revisao']],['9 · Faltas',['data_falta','falta_observacoes']],['10 · Supervisão',['duvidas','evolucao']]
  ];
  const stepNames={1:'Demanda',2:'Contexto',3:'Sessão',4:'Dinâmica',5:'Ferramenta',6:'Observações',7:'Registro',8:'Revisão',9:'Faltas',10:'Supervisão'};
  function familyName(a){const f=a.familias||{};return [f.responsavel1,f.responsavel2].filter(Boolean).join(' / ')||a.cadastros_adolescentes?.nome||'—';}
  function attendanceSubjectLabel(a){return a.adolescente_id?'Adolescente':'Família';}
  function memberName(a){return a?.dados?.membro_atendido||a?.filhos?.nome||a?.cadastros_adolescentes?.nome||(a.tipo_alvo==='familia'?'Família completa':a.tipo_alvo==='responsaveis'?'Responsável(is)':a.tipo_alvo==='adolescente'?'Adolescente':'—');}
  function statusText(s){return ({realizado:'Realizado',agendado:'Agendado',rascunho:'Rascunho',cancelado:'Cancelado'})[s]||s||'—';}
  function statusClass(s){return s==='realizado'?'status-aprovado':s==='agendado'?'status-em_contato':s==='cancelado'?'status-nao_aprovado':'status-novo';}
  function updateMetrics(){
    document.getElementById('attendanceMetricTotal').textContent=items.length;
    document.getElementById('attendanceMetricDone').textContent=items.filter(x=>x.status==='realizado').length;
    document.getElementById('attendanceMetricScheduled').textContent=items.filter(x=>x.status==='agendado').length;
    document.getElementById('attendanceMetricDraft').textContent=items.filter(x=>x.status==='rascunho').length;
  }
  function filtered(){const q=(search?.value||'').trim().toLowerCase(),st=statusFilter?.value||'',ong=ongFilter?.value||'';return items.filter(a=>{if(st&&a.status!==st)return false;if(ong&&a.familias?.ong_id!==ong)return false;if(!q)return true;return [familyName(a),memberName(a),a.profissionais?.nome||'',a.familias?.ongs?.nome||'',a.status||''].join(' ').toLowerCase().includes(q);});}
  function render(){const rows=filtered();tbody.innerHTML=rows.length?rows.map(a=>`<tr><td>${ProtegeApp.formatDate(a.data_hora)}</td><td><b>${ProtegeApp.esc(familyName(a))}</b></td><td>${ProtegeApp.esc(memberName(a))}</td><td>${ProtegeApp.esc(a.profissionais?.nome||'—')}</td><td>${ProtegeApp.esc(a.familias?.ongs?.nome||(a.adolescente_id?'Não se aplica':'—'))}</td><td><span class="status-pill ${statusClass(a.status)}">${ProtegeApp.esc(statusText(a.status))}</span></td><td><div class="attendance-row-actions"><button class="small-btn view-attendance" data-id="${ProtegeApp.esc(a.id)}">Abrir</button><button class="small-btn add-evolution" data-id="${ProtegeApp.esc(a.id)}">+ Evolução</button></div></td></tr>`).join(''):'<tr><td colspan="7" class="empty-state">Nenhum atendimento encontrado.</td></tr>';}
  function renderEvolutions(evolutions){
    evolutionList.innerHTML=evolutions.length?evolutions.map(ev=>`<article class="evolution-item"><div class="evolution-marker"><span>${Number(ev.etapa)}</span></div><div class="evolution-body"><div class="evolution-meta"><span class="evolution-step-badge">Etapa ${Number(ev.etapa)} · ${ProtegeApp.esc(stepNames[ev.etapa]||'')}</span><time>${ProtegeApp.formatDate(ev.created_at)}</time></div>${ev.titulo?`<h4>${ProtegeApp.esc(ev.titulo)}</h4>`:''}<p>${ProtegeApp.esc(ev.conteudo).replace(/\n/g,'<br>')}</p><small>Registrado por <b>${ProtegeApp.esc(ev.profissionais?.nome||'Profissional não informado')}</b></small></div></article>`).join(''):'<div class="empty-state evolution-empty">Nenhuma evolução acrescentada ainda. O registro inicial permanece preservado acima.</div>';
  }
  async function refreshEvolutions(){
    if(!activeAttendance)return;
    evolutionList.innerHTML='<div class="empty-state">Carregando evoluções...</div>';
    try{renderEvolutions(await ProtegeApp.loadAttendanceEvolutions(activeAttendance.id));}
    catch(err){console.error(err);evolutionList.innerHTML='<div class="empty-state">Não foi possível carregar as evoluções. Confirme se o SQL da V10.1 foi executado.</div>';}
  }
  async function openDetail(id,focusEvolution=false){
    const a=items.find(x=>x.id===id);if(!a)return;activeAttendance=a;
    document.getElementById('attendanceDetailTitle').textContent=memberName(a);
    document.getElementById('attendanceDetailMeta').textContent=`${ProtegeApp.formatDate(a.data_hora)} · ${a.profissionais?.nome||'Profissional não informado'}`;
    document.getElementById('attendanceDetailSummary').innerHTML=`<div class="detail-card"><span>${attendanceSubjectLabel(a)}</span><b>${ProtegeApp.esc(familyName(a))}</b></div><div class="detail-card"><span>Atendimento para</span><b>${ProtegeApp.esc(memberName(a))}</b></div><div class="detail-card"><span>Profissional</span><b>${ProtegeApp.esc(a.profissionais?.nome||'—')}</b></div><div class="detail-card"><span>ONG</span><b>${ProtegeApp.esc(a.familias?.ongs?.nome||(a.adolescente_id?'Não se aplica':'Nenhuma'))}</b></div><div class="detail-card"><span>Status</span><b>${ProtegeApp.esc(statusText(a.status))}</b></div>`;
    const dados=a.dados||{};
    document.getElementById('attendanceDetailSteps').innerHTML=stepGroups.map(([title,keys])=>{const content=keys.map(k=>{const v=String(dados[k]||'').trim();return v?`<div class="attendance-detail-field"><span>${ProtegeApp.esc(labels[k]||k)}</span><p>${ProtegeApp.esc(v).replace(/\n/g,'<br>')}</p></div>`:''}).join('');return `<section class="attendance-detail-step"><h4>${ProtegeApp.esc(title)}</h4>${content||'<p class="attendance-empty-value">Sem registro nesta etapa.</p>'}</section>`;}).join('');
    const familyLink=document.getElementById('attendanceFamilyLink');if(a.familia_id){familyLink.hidden=false;familyLink.href=`familias.html?id=${encodeURIComponent(a.familia_id)}`;familyLink.textContent='Abrir família';}else{familyLink.hidden=true;}
    evolutionForm.reset();evolutionMessage.textContent='';
    const originalProfessional=professionals.find(p=>p.id===a.profissional_id);
    if(originalProfessional)evolutionProfessional.value=originalProfessional.id;
    dialog.showModal();
    await refreshEvolutions();
    if(focusEvolution){setTimeout(()=>{evolutionForm?.scrollIntoView({behavior:'smooth',block:'center'});document.getElementById('evolutionContent')?.focus();},80);}
  }
  function renderAttendancePager(){if(!attendancePager)return;const pages=Math.max(1,Math.ceil(attendanceTotal/attendancePageSize));attendancePager.innerHTML=`<button type="button" class="small-btn" data-att-page="prev" ${attendancePage<=1?'disabled':''}>← Anterior</button><span>Página <strong>${attendancePage}</strong> de ${pages} · ${attendanceTotal} atendimento(s)</span><button type="button" class="small-btn" data-att-page="next" ${attendancePage>=pages?'disabled':''}>Próxima →</button>`;}
  async function reloadAttendancePage(){const result=await ProtegeApp.loadAttendancesPage({page:attendancePage,pageSize:attendancePageSize,status:statusFilter?.value||''});items=result.rows||[];attendanceTotal=Number(result.count||0);updateMetrics();render();renderAttendancePager();}
  try{
    const [pageData,loadedProfessionals,loadedOngs]=await Promise.all([ProtegeApp.loadAttendancesPage({page:1,pageSize:attendancePageSize,status:statusFilter?.value||''}),ProtegeApp.loadProfessionals(),ProtegeApp.loadOngs()]);items=pageData.rows||[];attendanceTotal=Number(pageData.count||0);professionals=loadedProfessionals;ongs=loadedOngs;
    ongFilter.innerHTML='<option value="">Todas as ONGs</option>'+ongs.map(o=>`<option value="${ProtegeApp.esc(o.id)}">${ProtegeApp.esc(o.nome)}</option>`).join('');
    evolutionProfessional.innerHTML='<option value="">Selecione</option>'+professionals.filter(p=>p.status==='ativo').map(p=>`<option value="${ProtegeApp.esc(p.id)}">${ProtegeApp.esc(p.nome)}</option>`).join('');
    updateMetrics();render();renderAttendancePager();
    const openId=new URLSearchParams(location.search).get('id'); if(openId&&items.some(a=>a.id===openId)){await openDetail(openId,new URLSearchParams(location.search).get('evolucao')==='1'); history.replaceState({},'',location.pathname);}
  }catch(err){console.error(err);tbody.innerHTML='<tr><td colspan="7" class="empty-state">Não foi possível carregar os atendimentos.</td></tr>';}

  document.getElementById('printAttendancePdf')?.addEventListener('click',async()=>{
    if(!activeAttendance)return;
    const printWindow=openProtegePrintWindow('Relatório de Atendimento');if(!printWindow)return;
    try{
      const a=activeAttendance,dados=a.dados||{},evolutions=await ProtegeApp.loadAttendanceEvolutions(a.id);
      const stepsHtml=stepGroups.map(([title,keys])=>{const fields=keys.map(k=>{const v=String(dados[k]||'').trim();return v?`<div class="print-field"><span>${ProtegeApp.esc(labels[k]||k)}</span><p>${ProtegeApp.esc(v)}</p></div>`:''}).join('');return `<div class="print-step"><h3>${ProtegeApp.esc(title)}</h3>${fields||'<div class="print-empty">Sem registro nesta etapa.</div>'}</div>`;}).join('');
      const evolutionsHtml=evolutions.length?`<div class="print-timeline">${evolutions.map(ev=>`<article class="print-evolution"><h3>Etapa ${Number(ev.etapa)} · ${ProtegeApp.esc(stepNames[ev.etapa]||'')}${ev.titulo?' — '+ProtegeApp.esc(ev.titulo):''}</h3><small>${ProtegeApp.esc(ProtegeApp.formatDate(ev.created_at))} · ${ProtegeApp.esc(ev.profissionais?.nome||'Profissional não informado')}</small><p>${ProtegeApp.esc(ev.conteudo||'')}</p></article>`).join('')}</div>`:'<p class="print-empty">Nenhuma evolução acrescentada ao atendimento.</p>';
      const sections=`
        <section class="print-section"><h2>Identificação do atendimento</h2><div class="print-grid">
          <div class="print-card"><span>${attendanceSubjectLabel(a)}</span><b>${ProtegeApp.esc(familyName(a))}</b></div>
          <div class="print-card"><span>Atendimento para</span><b>${ProtegeApp.esc(memberName(a))}</b></div>
          <div class="print-card"><span>Profissional</span><b>${ProtegeApp.esc(a.profissionais?.nome||'—')}</b></div>
          <div class="print-card"><span>ONG</span><b>${ProtegeApp.esc(a.familias?.ongs?.nome||(a.adolescente_id?'Não se aplica':'Nenhuma'))}</b></div>
          <div class="print-card"><span>Data / horário</span><b>${ProtegeApp.esc(ProtegeApp.formatDate(a.data_hora))}</b></div>
          <div class="print-card"><span>Status</span><b>${ProtegeApp.esc(statusText(a.status))}</b></div>
        </div></section>
        <section class="print-section"><h2>Registro inicial · 10 etapas</h2>${stepsHtml}</section>
        <section class="print-section"><h2>Histórico de evoluções</h2>${evolutionsHtml}</section>`;
      writeProtegePrintWindow(printWindow,ProtegePrintDocument({title:'Relatório de Atendimento',subtitle:`${memberName(a)} · ${familyName(a)}`,sections}));
    }catch(err){console.error(err);printWindow.document.body.innerHTML='<p>Não foi possível preparar o documento para impressão.</p>';}
  });
  evolutionForm?.addEventListener('submit',async e=>{
    e.preventDefault();if(!activeAttendance)return;
    const step=Number(document.getElementById('evolutionStep').value),professionalId=evolutionProfessional.value,title=document.getElementById('evolutionTitle').value.trim(),content=document.getElementById('evolutionContent').value.trim(),saveBtn=document.getElementById('saveEvolution');
    evolutionMessage.textContent='';
    if(!professionalId||!content){evolutionMessage.textContent='Selecione o profissional e informe a nova evolução.';return;}
    saveBtn.disabled=true;saveBtn.textContent='Salvando...';
    try{
      await ProtegeApp.saveAttendanceEvolution({atendimento_id:activeAttendance.id,profissional_id:professionalId,etapa:step,titulo:title||null,conteudo:content});
      evolutionForm.reset();evolutionProfessional.value=professionalId;document.getElementById('evolutionStep').value=String(step);
      evolutionMessage.textContent='Evolução acrescentada ao histórico.';
      await refreshEvolutions();
    }catch(err){console.error(err);evolutionMessage.textContent=`Não foi possível salvar: ${err?.message||'erro inesperado'}`;}
    finally{saveBtn.disabled=false;saveBtn.textContent='+ Adicionar evolução';}
  });
  search?.addEventListener('input',render);statusFilter?.addEventListener('change',async()=>{attendancePage=1;try{await reloadAttendancePage()}catch(err){console.error(err)}});ongFilter?.addEventListener('change',render);attendancePager?.addEventListener('click',async e=>{const b=e.target.closest('[data-att-page]');if(!b||b.disabled)return;const pages=Math.max(1,Math.ceil(attendanceTotal/attendancePageSize));if(b.dataset.attPage==='prev'&&attendancePage>1)attendancePage--;if(b.dataset.attPage==='next'&&attendancePage<pages)attendancePage++;try{await reloadAttendancePage()}catch(err){console.error(err)}});tbody.addEventListener('click',e=>{const view=e.target.closest('.view-attendance');if(view){openDetail(view.dataset.id,false);return;}const evo=e.target.closest('.add-evolution');if(evo)openDetail(evo.dataset.id,true);});close1?.addEventListener('click',()=>dialog.close());close2?.addEventListener('click',()=>dialog.close());dialog?.addEventListener('click',e=>{if(e.target===dialog)dialog.close();});
}


async function initReportsPage(){
  const startInput=document.getElementById('reportStartDate');
  const endInput=document.getElementById('reportEndDate');
  const professionalFilter=document.getElementById('reportProfessional');
  const familyFilter=document.getElementById('reportFamily');
  const statusFilter=document.getElementById('reportStatus');
  const ongFilter=document.getElementById('reportOng');
  const tableBody=document.querySelector('#reportsTable tbody');
  const countEl=document.getElementById('reportResultCount');
  let families=[],professionals=[],ongs=[],attendances=[],schedules=[],currentRows=[];

  const familyNameFrom = r => {
    const f=r.familias||{};
    return [f.responsavel1,f.responsavel2].filter(Boolean).join(' / ')||r.cadastros_adolescentes?.nome||'—';
  };
  const attendanceTarget = a => a?.dados?.membro_atendido||a?.filhos?.nome||a?.cadastros_adolescentes?.nome||(a.tipo_alvo==='familia'?'Família completa':a.tipo_alvo==='responsaveis'?'Responsável(is)':a.tipo_alvo==='adolescente'?'Adolescente':'—');
  const statusText = s => ({realizado:'Realizado',agendado:'Agendado',confirmado:'Confirmado',rascunho:'Rascunho',falta:'Falta',cancelado:'Cancelado'})[s]||s||'—';
  const statusClass = s => s==='realizado'?'status-aprovado':(['agendado','confirmado'].includes(s)?'status-em_contato':(['falta','cancelado'].includes(s)?'status-nao_aprovado':'status-novo'));
  const localDateKey = v => {
    if(!v)return '';
    const d=new Date(v), y=d.getFullYear(),m=String(d.getMonth()+1).padStart(2,'0'),day=String(d.getDate()).padStart(2,'0');
    return `${y}-${m}-${day}`;
  };
  const labelFamily = f => [f.responsavel1,f.responsavel2].filter(Boolean).join(' / ')||'Família';

  function buildRows(){
    const attendanceRows=attendances.map(a=>({
      id:a.id,source:'atendimento',date:a.data_hora,family_id:a.familia_id,professional_id:a.profissional_id,
      family:familyNameFrom(a),target:attendanceTarget(a),professional:a.profissionais?.nome||'—',ong_id:a.familias?.ong_id||null,ong:a.familias?.ongs?.nome||'—',status:a.status||'realizado',
      type:'Atendimento',href:`atendimentos.html?id=${encodeURIComponent(a.id)}`
    }));
    const scheduleRows=schedules.filter(a=>!(a.status==='realizado'&&a.atendimento_id)).map(a=>({
      id:a.id,source:'agenda',date:a.data_inicio,family_id:a.familia_id,professional_id:a.profissional_id,
      family:familyNameFrom(a),target:a.atendimento_para||'—',professional:a.profissionais?.nome||'—',ong_id:a.familias?.ong_id||null,ong:a.familias?.ongs?.nome||'—',status:a.status||'agendado',
      type:a.tipo||'Agenda',href:'agenda.html'
    }));
    return [...attendanceRows,...scheduleRows].sort((a,b)=>new Date(b.date)-new Date(a.date));
  }

  function baseFilteredRows(ignoreStatus=false){
    const start=startInput.value,end=endInput.value,pid=professionalFilter.value,fid=familyFilter.value,st=statusFilter.value,oid=ongFilter.value;
    return buildRows().filter(r=>{
      const key=localDateKey(r.date);
      if(start&&key<start)return false;
      if(end&&key>end)return false;
      if(pid&&r.professional_id!==pid)return false;
      if(fid&&r.family_id!==fid)return false;
      if(oid&&r.ong_id!==oid)return false;
      if(!ignoreStatus&&st){
        if(st==='agendado'&&!['agendado','confirmado'].includes(r.status))return false;
        else if(st!=='agendado'&&r.status!==st)return false;
      }
      return true;
    });
  }

  function setMetrics(){
    const rows=baseFilteredRows(true);
    const selectedFamily=familyFilter.value;
    const selectedProfessional=professionalFilter.value;
    const familyIds=new Set(rows.map(r=>r.family_id).filter(Boolean));
    const professionalIds=new Set(rows.map(r=>r.professional_id).filter(Boolean));
    document.getElementById('reportMetricFamilies').textContent=selectedFamily?'1':(familyIds.size||families.length);
    document.getElementById('reportMetricProfessionals').textContent=selectedProfessional?'1':(professionalIds.size||professionals.filter(p=>p.status==='ativo').length);
    document.getElementById('reportMetricDone').textContent=rows.filter(r=>r.status==='realizado').length;
    document.getElementById('reportMetricScheduled').textContent=rows.filter(r=>['agendado','confirmado'].includes(r.status)).length;
    document.getElementById('reportMetricMissed').textContent=rows.filter(r=>r.status==='falta').length;
    document.getElementById('reportMetricCanceled').textContent=rows.filter(r=>r.status==='cancelado').length;
  }

  function renderStatusChart(rows){
    const groups=[['Realizados','realizado'],['Agendados','agendado'],['Faltas','falta'],['Cancelados','cancelado']];
    const values=groups.map(([label,key])=>[label,key==='agendado'?rows.filter(r=>['agendado','confirmado'].includes(r.status)).length:rows.filter(r=>r.status===key).length]);
    const max=Math.max(1,...values.map(x=>x[1]));
    document.getElementById('reportStatusChart').innerHTML=values.map(([label,val])=>`<div class="report-bar-row"><span>${ProtegeApp.esc(label)}</span><div class="report-bar-track"><i style="width:${Math.round(val/max*100)}%"></i></div><b>${val}</b></div>`).join('');
  }

  function renderProfessionalChart(rows){
    const map=new Map();
    rows.filter(r=>r.status==='realizado').forEach(r=>map.set(r.professional,(map.get(r.professional)||0)+1));
    const values=[...map.entries()].sort((a,b)=>b[1]-a[1]).slice(0,8);
    const max=Math.max(1,...values.map(x=>x[1]));
    document.getElementById('reportProfessionalChart').innerHTML=values.length?values.map(([label,val])=>`<div class="report-bar-row"><span title="${ProtegeApp.esc(label)}">${ProtegeApp.esc(label)}</span><div class="report-bar-track"><i style="width:${Math.round(val/max*100)}%"></i></div><b>${val}</b></div>`).join(''):'<div class="empty-state report-chart-empty">Nenhum atendimento realizado no período.</div>';
  }

  function render(){
    setMetrics();
    currentRows=baseFilteredRows(false);
    if(countEl)countEl.textContent=`${currentRows.length} ${currentRows.length===1?'registro':'registros'}`;
    tableBody.innerHTML=currentRows.length?currentRows.map(r=>`<tr>
      <td>${ProtegeApp.formatDate(r.date)}</td>
      <td><b>${ProtegeApp.esc(r.family)}</b></td>
      <td>${ProtegeApp.esc(r.target)}</td>
      <td>${ProtegeApp.esc(r.professional)}</td>
      <td>${ProtegeApp.esc(r.ong)}</td>
      <td>${ProtegeApp.esc(r.type)}</td>
      <td><span class="status-pill ${statusClass(r.status)}">${ProtegeApp.esc(statusText(r.status))}</span></td>
      <td><a class="small-btn" href="${ProtegeApp.esc(r.href)}">Abrir</a></td>
    </tr>`).join(''):'<tr><td colspan="8" class="empty-state">Nenhum registro encontrado para os filtros selecionados.</td></tr>';
    renderStatusChart(currentRows);
    renderProfessionalChart(currentRows);
  }

  function defaultDates(){
    const now=new Date();
    const first=new Date(now.getFullYear(),now.getMonth(),1);
    const last=new Date(now.getFullYear(),now.getMonth()+1,0);
    const key=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
    startInput.value=key(first); endInput.value=key(last);
  }

  function exportCsv(){
    const header=['Data','Família','Atendimento para','Profissional','ONG','Tipo','Status'];
    const rows=currentRows.map(r=>[ProtegeApp.formatDate(r.date),r.family,r.target,r.professional,r.ong,r.type,statusText(r.status)]);
    const q=v=>'"'+String(v??'').replace(/"/g,'""')+'"';
    const csv='\ufeff'+[header,...rows].map(row=>row.map(q).join(';')).join('\r\n');
    const blob=new Blob([csv],{type:'text/csv;charset=utf-8;'}),url=URL.createObjectURL(blob),a=document.createElement('a');
    a.href=url;a.download=`relatorio-protege-${startInput.value||'inicio'}-${endInput.value||'fim'}.csv`;document.body.appendChild(a);a.click();a.remove();URL.revokeObjectURL(url);
  }

  try{
    defaultDates();
    [families,professionals,ongs,attendances,schedules]=await Promise.all([
      ProtegeApp.loadFamilies(),ProtegeApp.loadProfessionals(),ProtegeApp.loadOngs(),ProtegeApp.loadAttendances(null,2000),ProtegeApp.loadSchedules()
    ]);
    professionalFilter.innerHTML='<option value="">Todos os profissionais</option>'+professionals.map(p=>`<option value="${ProtegeApp.esc(p.id)}">${ProtegeApp.esc(p.nome)}</option>`).join('');
    ongFilter.innerHTML='<option value="">Todas as ONGs</option>'+ongs.map(o=>`<option value="${ProtegeApp.esc(o.id)}">${ProtegeApp.esc(o.nome)}</option>`).join('');
    familyFilter.innerHTML='<option value="">Todas as famílias</option>'+families.map(f=>`<option value="${ProtegeApp.esc(f.id)}">${ProtegeApp.esc(labelFamily(f))}</option>`).join('');
    render();
  }catch(err){
    console.error(err);
    tableBody.innerHTML=`<tr><td colspan="8" class="empty-state">Não foi possível carregar os relatórios: ${ProtegeApp.esc(err?.message||'erro inesperado')}</td></tr>`;
  }

  [startInput,endInput,professionalFilter,familyFilter,statusFilter,ongFilter].forEach(el=>el?.addEventListener('change',render));
  document.getElementById('reportApplyFilters')?.addEventListener('click',render);
  document.getElementById('reportClearFilters')?.addEventListener('click',()=>{defaultDates();professionalFilter.value='';familyFilter.value='';statusFilter.value='';ongFilter.value='';render();});
  document.getElementById('reportExportCsv')?.addEventListener('click',exportCsv);
  document.getElementById('reportPrint')?.addEventListener('click',()=>window.print());
}

function formDataToObject(form){
  const fd=new FormData(form),out={};
  for(const [k,v] of fd.entries()){if(k in out)out[k]=Array.isArray(out[k])?[...out[k],v]:[out[k],v];else out[k]=v;}
  return out;
}

async function initAttendanceWizard() {
  const form=document.getElementById('attendanceForm'); if(!form)return;
  let current=1; const total=10; let families=[]; let adolescents=[]; let professionals=[];
  const familySel=document.getElementById('attendanceFamily'),adolescentSel=document.getElementById('attendanceAdolescent'),professionalSel=document.getElementById('attendanceProfessional'),targetSel=document.getElementById('attendanceTarget'),dateInput=document.getElementById('attendanceDateTime'),statusSel=document.getElementById('attendanceStatus');
  const panels=[...document.querySelectorAll('.wizard-panel')],steps=[...document.querySelectorAll('.wizard-step')],counter=document.getElementById('stepCounter'),prev=document.getElementById('prevStep'),next=document.getElementById('nextStep'),save=document.getElementById('saveAttendance'),message=document.getElementById('saveMessage');
  function render(){panels.forEach(p=>p.classList.toggle('active',Number(p.dataset.panel)===current));steps.forEach(s=>s.classList.toggle('active',Number(s.dataset.step)===current));counter.textContent=`Passo ${current} de ${total}`;prev.disabled=current===1;prev.style.opacity=current===1?'.45':'1';next.hidden=current===total;save.hidden=current!==total;}
  function selectedFamily(){return families.find(f=>f.id===familySel.value);}
  function selectedAdolescent(){return adolescents.find(a=>a.id===adolescentSel.value);}
  function lockExclusive(source){
    if(source==='family'&&familySel.value){adolescentSel.value='';adolescentSel.disabled=true;}else if(source==='family'){adolescentSel.disabled=false;}
    if(source==='adolescent'&&adolescentSel.value){familySel.value='';familySel.disabled=true;}else if(source==='adolescent'){familySel.disabled=false;}
    if(!familySel.value&&!adolescentSel.value){familySel.disabled=false;adolescentSel.disabled=false;}
  }
  function refreshSubject(){
    const f=selectedFamily(),a=selectedAdolescent();
    if(f){
      const ch=f.filhos||[],members=[];
      members.push(`<option value="familia:${ProtegeApp.esc(f.id)}">Família completa</option>`);
      if(f.responsavel1)members.push(`<option value="responsavel1:${ProtegeApp.esc(f.id)}">${ProtegeApp.esc(f.responsavel1)} · Responsável</option>`);
      if(f.responsavel2)members.push(`<option value="responsavel2:${ProtegeApp.esc(f.id)}">${ProtegeApp.esc(f.responsavel2)} · Responsável</option>`);
      ch.forEach(c=>members.push(`<option value="filho:${ProtegeApp.esc(c.id)}">${ProtegeApp.esc(c.nome)} · Filho(a)${c.idade!=null?' · '+c.idade+' ano(s)':''}</option>`));
      targetSel.innerHTML='<option value="">Selecione quem será atendido</option>'+members.join('');
      document.getElementById('attendanceOngInfo').textContent=f.ongs?.nome||'Nenhuma ONG vinculada';
      document.getElementById('attendanceFamilySummary').innerHTML=`<span>Família selecionada</span><b>${ProtegeApp.esc(f.responsavel1)}${f.responsavel2?' e '+ProtegeApp.esc(f.responsavel2):''}</b><small>${ch.length?ch.map(c=>ProtegeApp.esc(c.nome)).join(', '):'Sem filhos cadastrados'} · ${ProtegeApp.esc(f.cidade||'')}/${ProtegeApp.esc(f.estado||'')}</small>`;
      return;
    }
    if(a){
      targetSel.innerHTML=`<option value="adolescente:${ProtegeApp.esc(a.id)}">${ProtegeApp.esc(a.nome)} · Adolescente</option>`;
      document.getElementById('attendanceOngInfo').textContent='Não se aplica ao cadastro de adolescente';
      const nasc=a.data_nascimento?new Date(a.data_nascimento+'T12:00:00').toLocaleDateString('pt-BR'):'—';
      document.getElementById('attendanceFamilySummary').innerHTML=`<span>Adolescente selecionado</span><b>${ProtegeApp.esc(a.nome)}</b><small>Nascimento: ${ProtegeApp.esc(nasc)} · ${ProtegeApp.esc(a.celular||'')} · ${ProtegeApp.esc(a.email||'')}</small>`;
      return;
    }
    targetSel.innerHTML='<option value="">Selecione uma família ou adolescente</option>';
    document.getElementById('attendanceFamilySummary').innerHTML='Selecione uma família ou adolescente acima.';
    document.getElementById('attendanceOngInfo').textContent='Nenhuma família selecionada';
  }
  function selectedTarget(){
    const raw=targetSel.value||'',[kind,id]=raw.split(':'),f=selectedFamily(),a=selectedAdolescent();
    if(kind==='adolescente'&&a&&a.id===id)return {tipo_alvo:'adolescente',filho_id:null,adolescente_id:a.id,nome:a.nome};
    if(!f||!kind)return null;
    if(kind==='familia')return {tipo_alvo:'familia',filho_id:null,adolescente_id:null,nome:`Família ${f.responsavel1}${f.responsavel2?' / '+f.responsavel2:''}`};
    if(kind==='responsavel1')return {tipo_alvo:'responsaveis',filho_id:null,adolescente_id:null,nome:f.responsavel1||'Responsável'};
    if(kind==='responsavel2')return {tipo_alvo:'responsaveis',filho_id:null,adolescente_id:null,nome:f.responsavel2||'Responsável'};
    if(kind==='filho'){const c=(f.filhos||[]).find(x=>x.id===id);return {tipo_alvo:'filho',filho_id:id,adolescente_id:null,nome:c?.nome||'Filho(a)'};}
    return null;
  }
  try{
    [families,adolescents,professionals]=await Promise.all([ProtegeApp.loadFamilies(),ProtegeApp.loadAdolescents(),ProtegeApp.loadProfessionals()]);
    familySel.innerHTML='<option value="">Selecione a família</option>'+families.map(f=>`<option value="${ProtegeApp.esc(f.id)}">${ProtegeApp.esc(f.responsavel1)}${f.responsavel2?' / '+ProtegeApp.esc(f.responsavel2):''}</option>`).join('');
    adolescentSel.innerHTML='<option value="">Selecione o adolescente</option>'+adolescents.map(a=>`<option value="${ProtegeApp.esc(a.id)}">${ProtegeApp.esc(a.nome)}</option>`).join('');
    professionalSel.innerHTML='<option value="">Selecione o profissional</option>'+professionals.filter(p=>p.status==='ativo').map(p=>`<option value="${ProtegeApp.esc(p.id)}">${ProtegeApp.esc(p.nome)}</option>`).join('');
    const params=new URLSearchParams(location.search),qid=params.get('familia'),aid=params.get('adolescente'),agendaId=params.get('agenda');
    if(qid&&families.some(f=>f.id===qid)){familySel.value=qid;lockExclusive('family');}
    if(aid&&adolescents.some(a=>a.id===aid)){adolescentSel.value=aid;lockExclusive('adolescent');}
    const d=new Date();d.setMinutes(d.getMinutes()-d.getTimezoneOffset());dateInput.value=d.toISOString().slice(0,16);refreshSubject();
    if(agendaId){try{const ag=await ProtegeApp.getSchedule(agendaId);if(ag){if(ag.adolescente_id){adolescentSel.value=ag.adolescente_id;lockExclusive('adolescent');}else{familySel.value=ag.familia_id||'';lockExclusive('family');}refreshSubject();professionalSel.value=ag.profissional_id||'';dateInput.value=(()=>{const x=new Date(ag.data_inicio);x.setMinutes(x.getMinutes()-x.getTimezoneOffset());return x.toISOString().slice(0,16)})();let tv=ag.tipo_alvo==='adolescente'&&ag.adolescente_id?`adolescente:${ag.adolescente_id}`:ag.tipo_alvo==='familia'?`familia:${ag.familia_id}`:ag.tipo_alvo==='filho'&&ag.filho_id?`filho:${ag.filho_id}`:'';if(ag.tipo_alvo==='responsavel'){const f=selectedFamily();tv=ag.atendimento_para===f?.responsavel2?`responsavel2:${ag.familia_id}`:`responsavel1:${ag.familia_id}`;}targetSel.value=tv;statusSel.value='realizado';document.getElementById('attendanceSetupMessage').innerHTML=`Atendimento iniciado a partir da agenda para <b>${ProtegeApp.esc(ag.atendimento_para)}</b>.`;}}catch(err){console.error(err);}}
    if(!professionals.length)document.getElementById('attendanceSetupMessage').innerHTML='Nenhum profissional cadastrado. <a href="profissionais.html"><b>Cadastre um profissional antes de salvar.</b></a>';
  }catch(err){console.error(err);document.getElementById('attendanceSetupMessage').textContent='Não foi possível carregar famílias, adolescentes ou profissionais. Confirme se o SQL da V13.18.0 foi executado.';}
  familySel.addEventListener('change',()=>{lockExclusive('family');refreshSubject();});
  adolescentSel.addEventListener('change',()=>{lockExclusive('adolescent');refreshSubject();});
  next?.addEventListener('click',()=>{if(current<total){current++;render();}});prev?.addEventListener('click',()=>{if(current>1){current--;render();}});steps.forEach(s=>s.addEventListener('click',()=>{current=Number(s.dataset.step);render();}));
  form.addEventListener('submit',async e=>{e.preventDefault();message.textContent='';const hasFamily=!!familySel.value,hasAdolescent=!!adolescentSel.value;if(hasFamily===hasAdolescent||!professionalSel.value||!targetSel.value||!dateInput.value){message.textContent='Selecione somente uma opção: Família ou Adolescente, além do profissional, pessoa atendida e data/hora.';return;}const alvo=selectedTarget();if(!alvo){message.textContent='Selecione quem será atendido.';return;}save.disabled=true;save.textContent='Salvando...';try{const dados=formDataToObject(form);dados.membro_atendido=alvo.nome;dados.atendimento_para=targetSel.value;const row=await ProtegeApp.saveAttendance({familia_id:hasFamily?familySel.value:null,adolescente_id:hasAdolescent?adolescentSel.value:null,profissional_id:professionalSel.value,filho_id:alvo.filho_id,tipo_alvo:alvo.tipo_alvo,data_hora:new Date(dateInput.value).toISOString(),status:statusSel.value,etapa_atual:10,dados,observacoes:String(dados.observacoes||'').trim()||null});const agendaId=new URLSearchParams(location.search).get('agenda');if(agendaId)await ProtegeApp.updateSchedule(agendaId,{status:'realizado',atendimento_id:row.id});const link=row.familia_id?` <a href="familias.html?id=${encodeURIComponent(row.familia_id)}"><b>Abrir ficha da família</b></a>.`:'';message.innerHTML=`Atendimento salvo com sucesso para <b>${ProtegeApp.esc(alvo.nome)}</b>.${link}`;message.scrollIntoView({behavior:'smooth'});}catch(err){console.error(err);message.textContent=`Não foi possível salvar: ${err?.message||'erro inesperado'}`;}finally{save.disabled=false;save.textContent='Salvar atendimento';}});
  render();
}


async function initAgendaPage(){
  const dateInput=document.getElementById('agendaDate'),list=document.getElementById('agendaDayList'),professionalFilter=document.getElementById('agendaProfessionalFilter'),ongFilter=document.getElementById('agendaOngFilter');
  if(!dateInput||!list)return;
  const dialog=document.getElementById('scheduleDialog'),backdrop=document.getElementById('scheduleDialogBackdrop'),form=document.getElementById('scheduleForm');
  const showScheduleModal=()=>{if(backdrop){backdrop.hidden=false;document.body.classList.add('schedule-modal-open');}else if(dialog?.showModal){dialog.showModal();}};
  const closeScheduleModal=()=>{if(backdrop){backdrop.hidden=true;document.body.classList.remove('schedule-modal-open');}else if(dialog?.close){dialog.close();}};
  const familySel=document.getElementById('scheduleFamily'),adolescentSel=document.getElementById('scheduleAdolescent'),targetSel=document.getElementById('scheduleTarget'),professionalSel=document.getElementById('scheduleProfessional');
  let items=[],families=[],adolescents=[],professionals=[],ongs=[],editingId=null;
  const localKey=d=>{const x=new Date(d);return `${x.getFullYear()}-${String(x.getMonth()+1).padStart(2,'0')}-${String(x.getDate()).padStart(2,'0')}`;};
  const toInputDate=d=>{const x=new Date(d);x.setMinutes(x.getMinutes()-x.getTimezoneOffset());return x.toISOString().slice(0,10);};
  const toLocalDT=v=>{const x=new Date(v);x.setMinutes(x.getMinutes()-x.getTimezoneOffset());return x.toISOString().slice(0,16);};
  const qs=new URLSearchParams(location.search); dateInput.value=qs.get('data')||toInputDate(new Date());
  const hourOptions=Array.from({length:24},(_,i)=>`<option value="${String(i).padStart(2,'0')}">${String(i).padStart(2,'0')}</option>`).join('');
  const minuteOptions=Array.from({length:12},(_,i)=>String(i*5).padStart(2,'0')).map(m=>`<option value="${m}">${m}</option>`).join('');
  ['scheduleStartHour','scheduleEndHour'].forEach(id=>{const el=document.getElementById(id);if(el)el.innerHTML=hourOptions;});
  ['scheduleStartMinute','scheduleEndMinute'].forEach(id=>{const el=document.getElementById(id);if(el)el.innerHTML=minuteOptions;});
  function setDateTimeParts(prefix,value){const d=new Date(value);if(Number.isNaN(d.getTime()))return;document.getElementById(prefix+'Date').value=toInputDate(d);document.getElementById(prefix+'Hour').value=String(d.getHours()).padStart(2,'0');const rounded=String(Math.round(d.getMinutes()/5)*5%60).padStart(2,'0');document.getElementById(prefix+'Minute').value=rounded;}
  function composeDateTime(prefix,required=false){const date=document.getElementById(prefix+'Date').value,hour=document.getElementById(prefix+'Hour').value,minute=document.getElementById(prefix+'Minute').value;if(!date){return required?'':null;}return `${date}T${hour||'00'}:${minute||'00'}`;}
  function syncHiddenDateTimes(){document.getElementById('scheduleStart').value=composeDateTime('scheduleStart',true)||'';document.getElementById('scheduleEnd').value=composeDateTime('scheduleEnd')||'';}
  function autoFillScheduleEnd(){const start=composeDateTime('scheduleStart',true);if(!start)return;const d=new Date(start);if(Number.isNaN(d.getTime()))return;d.setHours(d.getHours()+1);setDateTimeParts('scheduleEnd',d);syncHiddenDateTimes();}
  function familyName(a){return a.familias?[a.familias.responsavel1,a.familias.responsavel2].filter(Boolean).join(' / '):(a.cadastros_adolescentes?.nome||'—');}
  function subjectKind(a){return a.adolescente_id?'Adolescente':'Família';}
  function statusText(s){return ({agendado:'Agendado',confirmado:'Confirmado',realizado:'Realizado',cancelado:'Cancelado',falta:'Falta'})[s]||s||'—';}
  function statusClass(s){return ({realizado:'status-aprovado',confirmado:'status-aprovado',agendado:'status-em_contato',cancelado:'status-nao_aprovado',falta:'status-nao_aprovado'})[s]||'';}
  function typeText(s){return ({atendimento:'Atendimento',retorno:'Retorno',reuniao:'Reunião',supervisao:'Supervisão',outro:'Outro'})[s]||s;}
  function selectedFamily(){return families.find(f=>f.id===familySel.value);}
  function selectedAdolescent(){return adolescents.find(a=>a.id===adolescentSel.value);}
  function lockExclusive(source){if(source==='family'&&familySel.value){adolescentSel.value='';adolescentSel.disabled=true;}else if(source==='family'){adolescentSel.disabled=false;}if(source==='adolescent'&&adolescentSel.value){familySel.value='';familySel.disabled=true;}else if(source==='adolescent'){familySel.disabled=false;}if(!familySel.value&&!adolescentSel.value){familySel.disabled=false;adolescentSel.disabled=false;}}
  function targetOptions(f,a){if(a)return `<option value="adolescente:${ProtegeApp.esc(a.id)}">${ProtegeApp.esc(a.nome)} · Adolescente</option>`;if(!f)return '<option value="">Selecione uma família ou adolescente</option>';const out=[`<option value="familia:${ProtegeApp.esc(f.id)}">Família completa</option>`];if(f.responsavel1)out.push(`<option value="responsavel1:${ProtegeApp.esc(f.id)}">${ProtegeApp.esc(f.responsavel1)} · Responsável</option>`);if(f.responsavel2)out.push(`<option value="responsavel2:${ProtegeApp.esc(f.id)}">${ProtegeApp.esc(f.responsavel2)} · Responsável</option>`);(f.filhos||[]).forEach(c=>out.push(`<option value="filho:${ProtegeApp.esc(c.id)}">${ProtegeApp.esc(c.nome)} · Filho(a)${c.idade!=null?' · '+c.idade+' ano(s)':''}</option>`));return '<option value="">Selecione quem será atendido</option>'+out.join('');}
  function selectedTarget(){const f=selectedFamily(),a=selectedAdolescent(),[kind,id]=(targetSel.value||'').split(':');if(kind==='adolescente'&&a&&a.id===id)return {tipo_alvo:'adolescente',filho_id:null,adolescente_id:a.id,nome:a.nome};if(!f||!kind)return null;if(kind==='familia')return {tipo_alvo:'familia',filho_id:null,adolescente_id:null,nome:'Família completa'};if(kind==='responsavel1')return {tipo_alvo:'responsavel',filho_id:null,adolescente_id:null,nome:f.responsavel1};if(kind==='responsavel2')return {tipo_alvo:'responsavel',filho_id:null,adolescente_id:null,nome:f.responsavel2};if(kind==='filho'){const c=(f.filhos||[]).find(x=>x.id===id);return {tipo_alvo:'filho',filho_id:id,adolescente_id:null,nome:c?.nome||'Filho(a)'};}return null;}
  function refreshProfessionalOptions(){const old=professionalSel.value;const key=adolescentSel.value?'atende_adolescente':familySel.value?'atende_familia':null;professionalSel.innerHTML='<option value="">Selecione o profissional</option>'+professionals.filter(p=>p.status==='ativo'&&key&&p[key]===true).map(p=>`<option value="${ProtegeApp.esc(p.id)}">${ProtegeApp.esc(p.nome)}</option>`).join('');if([...professionalSel.options].some(o=>o.value===old))professionalSel.value=old;}
  function refreshTarget(){const f=selectedFamily(),a=selectedAdolescent();targetSel.innerHTML=targetOptions(f,a);refreshProfessionalOptions();document.getElementById('scheduleOngInfo').textContent=f?(f.ongs?.nome||'Nenhuma ONG vinculada'):(a?'Não se aplica ao cadastro de adolescente':'Nenhuma família selecionada');}
  function selected(){return items.filter(a=>localKey(a.data_inicio)===dateInput.value&&(!professionalFilter.value||a.profissional_id===professionalFilter.value)&&(!ongFilter.value||a.familias?.ong_id===ongFilter.value)).sort((a,b)=>new Date(a.data_inicio)-new Date(b.data_inicio));}
  function render(){const rows=selected(),dayDate=new Date(dateInput.value+'T12:00:00');document.getElementById('agendaDayTitle').textContent=dayDate.toLocaleDateString('pt-BR',{weekday:'long',day:'2-digit',month:'long',year:'numeric'});document.getElementById('agendaMetricDay').textContent=rows.length;document.getElementById('agendaMetricScheduled').textContent=rows.filter(x=>['agendado','confirmado'].includes(x.status)).length;document.getElementById('agendaMetricDone').textContent=rows.filter(x=>x.status==='realizado').length;document.getElementById('agendaMetricMissed').textContent=rows.filter(x=>x.status==='falta').length;list.innerHTML=rows.length?rows.map(a=>{const d=new Date(a.data_inicio),time=d.toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'});let actions=a.familia_id?`<a class="small-btn" href="familias.html?id=${encodeURIComponent(a.familia_id)}">Família</a>`:'';if(a.atendimento_id)actions+=`<a class="small-btn" href="atendimentos.html?id=${encodeURIComponent(a.atendimento_id)}">Abrir atendimento</a>`;else if(!['cancelado','falta','realizado'].includes(a.status))actions+=`<a class="small-btn agenda-action-success" href="atendimento.html?agenda=${encodeURIComponent(a.id)}">Iniciar atendimento</a>`;actions+=`<button class="small-btn edit-schedule" data-id="${ProtegeApp.esc(a.id)}">Remarcar / editar</button>`;if(a.status==='agendado')actions+=`<button class="small-btn schedule-status" data-id="${ProtegeApp.esc(a.id)}" data-status="confirmado">Confirmar</button>`;if(!['realizado','cancelado'].includes(a.status))actions+=`<button class="small-btn schedule-status" data-id="${ProtegeApp.esc(a.id)}" data-status="falta">Falta</button><button class="small-btn agenda-action-danger schedule-status" data-id="${ProtegeApp.esc(a.id)}" data-status="cancelado">Cancelar</button>`;return `<article class="agenda-card" data-status="${ProtegeApp.esc(a.status)}"><div class="agenda-time"><strong>${time}</strong><span>${ProtegeApp.esc(typeText(a.tipo))}</span></div><div class="agenda-card-main"><div><span class="section-label">${ProtegeApp.esc(subjectKind(a))} · ${ProtegeApp.esc(a.atendimento_para)}</span><h3>${ProtegeApp.esc(familyName(a))}</h3><p>${ProtegeApp.esc(a.profissionais?.nome||'Profissional não informado')}</p><p class="agenda-ong-line">ONG: ${ProtegeApp.esc(a.familias?.ongs?.nome||(a.adolescente_id?'Não se aplica':'Nenhuma'))}</p>${a.observacoes?`<p class="agenda-notes">${ProtegeApp.esc(a.observacoes)}</p>`:''}</div><span class="status-pill ${statusClass(a.status)}">${ProtegeApp.esc(statusText(a.status))}</span></div><div class="agenda-card-actions">${actions}</div></article>`;}).join(''):'<div class="empty-state agenda-empty">Nenhum compromisso nesta data.</div>';}
  function shift(days){const d=new Date(dateInput.value+'T12:00:00');d.setDate(d.getDate()+days);dateInput.value=toInputDate(d);render();}
  async function reload(){items=await ProtegeApp.loadSchedules();render();}
  function openNew(){editingId=null;form.reset();document.getElementById('scheduleId').value='';document.getElementById('scheduleDialogTitle').textContent='Novo agendamento';familySel.value='';adolescentSel.value='';familySel.disabled=false;adolescentSel.disabled=false;refreshTarget();professionalSel.value='';const d=new Date(dateInput.value+'T09:00:00');setDateTimeParts('scheduleStart',d);const e=new Date(d.getTime()+60*60*1000);setDateTimeParts('scheduleEnd',e);syncHiddenDateTimes();document.getElementById('scheduleStatus').value='agendado';document.getElementById('scheduleMessage').textContent='';showScheduleModal();}
  async function openEdit(id){const a=items.find(x=>x.id===id)||await ProtegeApp.getSchedule(id);editingId=id;document.getElementById('scheduleId').value=id;document.getElementById('scheduleDialogTitle').textContent='Editar / remarcar';if(a.adolescente_id){adolescentSel.value=a.adolescente_id;familySel.value='';lockExclusive('adolescent');}else{familySel.value=a.familia_id||'';adolescentSel.value='';lockExclusive('family');}refreshTarget();let val=a.tipo_alvo==='adolescente'&&a.adolescente_id?`adolescente:${a.adolescente_id}`:a.tipo_alvo==='familia'?`familia:${a.familia_id}`:a.tipo_alvo==='filho'&&a.filho_id?`filho:${a.filho_id}`:'';if(a.tipo_alvo==='responsavel'){const f=selectedFamily();if(a.atendimento_para===f?.responsavel2)val=`responsavel2:${a.familia_id}`;else val=`responsavel1:${a.familia_id}`;}targetSel.value=val;refreshProfessionalOptions();professionalSel.value=a.profissional_id||'';document.getElementById('scheduleType').value=a.tipo;setDateTimeParts('scheduleStart',a.data_inicio);if(a.data_fim){setDateTimeParts('scheduleEnd',a.data_fim);}else{document.getElementById('scheduleEndDate').value='';}syncHiddenDateTimes();document.getElementById('scheduleStatus').value=a.status;document.getElementById('scheduleNotes').value=a.observacoes||'';document.getElementById('scheduleMessage').textContent='';showScheduleModal();}
  async function runQuery(){const s=document.getElementById('agendaQueryStart').value,e=document.getElementById('agendaQueryEnd').value,st=document.getElementById('agendaQueryStatus').value,oid=document.getElementById('agendaQueryOng').value,q=document.getElementById('agendaQuerySearch').value.trim().toLowerCase();let rows=items.filter(a=>(!s||localKey(a.data_inicio)>=s)&&(!e||localKey(a.data_inicio)<=e)&&(!st||a.status===st)&&(!oid||a.familias?.ong_id===oid));if(q)rows=rows.filter(a=>[familyName(a),a.atendimento_para,a.profissionais?.nome||'',a.familias?.ongs?.nome||'',a.tipo].join(' ').toLowerCase().includes(q));rows.sort((a,b)=>new Date(a.data_inicio)-new Date(b.data_inicio));document.getElementById('agendaQueryRows').innerHTML=rows.length?rows.map(a=>`<tr><td>${ProtegeApp.formatDate(a.data_inicio)}</td><td><b>${ProtegeApp.esc(familyName(a))}</b></td><td>${ProtegeApp.esc(a.atendimento_para)}</td><td>${ProtegeApp.esc(a.profissionais?.nome||'—')}</td><td>${ProtegeApp.esc(a.familias?.ongs?.nome||(a.adolescente_id?'Não se aplica':'—'))}</td><td>${ProtegeApp.esc(typeText(a.tipo))}</td><td><span class="status-pill ${statusClass(a.status)}">${ProtegeApp.esc(statusText(a.status))}</span></td><td><button class="small-btn edit-schedule" data-id="${ProtegeApp.esc(a.id)}">Abrir</button></td></tr>`).join(''):'<tr><td colspan="8" class="empty-state">Nenhum compromisso encontrado.</td></tr>';}
  try{[items,families,adolescents,professionals,ongs]=await Promise.all([ProtegeApp.loadSchedules(),ProtegeApp.loadFamilies(),ProtegeApp.loadAdolescents(),ProtegeApp.loadProfessionals(),ProtegeApp.loadOngs()]);ongFilter.innerHTML='<option value="">Todas as ONGs</option>'+ongs.map(o=>`<option value="${ProtegeApp.esc(o.id)}">${ProtegeApp.esc(o.nome)}</option>`).join('');document.getElementById('agendaQueryOng').innerHTML='<option value="">Todas as ONGs</option>'+ongs.map(o=>`<option value="${ProtegeApp.esc(o.id)}">${ProtegeApp.esc(o.nome)}</option>`).join('');professionalFilter.innerHTML='<option value="">Todos os profissionais</option>'+professionals.filter(p=>p.status==='ativo').map(p=>`<option value="${ProtegeApp.esc(p.id)}">${ProtegeApp.esc(p.nome)}</option>`).join('');refreshProfessionalOptions();familySel.innerHTML='<option value="">Selecione a família</option>'+families.map(f=>`<option value="${ProtegeApp.esc(f.id)}">${ProtegeApp.esc([f.responsavel1,f.responsavel2].filter(Boolean).join(' / '))}</option>`).join('');adolescentSel.innerHTML='<option value="">Selecione o adolescente</option>'+adolescents.map(a=>`<option value="${ProtegeApp.esc(a.id)}">${ProtegeApp.esc(a.nome)}</option>`).join('');const today=toInputDate(new Date());document.getElementById('agendaQueryStart').value=today;const future=new Date();future.setDate(future.getDate()+30);document.getElementById('agendaQueryEnd').value=toInputDate(future);render();}catch(err){
    console.error('Protege Agenda: falha ao carregar dados', err);
    const detail=String(err?.message||err?.details||err?.hint||'erro não identificado');
    list.innerHTML=`<div class="empty-state"><b>Não foi possível carregar a agenda.</b><br><span style="font-size:.9em">Detalhe: ${ProtegeApp.esc(detail)}</span><br><span style="font-size:.86em">Se a tabela <code>agenda</code> ainda não existir, execute o arquivo <b>supabase-v12-agenda.sql</b> no SQL Editor do Supabase.</span></div>`;
  }
  familySel.addEventListener('change',()=>{lockExclusive('family');refreshTarget();});adolescentSel.addEventListener('change',()=>{lockExclusive('adolescent');refreshTarget();});dateInput.addEventListener('change',render);professionalFilter?.addEventListener('change',render);ongFilter?.addEventListener('change',render);document.getElementById('agendaPrevDay')?.addEventListener('click',()=>shift(-1));document.getElementById('agendaNextDay')?.addEventListener('click',()=>shift(1));document.getElementById('agendaToday')?.addEventListener('click',()=>{dateInput.value=toInputDate(new Date());render();});document.getElementById('openScheduleDialog')?.addEventListener('click',openNew);document.getElementById('closeScheduleDialog')?.addEventListener('click',()=>closeScheduleModal());document.getElementById('cancelScheduleDialog')?.addEventListener('click',()=>closeScheduleModal());document.getElementById('agendaQueryButton')?.addEventListener('click',runQuery);backdrop?.addEventListener('click',e=>{if(e.target===backdrop)closeScheduleModal();});
  document.addEventListener('click',async e=>{const edit=e.target.closest('.edit-schedule');if(edit){await openEdit(edit.dataset.id);return;}const st=e.target.closest('.schedule-status');if(st){try{await ProtegeApp.updateSchedule(st.dataset.id,{status:st.dataset.status});await reload();}catch(err){alert('Não foi possível atualizar: '+(err?.message||'erro'));}}});
  ['scheduleStartDate','scheduleStartHour','scheduleStartMinute'].forEach(id=>document.getElementById(id)?.addEventListener('change',autoFillScheduleEnd));
  form.addEventListener('submit',async e=>{e.preventDefault();const t=selectedTarget(),msg=document.getElementById('scheduleMessage');const hasFamily=!!familySel.value,hasAdolescent=!!adolescentSel.value;if(hasFamily===hasAdolescent||!professionalSel.value||!t){msg.textContent='Selecione somente uma opção: Família ou Adolescente, além da pessoa atendida e profissional.';return;}const eligible=professionals.find(p=>p.id===professionalSel.value&&p.status==='ativo'&&(hasAdolescent?p.atende_adolescente===true:p.atende_familia===true));if(!eligible){msg.textContent='Profissional não habilitado para este público.';return;}syncHiddenDateTimes();const start=document.getElementById('scheduleStart').value,end=document.getElementById('scheduleEnd').value;if(!start){msg.textContent='Informe data e hora de início.';return;}if(end&&new Date(end)<=new Date(start)){msg.textContent='O horário de término deve ser posterior ao início.';return;}const body={familia_id:hasFamily?familySel.value:null,adolescente_id:hasAdolescent?adolescentSel.value:null,filho_id:t.filho_id,profissional_id:professionalSel.value,atendimento_para:t.nome,tipo_alvo:t.tipo_alvo,tipo:document.getElementById('scheduleType').value,data_inicio:new Date(start).toISOString(),data_fim:end?new Date(end).toISOString():null,status:document.getElementById('scheduleStatus').value,observacoes:document.getElementById('scheduleNotes').value.trim()||null};try{document.getElementById('saveScheduleButton').disabled=true;if(editingId)await ProtegeApp.updateSchedule(editingId,body);else await ProtegeApp.saveSchedule(body);msg.textContent='Agendamento salvo com sucesso.';await reload();setTimeout(()=>closeScheduleModal(),350);}catch(err){console.error(err);msg.textContent='Não foi possível salvar: '+(err?.message||'erro');}finally{document.getElementById('saveScheduleButton').disabled=false;}});
}





// ===== V13.11.0 — controle admin e gestão de conteúdo público =====
let protegeAccessProfileCache;
async function protegeCurrentAccessProfile(){
  if(protegeAccessProfileCache!==undefined)return protegeAccessProfileCache;
  try{
    const session=await ProtegeApp.currentSession();
    if(!session?.user){protegeAccessProfileCache=null;return null;}
    if(!ProtegeApp.configured){protegeAccessProfileCache={perfil:'admin',ativo:true};return protegeAccessProfileCache;}
    const {data,error}=await ProtegeApp.db.from('usuarios_perfis').select('user_id,profissional_id,nome,email,perfil,ativo').eq('user_id',session.user.id).maybeSingle();
    if(error)throw error;protegeAccessProfileCache=data||null;return protegeAccessProfileCache;
  }catch(err){console.warn('Protege: não foi possível validar o perfil de acesso.',err);protegeAccessProfileCache=null;return null;}
}
async function protegeLoadAdminPendingCounts(profile){
  if(profile?.perfil!=='admin'||profile?.ativo===false)return;
  const family=document.getElementById('sidebarLeadCount');
  const adolescent=document.getElementById('sidebarAdolescentLeadCount');
  const professional=document.getElementById('sidebarProfessionalPreCount');
  if(!family&&!adolescent&&!professional)return;
  try{
    const [fr,ar,pr]=await Promise.allSettled([
      ProtegeApp.db.from('familias_interessadas').select('id',{count:'exact',head:true}).eq('status','novo'),
      ProtegeApp.db.from('adolescentes_interessados').select('id',{count:'exact',head:true}).eq('status','novo'),
      ProtegeApp.db.functions.invoke('administrar-profissional',{body:{action:'pending-pre-count'}})
    ]);
    let total=0;
    if(fr.status==='fulfilled'&&!fr.value.error){const n=Number(fr.value.count||0);if(family)family.textContent=String(n);total+=n;}
    else console.error('[PROTEGE] contador famílias:',fr.status==='rejected'?fr.reason:fr.value?.error);
    if(ar.status==='fulfilled'&&!ar.value.error){const n=Number(ar.value.count||0);if(adolescent)adolescent.textContent=String(n);total+=n;}
    else console.error('[PROTEGE] contador adolescentes:',ar.status==='rejected'?ar.reason:ar.value?.error);
    if(pr.status==='fulfilled'&&!pr.value.error&&!pr.value.data?.error){
      const n=Number(pr.value.data?.count||0);if(professional)professional.textContent=String(n);total+=n;
      const dash=document.querySelector('[data-metric="pre_cadastros_pendentes"]');if(dash)dash.textContent=String(n);
    } else console.error('[PROTEGE] contador profissionais:',pr.status==='rejected'?pr.reason:(pr.value?.error||pr.value?.data?.error));
    const summary=document.querySelector('.sidebar-group>summary');
    if(summary){
      let alert=document.getElementById('sidebarCadastroAlert');
      if(!alert){alert=document.createElement('span');alert.id='sidebarCadastroAlert';alert.className='cadastro-alert-badge';summary.appendChild(alert);}
      alert.textContent=String(total);alert.hidden=total<=0;
      summary.closest('.sidebar-group')?.classList.toggle('has-pending',total>0);
    }
  }catch(e){console.error('[PROTEGE] erro ao carregar contadores do Admin:',e);}
}
window.ProtegeLoadAdminPendingCounts=protegeLoadAdminPendingCounts;

async function initAdminNavigationAndGuard(){
  if(!document.body.dataset.requiresAuth)return null;
  const profile=await protegeCurrentAccessProfile();
  const nav=document.querySelector('.sidebar nav');
  if(profile?.perfil==='admin'&&profile?.ativo!==false&&nav){
    if(!nav.querySelector('a[href="adolescentes-interessados.html"]')){
      const leadLink=document.createElement('a');leadLink.href='adolescentes-interessados.html';leadLink.textContent='Adolescentes interessados';
      if(location.pathname.endsWith('/adolescentes-interessados.html')||location.pathname.endsWith('adolescentes-interessados.html'))leadLink.classList.add('active');
      const preProf=nav.querySelector('a[href="pre-cadastro-profissionais.html"]');nav.insertBefore(leadLink,preProf||null);
    }
    if(!nav.querySelector('a[href="adolescentes.html"]')){
      const adolescentsLink=document.createElement('a');adolescentsLink.href='adolescentes.html';adolescentsLink.textContent='Adolescentes';
      if(location.pathname.endsWith('/adolescentes.html')||location.pathname.endsWith('adolescentes.html'))adolescentsLink.classList.add('active');
      const attendances=nav.querySelector('a[href="atendimentos.html"]');nav.insertBefore(adolescentsLink,attendances||null);
    }
    if(!nav.querySelector('a[href="conteudos.html"]')){
      const link=document.createElement('a');link.href='conteudos.html';link.textContent='Conteúdos';if(location.pathname.endsWith('/conteudos.html')||location.pathname.endsWith('conteudos.html'))link.classList.add('active');const reports=nav.querySelector('a[href="relatorios.html"]');nav.insertBefore(link,reports||null);
    }
  }
  if(profile?.perfil==='admin'&&profile?.ativo!==false){
    await protegeLoadAdminPendingCounts(profile);
  }
  if(document.body.dataset.requiresAdmin&&profile?.perfil!=='admin'){
    document.body.innerHTML='<main class="access-denied"><div><img src="logo-protege.jpeg" alt="Protege"><h1>Acesso restrito</h1><p>Esta área é exclusiva para profissionais com perfil de administrador.</p><a class="btn btn-primary" href="dashboard.html">Voltar ao dashboard</a></div></main>';
    setTimeout(()=>{if(location.pathname.endsWith('conteudos.html'))location.replace('dashboard.html');},1800);
  }
  return profile;
}
function protegeContentEsc(v=''){return ProtegeApp.esc(v??'');}
function protegeContentStatus(p){return p?'<span class="content-status published">Publicado</span>':'<span class="content-status">Rascunho</span>';}
function protegeContentDate(v){return v?new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'short'}).format(new Date(v)):'—';}
async function protegeUploadPublicFile(file,folder){
  if(!file||!file.size)return null;
  const safe=String(file.name||'arquivo').toLowerCase().replace(/[^a-z0-9._-]+/g,'-');
  const path=`${folder}/${Date.now()}-${Math.random().toString(36).slice(2,8)}-${safe}`;
  const {error}=await ProtegeApp.db.storage.from('protege-conteudos').upload(path,file,{cacheControl:'3600',upsert:false,contentType:file.type});
  if(error)throw error;
  const {data}=ProtegeApp.db.storage.from('protege-conteudos').getPublicUrl(path);return data.publicUrl;
}
async function initContentAdminPage(){
  const profile=await protegeCurrentAccessProfile();if(profile?.perfil!=='admin')return;
  const testimonialList=document.getElementById('testimonialsAdminList'),publicationList=document.getElementById('publicationsAdminList');
  const testimonialForm=document.getElementById('testimonialForm'),publicationForm=document.getElementById('publicationForm');
  const testimonialDialog=document.getElementById('testimonialDialog'),publicationDialog=document.getElementById('publicationDialog');
  let testimonials=[],publications=[];
  document.querySelectorAll('.content-admin-tab').forEach(btn=>btn.addEventListener('click',()=>{document.querySelectorAll('.content-admin-tab').forEach(x=>x.classList.toggle('active',x===btn));document.getElementById('testimonialsAdminPanel').hidden=btn.dataset.contentTab!=='testimonials';document.getElementById('publicationsAdminPanel').hidden=btn.dataset.contentTab!=='publications';}));
  async function reload(){
    const [td,pd]=await Promise.all([ProtegeApp.db.from('depoimentos').select('*').order('ordem',{ascending:true}).order('created_at',{ascending:false}),ProtegeApp.db.from('publicacoes').select('*').order('created_at',{ascending:false})]);
    if(td.error)throw td.error;if(pd.error)throw pd.error;testimonials=td.data||[];publications=pd.data||[];renderTestimonials();renderPublications();
  }
  function renderTestimonials(){testimonialList.innerHTML=testimonials.length?testimonials.map(x=>`<article class="content-admin-item"><div class="content-admin-main">${x.foto_url?`<img class="content-admin-avatar" src="${protegeContentEsc(x.foto_url)}" alt="">`:`<span class="content-admin-avatar">${protegeContentEsc((x.nome_exibicao||'F')[0])}</span>`}<div><h3>${protegeContentEsc(x.nome_exibicao)}</h3><p>${protegeContentEsc(x.texto)}</p></div></div><div>${protegeContentStatus(x.publicado&&x.autorizado_publicacao)}</div><div><small>${protegeContentEsc(x.localidade||'Sem localidade')} · ordem ${Number(x.ordem||0)}</small></div><div class="content-admin-actions"><button class="small-btn content-edit-testimonial" data-id="${x.id}" type="button">Editar</button><button class="small-btn content-delete-testimonial" data-id="${x.id}" type="button">Excluir</button></div></article>`).join(''):'<div class="empty-state">Nenhum depoimento cadastrado.</div>';}
  function renderPublications(){publicationList.innerHTML=publications.length?publications.map(x=>`<article class="content-admin-item"><div class="content-admin-main">${x.imagem_url?`<img class="content-admin-thumb" src="${protegeContentEsc(x.imagem_url)}" alt="">`:`<span class="content-admin-thumb"></span>`}<div><h3>${protegeContentEsc(x.titulo)}</h3><p>${protegeContentEsc(x.resumo)}</p><div class="content-file-links">${x.paper_url?`<a href="${protegeContentEsc(x.paper_url)}" target="_blank" rel="noopener">PDF</a>`:''}${x.link_url?`<a href="${protegeContentEsc(x.link_url)}" target="_blank" rel="noopener">Link externo</a>`:''}</div></div></div><div>${protegeContentStatus(x.publicado)}</div><div><small>${protegeContentEsc(({noticia:'Notícia',evento:'Evento',conteudo:'Conteúdo'})[x.tipo]||x.tipo)}${x.data_evento?' · '+protegeContentDate(x.data_evento):''}</small></div><div class="content-admin-actions"><button class="small-btn content-edit-publication" data-id="${x.id}" type="button">Editar</button><button class="small-btn content-delete-publication" data-id="${x.id}" type="button">Excluir</button></div></article>`).join(''):'<div class="empty-state">Nenhuma publicação cadastrada.</div>';}
  function resetTestimonial(){testimonialForm.reset();testimonialForm.elements.id.value='';testimonialForm.elements.ordem.value='0';document.getElementById('testimonialDialogTitle').textContent='Novo depoimento';document.getElementById('testimonialMessage').textContent='';}
  function resetPublication(){publicationForm.reset();publicationForm.elements.id.value='';document.getElementById('publicationDialogTitle').textContent='Nova publicação';document.getElementById('publicationMessage').textContent='';}
  document.querySelector('[data-open-create-dialog="testimonialDialog"]')?.addEventListener('click',resetTestimonial,{capture:true});
  document.querySelector('[data-open-create-dialog="publicationDialog"]')?.addEventListener('click',resetPublication,{capture:true});
  testimonialList.addEventListener('click',async e=>{const edit=e.target.closest('.content-edit-testimonial'),del=e.target.closest('.content-delete-testimonial');if(edit){const x=testimonials.find(v=>v.id===edit.dataset.id);if(!x)return;resetTestimonial();testimonialForm.elements.id.value=x.id;testimonialForm.elements.nome_exibicao.value=x.nome_exibicao||'';testimonialForm.elements.localidade.value=x.localidade||'';testimonialForm.elements.texto.value=x.texto||'';testimonialForm.elements.ordem.value=x.ordem||0;testimonialForm.elements.publicado.checked=!!x.publicado;testimonialForm.elements.autorizado_publicacao.checked=!!x.autorizado_publicacao;document.getElementById('testimonialDialogTitle').textContent='Editar depoimento';testimonialDialog.showModal();}if(del&&confirm('Excluir este depoimento?')){const {error}=await ProtegeApp.db.from('depoimentos').delete().eq('id',del.dataset.id);if(error)alert(error.message);else await reload();}});
  publicationList.addEventListener('click',async e=>{const edit=e.target.closest('.content-edit-publication'),del=e.target.closest('.content-delete-publication');if(edit){const x=publications.find(v=>v.id===edit.dataset.id);if(!x)return;resetPublication();publicationForm.elements.id.value=x.id;publicationForm.elements.tipo.value=x.tipo||'noticia';publicationForm.elements.titulo.value=x.titulo||'';publicationForm.elements.resumo.value=x.resumo||'';publicationForm.elements.conteudo.value=x.conteudo||'';publicationForm.elements.conteudo.protegeEditor?.load();publicationForm.elements.link_url.value=x.link_url||'';publicationForm.elements.publicado.checked=!!x.publicado;if(x.data_evento){const d=new Date(x.data_evento);d.setMinutes(d.getMinutes()-d.getTimezoneOffset());publicationForm.elements.data_evento.value=d.toISOString().slice(0,16);}document.getElementById('publicationDialogTitle').textContent='Editar publicação';publicationDialog.showModal();}if(del&&confirm('Excluir esta publicação?')){const {error}=await ProtegeApp.db.from('publicacoes').delete().eq('id',del.dataset.id);if(error)alert(error.message);else await reload();}});
  testimonialForm.addEventListener('submit',async e=>{e.preventDefault();const msg=document.getElementById('testimonialMessage');if(!testimonialForm.reportValidity())return;const fd=new FormData(testimonialForm),id=fd.get('id'),file=fd.get('foto');msg.textContent='Salvando...';try{const existing=id?testimonials.find(x=>x.id===id):null;const foto_url=file?.size?await protegeUploadPublicFile(file,'depoimentos'):existing?.foto_url||null;const session=await ProtegeApp.currentSession();const body={nome_exibicao:String(fd.get('nome_exibicao')).trim(),localidade:String(fd.get('localidade')||'').trim()||null,texto:String(fd.get('texto')).trim(),foto_url,ordem:Number(fd.get('ordem')||0),publicado:fd.get('publicado')==='on',autorizado_publicacao:fd.get('autorizado_publicacao')==='on',updated_at:new Date().toISOString()};if(!body.autorizado_publicacao&&body.publicado)throw new Error('Para publicar, confirme a autorização da família.');let result;if(id)result=await ProtegeApp.db.from('depoimentos').update(body).eq('id',id);else result=await ProtegeApp.db.from('depoimentos').insert({...body,created_by:session?.user?.id||null});if(result.error)throw result.error;msg.textContent='Depoimento salvo com sucesso.';await reload();setTimeout(()=>testimonialDialog.close(),350);}catch(err){msg.textContent='Não foi possível salvar: '+(err?.message||'erro');}});
  publicationForm.addEventListener('submit',async e=>{e.preventDefault();const msg=document.getElementById('publicationMessage');if(!publicationForm.reportValidity())return;publicationForm.elements.conteudo.protegeEditor?.flush();const fd=new FormData(publicationForm),id=fd.get('id'),image=fd.get('imagem'),paper=fd.get('paper');msg.textContent='Salvando...';try{const existing=id?publications.find(x=>x.id===id):null;const imagem_url=image?.size?await protegeUploadPublicFile(image,'publicacoes/imagens'):existing?.imagem_url||null;const paper_url=paper?.size?await protegeUploadPublicFile(paper,'publicacoes/papers'):existing?.paper_url||null;const published=fd.get('publicado')==='on';const session=await ProtegeApp.currentSession();const body={tipo:String(fd.get('tipo')),titulo:String(fd.get('titulo')).trim(),resumo:String(fd.get('resumo')).trim(),conteudo:String(fd.get('conteudo')||'').trim()||null,imagem_url,paper_url,link_url:String(fd.get('link_url')||'').trim()||null,data_evento:fd.get('data_evento')?new Date(String(fd.get('data_evento'))).toISOString():null,publicado:published,publicado_em:published?(existing?.publicado_em||new Date().toISOString()):null,updated_at:new Date().toISOString()};let result;if(id)result=await ProtegeApp.db.from('publicacoes').update(body).eq('id',id);else result=await ProtegeApp.db.from('publicacoes').insert({...body,created_by:session?.user?.id||null});if(result.error)throw result.error;msg.textContent='Publicação salva com sucesso.';await reload();setTimeout(()=>publicationDialog.close(),350);}catch(err){msg.textContent='Não foi possível salvar: '+(err?.message||'erro');}});
  try{await reload();}catch(err){console.error(err);testimonialList.innerHTML=publicationList.innerHTML='<div class="empty-state">Não foi possível carregar os conteúdos. Execute a migração SQL da V13.11.0 no Supabase.</div>';}
}
