# Decisões do lista-fixa

Por que o mod é como é. Cada decisão traz o contexto, o que foi escolhido, o que foi tentado e não funcionou, e o que quebra se alguém desfizer. Antes de mudar qualquer ponto daqui, leia a decisão dele e rode o [roteiro de teste ao vivo](teste-ao-vivo.md).

As regras curtas, para quem vai mexer no código, estão no [CLAUDE.md](../CLAUDE.md).

---

## D1. A lista fica só no painel, e não também no chat (0.4.0)

**Contexto.** Até a 0.3.1, o painel espelhava o `update_plan`, e o app continuava desenhando o próprio cartão da lista embaixo da última mensagem. Enquanto o turno rodava, a lista aparecia duas vezes, e o painel parecia sobrar.

**Como o app desenha o cartão.** Foi descoberto testando, ao vivo, no app desktop, em 29/11/2026. O cartão sai da **chamada** `mcp__ccd_turn__update_plan` que o Claude faz, ou seja, do bloco `tool_use` gravado na conversa, antes de qualquer resposta. Não sai da linha da ferramenta no transcript, nem da resposta do servidor MCP do app.

**Tentativas que não funcionaram. Não tente de novo:**

| Tentativa | Como | Resultado |
| --- | --- | --- |
| A. Esconder a linha | hook `ui.render` em `{ component: 'ToolUse' }`, devolvendo um `Box` vazio quando `props.tool` é o `update_plan` | O cartão continuou no chat. Ele não é a linha da ferramenta. |
| B. Barrar a chamada | hook `tool.call` no `update_plan` respondendo `{ result }` **sem** `next(e)` | O app não recebeu a chamada: a resposta foi a do mod, "Plan updated.", e não a do app, "Plan updated: step 2 of 3 is in progress.". **Mesmo assim o cartão apareceu.** |

**Decisão.** O Claude não chama o `update_plan`. São três peças, todas em `hooks/register.tsx`:

1. Um hook **`tool.list`** tira `mcp__ccd_turn__update_plan` das ferramentas que o Claude vê. A regra está na função pura `ferramentasNoLugar`:
   - no app desktop (onde o `update_plan` existe) e com o lugar `painel`, sai o `update_plan`;
   - sem `update_plan` (terminal, VS Code) ou com o lugar `chat`, sai a ferramenta do mod, e nada muda.
2. Um **`$.tool.register`** no `session.start` cria `mcp__lista-fixa__lista`, com os mesmos campos do `update_plan`: `items`, `scope`, `advance`, `done` e `start`. O hook `tool.call` dela usa a mesma `aplicar` e responde no tom do app (`respostaDaLista`).
3. Um hook **`prompt.compose`** acrescenta a seção `lista-fixa:lista` no fim do prompt de sistema, só quando a ferramenta do mod está na lista e o `update_plan` não está. A seção diz que, onde as instruções do app falam em `update_plan`, vale a ferramenta do mod.

**Por que tirar a ferramenta, e não só instruir.** As instruções do app repetem várias vezes "use o `update_plan`". Uma instrução no prompt competiria com elas. Com a ferramenta fora da lista, a regra não depende de obediência. A seção no prompt só diz qual usar no lugar.

**Consequências aceitas:**
- O app não fica sabendo do plano. A lista não aparece no celular pelo Remote Control, e os botões que o app libera a partir do plano no quadro do `wrap_up` (commit, PR, verificar) podem não aparecer.
- O `wrap_up` continua indo para o app normalmente.

**Saída de emergência.** `/lista chat` põe o `update_plan` de volta. Ela grava `lugar = 'chat'` no `$.store` e chama `$.ui.invalidate('tool.list')`. `/lista painel` volta ao painel. A escolha vale a partir do turno seguinte e entre sessões.

**Falhas não podem prender a sessão:**
- `tool.list` tem `.catch(($, e, next) => next(e))`: se o hook falhar, ficam as ferramentas de sempre.
- A ferramenta do mod tem `.catch(() => ({ result: 'Plan updated.' }))`: um erro do painel nunca vira erro de ferramenta para o Claude.
- Se o mod for desligado ou descarregado, o motor devolve o `update_plan` na hora e tira a ferramenta do mod. Isso foi visto ao vivo.

**O que quebra se alguém desfizer:**
- **Remover o hook `tool.list`:** o Claude volta a chamar o `update_plan`, e o cartão volta ao chat. As duas ferramentas ficariam disponíveis ao mesmo tempo.
- **Remover o `prompt.compose`:** o Claude lê nas instruções do app um `update_plan` que não existe e pode ficar sem lista nenhuma.
- **Remover o hook `tool.call` do `update_plan`:** `/lista chat` deixa de espelhar no painel, e conversas antigas também.

---

