# lista-fixa

Mod do Claude Code que põe a lista de atividades do turno num painel fixo à direita da conversa, no app desktop do Claude, **no lugar** do cartão que o app desenha embaixo da última mensagem. O painel não encolhe quando o turno termina: ele sempre mostra a última lista enviada.

- Anel de progresso animado no topo; passo atual em destaque com um anel girando
- ✓ feito · ◐ em andamento · ◌ pendente (ícones em SVG animado no app; símbolos de texto no terminal)
- Cabeçalho com "3 de 5 · atualizada às 14:32" (vira "concluída" depois do `wrap_up`)
- Abre no primeiro `update_plan` e reabre a cada novo; `/lista` também abre o painel
- Minimizado, mostra só o placar e o passo atual

Como funciona: o Claude manda a lista pela ferramenta do mod, `mcp__lista-fixa__lista`, com os mesmos campos do `update_plan` do app (`items`, `scope`, `advance`, `done`, `start`). O mod reproduz a lista no estado da sessão, e o `mcp__ccd_turn__wrap_up` dá baixa em todos os passos.

## A lista sai do chat

O app desenha o cartão da lista a partir da própria chamada do `update_plan`: esconder a linha da ferramenta ou barrar a chamada não tira o cartão. Por isso o mod troca a ferramenta:

- um hook `tool.list` tira o `mcp__ccd_turn__update_plan` das ferramentas que o Claude vê, só onde ele existe (o app desktop);
- o mod registra `mcp__lista-fixa__lista` no lugar, com a mesma forma;
- um hook `prompt.compose` acrescenta ao prompt de sistema uma seção dizendo que, onde as instruções do app falam em `update_plan`, vale a ferramenta do mod.

Sem a chamada ao `update_plan`, o app não desenha cartão, e o painel fica sendo o único lugar da lista.

**O que se perde com isso:** o app não fica sabendo do plano. A lista não aparece no celular pelo Remote Control, e os botões que o app libera a partir do plano no quadro final (commit, PR) podem não aparecer.

**Para voltar ao jeito do app:** `/lista chat`. O `update_plan` volta e o cartão reaparece no chat, com o painel espelhando a lista como antes. `/lista painel` volta para o painel. A escolha fica guardada entre sessões e vale a partir do turno seguinte.

Numa conversa que já usou o `update_plan`, a troca vale a partir do turno seguinte ao carregamento do mod: a ferramenta antiga sai e a nova aparece. Se alguma falhar, as ferramentas da sessão voltam ao normal.

## Modelos do painel

O botão **⋯** no topo do painel abre um menu flutuante para escolher o modelo. A escolha fica guardada e vale para as próximas sessões.

| Modelo | Para quê |
| --- | --- |
| **Linha do tempo** (padrão) | Passos ligados por uma linha, o atual num cartão "Agora · há N min"; feitos recolhem quando passam de 3; rodapé com o próximo passo. |
| **Foco no agora** | Cartão grande com o anel de progresso e o passo atual; "A seguir" com os pendentes; feitos recolhíveis. |
| **Compacto** | Barra com um segmento por passo e lista numerada, densa, para planos longos. |

## Saúde da sessão

Embaixo do placar, uma faixa discreta mostra o **contexto**, os **limites de uso** (só quando o plano tem janela de 5 horas ou de 7 dias; o Ultra não tem), o **custo** da sessão e o **disco livre**, além do **ritmo** ("~7 min por passo · faltam ~14 min"). Quando algo passa do limite, o pior aviso ganha um cartão com o que fazer. Os outros viram pontos coloridos na faixa:

| Medida | Atenção (amarelo) | Crítico (vermelho) |
| --- | --- | --- |
| Contexto | 60% | 80%, com a sugestão `/compact foco no passo "…"` |
| Limites de 5h, 7 dias e gasto | 80% | 95%, com a hora em que reinicia |
| Disco livre | abaixo de 60 GB | abaixo de 30 GB |

