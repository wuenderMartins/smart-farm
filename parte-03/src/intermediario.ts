import { execFileSync, spawn } from "node:child_process";
import * as readline from "node:readline";
import { INTERMEDIARIO } from "./config";
import { TOPICOS, criarCliente } from "./kafka";
import { criarLog, esperar } from "./util";

const log = criarLog("Intermediario");

const IMAGEM = "apache/kafka:4.3.2";
const CONTAINER = "smartfarm-kafka";

// O Intermediario do diagrama e o Kafka: a FOG publica nos topicos e a
// Nuvem assina. Ele roda num container do Docker, que ja traz o Java,
// como um no unico que e broker e controller ao mesmo tempo (modo KRaft,
// sem ZooKeeper).
const CONFIGURACAO: Record<string, string> = {
  KAFKA_NODE_ID: "1",
  KAFKA_PROCESS_ROLES: "broker,controller",
  KAFKA_LISTENERS: "PLAINTEXT://:9092,CONTROLLER://:9093",
  // Endereco que o Kafka passa aos clientes: o IP desta maquina no rede.json.
  KAFKA_ADVERTISED_LISTENERS: `PLAINTEXT://${INTERMEDIARIO.host}:${INTERMEDIARIO.porta}`,
  KAFKA_CONTROLLER_LISTENER_NAMES: "CONTROLLER",
  KAFKA_LISTENER_SECURITY_PROTOCOL_MAP: "CONTROLLER:PLAINTEXT,PLAINTEXT:PLAINTEXT",
  KAFKA_CONTROLLER_QUORUM_VOTERS: "1@localhost:9093",
  KAFKA_OFFSETS_TOPIC_REPLICATION_FACTOR: "1",
  KAFKA_TRANSACTION_STATE_LOG_REPLICATION_FACTOR: "1",
  KAFKA_TRANSACTION_STATE_LOG_MIN_ISR: "1",
  KAFKA_GROUP_INITIAL_REBALANCE_DELAY_MS: "0",
};

function docker(args: string[]): boolean {
  try {
    execFileSync("docker", args, { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

// Cria os topicos assim que o Kafka aceitar conexao.
async function criarTopicos(): Promise<void> {
  const admin = criarCliente("intermediario").admin();
  for (;;) {
    try {
      await admin.connect();
      await admin.createTopics({ topics: TOPICOS.map((topic) => ({ topic })), waitForLeaders: true });
      await admin.disconnect();
      log(`Kafka pronto na porta ${INTERMEDIARIO.porta}, topicos: ${TOPICOS.join(", ")}`);
      return;
    } catch {
      await esperar(1000);
    }
  }
}

function iniciar(): void {
  // Um container que tenha sobrado de uma execucao anterior e removido.
  docker(["rm", "-f", CONTAINER]);

  if (!docker(["image", "inspect", IMAGEM])) {
    log(`baixando a imagem ${IMAGEM} (so na primeira vez; pode demorar alguns minutos)...`);
  }

  const variaveis = Object.entries(CONFIGURACAO).flatMap(([nome, valor]) => ["-e", `${nome}=${valor}`]);
  const kafka = spawn("docker", [
    "run", "--rm", "--name", CONTAINER,
    "-p", `${INTERMEDIARIO.porta}:9092`,
    ...variaveis,
    IMAGEM,
  ]);

  // O Kafka escreve muita coisa; so o essencial vai para o terminal.
  const acompanhar = (linha: string) => {
    if (linha.includes("Kafka Server started")) void criarTopicos();
    else if (/permission denied/i.test(linha)) {
      log("sem permissao para usar o Docker. Rode este componente como root:");
      log('  su -c "npm run intermediario"');
    } else if (/ ERROR |Error response from daemon/.test(linha)) log(linha.trim());
  };
  readline.createInterface({ input: kafka.stdout }).on("line", acompanhar);
  readline.createInterface({ input: kafka.stderr }).on("line", acompanhar);

  kafka.on("error", (erro) => {
    log(`nao foi possivel rodar o Docker: ${erro.message}. O Docker esta instalado?`);
    process.exit(1);
  });
  kafka.on("exit", (codigo) => {
    log(`o Kafka parou (codigo ${codigo})`);
    process.exit(1);
  });

  log(`iniciando o Kafka (${IMAGEM}) na porta ${INTERMEDIARIO.porta}...`);
}

// Ao encerrar (Ctrl+C ou o iniciar.ts parando os processos), o container
// e parado junto, para a porta ficar livre na proxima vez.
function encerrar(): void {
  docker(["stop", "-t", "2", CONTAINER]);
  process.exit(0);
}
process.on("SIGINT", encerrar);
process.on("SIGTERM", encerrar);

iniciar();
