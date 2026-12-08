import { Kafka, logLevel } from "kafkajs";
import { INTERMEDIARIO, TOPICO_ALERTAS, TOPICO_MEDIAS } from "./config";

// O kafkajs, nas versoes novas do Node, imprime um aviso inofensivo
// (TimeoutNegativeWarning) que so polui o terminal; ele e escondido aqui.
const avisoOriginal = process.emitWarning.bind(process);
process.emitWarning = ((aviso: string | Error, ...resto: unknown[]) => {
  const tipo = typeof resto[0] === "string" ? resto[0] : (resto[0] as { type?: string } | undefined)?.type;
  if (tipo === "TimeoutNegativeWarning") return;
  return (avisoOriginal as (...args: unknown[]) => void)(aviso, ...resto);
}) as typeof process.emitWarning;

export const TOPICOS = [TOPICO_MEDIAS, TOPICO_ALERTAS];

/**
 * Cliente do Kafka (o Intermediario). Os logs do kafkajs ficam desligados:
 * cada componente escreve as suas proprias mensagens, mais curtas. Poucas
 * tentativas de reconexao por vez, porque quem usa ja tenta de novo no
 * proximo ciclo.
 */
export function criarCliente(clientId: string): Kafka {
  return new Kafka({
    clientId,
    brokers: [`${INTERMEDIARIO.host}:${INTERMEDIARIO.porta}`],
    logLevel: logLevel.NOTHING,
    connectionTimeout: 3000,
    retry: { initialRetryTime: 500, retries: 3 },
  });
}
