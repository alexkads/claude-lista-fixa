# lista-fixa: regras para quem mexer

Mod do Claude Code (hooks em `hooks/register.tsx`, testes em `hooks/lista.test.tsx`). O porquê de cada escolha está em [docs/decisoes.md](docs/decisoes.md). Leia a decisão antes de mudar o ponto que ela cobre. O estado do trabalho em andamento (cockpit no RavenRS, PRs em espera, próximos passos) está em [docs/onde-paramos.md](docs/onde-paramos.md).

## Invariantes: não quebre

1. **A lista não aparece no chat do app** (decisão D1). O Claude não pode ver o `mcp__ccd_turn__update_plan` enquanto o lugar for `painel`. Quem garante isso é o hook `tool.list` mais a função `ferramentasNoLugar`. Não troque por "esconder a linha" (`ui.render` no `ToolUse`) nem por "responder sem `next`": as duas coisas foram testadas ao vivo e **não** tiram o cartão.
2. **O nome da ferramenta é `mcp__lista-fixa__lista`.** O motor monta esse nome a partir do `name` em `.claude-plugin/plugin.json` (`lista-fixa`) e do nome registrado (`lista`). Renomear o plugin muda a ferramenta e quebra a constante `LISTA`, o filtro do `tool.list` e a seção do prompt.
3. **A ferramenta do mod tem a mesma forma do `update_plan`:** `items`, `scope`, `advance`, `done` e `start`. Se o app mudar o `update_plan`, mude juntos o `ESQUEMA`, a `aplicar` e a `DESCRICAO`.
4. **Fora do app, nada muda.** Sem `update_plan` na lista (terminal, VS Code), a ferramenta do mod sai e o painel não abre.
5. **Nada prende a sessão.**
   - O hook `tool.list` tem `.catch` que devolve `next(e)`.
   - A ferramenta do mod tem `.catch` que responde `Plan updated.`.
   - Os hooks de `tool.call` em ferramentas do app sempre devolvem o `ran` do `next`, sem alterar nada.
6. **`/lista chat` precisa continuar funcionando.** Ela é a saída de emergência. O hook `tool.call` do `update_plan` existe para ela e para conversas antigas: não o apague.
7. **A seção do prompt (`lista-fixa:lista`) só entra quando a ferramenta do mod está presente e o `update_plan` não.**
8. **Estado salvo:** mudou a forma de um `atom` (`lista`, `trabalhos`, …)? Troque o `shape` dele (por exemplo `lista-2` → `lista-3`). Prefira guardar o dado novo num `atom` à parte, como `trabalhos` fez.
9. **O cartão do segundo plano nunca mente sobre a saída** (D5). Uma saída retida por `| tail`, `| sort` ou `| wc` é avisada, e as linhas de comandos anteriores da cadeia não aparecem como se fossem do comando.
10. **Saúde da sessão** (D6):
    - os dados vêm do `session.measure`, sem relógio consultando `$.session.usage()`;
    - só o pior aviso ganha cartão;
    - o toast de contexto sai uma vez por subida acima de 80%;
    - as faixas (60/80 no contexto, 80/95 nos limites, 60/30 GB no disco) estão em `hooks/saude.tsx` e nos testes: mude os dois juntos.
11. **O mod roda só dois processos**, sempre com tempo limite:
    - `df -k`, só leitura, a cada 5 min;
    - `open -a "Lista Fixa Cockpit"`, **só quando a pessoa clica** no botão Cockpit (D8). O mod nunca abre o app sozinho.

    Qualquer outro processo é decisão nova: registre em `docs/decisoes.md` e no README.
12. **O modelo escolhido vale em todos os estados**, inclusive com a lista concluída: cada modelo desenha a própria versão concluída (`resumoConcluida` mais o corpo do modelo). Um desenho único para a lista concluída faz a troca de modelo parecer quebrada. O teste "lista concluída: cada modelo continua com o próprio desenho" prende isso.
13. **O cockpit (D7) só recebe um arquivo.** O mod grava `~/.claude/lista-fixa/cockpit/<sessão>.json` quando algo muda, mais o `atual.json` com o id da sessão **que está na tela** (gravado no `session.attach` do desktop e no clique do Cockpit, nunca a cada mudança), e nunca abre o app nem o servidor. O botão **Cockpit ↗** abre o app nativo com `--sessao <id>` (D8), e o menu `⋯` guarda o link do cockpit no navegador com `?sessao=<id>`. Mudou a forma do JSON? Suba `VERSAO_COCKPIT` em `hooks/cockpit.ts` e a `VERSAO` do app no RavenRS juntas.

## Antes de abrir um PR

```bash
claude plugin test .
claude plugin validate .
```

- Todos os testes passam. Mudou comportamento? Escreva o teste que o prende.
- `validate` passa. O único aviso aceito hoje é `gating hook without .catch: prompt.submit`, que já existia.
- **Tipos:** o `tsc -p .` usa tipos gerados na máquina, que uma sessão de CLI com `--plugin-dir` deixa sem as ferramentas do app. Para checar de verdade, faça um `tsconfig` fora do repositório:
  - `include` aponta para o `claude-code.d.ts` atual do guia de mods (em `/private/tmp/claude-501/bundled-skills/<versão>/<hash>/plugin-authoring/types/`), mais `.claude-plugin/types/claude-code-tools`, `hooks/register.tsx` e `types`;
  - `compilerOptions` vêm do cabeçalho desse arquivo.

  O `main` passa sem erro nessa checagem, e o seu branch tem de passar também.
- **Mudou ferramenta, prompt, `tool.list` ou o painel?** Rode o [roteiro de teste ao vivo](docs/teste-ao-vivo.md). Os testes automáticos não veem o app desktop.
- **Suba a versão** em `.claude-plugin/plugin.json`: comportamento novo sobe a versão menor, correção sobe a de correção. Sem versão nova, quem já instalou não recebe a mudança.
- **README:** mantenha atualizados "O que o mod faz e não faz" e "In English". Eles são o que um usuário lê antes de instalar.

## Depois do merge

```bash
claude plugin marketplace update claude-lista-fixa
claude plugin update lista-fixa@claude-lista-fixa
```

- Sessões já abertas continuam com a versão antiga na memória até serem reiniciadas.
- Versões antigas em `~/.claude/plugins/cache/claude-lista-fixa/lista-fixa/` podem ser apagadas depois de conferir com `lsof +D` que nenhum processo as usa.

## Testar ao vivo sem publicar

Copie o mod para a pasta de mods da sessão (`~/.claude/dev-mods/<id-da-sessão>/lista-fixa`, sem `.git` e sem `.claude-plugin/types`). Ele carrega quando o turno acabar e recarrega a cada edição. Apague a cópia ao terminar.
