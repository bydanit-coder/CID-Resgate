import { escape as e, formatDate } from "./utils.js";
import { motivos, semNota, integral, balanco } from "./balanco.js";
import { apresentarRelatorio, contexto } from "./relatorios.js";

// Um controlador por pedido. Nunca persiste relatórios ou rascunhos no dispositivo.
export async function abrirRelatorio(out, args, consultar, valido) {
  const el = (id) => out.querySelector("#" + id);
  let doc,
    r,
    n,
    busy = false,
    anterior;
  const ativo = () => out.isConnected && valido();
  const opc = (k, t, v) => `<option value="${k}" ${k === v ? "selected" : ""}>${e(t)}</option>`;
  const chave = (z) => [z.f.inicio, z.f.anual, z.f.turno].join("/");
  function diferencas() {
    if (!anterior || chave(anterior) !== chave(r)) return "";
    if (!r.atual.conhecido) {
      if (!r.arquivoParcial || !anterior.arquivoParcial) return "";
      return `<p class="rp-diff">Face à emissão ${doc.total} · Registos no conjunto do sistema ${anterior.arquivoParcial.n} → ${r.arquivoParcial.n}</p>`;
    }
    const valor = (z) => (z == null ? "—" : z.toFixed(1).replace(".", ",") + "%");
    return `<p class="rp-diff">Face à emissão ${doc.total} · Participantes CID ${anterior.grupos[3].pessoas} → ${r.grupos[3].pessoas} · Registos CID ${anterior.grupos[3].n} → ${r.grupos[3].n} · Prontidão ${valor(anterior.atual.geral.valor)} → ${valor(r.atual.geral.valor)} · Cursos caducados ${anterior.prazos[4]} → ${r.prazos[4]}</p>`;
  }
  function pintar() {
    n = { ...semNota(), ...doc.nota };
    const editavel = !doc.versao,
      fechado = doc.hoje > r.f.fim;
    if (editavel) {
      n.revisao = "";
      if (integral(n) && !r.podeSuspender) n = { ...semNota() };
    }
    const opcoes = [
      ["normal", "Sem condicionamento indicado"],
      ["condicionado", "Instrução condicionada"],
    ];
    if (r.podeSuspender)
      opcoes.push(
        ["suspenso", "Instrução suspensa todo o mês"],
        ["sem_treino", "Sem instrução · motivo desconhecido"],
      );
    const editor = `<fieldset class="rp-form"><legend>Enquadramento para a chefia</legend>
     <div class="rp-form-grid"><label>Situação<select id="rpEstado">${opcoes.map(([k, t]) => opc(k, t, n.estado)).join("")}</select></label>
     <label id="rpMotivoLabel">Motivo<select id="rpMotivo"><option value="">Selecionar motivo</option>${Object.entries(
       motivos,
     )
       .map(([k, t]) => opc(k, t, n.motivo))
       .join("")}</select></label></div>
     <label>Nota para o relatório · até 220 caracteres<textarea id="rpTexto" rows="2" maxlength="220" placeholder="Indica o período afetado e o impacto na instrução. Omite nomes, números pessoais e detalhes de ocorrências.">${e(n.texto)}</textarea></label>
     ${doc.total ? '<label>Motivo da revisão · interno<input id="rpRevisao" maxlength="100" required></label>' : ""}
     <p>${fechado ? "A emissão guarda uma cópia datada. Uma correção posterior exige nova revisão." : "O período ainda decorre. Podes imprimir uma prévia e emitir após o fecho."} ${r.f.anual ? "O anual recalcula os fechos e considera os condicionamentos das últimas emissões mensais do mesmo âmbito." : ""}</p>
     ${fechado ? `<button id="rpEmitir" class="primary" type="button">${doc.total ? "Guardar nova revisão" : "Validar e guardar emissão"}</button>` : ""}
     </fieldset>`;
    out.innerHTML = `<div class="rp-comandos">
    ${
      doc.total
        ? `<div class="rp-nav"><label>Arquivo · ${doc.total} emissões<select id="rpArquivo">${Array.from({ length: doc.total }, (_, i) => opc(doc.total - i, "Emissão " + (doc.total - i), doc.versao)).join("")}${opc(0, "Nova prévia", doc.versao)}</select></label>
    ${doc.versao ? '<button id="rpRecalcular" type="button" class="secondary">Preparar revisão</button>' : ""}</div>`
        : ""
    }
    ${editavel ? diferencas() + editor : "<p>Emissão " + doc.versao + " · " + formatDate(doc.data) + (n.revisao ? " · " + e(n.revisao) : "") + "</p>"}
    <p id="rpMsg" role="status"></p></div>${apresentarRelatorio(r, doc, n)}`;
    if (editavel) {
      const rever = () => {
        const causa = ["suspenso", "condicionado"].includes(el("rpEstado").value);
        el("rpMotivoLabel").hidden = !causa;
        n = {
          estado: el("rpEstado").value,
          motivo: causa ? el("rpMotivo").value : "",
          texto: el("rpTexto").value.trim(),
          revisao: el("rpRevisao")?.value.trim() || "",
        };
        out.querySelector(".rp-pagina .rp-contexto").outerHTML = contexto(r, n);
      };
      for (const id of ["rpEstado", "rpMotivo", "rpTexto", "rpRevisao"]) {
        el(id)?.addEventListener("input", rever);
        el(id)?.addEventListener("change", rever);
      }
      rever();
      el("rpEmitir")?.addEventListener("click", () => {
        rever();
        if (["suspenso", "condicionado"].includes(n.estado) && !n.motivo) {
          el("rpMsg").textContent = "Seleciona o motivo comunicado.";
          el("rpMotivo").focus();
          return;
        }
        if (n.motivo === "outro" && !n.texto) {
          el("rpMsg").textContent = "Descreve o motivo na nota.";
          el("rpTexto").focus();
          return;
        }
        if (doc.total && n.revisao.length < 3) {
          el("rpMsg").textContent = "Indica o motivo da revisão.";
          el("rpRevisao").focus();
          return;
        }
        obter(0, n);
      });
    }
    el("rpArquivo")?.addEventListener("change", (ev) => obter(Number(ev.target.value)));
    el("rpRecalcular")?.addEventListener("click", () => obter(0));
  }
  async function obter(versao, nota = null) {
    if (busy || !ativo()) return;
    busy = true;
    const controlos = [...out.querySelectorAll(".rp-comandos :is(input,textarea,button,select)")];
    controlos.forEach((c) => (c.disabled = true));
    if (el("rpMsg")) el("rpMsg").textContent = nota ? "A guardar…" : "A consultar…";
    try {
      const res = await consultar({
        ...args,
        p_versao: versao,
        p_nota: nota,
        p_base: nota ? doc.base : null,
      });
      if (!ativo()) return;
      if (res.error || !res.data) throw Error("Consulta indisponível.");
      const novo = res.data;
      const dados = balanco(novo.fonte);
      if (!versao && !nota && novo.total) {
        if (doc?.versao === novo.total) anterior = r;
        else {
          const ultima = await consultar({ ...args, p_versao: novo.total, p_nota: null, p_base: null });
          if (!ativo()) return;
          if (ultima.error) throw Error("Consulta indisponível.");
          anterior = balanco(ultima.data.fonte);
        }
      }
      doc = novo;
      r = dados;
      pintar();
    } catch (err) {
      if (!ativo()) return;
      if (!doc) throw err;
      if (el("rpArquivo")) el("rpArquivo").value = doc.versao;
      el("rpMsg").textContent = nota
        ? "Não foi possível confirmar a gravação. Gera o relatório de novo e verifica a última emissão antes de tentar novamente."
        : "Falha na consulta. Mantém-se a versão apresentada.";
    } finally {
      busy = false;
      controlos.forEach((c) => (c.disabled = false));
    }
  }
  await obter(-1);
  return ativo();
}

// Nunca colocar botões, identificadores individuais ou notas internas na árvore de impressão.
export function prepararImpressao(out, area) {
  const doc = out?.querySelector(".rp-doc")?.cloneNode(true);
  if (!doc) return false;
  doc.querySelectorAll(".rp-interno").forEach((d) => d.remove());
  area.replaceChildren(doc);
  return true;
}