Quando o contexto passa de 80%, um aviso flutuante aparece uma vez. **Saúde da sessão ▸** abre o detalhe, com contexto em tokens, as janelas com o reset, custo, disco e ritmo. No terminal e no painel minimizado, sai uma linha com o pior aviso.

A versão aparece no cabeçalho, ao lado do nome do modelo (`Linha do tempo · v0.5.0`), no fim do menu ⋯ e na resposta do `/lista`. Uma cópia de teste mostra `· teste`, e um `--plugin-dir` mostra `· pasta local`. Assim dá para saber se a atualização pegou.

Atalhos com o painel focado: `1`, `2`, `3` trocam o modelo e `m` abre o menu. Também dá para trocar com `/lista linha`, `/lista foco` ou `/lista compacto`. `/lista chat` e `/lista painel` dizem onde a lista fica (veja acima).

Em todos os modelos: quando o turno acabou com um passo em andamento, o painel diz **quem espera**: **Parada há N min / Aguardando sua resposta** só depois de um `AskUserQuestion`; **Em segundo plano** quando o turno abriu um `Monitor` ou um `Bash` com `run_in_background` (não é preciso responder); **Turno encerrado / Sem pergunta pendente** nos demais casos, **Concluída** com o tempo total depois do `wrap_up`, e uma versão curta quando o painel está minimizado.

**O que roda em segundo plano** aparece dentro do cartão do passo atual: a descrição do `Bash` ou do `Monitor`, há quanto tempo roda, o comando (`$ …`), as três últimas linhas da saída (sem cores e com a barra de progresso só no estado mais recente) e há quanto tempo a saída mexeu. A cada 10 s o painel relê o fim do arquivo de saída. Quando chega a notificação de fim, o trabalho fica marcado como **terminou**, **falhou** ou **foi parado**. No modelo Compacto, no terminal e no painel minimizado sai uma linha só.

Quando o comando manda a saída para outro lugar, o cartão diz isso em vez de parecer travado:

- **`> arquivo.log`** (ou `>>`, `&>`): o painel lê o fim desse log, e o rodapé diz `log arquivo.log atualizado há N min`. Um caminho relativo vale depois de um `cd /caminho/absoluto &&` no início do comando.
- **`| tail`, `| sort` ou `| wc`**: esses programas só escrevem quando o comando acaba. O rodapé diz `saída retida pelo | tail até o comando acabar`, e as linhas de comandos anteriores da cadeia não aparecem como se fossem dele. `| tail -f` repassa na hora e não conta.
- **`> /dev/null`**: `saída descartada em /dev/null`.

O painel não recebe clique com o botão direito do mouse: o app desktop não entrega esse evento a um mod. Por isso o menu abre no **⋯**.

## Cockpit de F1 numa janela do RavenRS

