import { analisar } from "./cliente-anomalias";
import {
  GATEWAYS,
  GatewayInfo,
  INTERVALO_FOG_MS,
  SERVICO_ANOMALIAS,
  TOPICO_ALERTAS,
  TOPICO_MEDIAS,
} from "./config";
import { criarCliente } from "./kafka";
import { pedir } from "./socket";
import { Alerta, EventoAlerta, EventoMedias, Situacao } from "./tipos";
import { criarLog, esperar, formatarMedidas } from "./util";

const log = criarLog("FOG");

// A FOG publica no Intermediario (Kafka) tudo o que a nuvem precisa saber.
// Os eventos entram numa fila e saem dela so depois que o Kafka confirma
// o recebimento. Se o Kafka estiver fora do ar, a FOG continua
// trabalhando e a fila e enviada quando ele voltar.
const produtor = criarCliente("fog").producer();
const fila: { topico: string; valor: string }[] = [];
let conectada = false;
let enviando = false;

async function enviarFila(): Promise<void> {
  if (enviando || fila.length === 0) return;
  enviando = true;
  try {
    if (!conectada) {
      await produtor.connect();
      conectada = true;
      log("conectada ao intermediario (Kafka)");
    }
    while (fila.length > 0) {
      const { topico, valor } = fila[0]!;
      await produtor.send({ topic: topico, messages: [{ value: valor }] });
      fila.shift();
    }
  } catch {
    if (conectada) await produtor.disconnect().catch(() => {});
    conectada = false;
    log(`intermediario (Kafka) fora do ar, ${fila.length} evento(s) na fila`);
  } finally {
    enviando = false;
  }
}

function publicar(topico: string, evento: EventoMedias | EventoAlerta): void {
  fila.push({ topico, valor: JSON.stringify(evento) });
  void enviarFila();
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
