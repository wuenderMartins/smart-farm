import * as net from "node:net";
import { ATUADORES, ATUADORES_EXTRA, escutarEm } from "./config";
import { aoReceber, enviar } from "./socket";
import { criarLog } from "./util";

// "npm start" passa o argumento "extra" para o segundo servico de
// atuadores; o codigo e o mesmo, so muda a maquina e a porta.
const EXTRA = process.argv[2] === "extra";
if (EXTRA && !ATUADORES_EXTRA) {
  console.error('Falta a secao "atuadoresExtra" no rede.json.');
  process.exit(1);
}
const SERVICO = EXTRA ? ATUADORES_EXTRA! : ATUADORES;
const log = criarLog(EXTRA ? "Atuadores extra" : "Atuadores");

// O que esta ligado em cada talhao. Ex.: "G1-T01" -> { "irrigacao" }.
const ligados = new Map<string, Set<string>>();

// Os atuadores sao o lado servidor (S): o Servico de Anomalias diz, para
// cada talhao, o que deve ficar ligado. Aqui so se compara com o estado
// atual e se registra o que mudou; repetir o mesmo pedido nao muda nada.
const servidor = net.createServer((socket) => {
  aoReceber(socket, (mensagem) => {
    if (mensagem.tipo !== "ACIONAR") {
      enviar(socket, { tipo: "ERRO", motivo: `pedido desconhecido: ${mensagem.tipo}` });
      return;
    }

    const antes = ligados.get(mensagem.talhao) ?? new Set<string>();
    const agora = new Set(mensagem.ligados);

    for (const atuador of agora) {
      if (!antes.has(atuador)) log(`${mensagem.talhao}: LIGAR ${atuador}`);
    }
    for (const atuador of antes) {
      if (!agora.has(atuador)) log(`${mensagem.talhao}: DESLIGAR ${atuador}`);
    }

    ligados.set(mensagem.talhao, agora);
    enviar(socket, { tipo: "OK" });
  });

  socket.on("error", (erro) => log(`conexao perdida: ${erro.message}`));
});

servidor.on("error", (erro) => {
  log(`nao foi possivel abrir a porta ${SERVICO.porta}: ${erro.message}`);
  process.exit(1);
});

servidor.listen(SERVICO.porta, escutarEm(SERVICO.maquina), () =>
  log(`ouvindo na porta ${SERVICO.porta}`)
);
