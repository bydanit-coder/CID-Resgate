import { criarPacote, validarKit } from "./cofre.js";

export function painelBackup(icone) {
  return `<header class="ra-topo"><h2 id="bkTitulo" tabindex="-1">Backup e recuperação</h2></header>
   <section class="surface bk-painel" aria-labelledby="bkNome">
    <div class="ra-titulo">${icone}<div><h3 id="bkNome">Backup cifrado</h3>
      <small>Restauro guiado pelo ChatGPT Instantâneo</small></div></div>
    <p>Guarda num só ZIP a aplicação, as fichas, os vínculos, a instrução, os cursos, a auditoria e o arquivo dos relatórios. Num novo projeto terás de recriar as contas de acesso.</p>
    <div class="bk-campos">
      <label>Frase de recuperação<input id="bkFrase" type="password" maxlength="256" autocomplete="new-password" placeholder="Pelo menos 16 caracteres" aria-describedby="bkNota"></label>
      <label>Repetir frase<input id="bkRepetir" type="password" maxlength="256" autocomplete="new-password" placeholder="Confirma a frase"></label>
    </div>
    <p id="bkNota">Usa várias palavras únicas e guarda a frase separadamente. Se a perderes, não será possível abrir a cópia.</p>
    <button id="bkGuiado" class="primary" type="button">Criar backup cifrado</button>
    <div id="bkEstado" role="status" aria-live="polite"></div>
    <div class="bk-ajuda"><strong>Como recuperar</strong>
    <p>Extrai o ZIP no PC e abre <b>Abrir.html</b>. Para receberes ajuda, envia ao ChatGPT apenas <b>GUIA-CHATGPT.txt</b>. Nunca envies o ZIP, a frase ou o SQL.</p></div>
    <details id="bkAnteriores"><summary>Exportações anteriores</summary>
      <p>JSON e SQL sem cifragem, limitados às oito tabelas públicas. Não incluem a aplicação, os vínculos privados nem o arquivo de relatórios.</p>
      <div class="bk-campos"><button id="bkExport" class="secondary" type="button">Exportar JSON</button>
      <button id="bkExportSql" class="secondary" type="button">Exportar SQL</button></div>
    </details>
   </section>`;
}
const el=id=>document.getElementById(id);
let geracao=0,ultimo=null;
function retirarLink(link) {
  if(!link)return;
  URL.revokeObjectURL(link.href);
  link.remove();
  if(ultimo===link)ultimo=null;
}
export function limparBackup() {
  geracao++;
  retirarLink(ultimo);
  for(const id of ['bkFrase','bkRepetir']) if(el(id))el(id).value='';
}
export async function exportarGuiado({state,db,isCordas,openPasswordConfirm,setBtnBusy}) {
  const botao=el('bkGuiado'),msg=el('bkEstado'),sessao=state.user;
  if(!sessao || !isCordas() || !botao || botao.disabled)return;
  const a=el('bkFrase'),b=el('bkRepetir'),frase=a.value;
  retirarLink(ultimo);
  msg.className='bk-erro';
  if(!globalThis.crypto?.subtle||!globalThis.CompressionStream||!globalThis.DecompressionStream){
    msg.textContent='Para criar o ZIP usa um navegador atualizado com ligação segura.';return;
  }
  if(frase.trim().length<16){msg.textContent='Usa uma frase com pelo menos 16 caracteres.';a.focus();return;}
  if(frase!==b.value){msg.textContent='As frases são diferentes.';b.focus();return;}
  limparBackup();
  const id=geracao,valido=()=>id===geracao && botao.isConnected && state.user===sessao && isCordas();
  setBtnBusy(botao,true,'A preparar…');
  const outros=[a,b,el('bkExport'),el('bkExportSql')];
  outros.forEach(c=>c.disabled=true);
  msg.className='';msg.textContent='';
  try {
    const ok=await openPasswordConfirm('Confirmar backup','Introduz a palavra-passe de acesso à app. A frase de recuperação é usada apenas neste dispositivo.','Criar ZIP',valor=>valor!==frase);
    if(!ok||!valido())return;
    msg.textContent='A reunir os ficheiros da aplicação…';
    const url=new URL('recuperacao.json',import.meta.url);
    const resposta=await fetch(url,{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(60000)});
    if(!resposta.ok)throw new Error();
    const kit=await resposta.json();
    validarKit(kit,url.pathname.split('/').at(-2));
    if(!valido())return;
    msg.textContent='A obter os dados e o histórico…';
    const {data,error}=await db.rpc('cid_copia_guiada').abortSignal(AbortSignal.timeout(90000));
    if(error || !data?.conteudo)throw new Error();
    if(!valido())return;
    msg.textContent='A cifrar e a testar a abertura da cópia…';
    const blob=await criarPacote(data.conteudo,kit,frase);
    if(!valido())return;
    const link=document.createElement('a');
    link.href=URL.createObjectURL(blob);
    link.download='CID-Resgate-'+new Date().toISOString().slice(0,19).replaceAll(':','-')+'Z.zip';
    ultimo=link;
    link.textContent='Guardar ZIP novamente';
    msg.textContent='ZIP verificado. Confirma que ficou guardado nas transferências ou no OneDrive protegido. Para testar, extrai-o e abre Abrir.html.';
    msg.append(link);link.click();
    setTimeout(()=>retirarLink(link),120000);
  } catch {
    if(valido()){
      msg.className='bk-erro';
      msg.textContent='Não foi possível concluir o backup. Nenhum ZIP foi gerado. Confirma a ligação e a versão da app e volta a tentar.';
    }
  } finally {
    outros.forEach(c=>c.disabled=false);
    setBtnBusy(botao,false);
  }
}
