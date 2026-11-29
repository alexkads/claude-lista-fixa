# Onde paramos

> Atualizado em 29/11/2026. Leia isto antes de retomar o trabalho do cockpit. O porquê de cada escolha está em [decisoes.md](decisoes.md) (D6 saúde, D7 cockpit).

## Pronto e em uso

- **lista-fixa 0.10.0:** o cockpit acompanha a sessão que está na tela do app desktop (`atual.json` gravado no `session.attach` e no clique). Antes, a **0.9.0:** o botão **Cockpit ↗** abre o app nativo **Lista Fixa Cockpit** na sessão do painel (D8), e o cockpit no navegador ficou no menu `⋯`. Antes, a **0.8.0**: o link **Cockpit ↗** no cabeçalho do painel abre o cockpit web da própria sessão (`?sessao=<id>`), e o mod grava o `atual.json`. O cockpit web é WASM estático, sem servidor próprio (D7). A **0.7.0** trouxe o primeiro link, e a **0.6.0** (PR #10) trouxe:
  - a saúde da sessão no painel (D6);
  - a versão no cabeçalho;
  - cada modelo com o próprio desenho quando a lista está concluída;
  - o **arquivo do cockpit** (D7): `~/.claude/lista-fixa/cockpit/<sessão>.json`, formato `versao: 1`, com os passos, a saúde e os trabalhos em segundo plano (cada um com o seu `passo`).
- **O mod só grava o arquivo**: não abre nem roda o app (invariantes 11 e 13 do [CLAUDE.md](../CLAUDE.md)).

## O cockpit no RavenRS

O painel do mod não pode desenhar pela GPU. Só aceita os elementos do app, e o `Shader` só vale no fundo da janela. Por isso as telas ricas vivem num app do RavenRS, `examples/lista-fixa-cockpit`, no repositório alexkads/RavenRS:

- **8 layouts:** Cockpit de F1, Linha do tempo, Foco, Compacto, Tempo, Painel de bordo, Checklist e Zen. Teclas 1 a 8; a escolha fica em `~/.claude/lista-fixa/cockpit-layout`.
- **O circuito é gerado pela lista:** um setor por tarefa, do tamanho do tempo dela; tarefas demoradas ou de risco viram chicanes.
- **Regra do dono:** 100% componentes e tokens do RavenRS. Qualquer falta ou melhoria vira issue completa no RavenRS.

### Estado no RavenRS

**O registro único do estado é o Epic [alexkads/RavenRS#1165](https://github.com/alexkads/RavenRS/issues/1165).** Ele guarda as dependências, a ordem de merge e a situação de cada issue. Comece por ele.

**Juntados no master em 29/11, com o ok do Alex:**

| PR | O quê | Fechou |
|---|---|---|
| #1126 | O app do cockpit (8 layouts) | — |
| #1135 | LedBar: luzes de troca | #1114 |
| #1132 | ParticleField (estilo remix.run) | #1115 |
| #1131 | Timeline: minutos e horas, caber na largura, previsto | #1117 |
| #1134 | TrackMap: circuito, 3D, zoom, câmera no carro, recursos de corrida | #1120 |
| #1136 | Speedometer: velocímetro | #1133 |
| #1169 | O cockpit usa os componentes definitivos e apaga `pista.rs` e `provisorio.rs` | — |
| #1130 | Cockpit web no navegador do Claude Desktop (`--serve`) | — |

#1131, #1134 e #1136 entraram num trem com um gate só (verde em 8m03s). O #1169 passou no gate em 0m58s e o #1130 em 2m30s; com eles, o build web do cockpit sai só do master (`1379696b9`).

**Juntados depois, também em 29/11:** o trem #1139 (`background`/`grow`, fecha #1125), #1138 (WindowOptions, #1116), #1141 (SegmentedControl só com ícones, #1119), #1142 (RadialBar empilhado, #1118), #1145 (tempo no ZoomPanView, #1127) e #1147 (ListItem, #1121), com um gate só (verde em 6m12s). O #1147 também corrigiu o livro do ParticleField, que estava quebrando os testes do ComponentBook no master desde o #1132. Por fim, o #1177 tirou os últimos contornos do cockpit (gate em 1m12s, merge `e0804fe23`).

**O cockpit está entregue: 100% componentes e tokens do RavenRS, sem nenhum provisório.**

**O que ficou para depois:**
- as issues #1122 (densidade compacta), #1123 (tokens) e #1124 (tokens na pintura), com o plano comentado em cada uma;
- a #1151 (uma nota por PR no CHANGELOG);
- uma issue nova sobre o gate: os testes globais do ComponentBook só rodam quando o livro muda, e por isso o ParticleField quebrou o master sem ninguém ver.

## Como ver

- **No Claude Desktop (painel Browser):** o servidor do cockpit web roda em `http://127.0.0.1:4873`.

  ```bash
  ~/.local/share/lista-fixa-cockpit/lista-fixa-cockpit-serve --serve 4873 --web ~/.local/share/lista-fixa-cockpit/web
  ```

  É um servidor de arquivos estático (`python3 -m http.server`) sob o LaunchAgent `com.alexkads.lista-fixa-cockpit` (em `~/Library/LaunchAgents`), que sobe no login e volta se cair. Ele serve `~/.local/share/lista-fixa-cockpit/web`, onde o link `web/cockpit` aponta para a pasta do mod. Para trocar a versão, basta copiar o build novo para `web/`. Não suba outro servidor à mão, porque o launchd já está com a porta.
- **Janela nativa:** no checkout do RavenRS, `cargo run --release --manifest-path examples/lista-fixa-cockpit/Cargo.toml` (`--demo` mostra a sessão de exemplo).
  O build em uso foi feito do master em 29/11 (`f1fa4f0e4`, já responsivo), e o log fica em `serve.log` na mesma pasta. Com `?demo` na URL aparece a sessão de exemplo.
- **Desenhos:** Claude Design, projeto *lista-fixa · cockpit no RavenRS* (https://claude.ai/artifact/FvQsWnf6YLte8RtiwVu7T3), com as 8 telas da versão final, tiradas de `?demo` em 29/11.

## Próximos passos, em ordem

1. **Rodar o [roteiro ao vivo](teste-ao-vivo.md)** da 0.10.0 numa sessão nova (até aqui só foi testado com a cópia de teste).
2. **Janela do cockpit cortando embaixo:** as duas partes ficaram em espera, a pedido do Alex.
   - **Distribuição pela altura**, issue RavenRS#1192. Medir a altura da janela e repartir os blocos: primeiro os mínimos, depois a pista e então os setores. É a que vem primeiro.
   - **Rolagem do corpo**, rascunho RavenRS#1191 (#1190), branch `claude/cockpit-rolagem`. O `ScrollView` já envolve os 8 layouts, com a barra fixa. Falta fazer passar o `tests/rolagem.rs` (com 20 passos em 400×600, o último setor ainda aparece sem rolar), tirar as linhas `DBG` e subir o app para 0.3.0.
3. **As issues que sobraram no RavenRS:** #1122, #1123, #1124, #1151, #1178 e #1179, na ordem do Epic #1165.
4. **Disco:** os targets dos slots do RavenRS ficam por regra. O do slot-a chegou a 56 GB com os builds de release e wasm, e um `cargo clean --release` ali liberaria parte disso, se o Alex quiser.

## Para retomar numa sessão nova

- Leia este arquivo, o [CLAUDE.md](../CLAUDE.md) e as decisões D6 e D7.
- No RavenRS, leia o Epic #1165 e a lista de PRs abertos (`gh pr list --repo alexkads/RavenRS`).
- Teste o mod com a cópia em dev-mods, como diz o CLAUDE.md. Lembre que duas cópias com o mesmo nome carregadas fazem os cliques irem para a errada.
