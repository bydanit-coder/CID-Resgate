import {readFileSync,writeFileSync,lstatSync} from "node:fs";
import {createHash} from "node:crypto";
import {join} from "node:path";
const migracoes=["fase1","fase2","fase8a","fase8b","fase10","fase12-turnos",
  "fase13-prontidao","filtros-lote","relatorios","backup-guiado"].map(n=>"db/"+n+".sql");
export const componentes=["Migrations/migração completa", ...migracoes,
  "recuperacao/kit.mjs","recuperacao/inicio.sql","recuperacao/restauro.sql","recuperacao/guia.txt",
  "recuperacao/abrir.html","recuperacao/abrir.js"];
function alterar(s,alvo,novo) {
  if(!s.includes(alvo)) throw new Error("Rever esquema de restauro. Falta "+alvo);
  return s.replace(alvo,()=>novo);
}
export function esquema(ler) {
  const partes=ler(componentes[0]).split("-- ===== 14. SEED");
  if(partes.length!==2) throw new Error("Rever dados iniciais.");
  const etapas=migracoes.map(n=>{
    const f=ler(n);
    if(!/^begin;$/m.test(f)||!/commit;\s*$/.test(f))throw new Error(n);
    let sql=f.replace(/^begin;$/m,"").replace(/commit;\s*$/,"");
    // O primeiro dia vem do arquivo. O UID de Auth no destino pode mudar mesmo para a chefia.
    if(n==="db/relatorios.sql")sql=alterar(sql,"insert into cid_priv.rp_origem values ((clock_timestamp() at time zone 'Europe/Lisbon')::date);","");
    if(n==="db/fase8b.sql"){
      sql=alterar(sql,"where id=uid and ativo and role='chefe_cordas'","where auth_id=uid and ativo and role='chefe_cordas'");
      sql=alterar(sql,"where id=uid and ativo) then raise exception 'Transferência","where auth_id=uid and ativo) then raise exception 'Transferência");
    }
    return sql;
  });
  return [ler('recuperacao/inicio.sql'),partes[0],...etapas,ler('recuperacao/restauro.sql')].join('\n');
}
export function preparar({raiz,destino,ler,ficheiros,recurso,pasta,versao}) {
  const script='"use strict";\n'+ler('cofre.js').replace(/^export /gm,'')+'\n'+ler('recuperacao/abrir.js');
  const hash=createHash('sha256').update(script).digest('base64');
  const abrir=alterar(ler('recuperacao/abrir.html'),'__SCRIPT__',script).replace('__HASH__',hash);
  const guia=ler('recuperacao/guia.txt').replace('__VERSAO__',pasta).replace('__CLIENTE__',versao);
  const pacote=(dir,lista)=>Object.fromEntries(lista.filter(n=>n!=="supabase-config.js").map(n=>{
    const f=join(dir,n);
    if(!lstatSync(f).isFile())throw new Error(n);
    return [n,readFileSync(f).toString('base64')];
  }));
  // Lista positiva. Nunca incluir .git, variáveis de ambiente, testes, configurações ou cópias.
  const fontes=pacote(raiz,[...ficheiros,...componentes,"publicar.mjs","LICENSE-supabase.txt"]);
  const site=pacote(destino,[...ficheiros.map(recurso),pasta+"/supabase.js",pasta+"/LICENSE.txt"]);
  writeFileSync(join(destino,pasta,"recuperacao.json"),JSON.stringify({pasta,cliente:versao,guia,abrir,sql:esquema(ler),fontes,site}));
}