## D2. O painel reproduz a lista a partir das entradas, não das respostas (0.1)

**Decisão.** `aplicar(passos, pedido, agora)` reproduz `items`, `advance`, `done` e `start` como o app faz, e carimba `inicio` e `fim` de cada passo. O `wrap_up` (`mcp__ccd_turn__wrap_up`) dá baixa em todos os passos e marca a lista como `encerrada`.

**Por quê.** A resposta do app ao `update_plan` é texto para o modelo, como "Plan updated: step 3 of 5…", e não um estado. A entrada é o único dado confiável. Desde a D1, ela também é a única que existe, porque o app nem recebe a chamada.

**Regressão a evitar.** Se o app mudar a semântica do `update_plan` (um campo novo, `advance` com outro sentido), `aplicar` e o `ESQUEMA` da ferramenta do mod precisam mudar juntos. O esquema da ferramenta do mod é uma cópia do do `update_plan`, e não é lido do app.

---

## D3. "Quem espera" quando o turno acaba com um passo aberto (PR #5)

**Decisão.** Quando o turno acaba, o cartão do passo atual diz quem está esperando:
- **Aguardando sua resposta:** só depois de um `AskUserQuestion`.
- **Em segundo plano:** depois de um `Monitor` ou de um `Bash` em segundo plano.
- **Turno encerrado / Sem pergunta pendente:** nos demais casos.

Os sinais `pergunta` e `fundo` valem pelo turno inteiro. Um `update_plan` depois do `Monitor` não os apaga, e o `turn.start` zera os dois.

**Regressão que motivou.** Antes, todo turno parado dizia "Aguardando sua resposta", mesmo quando ninguém tinha perguntado nada.

---

## D4. O cartão do segundo plano mostra o que está rodando (0.3.0)

**Decisões:**
- **Estado separado.** Os trabalhos ficam num `atom` próprio (`trabalhos`, `shape: 'trabalhos-1'`), fora de `lista`. Mudar a forma de `lista` invalida o estado salvo: aconteceu na troca da 0.1.x, e o teste "estado da 0.1.x é recusado sem erro" guarda isso.
- **De onde vem o arquivo de saída.** O caminho é tirado do texto que o modelo lê, "Output is being written to: …" (`arquivoDeSaida`). O campo `backgroundOutputPath` serve de reserva.
- **Leitura barata.** Só os últimos 4 KB são lidos, com `$.fs.stat` e um intervalo de bytes. Um log de 2 GB custa o mesmo que um pequeno.
- **Limpeza do texto.** Os códigos ANSI saem, e de cada linha com `\r` (barra de progresso) fica só o último pedaço (`ultimasLinhas`).
- **Atualização.** Com algo rodando, o painel redesenha a cada 10 s. Sem nada rodando, a cada 30 s.
- **Fim do trabalho.** Ele termina pela notificação `<task-notification>` (`tarefasEncerradas`) e pelo `TaskStop`.

---

## D5. A saída retida não pode parecer travamento (0.3.1)

**Contexto.** Rodando o `cargo xtask pr … 2>&1 | tail -40` da #1074 do RavenRS, o arquivo da tarefa ficou 30 min só com a linha de um `git diff --stat` anterior da cadeia. O cartão mostrava essa linha como se fosse do cargo, e "saída atualizada há N min" crescia sem parar.

**Decisão.** `destinoDaSaida(comando)` descobre para onde vai o stdout, e isso é calculado **na hora de desenhar**, a partir do comando guardado. O estado salvo não muda de forma.

| No comando | O cartão |
| --- | --- |
| `> log`, `>>`, `&>` (caminho absoluto; relativo depois de `cd /abs &&`; `$PWD/…`) | lê o fim do log e diz `log x.log atualizado há N min` |
| `\| tail`, `\| sort`, `\| wc` | diz `saída retida pelo \| tail até o comando acabar` e **esconde** as linhas do arquivo da tarefa, que são de comandos anteriores da cadeia |
| `> /dev/null` | `saída descartada em /dev/null` |
| `2> x`, `2>&1`, `\| tail -f`, `\| tee` | nada muda |

Se o log não existir ou não puder ser lido, o painel volta ao arquivo da tarefa.

---

## D6. Saúde da sessão no painel (0.5.0)

**Contexto.** O painel só mostrava a lista. Quem acompanha uma tarefa longa precisa saber também se o contexto está perto da compactação automática, se o limite de uso vai acabar e se o disco aguenta mais uma compilação. O desenho foi aprovado no Claude Design: o canvas "lista-fixa · painel com saúde da sessão" tem quatro pranchetas, para sessão calma, atenção, crítico e detalhe.

**Decisão.** O código fica em `hooks/saude.tsx`, com as funções puras e o desenho, e o `register.tsx` só faz a ligação.

