# Roteiro de teste ao vivo

O que os testes automáticos não alcançam: o app desktop desenhando (ou não) o cartão, o painel na tela e as ferramentas que o motor entrega ao Claude. Rode este roteiro antes de um PR que mexa na ferramenta da lista, no `tool.list`, no `prompt.compose` ou no painel. Para carregar o mod sem publicar, use o trecho "Testar ao vivo sem publicar" do [CLAUDE.md](../CLAUDE.md).

Anote no PR o resultado de cada item.

## 0. Qual cópia está carregada

- [ ] O cabeçalho do painel mostra a versão esperada ao lado do modelo: `v0.5.0` para a instalada, `v0.5.0 · teste` para a cópia da pasta de mods da sessão e `v0.5.0 · pasta local` para um `--plugin-dir`. O fim do menu ⋯ e a resposta do `/lista` mostram o mesmo.
- [ ] Com duas cópias do mod carregadas (a instalada e a de teste, ambas chamadas `lista-fixa`), **os cliques do painel podem ir para a cópia errada**. Desligue a instalada (`claude plugin disable lista-fixa@claude-lista-fixa`) **e reinicie a sessão** antes de testar botões, porque desligar não descarrega uma sessão já aberta. Religue no fim.

## 1. A lista só no painel (D1)

Numa sessão da aba Code do app desktop, com o mod carregado:

- [ ] Peça uma tarefa de vários passos. O Claude usa `mcp__lista-fixa__lista`, e **não** `mcp__ccd_turn__update_plan`.
- [ ] **Nenhum cartão de lista aparece no chat** embaixo da mensagem.
- [ ] O painel à direita abre sozinho e mostra os passos, com o atual em destaque.
- [ ] Um `advance` move o passo atual no painel, e a resposta da ferramenta diz `Plan updated: step N of M is in progress.`.
- [ ] Com o `wrap_up`, o painel marca **Concluída**, e o quadro de próximo passo do app aparece.

Para confirmar quem respondeu: o app responde a um `advance` com o número do passo. Se aparecer só `Plan updated.` numa chamada ao `update_plan`, o app não a recebeu.

- [ ] Com a lista **concluída**, troque entre os três modelos: cada um continua com o próprio desenho (Linha do tempo com todos os passos, Foco no agora com os feitos recolhidos, Compacto com a lista numerada e "concluída" no cabeçalho).

## 2. Saída de emergência

- [ ] `/lista chat` responde "A lista volta ao chat…". No turno seguinte, o Claude volta a ter o `update_plan`, **o cartão reaparece no chat**, e o painel continua espelhando a lista.
- [ ] `/lista painel` responde "A lista fica só no painel…". No turno seguinte, o cartão some de novo.
- [ ] Numa sessão nova, a última escolha continua valendo.

## 3. Fora do app

- [ ] Numa sessão de terminal (`claude`), a ferramenta `mcp__lista-fixa__lista` **não** existe, e o painel não abre.

## 4. Descarregar o mod

- [ ] Com o mod carregado pela pasta de mods da sessão, apague a cópia. O `update_plan` volta, e a ferramenta do mod some, sem erro.

## 5. Segundo plano (D4 e D5)

- [ ] `sleep 60; echo fim` em segundo plano: o cartão mostra **Em segundo plano**, o comando, as últimas linhas e "saída atualizada há N min".
- [ ] `… 2>&1 | tail -5` em segundo plano: o cartão diz "saída retida pelo | tail até o comando acabar" e não mostra linhas de comandos anteriores.
- [ ] `… > /caminho/absoluto/x.log 2>&1` em segundo plano: o cartão lê o fim do log e diz "log x.log atualizado há N min".
- [ ] Quando o comando termina, o cartão troca para ✓ **terminou** (ou ■ **falhou**).

## 6. Saúde da sessão (D6)

- [ ] Depois do primeiro turno, a faixa mostra o contexto, o custo e o disco, e os limites de uso só num plano com janela de 5h ou 7 dias (o Ultra não tem). Os números batem com o `/context`, o `/cost` e o `df -h /System/Volumes/Data`.
- [ ] Com o contexto entre 60% e 79%, aparece um cartão amarelo "Contexto em N%". Com 80% ou mais, o cartão fica vermelho, mostra a sugestão `/compact foco no passo "…"` e sai **um** aviso flutuante.
- [ ] Com o disco abaixo de 60 GB, o ponto amarelo aparece na faixa (e o cartão também, se ele for o pior aviso).
- [ ] **Saúde da sessão ▸** abre o detalhe, e **◂ Voltar à lista** volta.
- [ ] No terminal e no painel minimizado, aparece uma linha com o pior aviso.

## 7. Quem espera (D3)

- [ ] Um turno que termina com uma pergunta (`AskUserQuestion`): **Aguardando sua resposta**.
- [ ] Um turno que termina com um passo aberto e nenhuma pergunta: **Turno encerrado · Sem pergunta pendente**.

## 8. Cockpit no RavenRS (D7)

- [ ] Depois do primeiro `lista` da sessão, existe `~/.claude/lista-fixa/cockpit/<id-da-sessão>.json` com `"versao": 1` e os passos da lista.
- [ ] Um turno sem mudança na lista nem na saúde não regrava o arquivo (a data de modificação não muda).
- [ ] No checkout do RavenRS, `cargo run --release --manifest-path examples/lista-fixa-cockpit/Cargo.toml` mostra esta sessão: volta, circuito com um setor por passo, luzes de troca no nível do contexto.
- [ ] Avançar um passo na sessão muda o cockpit em menos de 1 s, e o carro passa para o setor seguinte.
- [ ] As teclas 1 a 8 trocam o layout, e o layout escolhido volta ao reabrir a janela.
- [ ] Ao sair da sessão (`/exit`), o arquivo fica com `"encerrada": true`, e o cockpit passa para outra sessão viva, se houver.
- [ ] Com **Lista Fixa Cockpit.app** instalado, o botão **Cockpit ↗** do cabeçalho (ou a tecla `c`) abre a janela nativa nesta sessão em cada modelo (1, 2 e 3). Com a janela já aberta em outra sessão, o clique a traz para a frente **e troca** para esta.
- [ ] Sem o app instalado, o clique mostra o aviso com o `install.cmd` e o "Cockpit no navegador".
- [ ] No menu `⋯`, **Cockpit no navegador ↗** abre `http://localhost:4873/?sessao=<id>` com esta sessão, mesmo com outra sessão mais recente aberta.
- [ ] Trocar de sessão no app desktop faz a janela do cockpit mostrar, em até 2 s, a sessão que ficou na tela. `atual.json` aponta para ela, e `http://localhost:4873/` sem `?sessao` acompanha.
- [ ] Uma sessão trabalhando em segundo plano não tira o cockpit da sessão que está na tela.
