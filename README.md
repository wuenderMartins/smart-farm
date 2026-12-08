# Smart Farm

Sistema distribuído de monitoramento de uma fazenda, em Node.js + TypeScript. Sensores de temperatura, umidade e IS (irradiação solar) espalhados pelos talhões são lidos por gateways na borda (Edge). A camada Fog analisa anomalias e aciona atuadores, como a irrigação. A Cloud guarda os eventos e mostra tudo num dashboard.

| Pasta | O que tem | Comunicação | Situação |
|---|---|---|---|
| [parte-01](parte-01) | Talhões, gateways e serviço de média | socket TCP | Concluída |
| [parte-02](parte-02) | Serviço de média e análise de anomalias via gRPC, FOG, várias máquinas | socket + gRPC | Concluída |
| [parte-03](parte-03) | Tudo da parte 02, mais atuadores, intermediário Kafka, ingestão, persistência, API e dashboard | socket + gRPC + Kafka + HTTP | Concluída |

Cada parte é um projeto independente, com o próprio `package.json`. Para rodar, entre na pasta e use `npm install` e depois `npm start`.

**Para apresentar, use a [parte-03](parte-03)**: ela contém o sistema inteiro. O passo a passo para várias máquinas está no [README dela](parte-03/README.md#rodar-em-5-pcs).