- **Dados.** Contexto (`percent`, `tokens`, `window`), limites (`five_hour`, `seven_day`, `spend_limit`) e custo vêm do evento **`session.measure`**, que o motor dispara depois de cada turno sem custo. O mod não consulta `$.session.usage()`.
- **Disco.** É a única medida que o motor não entrega. O mod roda `df -k /System/Volumes/Data` (macOS), ou `df -k /` como reserva, com `$.process.run`, na abertura da sessão e a cada 5 min (30 tiques de 10 s). **Isso muda um princípio do mod, que antes não rodava processos.** O `df` só lê, não precisa de shell e tem tempo limite de 5 s.
- **Ritmo.** É a média dos passos feitos com início e fim. "Falta" soma os pendentes vezes a média, mais o que sobra do passo atual. Sem nenhum passo medido, não aparece nada.
- **Faixas:**

| Medida | Atenção | Crítico |
| --- | --- | --- |
| Contexto | 60% a 79% | 80% ou mais (a compactação automática chega perto de 90%) |
| Limites de 5h, 7 dias e gasto | 80% a 94% | 95% ou mais |
| Disco livre | abaixo de 60 GB (a regra de limpeza do Alex) | abaixo de 30 GB |

- **Hierarquia.** Só o pior aviso ganha cartão (`avisos(...)[0]`). Os outros viram pontos coloridos na faixa, para o painel não virar um painel de alarmes. Cada aviso traz a ação junto: no contexto crítico, a sugestão `/compact foco no passo "<passo atual>"`.
- **Aviso flutuante.** Quando o contexto passa de 80%, sai **um** toast. Ele só volta a aparecer depois que o contexto cair abaixo de 60% (`avisouContexto`).
- **Onde aparece:** nos três modelos, embaixo do placar; no painel concluído, só a faixa e o cartão; no minimizado e no terminal, uma linha com o pior aviso. O botão "Saúde da sessão ▸" abre o detalhe (`saudeAberta`).
- **Estado.** Fica nos `atom`s próprios `saude` (`saude-1`) e `saudeAberta` (`saude-aberta-1`), fora de `lista`.

**O que quebra se alguém desfizer:**
- **Ler `$.session.usage()` num relógio:** gasta à toa, porque o `session.measure` já empurra as medidas.
- **Mostrar todos os avisos como cartão:** o painel vira alarme, e o pior aviso se perde.
- **Tirar o limite do toast:** um aviso a cada turno acima de 80%.

---

## D7. O cockpit numa janela do RavenRS (0.6.0)

**Problema.** O Alex quis as telas do mod "no estilo RavenRS, com renderização pela GPU". A API de mods não deixa: o painel só aceita os elementos do app (Box, Text, Button, Svg, Progress…), o `Client` desenha com os mesmos elementos, e o `Shader` só vale no fundo da janela (`Backdrop`). Uma prova com o fundo desenhado pela GPU foi feita e descartada: trocar o fundo não era o pedido.

**Decisão.** As telas ricas vivem num **app nativo feito com o RavenRS** (`examples/lista-fixa-cockpit` no repositório do RavenRS), numa janela própria ao lado do Claude. O mod só alimenta esse app:

- A cada mudança da lista, da saúde ou do turno, e num tique de 10 s, o mod grava `~/.claude/lista-fixa/cockpit/<id-da-sessão>.json` (`hooks/cockpit.ts`, formato `versao: 1`).
- Só grava quando algo mudou além do horário (`textoSeMudou`). No `session.end`, grava `encerrada: true`.
- O mod **não abre nem roda** o app. O único processo continua sendo o `df -k` (invariante 11). O arquivo fica na pasta do usuário e não sai da máquina.
- O app lê a pasta numa thread, pega o retrato vivo mais recente e redesenha. O circuito e as luzes de troca são pintados a cada quadro na GPU.
- O painel do mod continua igual: é a reserva e funciona sem o app.

**O que quebra se alguém desfizer:**
- **Mudar a forma do JSON sem subir `VERSAO_COCKPIT`** (e `VERSAO` no app): o app lê lixo ou deixa de mostrar a sessão.
- **Gravar a cada redesenho:** escrita em disco sem parar. A comparação sem o horário evita isso.
- **O mod abrir o app:** vira um segundo processo, fora do invariante 11.

### Acréscimos na 0.7.0 e na 0.8.0: o cockpit web e o link

O cockpit também roda no painel Browser do Claude Desktop, como **WASM estático**. O cabeçalho do painel do mod tem o link **Cockpit ↗**, um `Link` ao lado do `⋯` em todos os modelos.

