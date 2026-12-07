import { connect } from "mqtt";
import { analisar } from "./cliente-anomalias";
import {
  GATEWAYS,
  GatewayInfo,
  INTERMEDIARIO,
  INTERVALO_FOG_MS,
  SERVICO_ANOMALIAS,
  TOPICO_ALERTAS,
  TOPICO_MEDIAS,
} from "./config";
import { pedir } from "./socket";
import { Alerta, EventoAlerta, EventoMedias, Situacao } from "./tipos";
import { criarLog, esperar, formatarMedidas } from "./util";

const log = criarLog("FOG");

// A FOG publica no Intermediario (MQTT) tudo o que a nuvem precisa saber.
// Se o Intermediario estiver fora do ar, a FOG continua trabalhando: o
// cliente MQTT guarda as mensagens numa fila e envia quando reconectar.
const intermediario = connect(`mqtt://${INTERMEDIARIO.host}:${INTERMEDIARIO.porta}`, {
  clientId: "fog",
  reconnectPeriod: 2000,
});
intermediario.on("connect", () => log("conectada ao intermediario"));
intermediario.on("offline", () => log("intermediario fora do ar, eventos ficam na fila"));
intermediario.on("error", (erro) => log(`erro no intermediario: ${erro.message}`));

function publicar(topico: string, evento: EventoMedias | EventoAlerta): void {
  intermediario.publish(topico, JSON.stringify(evento), { qos: 1 });
}

// Alertas ativos, pela chave "talhao codigo". O gatilho so dispara quando
// um alerta aparece ou some, e nao a cada ciclo enquanto ele continua.
const ativos = new Map<string, Alerta>();

const chave = (alerta: Alerta) => `${alerta.talhao} ${alerta.codigo}`;

// A FOG e o cliente (C) da conexao com o gateway: ela pede a situacao e o
// gateway (S) responde. Gateway fora do ar nao para a FOG.
async function consultar(gateway: GatewayInfo): Promise<Situacao | null> {
  try {
    const resposta = await pedir(gateway, { tipo: "PEDIR_SITUACAO" });
    if (resposta.tipo === "SITUACAO") {
      if (!resposta.situacao) log(`${gateway.id} ainda nao tem media calculada`);
      return resposta.situacao;
    }
    log(`${gateway.id} respondeu ${resposta.tipo}`);
  } catch (erro) {
    log(`${gateway.id} indisponivel: ${(erro as Error).message}`);
  }
  return null;
}

function dispararGatilhos(situacao: Situacao, alertas: Alerta[]): void {
  for (const alerta of alertas) {
    if (ativos.has(chave(alerta))) continue;
    ativos.set(chave(alerta), alerta);
    log(`>>> GATILHO ${alerta.talhao}: ${alerta.descricao} -> ligar ${alerta.atuador}`);
    publicar(TOPICO_ALERTAS, { ...alerta, horario: new Date().toISOString(), situacao: "ATIVO" });
  }

  // So normaliza alerta de talhao que foi analisado agora. Talhao que nao
  // respondeu fica com o alerta como estava ate voltar.
  const analisados = new Set(situacao.media.talhoes.map((talhao) => talhao.talhao));
  const encontrados = new Set(alertas.map(chave));
  for (const [id, alerta] of ativos) {
    if (!analisados.has(alerta.talhao) || encontrados.has(id)) continue;
    ativos.delete(id);
    log(`<<< NORMALIZADO ${alerta.talhao}: ${alerta.codigo} -> desligar ${alerta.atuador}`);
    publicar(TOPICO_ALERTAS, { ...alerta, horario: new Date().toISOString(), situacao: "NORMALIZADO" });
  }
}

async function ciclo(): Promise<void> {
  const situacoes = (await Promise.all(GATEWAYS.map(consultar))).filter(
    (situacao) => situacao !== null
  );

  for (const situacao of situacoes) {
    const fora = situacao.semResposta.length
      ? ` | sem resposta: ${situacao.semResposta.join(", ")}`
      : "";
    log(`${situacao.gateway}: ${formatarMedidas(situacao.media)}${fora}`);
    publicar(TOPICO_MEDIAS, {
      gateway: situacao.gateway,
      horario: situacao.atualizadaEm,
      talhoes: situacao.media.talhoes,
    });

    try {
      const diagnostico = await analisar({
        gateway: situacao.gateway,
        talhoes: situacao.media.talhoes,
      });
      dispararGatilhos(situacao, diagnostico.alertas);
    } catch (erro) {
      log(`servico de anomalias indisponivel: ${(erro as Error).message}`);
    }
  }

  log(`alertas ativos: ${[...ativos.keys()].join(", ") || "nenhum"}`);
}

async function executar(): Promise<void> {
  const gateways = GATEWAYS.map((g) => `${g.id} (${g.host}:${g.porta})`);
  log(`iniciada. Gateways: ${gateways.join(", ")}`);
  log(`servico de anomalias em ${SERVICO_ANOMALIAS.host}:${SERVICO_ANOMALIAS.porta}`);

  while (true) {
    await esperar(INTERVALO_FOG_MS);
    await ciclo();
  }
}

executar();
