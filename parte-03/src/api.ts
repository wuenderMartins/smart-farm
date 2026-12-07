import * as fs from "node:fs";
import * as http from "node:http";
import * as path from "node:path";
import { NUVEM, TOPICO_ALERTAS, TOPICO_MEDIAS, escutarEm } from "./config";
import { lerEventos } from "./persistencia";
import { EventoAlerta, MediaTalhao } from "./tipos";
import { criarLog } from "./util";

const log = criarLog("API");
const DASHBOARD = path.join(__dirname, "..", "dashboard", "index.html");

// GET /api/talhoes: a media movel mais recente de cada talhao.
function talhoes() {
  const ultima = new Map<string, MediaTalhao & { gateway: string; horario: string }>();
  for (const evento of lerEventos()) {
    if (evento.topico !== TOPICO_MEDIAS) continue;
    for (const talhao of evento.dados.talhoes) {
      ultima.set(talhao.talhao, { ...talhao, gateway: evento.dados.gateway, horario: evento.dados.horario });
    }
  }
  return [...ultima.values()].sort((a, b) => a.talhao.localeCompare(b.talhao));
}

// GET /api/alertas: os alertas ativos agora e os ultimos 20 eventos de alerta.
function alertas() {
  const eventos: EventoAlerta[] = [];
  for (const evento of lerEventos()) {
    if (evento.topico === TOPICO_ALERTAS) eventos.push(evento.dados);
  }

  // Repassa os eventos na ordem: ATIVO liga o alerta, NORMALIZADO desliga.
  const ativos = new Map<string, EventoAlerta>();
  for (const alerta of eventos) {
    const chave = `${alerta.talhao} ${alerta.codigo}`;
    if (alerta.situacao === "ATIVO") ativos.set(chave, alerta);
    else ativos.delete(chave);
  }

  return { ativos: [...ativos.values()], historico: eventos.slice(-20).reverse() };
}

function responderJson(resposta: http.ServerResponse, dados: unknown): void {
  resposta.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
  resposta.end(JSON.stringify(dados));
}

// API da nuvem: o dashboard (no navegador do PC ou do celular) pede os
// dados aqui. Ela so le a Persistencia; quem grava e a Ingestao.
const servidor = http.createServer((pedido, resposta) => {
  const caminho = new URL(pedido.url ?? "/", "http://localhost").pathname;

  if (caminho === "/api/talhoes") return responderJson(resposta, talhoes());
  if (caminho === "/api/alertas") return responderJson(resposta, alertas());

  if (caminho === "/") {
    resposta.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    fs.createReadStream(DASHBOARD).pipe(resposta);
    return;
  }

  resposta.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
  resposta.end("nao encontrado");
});

servidor.on("error", (erro) => {
  log(`nao foi possivel abrir a porta ${NUVEM.portaApi}: ${erro.message}`);
  process.exit(1);
});

servidor.listen(NUVEM.portaApi, escutarEm(NUVEM.maquina), () =>
  log(`dashboard e API em http://${NUVEM.host}:${NUVEM.portaApi}`)
);
