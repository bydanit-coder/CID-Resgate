// O mesmo código corre no navegador da chefia e no leitor offline. Sem dependências externas.
const utf8=new TextEncoder(), texto=new TextDecoder('utf-8',{fatal:true});
const formato=utf8.encode('CIDBKP03');
const tabelas=['public.turnos','public.manobras','public.profiles','public.operacional_manobra',
  'public.teleferico_externos','public.cursos_historico','public.registos','public.auditoria',
  'cid_priv.vinculos','cid_priv.rp_origem','cid_priv.rp_eventos','cid_priv.rp_arquivo'];
const sequencias=['public.turnos','public.registos','public.auditoria','public.cursos_historico','cid_priv.rp_eventos'];
const uid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
function exigir(ok,erro='O ficheiro está incompleto ou é incompatível.') {
  if(!ok) throw new Error(erro);
}
function base64(bytes) {
  let s='';
  for(let i=0;i<bytes.length;i+=24576) s+=btoa(String.fromCharCode(...bytes.subarray(i,i+24576)));
  return s;
}
function bytes64(s) {
  const b=atob(s),a=new Uint8Array(b.length);
  for(let i=0;i<a.length;i++)a[i]=b.charCodeAt(i);
  return a;
}
async function sha(b) {
  return base64(new Uint8Array(await crypto.subtle.digest('SHA-256',b)));
}
async function chave(frase,sal,uso) {
  const k=await crypto.subtle.importKey('raw',utf8.encode(frase),'PBKDF2',false,['deriveKey']);
  return crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',iterations:600000,salt:sal},
    k,{name:'AES-GCM',length:256},false,[uso]);
}
async function comprimir(b,inverso=false) {
  const filtro=inverso?new DecompressionStream('gzip'):new CompressionStream('gzip');
  return new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(filtro)).arrayBuffer());
}
export function validarDados(conteudo) {
  const d=JSON.parse(conteudo);
  exigir(d.formato===3 && Number.isFinite(Date.parse(d.data)) && Object.keys(d.tabelas).length===tabelas.length);
  for(const t of tabelas) {
    exigir(Array.isArray(d.tabelas[t]) && d.tabelas[t].length===d.contagens[t]);
    if(sequencias.includes(t)) exigir(/^[1-9][0-9]*$/.test(d.proximos[t]));
  }
  const perfis=d.tabelas['public.profiles'],ativos=perfis.filter(x=>x.ativo && x.role==='chefe_cordas');
  exigir(ativos.length===1 && ativos[0].auth_id && d.contagens['cid_priv.rp_origem']===1);
  const ligadas=perfis.filter(p=>p.auth_id);
  exigir(ligadas.every(p=>uid.test(p.auth_id)&&p.email) && new Set(ligadas.map(p=>p.auth_id)).size===ligadas.length);
  return d;
}
export function validarKit(kit,pasta) {
  exigir(/^cid-[a-f0-9]{12}$/.test(kit.pasta) && kit.pasta===pasta && kit.site?.['index.html']
    && kit.site[pasta+'/supabase.js'] && kit.fontes?.['publicar.mjs'] && kit.fontes['db/backup-guiado.sql']
    && !kit.site['supabase-config.js'] && !kit.fontes['supabase-config.js']
    && kit.sql.includes('__MAPA__') && kit.sql.includes('__DADOS__') && kit.abrir.includes('CID-Resgate')
    && kit.guia.includes('ChatGPT'),'A versão do kit mudou. Atualiza a aplicação antes de criar a cópia.');
}
export async function cifrar(conteudo,kit,frase) {
  exigir(frase.trim().length>=16,'Usa pelo menos 16 caracteres.');
  validarDados(conteudo);
  validarKit(kit,kit.pasta);
  const header=new Uint8Array(36);
  header.set(formato);
  const salt=crypto.getRandomValues(header.subarray(8,24)),iv=crypto.getRandomValues(header.subarray(24));
  const b=await comprimir(utf8.encode(JSON.stringify({conteudo,kit})));
  const c=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:header},
    await chave(frase,salt,'encrypt'),b);
  const out=new Uint8Array(36+c.byteLength);
  out.set(header);out.set(new Uint8Array(c),36);
  return out;
}
export async function abrirCofre(bytes,frase) {
  exigir(bytes.length>52 && formato.every((v,i)=>bytes[i]===v));
  const b=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.slice(24,36),additionalData:bytes.slice(0,36)},
    await chave(frase,bytes.slice(8,24),'decrypt'),bytes.subarray(36));
  const {conteudo,kit}=JSON.parse(texto.decode(await comprimir(b,true)));
  validarKit(kit,kit.pasta);
  return {conteudo,kit,dados:validarDados(conteudo)};
}

