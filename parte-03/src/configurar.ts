import * as fs from "node:fs";
import * as path from "node:path";

// Preenche o rede.json com os IPs passados na linha de comando, na ordem
// PC 1, PC 2, PC 3... Assim ninguem edita o JSON a mao.
//
// De 5 a 7 IPs: a distribuicao original (talhoes e gateway do G1, talhoes
// e gateway do G2, Media, FOG e nuvem). Com 5 IPs, a m6 (FOG) e a m7
// (nuvem) ficam no mesmo PC da m5; com 6, a m7 fica no PC da m6.
//
// Com 9 IPs: um componente por PC, como na lousa (Edge: talhao, gateway,
// micro-calculo; Fog: servidor local, micro-anomalias, atuador,
// intermediario; Cloud: ingestao + persistencia + API; o PC 9 abre o
// dashboard no navegador).
//
// Nao usa o config.ts de proposito: funciona mesmo com o rede.json
// quebrado por uma edicao anterior.

const ARQUIVO = path.join(__dirname, "..", "rede.json");
const USO =
  "Use: npm run configurar -- <IP PC 1> <IP PC 2> <IP PC 3> <IP PC 4> <IP PC 5> [IP PC 6] [IP PC 7]\n" +
  "  ou npm run configurar -- <IP PC 1> ... <IP PC 9>   (um componente por PC)";

const ips = process.argv.slice(2).map((ip) => ip.trim()).filter(Boolean);
const invalidos = ips.filter((ip) => !/^\d{1,3}(\.\d{1,3}){3}$/.test(ip));
const quantidadeValida = (ips.length >= 5 && ips.length <= 7) || ips.length === 9;

if (!quantidadeValida || invalidos.length > 0) {
  console.error(USO);
  if (invalidos.length > 0) console.error(`IP invalido: ${invalidos.join(", ")}`);
  else console.error(`Foram informados ${ips.length} IPs; sao necessarios de 5 a 7, ou 9.`);
  process.exit(1);
}

interface Rede {
  maquinas: Record<string, string>;
  talhoes: Record<string, { maquina: string }>;
  gateways: Record<string, { maquina: string }>;
  servicoMedia: { maquina: string };
  fog: { maquina: string };
  servicoAnomalias: { maquina: string };
  atuadores: { maquina: string };
  intermediario: { maquina: string };
  nuvem: { maquina: string };
}

let rede: Rede;
try {
  rede = JSON.parse(fs.readFileSync(ARQUIVO, "utf8").replace(/^﻿/, ""));
} catch (erro) {
  console.error(`Nao consegui ler o ${ARQUIVO}: ${(erro as Error).message}`);
  console.error("Restaure o original com:  git checkout -- rede.json  e rode este comando de novo.");
  process.exit(1);
}

// Em que maquina fica cada componente. O gateway e os talhoes de cada
// grupo seguem o prefixo do id (G1-T01 -> grupo G1).
interface Distribuicao {
  talhoes: Record<string, string>; // grupo -> maquina
  gateways: Record<string, string>; // gateway -> maquina
  servicoMedia: string;
  fog: string;
  servicoAnomalias: string;
  atuadores: string;
  intermediario: string;
  nuvem: string;
  papeis: Record<string, string>;
}

const ORIGINAL: Distribuicao = {
  talhoes: { G1: "m1", G2: "m3" },
  gateways: { G1: "m2", G2: "m4" },
  servicoMedia: "m5",
  fog: "m6",
  servicoAnomalias: "m6",
  atuadores: "m6",
  intermediario: "m6",
  nuvem: "m7",
  papeis: {
    m1: "talhoes do G1",
    m2: "gateway G1",
    m3: "talhoes do G2",
    m4: "gateway G2",
    m5: "Servico de Media",
    m6: "FOG, Anomalias, Atuadores e Intermediario",
    m7: "Nuvem: Ingestao, API e dashboard",
  },
};

const NOVE_PCS: Distribuicao = {
  talhoes: { G1: "m1", G2: "m1" },
  gateways: { G1: "m2", G2: "m2" },
  servicoMedia: "m3",
  fog: "m4",
  servicoAnomalias: "m5",
  atuadores: "m6",
  intermediario: "m7",
  nuvem: "m8",
  papeis: {
    m1: "Talhoes (os 6 sensores)",
    m2: "Gateways G1 e G2",
    m3: "micro-calculo: Servico de Media",
    m4: "Servidor local: FOG",
    m5: "micro-anomalias: Servico de Anomalias",
    m6: "Atuadores",
    m7: "Intermediario (Kafka)",
    m8: "Nuvem: Ingestao, persistencia e API",
    m9: "Dashboard no navegador (nao roda componente)",
  },
};

let distribuicao: Distribuicao;
if (ips.length === 9) {
  distribuicao = NOVE_PCS;
  rede.maquinas = Object.fromEntries(ips.map((ip, i) => [`m${i + 1}`, ip]));
} else {
  distribuicao = ORIGINAL;
  const [m1, m2, m3, m4, m5, m6 = m5, m7 = m6] = ips as [
    string, string, string, string, string, string?, string?,
  ];
  rede.maquinas = { m1, m2, m3, m4, m5, m6, m7 };
}

const grupo = (talhao: string) => talhao.split("-")[0];
for (const [id, talhao] of Object.entries(rede.talhoes)) {
  talhao.maquina = distribuicao.talhoes[grupo(id)] ?? talhao.maquina;
}
for (const [id, gateway] of Object.entries(rede.gateways)) {
  gateway.maquina = distribuicao.gateways[id] ?? gateway.maquina;
}
rede.servicoMedia.maquina = distribuicao.servicoMedia;
rede.fog.maquina = distribuicao.fog;
rede.servicoAnomalias.maquina = distribuicao.servicoAnomalias;
rede.atuadores.maquina = distribuicao.atuadores;
rede.intermediario.maquina = distribuicao.intermediario;
rede.nuvem.maquina = distribuicao.nuvem;

fs.writeFileSync(ARQUIVO, JSON.stringify(rede, null, 2) + "\n", "utf8");

console.log(`rede.json atualizado (${ips.length} PCs):`);
for (const [maquina, ip] of Object.entries(rede.maquinas)) {
  console.log(`  ${maquina}  ${ip.padEnd(16)} ${distribuicao.papeis[maquina] ?? ""}`);
}