O painel do mod só pode usar os elementos do app. As telas ricas, desenhadas na GPU, ficam num app à parte feito com o [RavenRS](https://github.com/alexkads/RavenRS): `examples/lista-fixa-cockpit`.

- O mod grava o retrato da sessão em `~/.claude/lista-fixa/cockpit/<sessão>.json` a cada mudança (passos, contexto, custo, disco).
- O app lê essa pasta e mostra a sessão viva mais recente como um cockpit: volta, luzes de troca para o contexto, um circuito de partículas com um setor por passo, tempos por setor, combustível, ritmo, disco e o rádio do box.
- Abrir, no checkout do RavenRS:

```bash
cargo run --release --manifest-path examples/lista-fixa-cockpit/Cargo.toml
```

`--demo` mostra uma sessão de exemplo. O mod nunca abre o app sozinho.

- **Pelo painel:** o botão **Cockpit ↗** no cabeçalho (tecla `c`) abre o app nativo **Lista Fixa Cockpit** na sessão do painel (`open -a "Lista Fixa Cockpit" --args --sessao <id>`). Se ele já estiver aberto, vem para a frente e troca para a sessão do painel.
- **O cockpit acompanha a sessão que você vê:** ao trocar de sessão no app desktop, o mod da sessão que ganha a tela grava `~/.claude/lista-fixa/cockpit/atual.json`, e a janela do cockpit (e a página web sem `?sessao`) passa a mostrá-la. Para instalar o app em `/Applications`, use o `install.cmd` de `examples/lista-fixa-cockpit`, como os outros apps do RavenRS. Sem o app, o botão avisa e aponta o cockpit no navegador.

- **No Claude Desktop:** o mesmo cockpit roda no painel Browser, como WASM estático. Ele faz `fetch` do JSON da sessão a cada segundo, e **não há servidor próprio**: qualquer servidor de arquivos serve a pasta `web/` do build, e um link `web/cockpit` aponta para `~/.claude/lista-fixa/cockpit`.
  - O menu `⋯` do painel tem o link **Cockpit no navegador ↗**, que abre `http://localhost:4873/?sessao=<id>`, o cockpit da própria sessão. Sem `?sessao`, a página segue o `atual.json`, que o mod aponta para a sessão que está na tela. `?demo` mostra a sessão de exemplo.
  - O mod não sobe nem consulta o servidor. No macOS, um LaunchAgent o sobe no login e o reinicia se cair. Com o build em `~/.local/share/lista-fixa-cockpit/web`:

  ```bash
  ln -s ~/.claude/lista-fixa/cockpit ~/.local/share/lista-fixa-cockpit/web/cockpit
  ```

  Crie `~/Library/LaunchAgents/com.alexkads.lista-fixa-cockpit.plist` com `ProgramArguments` = `/usr/bin/python3 -m http.server 4873 --bind 127.0.0.1 --directory ~/.local/share/lista-fixa-cockpit/web` (caminhos por extenso), mais `RunAtLoad` e `KeepAlive`. Depois:

  ```bash
  launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/com.alexkads.lista-fixa-cockpit.plist
  ```

  Trocar a versão é só copiar o build novo para `web/`: o servidor estático não precisa reiniciar.

![Os 8 layouts do cockpit: Cockpit, Linha do tempo, Foco no agora, Compacto, Tempo, Painel de bordo, Checklist e Zen](docs/cockpit-layouts.png)

- **8 layouts**, trocados pela barra de ícones no topo ou pelas teclas 1 a 8: Cockpit, Linha do tempo, Foco no agora, Compacto, Tempo (Gantt), Painel de bordo, Checklist e Zen. A escolha fica guardada.
- **O circuito muda com a lista:** um setor por tarefa, do tamanho do tempo dela. Tarefas demoradas ou de risco (testar, validar, migrar, deploy, PR) viram chicanes e grampos.

## Onde funciona

No app desktop do Claude, aba Code: é lá que existe a ferramenta `update_plan`. No terminal, no VS Code e no celular o mod fica quieto e o painel não abre.

## O que o mod faz e não faz

- Lê as entradas das ferramentas `update_plan`, `wrap_up`, `Bash`, `Monitor`, `TaskStop` e `AskUserQuestion` da própria sessão.
- **Muda como o Claude trabalha num ponto:** no app desktop, tira o `update_plan` do alcance do Claude e oferece a ferramenta do mod no lugar, com uma seção no prompt de sistema dizendo isso. `/lista chat` desfaz.
- Guarda a lista no estado da sessão (`$.state`) e, entre sessões (`$.store`), só o modelo do painel e onde a lista fica.
- Lê o fim (4 KB) dos arquivos de saída dos comandos em segundo plano, e o log para onde um comando redirecionou a saída.
- **Escreve um arquivo por sessão** em `~/.claude/lista-fixa/cockpit/`, com a lista e a saúde da sessão, para o app do cockpit. Só grava quando algo muda.
- Lê o contexto, os limites de uso e o custo que o motor entrega depois de cada turno (`session.measure`).
- **Roda dois processos, e só eles:**
  - `df -k` no volume de dados, a cada 5 min, para medir o disco livre. Ele só lê e tem tempo limite de 5 s.
  - `open -a "Lista Fixa Cockpit"`, **só quando você clica** no botão Cockpit, para abrir o app nativo. O mod nunca o abre sozinho.
- Lê só a variável `HOME`, para achar a pasta do cockpit. Não acessa rede nem envia dados a lugar nenhum.
- Mostra no cabeçalho do painel um link para o cockpit web desta sessão (`http://localhost:4873/?sessao=<id>`). Quem abre a página é o app, quando você clica; o mod não consulta nem sobe o servidor.
- Grava também `~/.claude/lista-fixa/cockpit/atual.json`, só com o id da sessão que está na tela do app desktop, quando ela ganha a tela ou quando você clica em Cockpit. É o que faz o cockpit acompanhar a troca de sessão.
- Não muda permissões nem configurações do Claude.

## In English

Puts the turn's task list in a pane pinned on the right of the chat in the Claude desktop app, in place of the card the app draws under the last message, so it stays visible between replies and after the turn ends. Done, in-progress and pending steps get ✓, ◐ and ◌. In the desktop app the mod removes `mcp__ccd_turn__update_plan` from the model's tools (a `tool.list` hook), registers `mcp__lista-fixa__lista` with the same fields, and adds a system prompt section saying so; without an `update_plan` call the app draws no card. The cost: the app no longer knows the plan, so it is not shown over Remote Control and plan-based buttons may be missing. `/lista chat` brings the app's list back; `/lista painel` returns to the pane. Under the progress bar a session-health strip shows context fill, usage limits (only on plans with 5-hour or 7-day windows), session cost, free disk and pace; the worst warning gets a card with what to do (context ≥80% suggests `/compact` focused on the current step), and a toast fires once when context crosses 80%. It reads the session's own tool inputs, the tail of background commands' output files and the engine's `session.measure` figures, runs only `df -k` every 5 minutes for the disk (plus `open -a "Lista Fixa Cockpit"` when you click the pane's Cockpit button, never on its own), keeps state in the session, writes one JSON file per session to `~/.claude/lista-fixa/cockpit/` for the RavenRS cockpit app (`examples/lista-fixa-cockpit`: a GPU-drawn F1 cockpit window beside Claude; the same cockpit also runs as static WASM in the desktop app's Browser pane, fetching the session JSON every second from any static file server on `localhost:4873`; the pane header's "Cockpit ↗" button opens the native app on this session, the ⋯ menu keeps a link to this session's web cockpit, `?sessao=<id>`, and an `atual.json` pointer names the session on screen, written when the desktop app shows that session (`session.attach`) or on a Cockpit click, so the cockpit follows you between sessions), and makes no network calls. Outside the desktop app's Code tab there is no `update_plan`, so nothing is replaced and the pane never opens.

## Instalar

No prompt de uma sessão de terminal:

```
/plugin install lista-fixa --marketplace alexkads/claude-lista-fixa
```

Responda `y` para adicionar o marketplace e escolha o escopo (usuário, com Enter).

Do shell:

```bash
claude plugin install lista-fixa --marketplace alexkads/claude-lista-fixa
```

No app desktop, onde `/plugin` não roda: clique em + ao lado da caixa do prompt, depois Plugins, Add marketplace com `alexkads/claude-lista-fixa`, e então Add plugin.

Instalado no escopo de usuário a partir do terminal, o mod também carrega nas sessões locais da aba Code do app desktop.

## Testar

```bash
claude plugin validate .
claude plugin test .
```

Os testes automáticos não veem o app desktop. Antes de um PR que mexa na ferramenta da lista, no `tool.list`, no `prompt.compose` ou no painel, rode também o [roteiro de teste ao vivo](docs/teste-ao-vivo.md).

## Para quem for mexer

- [CLAUDE.md](CLAUDE.md): os invariantes que não podem quebrar, o que checar antes do PR e o que fazer depois do merge.
- [docs/decisoes.md](docs/decisoes.md): por que o mod é como é, incluindo as tentativas que não funcionaram. Leia antes de mudar um ponto coberto por elas.