// ZIP sem recompressão. As entradas têm nomes fixos ou provêm da lista de publicação.
const crc=Uint32Array.from({length:256},(_,c)=>{
  for(let k=0;k<8;k++) c=(c&1)?0xedb88320^(c>>>1):c>>>1;
  return c;
});
function registoZip(...campos) {
  const b=new Uint8Array(campos.reduce((n,x)=>n+(Array.isArray(x)?4:2),0)),dv=new DataView(b.buffer);
  let i=0;
  for(const x of campos) {
    if(Array.isArray(x)){dv.setUint32(i,x[0],true);i+=4;}
    else {dv.setUint16(i,x,true);i+=2;}
  }
  return b;
}
export function zip(ficheiros) {
  const blocos=[],indice=[];
  let pos=0,tam=0;
  const hoje=new Date(),date=(hoje.getFullYear()-1980)*512+(hoje.getMonth()+1)*32+hoje.getDate();
  for(const [nome,x] of Object.entries(ficheiros)) {
    exigir(!nome.startsWith('/') && !nome.includes('..') && !/[\\:]/.test(nome));
    const n=utf8.encode(nome),b=typeof x==='string'?utf8.encode(x):x;
    let c=0xffffffff;
    for(let i=0;i<b.length;i++) c=crc[(c^b[i])&255]^(c>>>8);
    const info=[20,2048,0,0,date,[~c],[b.length],[b.length],n.length,0];
    const head=registoZip([0x04034b50],...info);
    const dir=registoZip([0x02014b50],20,...info,0,0,0,[0],[pos]);
    blocos.push(head,n,b);indice.push(dir,n);
    pos+=head.length+n.length+b.length;tam+=dir.length+n.length;
    exigir(pos+tam<0xffffffff);
  }
  const qtd=indice.length/2;
  return new Blob([...blocos,...indice,registoZip([0x06054b50],0,0,qtd,qtd,[tam],[pos],0)],{type:'application/zip'});
}
export async function criarPacote(conteudo,kit,frase) {
  const bytes=await cifrar(conteudo,kit,frase);
  const verificado=await abrirCofre(bytes,frase);
  exigir(verificado.conteudo===conteudo && JSON.stringify(verificado.kit)===JSON.stringify(kit));
  const ficheiros={'GUIA-CHATGPT.txt':kit.guia,'Abrir.html':kit.abrir,'Copia.cid':bytes};
  const resumo={formato:'CIDBKP03',data:verificado.dados.data,versao:kit.pasta,cliente:kit.cliente,
    cifragem:'AES-256-GCM / PBKDF2-SHA256 / 600000',sha256_base64:{}};
  for(const [n,b] of Object.entries(ficheiros))resumo.sha256_base64[n]=await sha(typeof b==='string'?utf8.encode(b):b);
  return zip({...ficheiros,'Manifesto.json':JSON.stringify(resumo,null,2)});
}
export function gerarSQL({dados,kit,conteudo},mapa,parcial=false) {
  const ligadas=dados.tabelas['public.profiles'].filter(p=>p.auth_id);
  const chefe=ligadas.find(p=>p.ativo && p.role==='chefe_cordas');
  exigir(mapa.some(m=>m.antiga===chefe.auth_id),'Falta o UID da conta de Chefe das Cordas.');
  exigir(mapa.every(m=>uid.test(m.nova) && ligadas.some(p=>p.auth_id===m.antiga))
    && new Set(mapa.map(m=>m.nova.toLowerCase())).size===mapa.length
    && new Set(mapa.map(m=>m.antiga)).size===mapa.length,'Confere os UID. Há um valor inválido ou repetido.');
  exigir(parcial || mapa.length===ligadas.length,'Faltam contas. Preenche os UID ou confirma a reposição parcial dos acessos.');
  return kit.sql.replace('__MAPA__',base64(utf8.encode(JSON.stringify(mapa))))
    .replace('__DADOS__',base64(utf8.encode(conteudo)));
}
export function gerarApp(kit,url,key,fontes=false) {
  exigir(/^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(url) && /^sb_publishable_[a-zA-Z0-9_-]{20,}$/.test(key),
    'Confere o URL e usa apenas a chave pública sb_publishable_ do novo projeto.');
  const ficheiros={'supabase-config.js':'window.SB_URL = "' + url + '";\nwindow.SB_KEY = "' + key + '";\n'};
  for(const [n,b] of Object.entries(fontes?kit.fontes:kit.site)) ficheiros[n]=bytes64(b);
  if(!fontes)ficheiros[kit.pasta+'/recuperacao.json']=JSON.stringify(kit);
  return zip(ficheiros);
}
