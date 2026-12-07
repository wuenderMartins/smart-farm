import { connect } from "mqtt";
import { INTERMEDIARIO, TOPICO_ALERTAS, TOPICO_MEDIAS } from "./config";
import { gravarEvento } from "./persistencia";
import { EventoAlerta, EventoMedias } from "./tipos";
import { criarLog } from "./util";

const log = criarLog("Ingestao");

// Ingestao de Eventos (nuvem): assina os topicos da fazenda no
// Intermediario e grava cada evento que chega na Persistencia.
//
// "clean: false" + QoS 1: o Intermediario lembra desta assinatura. Se a
// nuvem cair, ele guarda os eventos e entrega tudo quando ela voltar.
const intermediario = connect(`mqtt://${INTERMEDIARIO.host}:${INTERMEDIARIO.porta}`, {
  clientId: "ingestao-nuvem",
  clean: false,
  reconnectPeriod: 2000,
});

intermediario.on("connect", () => {
  intermediario.subscribe([TOPICO_MEDIAS, TOPICO_ALERTAS], { qos: 1 });
  log(`assinando ${TOPICO_MEDIAS} e ${TOPICO_ALERTAS}`);
});

intermediario.on("message", (topico, conteudo) => {
  let dados: unknown;
  try {
    dados = JSON.parse(conteudo.toString());
  } catch {
    log(`evento ignorado em ${topico}: nao e JSON`);
    return;
  }

  gravarEvento(topico, dados);

  if (topico === TOPICO_ALERTAS) {
    const alerta = dados as EventoAlerta;
    log(`gravado: alerta ${alerta.situacao} ${alerta.talhao} ${alerta.codigo}`);
  } else {
    const medias = dados as EventoMedias;
    log(`gravado: medias de ${medias.gateway} (${medias.talhoes.length} talhoes)`);
  }
});

intermediario.on("offline", () => log("intermediario fora do ar, tentando de novo..."));
intermediario.on("error", (erro) => log(`erro no intermediario: ${erro.message}`));
