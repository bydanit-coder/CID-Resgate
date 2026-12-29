// Construção sem dependências. Publicar apenas os recursos desta lista.
import { readFileSync, mkdirSync, copyFileSync, readdirSync, lstatSync } from "node:fs";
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
  "api.js","app.js","arranque.js","backup.js","datas.js","historico.js","instrucao.js",
  "painel.js","prontidao.js","registo.js","resiliencia.js","state.js","tema.js","ui.js","utils.js",
  "cid.css","experiencia.css","instrucao.css","icons/cid.svg","icons/icon-180.png",
  "icons/icon-192.png","icons/icon-512.png","icons/icon-maskable-512.png"
];
mkdirSync(destino,{recursive:true});
if (lstatSync(destino).isSymbolicLink() || readdirSync(destino).length)
  throw new Error("A publicação exige uma pasta dist vazia.");
for (const nome of ficheiros) {
  const entrada=join(raiz,nome), saida=join(destino,nome);
  if (!lstatSync(entrada).isFile()) throw new Error("Recurso inválido em "+nome);
  mkdirSync(dirname(saida),{recursive:true});
  copyFileSync(entrada,saida);
}
console.log("CID-Resgate pronta para publicação com "+ficheiros.length+" ficheiros.");
