# Smart Farm — Parte 03 (Edge, Fog e Cloud)

A Parte 03 é a [Parte 02](../parte-02) mais o que o diagrama novo pede: **atuadores**, um **intermediário** de mensagens (o **Kafka**) e a camada **Cloud** (ingestão de eventos, persistência, API e dashboard). É a versão completa: para apresentar, rode só esta pasta.

## O que cada peça faz

| Bloco | Peça | Conversa com | Como |
|---|---|---|---|
| EDGE | 6 talhões (Temperatura, Umidade, IS) | gateway | socket: o gateway pede, o talhão responde |
| EDGE | 2 gateways | talhões e Serviço de Média | socket e gRPC |
| EDGE | Serviço de Média | — | gRPC: devolve a média móvel de cada talhão |
| FOG | FOG | gateways, Serviço de Anomalias, Intermediário | socket, gRPC e Kafka (publica) |
| FOG | Serviço de Anomalias | Atuadores | gRPC (recebe da FOG) e socket (aciona os atuadores) |
| Atuadores | irrigação, nebulização, sombreamento | — | socket: recebem o que deve ficar ligado |
| FOG | Intermediário (Kafka) | FOG e Ingestão | Kafka, publish/subscribe |
| CLOUD | Ingestão de Eventos | Intermediário e Persistência | Kafka (assina) e grava no arquivo |
| CLOUD | Persistência | — | arquivo `dados/eventos.jsonl`, um evento por linha |
| CLOUD | API | Persistência e Dashboard | HTTP: `/api/talhoes`, `/api/alertas` |
| CLOUD | Dashboard Web (PC e celular) | API | página que pede os dados a cada 3 s |

```
 Talhões ◄─socket─ Gateway ─gRPC─► Serviço de Média
                     ▲
                     │ socket
                    FOG ─gRPC─► Serviço de Anomalias ─socket─► Atuadores
                     │
                     │ Kafka (publica)
                     ▼
               Intermediário ─Kafka (assina)─► Ingestão ─► Persistência ◄─ API ◄─HTTP─ Dashboard
```

## O que ficou mais simples que na Parte 02

- **3 regras, uma por atuador:** umidade abaixo de 30 % liga a irrigação; temperatura acima de 35 °C liga a nebulização; IS acima de 1000 W/m² liga o sombreamento.
- **3 cenários de clima:** `normal`, `seca` (liga a irrigação) e `calor` (liga nebulização e sombreamento).
- **Um comando sobe várias máquinas no mesmo PC:** `npm start -- m5 m6 m7`.

## Operação sem internet

A legenda da Edge no diagrama diz "operação mesmo sem internet". Se a nuvem cair, talhões, gateways, FOG e atuadores continuam funcionando. O Kafka guarda os eventos e lembra até onde a nuvem já leu (o offset do grupo de consumidores), então ela continua de onde parou quando volta. Isso foi testado: um alerta disparado com a nuvem fora chegou 1 s depois que ela voltou.

## O que precisa no PC do Intermediário

O Kafka roda num container do **Docker** (que já traz o Java), na máquina `m6`. Esse PC precisa ter o Docker e o usuário precisa poder usá-lo (`docker ps` funciona sem erro). Na primeira vez o `npm start` baixa a imagem `apache/kafka:4.3.2`; dá para adiantar com `docker pull apache/kafka:4.3.2`.

## Rodar em um computador

```bash
cd parte-03
npm install
npm start
```

Abra o dashboard em http://127.0.0.1:8080. Digite `G1-T01 seca` no terminal: em uns 30 s a FOG mostra o gatilho, os atuadores ligam a irrigação e o talhão fica vermelho no dashboard. Para voltar, digite `G1-T01 normal`.

## Rodar em 5 PCs

| PC | Comando | O que roda |
|---|---|---|
| PC 1 | `npm start -- m1` | talhões do G1 |
| PC 2 | `npm start -- m2` | gateway G1 |
| PC 3 | `npm start -- m3` | talhões do G2 |
| PC 4 | `npm start -- m4` | gateway G2 |
| PC 5, terminal 1 | `npm start -- m5 m6` | Serviço de Média, FOG, Anomalias, Atuadores e Intermediário |
| PC 5, terminal 2 | `npm start -- m7` | Nuvem: Ingestão, API e Dashboard |

