import { ChildProcess, fork } from "node:child_process";
import * as path from "node:path";
import * as readline from "node:readline";
import {
  ATUADORES,
  ATUADORES_EXTRA,
  FOG,
  GATEWAYS,
  INTERMEDIARIO,
  MAQUINAS,
  NUVEM,
  SERVICO_ANOMALIAS,
  SERVICO_MEDIA,
  TALHOES,
} from "./config";
import { CENARIOS } from "./sensores";
import { ipsDestaMaquina } from "./util";

interface Componente {
  nome: string;
  arquivo: string;
  args: string[];
  maquina: string;
}

const componente = (nome: string, arquivo: string, maquina: string, args: string[] = []) =>
  ({ nome, arquivo, maquina, args }) satisfies Componente;

// Todos os componentes do rede.json, na ordem em que convem subir:
// primeiro os servidores, depois quem pede (gateways, FOG, nuvem).
const COMPONENTES: Componente[] = [
  componente("Intermediario", "intermediario.ts", INTERMEDIARIO.maquina),
  componente("Atuadores", "atuadores.ts", ATUADORES.maquina),
  ...(ATUADORES_EXTRA ? [componente("Atuadores extra", "atuadores.ts", ATUADORES_EXTRA.maquina, ["extra"])] : []),
  componente("Servico de Media", "servico-media.ts", SERVICO_MEDIA.maquina),
  componente("Servico de Anomalias", "servico-anomalias.ts", SERVICO_ANOMALIAS.maquina),
  ...TALHOES.map((t) => componente(t.id, "talhao.ts", t.maquina, [t.id])),
  ...GATEWAYS.map((g) => componente(g.id, "gateway.ts", g.maquina, [g.id])),
  componente("FOG", "fog.ts", FOG.maquina),
  componente("Ingestao", "ingestao.ts", NUVEM.maquina),
  componente("API", "api.ts", NUVEM.maquina),
];

// npm start               -> sobe tudo neste computador (para testar sozinho)
// npm start -- m3         -> sobe so o que o rede.json coloca na maquina m3
// npm start -- m5 m6 m7   -> sobe varias maquinas no mesmo computador
const maquinas = process.argv.slice(2);

for (const maquina of maquinas) {
  if (!MAQUINAS[maquina]) {
    console.error(`Maquina "${maquina}" nao existe no rede.json. Opcoes: ${Object.keys(MAQUINAS).join(", ")}`);
    process.exit(1);
  }
}

const escolhidos = COMPONENTES.filter((c) => maquinas.length === 0 || maquinas.includes(c.maquina));

if (escolhidos.length === 0) {
  console.error(`Nenhum componente esta em ${maquinas.join(", ")} no rede.json.`);
  process.exit(1);
}

// Pega o erro mais comum no laboratorio: subir a maquina errada, ou o IP
// do rede.json estar desatualizado.
const ips = ipsDestaMaquina();
for (const maquina of maquinas) {
  const ip = MAQUINAS[maquina];
  if (!ip.startsWith("127.") && !ips.includes(ip)) {
    console.warn(`ATENCAO: no rede.json a ${maquina} e ${ip}, mas os IPs deste computador sao ${ips.join(", ")}.`);
  }
}

const processos = new Map<string, ChildProcess>();

for (const c of escolhidos) {
  // O teclado fica com este processo (stdin "ignore" nos filhos). O canal
  // "ipc" leva o cenario digitado ate o talhao certo.
  const processo = fork(path.join(__dirname, c.arquivo), c.args, {
    stdio: ["ignore", "inherit", "inherit", "ipc"],
  });
  processos.set(c.nome, processo);
}

const talhoesAqui = escolhidos.filter((c) => c.arquivo === "talhao.ts").map((c) => c.nome);

console.log(`Subindo ${maquinas.length ? maquinas.join(", ") : "tudo"}: ${escolhidos.map((c) => c.nome).join(", ")}`);
if (talhoesAqui.length > 0) {
  console.log(`Para mudar o clima de um talhao, digite o talhao e o cenario. Ex.: ${talhoesAqui[0]} seca`);
  console.log(`Cenarios: ${Object.keys(CENARIOS).join(", ")}`);
}
if (escolhidos.some((c) => c.arquivo === "api.ts")) {
  console.log(`Dashboard: http://${NUVEM.host}:${NUVEM.portaApi}`);
}
console.log();

readline.createInterface({ input: process.stdin }).on("line", (linha) => {
  if (!linha.trim()) return;

  const [talhao = "", cenario] = linha.trim().split(/\s+/);
  const processo = processos.get(talhao);

  if (!cenario || !talhoesAqui.includes(talhao) || !processo?.connected) {
    console.log(`Use: <talhao> <cenario>. Talhoes nesta maquina: ${talhoesAqui.join(", ") || "nenhum"}`);
    return;
  }
  processo.send(cenario);
});

// Ctrl+C encerra todos os processos juntos.
process.on("SIGINT", () => {
  for (const processo of processos.values()) processo.kill();
  process.exit(0);
});
