import * as net from "node:net";
import { Aedes } from "aedes";
import { INTERMEDIARIO, escutarEm } from "./config";
import { criarLog } from "./util";

const log = criarLog("Intermediario");

// Broker MQTT, o "Intermediario" do diagrama, no modelo publish/subscribe:
// quem publica (a FOG) manda a mensagem para um topico, e quem assinou o
// topico (a Ingestao de Eventos, na nuvem) recebe. Um nao precisa saber o
// endereco do outro; os dois so conhecem o Intermediario.
async function iniciar(): Promise<void> {
  const broker = await Aedes.createBroker();
  broker.on("client", (cliente) => log(`conectou: ${cliente.id}`));
  broker.on("clientDisconnect", (cliente) => log(`desconectou: ${cliente.id}`));

  // O MQTT roda em cima de TCP: cada conexao que chega e entregue ao broker.
  const servidor = net.createServer((socket) => broker.handle(socket));

  servidor.on("error", (erro) => {
    log(`nao foi possivel abrir a porta ${INTERMEDIARIO.porta}: ${erro.message}`);
    process.exit(1);
  });

  servidor.listen(INTERMEDIARIO.porta, escutarEm(INTERMEDIARIO.maquina), () =>
    log(`broker MQTT ouvindo na porta ${INTERMEDIARIO.porta}`)
  );
}

iniciar();
