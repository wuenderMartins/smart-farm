import * as grpc from "@grpc/grpc-js";
import { ATUADORES, ATUADORES_EXTRA, SERVICO_ANOMALIAS, escutarEm } from "./config";
import { ServicoAnomalias } from "./grpc";
import { avaliar } from "./regras";
import { pedir } from "./socket";
import { Alerta, Diagnostico, MediaTalhao, PedidoAnalise } from "./tipos";
import { criarLog } from "./util";

const log = criarLog("Servico de Anomalias");

// Diz aos atuadores, talhao por talhao, o que deve ficar ligado. Se os
// atuadores estiverem fora do ar, a analise continua; so o acionamento
// falha e tenta de novo na proxima analise.
async function acionar(talhoes: MediaTalhao[], alertas: Alerta[]): Promise<void> {
  // Os atuadores listados no "atuadoresExtra" vao para o segundo servico;
  // o resto continua indo para os atuadores principais.
  const doExtra = (atuador: string) => ATUADORES_EXTRA?.atuadores.includes(atuador) ?? false;
  const destinos = [
    { servico: ATUADORES, nome: "atuadores", filtro: (a: string) => !doExtra(a) },
    ...(ATUADORES_EXTRA ? [{ servico: ATUADORES_EXTRA, nome: "atuadores extra", filtro: doExtra }] : []),
  ];

  for (const destino of destinos) {
    for (const talhao of talhoes) {
      const ligados = alertas
        .filter((a) => a.talhao === talhao.talhao)
        .map((a) => a.atuador)
        .filter(destino.filtro);
      try {
        await pedir(destino.servico, { tipo: "ACIONAR", talhao: talhao.talhao, ligados });
      } catch (erro) {
        log(`${destino.nome} indisponiveis: ${(erro as Error).message}`);
        break;
      }
    }
  }
}

// Microsservico de Analise de Anomalias: recebe a media movel de cada
// talhao de um gateway, aplica as regras, devolve os alertas para a FOG e
// aciona os atuadores. Ele nao guarda nada entre um pedido e outro.
function Analisar(
  chamada: grpc.ServerUnaryCall<PedidoAnalise, Diagnostico>,
  responder: grpc.sendUnaryData<Diagnostico>
): void {
  const { gateway, talhoes } = chamada.request;
  const alertas = avaliar(gateway, talhoes);

  const resumo = alertas.map((alerta) => `${alerta.talhao} ${alerta.codigo}`).join(", ");
  log(`${gateway}: ${talhoes.length} talhoes analisados, alertas: ${resumo || "nenhum"}`);
  responder(null, { alertas });

  // Responde primeiro, para a FOG nao esperar pelos atuadores.
  void acionar(talhoes, alertas);
}

const servidor = new grpc.Server();
servidor.addService(ServicoAnomalias.service, { Analisar });

servidor.bindAsync(
  `${escutarEm(SERVICO_ANOMALIAS.maquina)}:${SERVICO_ANOMALIAS.porta}`,
  grpc.ServerCredentials.createInsecure(),
  (erro, porta) => {
    if (erro) {
      log(`nao foi possivel iniciar: ${erro.message}`);
      process.exit(1);
    }
    log(`servidor gRPC ouvindo na porta ${porta}`);
  }
);
