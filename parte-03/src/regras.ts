import { Alerta, MediaTalhao, Medidas } from "./tipos";

interface Regra {
  codigo: string;
  medida: keyof Medidas;
  comparacao: "abaixo de" | "acima de";
  limite: number;
  atuador: string; // fica ligado enquanto o alerta durar
}

// Gatilhos para anomalias. Cada regra liga um atuador enquanto o alerta
// durar; a primeira e o exemplo do diagrama (umidade baixa -> irrigacao).
// Para criar outro gatilho basta acrescentar uma linha.
export const REGRAS: Regra[] = [
  { codigo: "UMIDADE_BAIXA", medida: "umidade", comparacao: "abaixo de", limite: 30, atuador: "irrigacao" },
  { codigo: "TEMPERATURA_ALTA", medida: "temperatura", comparacao: "acima de", limite: 35, atuador: "nebulizacao" },
  { codigo: "IS_ALTA", medida: "irradiacaoSolar", comparacao: "acima de", limite: 1000, atuador: "sombreamento" },
];

const NOME: Record<keyof Medidas, string> = {
  temperatura: "temperatura",
  umidade: "umidade",
  irradiacaoSolar: "IS",
};

const UNIDADE: Record<keyof Medidas, string> = {
  temperatura: "°C",
  umidade: "%",
  irradiacaoSolar: " W/m²",
};

function violou(regra: Regra, valor: number): boolean {
  return regra.comparacao === "abaixo de" ? valor < regra.limite : valor > regra.limite;
}

/** Aplica todas as regras na media movel de cada talhao. */
export function avaliar(gateway: string, talhoes: MediaTalhao[]): Alerta[] {
  return talhoes.flatMap((talhao) =>
    REGRAS.filter((regra) => violou(regra, talhao[regra.medida])).map((regra) => {
      const unidade = UNIDADE[regra.medida];
      return {
        gateway,
        talhao: talhao.talhao,
        codigo: regra.codigo,
        descricao:
          `${NOME[regra.medida]} ${talhao[regra.medida]}${unidade} ` +
          `${regra.comparacao} ${regra.limite}${unidade}`,
        atuador: regra.atuador,
      };
    })
  );
}
