import * as net from "node:net";
import { ATUADORES, escutarEm } from "./config";
import { aoReceber, enviar } from "./socket";
import { criarLog } from "./util";

const log = criarLog("Atuadores");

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
  log(`nao foi possivel abrir a porta ${ATUADORES.porta}: ${erro.message}`);
  process.exit(1);
});

servidor.listen(ATUADORES.porta, escutarEm(ATUADORES.maquina), () =>
  log(`ouvindo na porta ${ATUADORES.porta}`)
);
