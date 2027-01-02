const el=id=>document.getElementById(id);
let atual=null;
function guardar(nome,blob) {
  const a=document.createElement('a');
  a.download=nome;a.href=URL.createObjectURL(blob);
  document.body.append(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(a.href),30000);
}
function limpar() {
  atual=null;
  el('painel').hidden=true;
  el('inicio').hidden=false;
  for(const campo of document.querySelectorAll('input')) {campo.checked=false;campo.value='';}
  for(const id of ['contas','totais','quando','resumo','erro','erroApp','erroSql'])el(id).replaceChildren();
  for(const d of document.querySelectorAll('details'))d.open=false;
}
el('fechar').onclick=limpar;
window.addEventListener('pagehide',limpar);
el('frase').onkeydown=e=>{if(e.key==='Enter')el('abrir').click();};
el('abrir').onclick=async()=>{
  const btn=el('abrir'),erro=el('erro'),file=el('ficheiro').files[0];
  if(!file || !el('frase').value){erro.textContent='Seleciona Copia.cid e introduz a frase.';return;}
  if(!globalThis.crypto?.subtle||!globalThis.DecompressionStream){erro.textContent='Usa o Edge ou o Chrome atualizado no computador.';return;}
  btn.disabled=true;btn.textContent='A verificar…';erro.textContent='';
  try {
    const frase=el('frase').value;el('frase').value='';
    atual=await abrirCofre(new Uint8Array(await file.arrayBuffer()),frase);
    const {dados,kit}=atual;
    el('quando').textContent=new Date(dados.data).toLocaleString('pt-PT',{timeZone:'Europe/Lisbon'})+' · Lisboa';
    const ligadas=dados.tabelas['public.profiles'].filter(p=>p.auth_id);
    el('resumo').textContent=kit.pasta+' · '+ligadas.length+' contas associadas · '+(dados.contagens['public.profiles']-ligadas.length)+' fichas sem conta';
    const rotulos=['Turnos','Manobras','Fichas','Atribuições','Externos (histórico)','Cursos','Registos','Auditoria','Vínculos','Origem histórica','Alterações históricas','Relatórios arquivados'];
    tabelas.forEach((t,i)=>{
      const dt=document.createElement('dt'),dd=document.createElement('dd');
      dt.textContent=rotulos[i];dd.textContent=dados.contagens[t];el('totais').append(dt,dd);
    });
    const titular=p=>p.role==='chefe_cordas'&&p.ativo;
    for(const p of ligadas.sort((a,b)=>Number(titular(b))-Number(titular(a)))) {
      const l=document.createElement('label'),campo=document.createElement('input');
      l.textContent=(titular(p)?'Chefe das Cordas · obrigatório':p.role==='chefe_turno'?'Chefe de turno':p.matricula?'Matrícula '+p.matricula:'Chefia anterior')+' · '+p.email+(p.ativo?'':' · inativa');
      campo.placeholder='UID da nova conta';campo.autocomplete='off';campo.dataset.antiga=p.auth_id;
      l.append(campo);el('contas').append(l);
    }
    el('painel').hidden=false;el('inicio').hidden=true;
  } catch {
    limpar();erro.textContent='Não foi possível validar. Verifica a frase e se o ficheiro está íntegro. Nenhum dado foi reposto.';
  } finally {btn.disabled=false;btn.textContent='Verificar cópia';}
};
el('sql').onclick=()=>{
  el('erroSql').textContent='';
  try {
    const mapa=Array.from(el('contas').querySelectorAll('input')).map(c=>({antiga:c.dataset.antiga,nova:c.value.trim()})).filter(m=>m.nova);
    guardar('Restauro.sql',new Blob([gerarSQL(atual,mapa,el('parcial').checked)],{type:'text/plain;charset=utf-8'}));
  }catch(e){el('erroSql').textContent=e.message;}
};
for(const id of ['site','fonte']) el(id).onclick=()=>{
  el('erroApp').textContent='';
  try {
    guardar(id==='site'?'Publicar.zip':'Codigo-fonte.zip',gerarApp(atual.kit,el('url').value.trim().replace(/\/$/,''),el('chave').value.trim(),id==='fonte'));
  }catch(e){el('erroApp').textContent=e.message;}
};
