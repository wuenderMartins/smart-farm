import * as fs from "node:fs";
import * as path from "node:path";
import { TOPICO_ALERTAS, TOPICO_MEDIAS } from "./config";
import { EventoAlerta, EventoMedias } from "./tipos";

// Persistencia da nuvem: cada evento recebido vira uma linha JSON no
// arquivo dados/eventos.jsonl, no mesmo formato em que chegou. Para trocar
// por um banco de dados, so este arquivo muda.
const PASTA = path.join(__dirname, "..", "dados");
export const ARQUIVO_EVENTOS = path.join(PASTA, "eventos.jsonl");

export type EventoGravado =
  | { topico: typeof TOPICO_MEDIAS; recebidoEm: string; dados: EventoMedias }
  | { topico: typeof TOPICO_ALERTAS; recebidoEm: string; dados: EventoAlerta };

export function gravarEvento(topico: string, dados: unknown): void {
  fs.mkdirSync(PASTA, { recursive: true });
  const linha = { topico, recebidoEm: new Date().toISOString(), dados };
  fs.appendFileSync(ARQUIVO_EVENTOS, JSON.stringify(linha) + "\n", "utf8");
}

export function lerEventos(): EventoGravado[] {
  if (!fs.existsSync(ARQUIVO_EVENTOS)) return [];

  return fs
    .readFileSync(ARQUIVO_EVENTOS, "utf8")
    .split("\n")
    .flatMap((linha) => {
      try {
        return linha.trim() ? [JSON.parse(linha) as EventoGravado] : [];
      } catch {
        return []; // linha cortada pela metade: ignora
      }
    });
}
