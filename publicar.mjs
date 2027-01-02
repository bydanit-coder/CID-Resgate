import {componentes, preparar} from "./recuperacao/kit.mjs";
// Apenas os recursos da lista e a distribuição oficial do cliente Supabase.
import { readFileSync, mkdirSync, copyFileSync, readdirSync, lstatSync, writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { createHash } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const raiz = dirname(fileURLToPath(import.meta.url));
const destino = join(raiz, "dist");
const ler = nome => readFileSync(join(raiz,nome),"utf8");
const config = ler("supabase-config.js");
if (!/window\.SB_URL\s*=\s*"https:\/\/[a-z0-9]{20}\.supabase\.co"/.test(config) ||
    !/window\.SB_KEY\s*=\s*"sb_publishable_[a-zA-Z0-9_-]{20,}"/.test(config))
  throw new Error("Falta a configuração publicável.");
const ficheiros = [
  "index.html","_headers","manifest.json","supabase-config.js","sw.js",
  "api.js","app.js","arranque.js","backup.js","cofre.js","backup-guiado.js","datas.js","historico.js","instrucao.js",
  "painel.js","prontidao.js","registo.js","resiliencia.js","state.js","tema.js","ui.js","utils.js",
  "cid.css","gestao.css","operacao.css","manobras.css","manobras.js","catalogo.js","efetivo.js","efetivo-ui.js","efetivo.css","cursos.js","cursos.css","relatorios.css","relatorios.js","balanco.js","emissao.js","balanco.css","auditoria.js","experiencia.css","instrucao.css","icons/cid.svg","icons/icon-180.png",
  // O brasão compacto serve os ecrãs; conserva-se o original para impressão/compatibilidade.
  "icons/icon-192.png","icons/icon-512.png","icons/icon-maskable-512.png","icons/brasao-192-v1.webp",
  "icons/resgate.svg","icons/resgate-180.png","icons/resgate-192.png","icons/resgate-512.png","icons/resgate-maskable-512.png"
];
mkdirSync(destino,{recursive:true});
if (lstatSync(destino).isSymbolicLink() || readdirSync(destino).length)
  throw new Error("A publicação exige uma pasta dist vazia.");
const versao = ler("api.js").match(/supabase-js@(\d+\.\d+\.\d+)\/\+esm/)?.[1];
if (!versao) throw new Error("Indica a versão do cliente Supabase em api.js.");
const modulos=ficheiros.filter(n=>/\.(css|js)$/.test(n) && !["supabase-config.js","sw.js"].includes(n));
const hash=createHash("sha256");
for (const n of [...modulos,"index.html","manifest.json","sw.js","publicar.mjs",...componentes]) hash.update(ler(n));
const pasta="cid-"+hash.digest("hex").slice(0,12);
const recurso=nome=>modulos.includes(nome) ? pasta+"/"+nome : nome;
const ajustar=s=>s.replace(/"\.\/([\w-]+\.(?:css|js))"/g,(_,n)=>'"./'+recurso(n)+'"');
mkdirSync(join(destino,pasta));

// A página deve poder arrancar sem contactar uma CDN de módulos.
const tmp=mkdtempSync(join(tmpdir(),"cid-build-"));
try {
  const [pkg]=JSON.parse(execFileSync("npm",["pack","@supabase/supabase-js@"+versao,"--ignore-scripts","--json"],
    {cwd:tmp,encoding:"utf8"}));
  if(pkg.version!==versao || pkg.name!=="@supabase/supabase-js") throw new Error("Pacote inesperado.");
  const bytes=execFileSync("tar",["-xOzf",pkg.filename,"package/dist/umd/supabase.js"],{cwd:tmp,maxBuffer:5000000});
  if(!bytes.includes("createClient")) throw new Error("Cliente incompleto.");
  writeFileSync(join(destino,pasta,"supabase.js"),bytes);
  copyFileSync(join(raiz,"LICENSE-supabase.txt"),join(destino,pasta,"LICENSE.txt"));
} finally {
  rmSync(tmp,{recursive:true,force:true});
}
for (const nome of ficheiros) {
  const entrada=join(raiz,nome), saida=join(destino,recurso(nome));
  if (!lstatSync(entrada).isFile()) throw new Error("Recurso inválido em "+nome);
  mkdirSync(dirname(saida),{recursive:true});
  if(nome==="api.js") {
    const api=ler(nome).replace(/^import \{ createClient \} from "https:.*";$/m,"const {createClient} = window.supabase;");
    if(!api.includes("window.supabase;") || api.includes("cdn.jsdelivr.net")) throw new Error("Módulo remoto no cliente.");
    writeFileSync(saida,api);
  } else if (nome==="index.html") {
    const html=ajustar(ler(nome)).replace('<script src="./supabase-config.js"></script>',
      '<script src="./supabase-config.js"></script>\n<script src="./'+pasta+'/supabase.js"></script>');
    if(!html.includes("/supabase.js")) throw new Error("Cliente ausente do HTML.");
    writeFileSync(saida,html);
  } else if (nome==="sw.js") {
    const sw=ajustar(ler(nome)).replace(/^const CACHE_NAME = .*;$/m,'const CACHE_NAME = "cid-resgate-'+pasta+'";')
      .replace('const CORE = [','const CORE = ["./'+pasta+'/supabase.js",');
    writeFileSync(saida,sw);
  } else copyFileSync(entrada,saida);
}
preparar({raiz,destino,ler,ficheiros,recurso,pasta,versao});
console.log("CID-Resgate pronta para publicação em "+pasta+" com Supabase "+versao+".");