A nuvem fica num terminal separado para dar para derrubá-la (Ctrl+C) na demonstração sem parar a FOG. Se preferir um terminal só: `npm start -- m5 m6 m7`.

Antes, em cada PC: `npm install`, depois `npm run ip` para anotar o IP. Em seguida cole em todos os PCs o mesmo comando com os IPs, na ordem PC 1 → PC 5:

```bash
npm run configurar -- IP_PC1 IP_PC2 IP_PC3 IP_PC4 IP_PC5
```

Com 6 ou 7 PCs, acrescente os IPs: o 6º PC fica com a FOG (`m6`) e o 7º com a Nuvem (`m7`).

`npm run verificar` testa os 13 servidores. O dashboard fica em `http://IP_DA_NUVEM:8080`, inclusive no celular ligado à mesma rede.

## Rodar em 9 PCs (um componente por PC)

Com 9 IPs o `configurar` coloca cada componente num PC, na ordem das camadas:

```bash
npm run configurar -- IP_PC1 IP_PC2 IP_PC3 IP_PC4 IP_PC5 IP_PC6 IP_PC7 IP_PC8 IP_PC9
```

| PC | Comando | Camada | O que roda |
|---|---|---|---|
| PC 1 | `npm start -- m1` | Edge | Talhões (os 6 sensores) |
| PC 2 | `npm start -- m2` | Edge | Gateways G1 e G2 |
| PC 3 | `npm start -- m3` | Edge | micro-cálculo: Serviço de Média |
| PC 4 | `npm start -- m4` | Fog | Servidor local: FOG |
| PC 5 | `npm start -- m5` | Fog | micro-anomalias: Serviço de Anomalias |
| PC 6 | `npm start -- m6` | Fog | Atuadores |
| PC 7 | `npm start -- m7` | Fog | Intermediário (Kafka, precisa do Docker) |
| PC 8 | `npm start -- m8` | Cloud | Ingestão, persistência e API |
| PC 9 | navegador | Cloud | Dashboard em `http://IP_PC8:8080` |

Ingestão e API ficam no mesmo PC porque a API lê o arquivo que a Ingestão grava. Os cenários (`G1-T01 seca`, `G2-T02 calor`...) são digitados no PC 1, onde estão todos os talhões.

## Portas

| Porta | Quem |
|---|---|
| 4101–4103, 4201–4203 | talhões |
| 4501, 4502 | gateways (para a FOG) |
| 4300 | Serviço de Média (gRPC) |
| 4400 | Serviço de Anomalias (gRPC) |
| 4600 | Atuadores |
| 9092 | Intermediário (Kafka, porta padrão) |
| 8080 | API e Dashboard (HTTP) |

## Arquivos novos em relação à Parte 02

| Arquivo | O que faz |
|---|---|
| [src/atuadores.ts](src/atuadores.ts) | Servidor socket dos atuadores; registra o que liga e desliga |
| [src/intermediario.ts](src/intermediario.ts) | Sobe o Kafka num container do Docker e cria os tópicos |
| [src/kafka.ts](src/kafka.ts) | Cliente do Kafka (`kafkajs`) usado pela FOG e pela Ingestão |
| [src/ingestao.ts](src/ingestao.ts) | Consumidor Kafka: assina os tópicos e grava os eventos |
| [src/persistencia.ts](src/persistencia.ts) | Grava e lê o arquivo de eventos |
| [src/api.ts](src/api.ts) | API HTTP e entrega do dashboard |
| [dashboard/index.html](dashboard/index.html) | Dashboard Web |

Também mudaram: [src/regras.ts](src/regras.ts) (cada regra tem um atuador), [src/servico-anomalias.ts](src/servico-anomalias.ts) (aciona os atuadores) e [src/fog.ts](src/fog.ts) (publica no Intermediário).