- **0.7.0:** o link abria `localhost:4873`. Um binário Rust (`servidor.rs`, `--serve`) servia a página e montava um `/sessao.json` a partir da pasta.
- **0.8.0:** o Alex achou que esse servidor não fazia sentido na arquitetura, e ele saiu. A ponte agora é **estática**: qualquer servidor de arquivos serve o `web/` do build, e um link simbólico `web/cockpit` aponta para esta pasta. O WASM faz `fetch` de `/cockpit/<sessão>.json` a cada segundo.
- **O link leva a sessão:** `?sessao=<id>` (`enderecoDaSessao` em `hooks/cockpit.ts`), para cada painel abrir o cockpit da própria sessão.
- **Sem `?sessao`, vale o `atual.json`:** o mod grava `atual.json` (`{"versao":1,"sessao":"<id>"}`) sempre que o retrato da sessão muda, e a página segue a última sessão que mudou.
- **`localhost`, não `127.0.0.1`.** No app desktop, um `Link` só vira link se o endereço for `https:` ou `http://localhost`. Qualquer outro é desenhado como texto, e o motor avisa.
- **O mod não sobe nem consulta o servidor.** Isso seria um segundo processo, fora do invariante 11. Um LaunchAgent fora do mod sobe o servidor estático no login.

**O que quebra se alguém desfizer:**
- **Tirar o `?sessao` do link:** com duas sessões abertas, o painel de uma abre o cockpit da outra.
- **Parar de gravar o `atual.json`:** a página aberta sem `?sessao` fica sem sessão.

---

## D8. O botão Cockpit abre o app nativo (0.9.0)

**Problema.** O link **Cockpit ↗** abria o cockpit web no painel Browser. O Alex achou melhor uma interface desktop: a janela nativa do RavenRS, desenhada pela GPU, sempre por cima e encostada à direita do Claude. Um `Link` não abre app (no desktop, só `https:` e `http://localhost` viram link), e o painel não desenha WASM.

**Decisão.** O botão **Cockpit ↗** (tecla `c`) roda `open -a "Lista Fixa Cockpit" --args --sessao <id>` (`comandoAbrirCockpit` em `hooks/cockpit.ts`, `abrirCockpit` em `hooks/register.tsx`).

- **É o segundo processo do mod**, e o invariante 11 foi ampliado para ele. Ele **só roda no clique**, com tempo limite de 10 s, e o mod nunca abre o app sozinho.
- **O `open` do macOS** abre o app ou o traz para a frente se já estiver aberto. O `--sessao` só vale quando o app abre.
- **O app** é instalado pelo `install.cmd` de `examples/lista-fixa-cockpit`, o mesmo instalador dos outros apps do RavenRS.
- **Sem o app** (ou fora do macOS), o `open` falha, e um aviso aponta o instalador e o cockpit no navegador. Esse link passou para o menu `⋯`.

**Acréscimo na 0.10.0: o cockpit segue a sessão na tela.** O `--sessao` só chega quando o app abre: com a janela aberta, o clique só a trazia para a frente na sessão antiga. Uma sonda mostrou que trocar de sessão no app desktop dispara `session.detach` na sessão que sai e `session.attach` (`surface: "desktop"`) na que entra.
- O `atual.json` passou a dizer **qual sessão está na tela**, e não a última que mudou. O mod o grava no `session.start` e no `session.attach` do desktop, e no clique do botão Cockpit, antes do `open`.
- Uma sessão trabalhando em segundo plano não grava o `atual.json`, então não toma o cockpit da que está aberta.
- O app nativo e a página web sem `?sessao` leem o `atual.json` a cada segundo e trocam de sessão quando ele muda.

**O que quebra se alguém desfizer:**
- **Gravar o `atual.json` a cada mudança da lista:** a sessão que trabalha em segundo plano rouba o cockpit da que está na tela.
- **Abrir o app sem clique** (no `session.start`, num tique): o mod passa a lançar janelas por conta própria, fora do D8.
- **Tirar o aviso de falha:** sem o app, o botão parece não fazer nada.

---

## Lições de ferramenta

- **Os tipos de MCP são gerados na máquina** (`.claude-plugin/types/claude-code-mcp/`, ignorado pelo git) pela última sessão que carregou o mod. Uma sessão de CLI aberta com `--plugin-dir` os regera **sem** as ferramentas `mcp__ccd_turn__*` do app. Aí o `tsc -p .` acusa erros falsos, e o `claude plugin validate` estoura 2048 MiB. Faça a checagem de tipos com os tipos que o motor grava para o guia de mods (veja o CLAUDE.md) e compare com o `main`.
- **O kit de testes não dispara `tool.list`**, que é uma operação do motor e não um evento. Por isso a regra está numa função pura (`ferramentasNoLugar`), e o hook só a aplica.
- **Um módulo de mod não aceita `import()` dinâmico.** Nos testes, use `import { … } from './register.js'`.
