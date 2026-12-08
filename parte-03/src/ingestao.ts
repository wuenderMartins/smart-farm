import { TOPICO_ALERTAS } from "./config";
import { TOPICOS, criarCliente } from "./kafka";
import { gravarEvento } from "./persistencia";
import { EventoAlerta, EventoMedias } from "./tipos";
import { criarLog, esperar } from "./util";

const log = criarLog("Ingestao");

// Ingestao de Eventos (nuvem): assina os topicos da fazenda no
// Intermediario (Kafka) e grava cada evento que chega na Persistencia.
//
// O consumidor faz parte do grupo "nuvem". O Kafka guarda as mensagens e
// lembra ate onde o grupo ja leu (offset). Se a nuvem cair, ao voltar ela
// continua exatamente de onde parou, sem perder nenhum evento.
const consumidor = criarCliente("ingestao").consumer({ groupId: "nuvem" });

function gravar(topico: string, conteudo: string): void {
  let dados: unknown;
  try {
    dados = JSON.parse(conteudo);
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
}

// Tenta ate o Kafka estar no ar e com os topicos criados.
async function iniciar(): Promise<void> {
  for (;;) {
    try {
      await consumidor.connect();
      await consumidor.subscribe({ topics: TOPICOS, fromBeginning: true });
      await consumidor.run({
        eachMessage: async ({ topic, message }) => gravar(topic, message.value?.toString() ?? ""),
      });
      log(`assinando ${TOPICOS.join(" e ")}`);
      return;
    } catch {
      log("intermediario (Kafka) ainda nao esta pronto, tentando de novo...");
      await consumidor.disconnect().catch(() => {});
      await esperar(3000);
    }
  }
}

iniciar();
