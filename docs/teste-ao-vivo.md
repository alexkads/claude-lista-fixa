# Roteiro de teste ao vivo

O que os testes automáticos não alcançam: o app desktop desenhando (ou não) o cartão, o painel na tela e as ferramentas que o motor entrega ao Claude. Rode este roteiro antes de um PR que mexa na ferramenta da lista, no `tool.list`, no `prompt.compose` ou no painel. Para carregar o mod sem publicar, use o trecho "Testar ao vivo sem publicar" do [CLAUDE.md](../CLAUDE.md).

Anote no PR o resultado de cada item.

## 1. A lista só no painel (D1)

Numa sessão da aba Code do app desktop, com o mod carregado:

- [ ] Peça uma tarefa de vários passos. O Claude usa `mcp__lista-fixa__lista`, e **não** `mcp__ccd_turn__update_plan`.
- [ ] **Nenhum cartão de lista aparece no chat** embaixo da mensagem.
- [ ] O painel à direita abre sozinho e mostra os passos, com o atual em destaque.
- [ ] Um `advance` move o passo atual no painel, e a resposta da ferramenta diz `Plan updated: step N of M is in progress.`.
- [ ] Com o `wrap_up`, o painel marca **Concluída**, e o quadro de próximo passo do app aparece.

Para confirmar quem respondeu: o app responde a um `advance` com o número do passo. Se aparecer só `Plan updated.` numa chamada ao `update_plan`, o app não a recebeu.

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

## 6. Quem espera (D3)

- [ ] Um turno que termina com uma pergunta (`AskUserQuestion`): **Aguardando sua resposta**.
- [ ] Um turno que termina com um passo aberto e nenhuma pergunta: **Turno encerrado · Sem pergunta pendente**.
