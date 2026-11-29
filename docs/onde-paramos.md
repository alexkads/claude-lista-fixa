# Onde paramos

> Atualizado em 29/11/2026. Leia isto antes de retomar o trabalho do cockpit. O porquê de cada escolha está em [decisoes.md](decisoes.md) (D6 saúde, D7 cockpit).

## Pronto e em uso

- **lista-fixa 0.6.0** está no `main` (PR #10) e instalado (`lista-fixa@claude-lista-fixa`, ligado). Traz:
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

**Em espera, sem merge sem ok do Alex.** Cada um tem o rótulo e um comentário apontando para o #1165:

| PR | O quê | Fecha | Falta |
|---|---|---|---|
| #1138 | WindowOptions: janela companheira, sempre por cima | #1116 | rebase no master e um gate |
| #1139 | `background` e `grow` | #1125 | rebase no master e um gate |
| #1141 | SegmentedControl só com ícones | #1119 | rebase no master e um gate |
| #1142 | RadialBar empilhado | #1118 | rebase no master e um gate |
| #1145 | Tempo no `ZoomPanView` | #1127 | rebase no master e um gate |
| #1147 | ListItem (rascunho) | #1121 | terminar e passar no gate |

**Ainda não feito:**
- o que depende dos PRs em espera ainda é provisório no cockpit, marcado com a issue no código e no README: #1116, #1118, #1119, #1121 e #1125. A versão que já usa esses PRs está no branch `claude/cockpit-componentes-completo` do RavenRS, sem PR;
- as issues #1122 (densidade compacta), #1123 (tokens) e #1124 (tokens na pintura), ainda sem PR;
- a issue nova #1151 (uma nota por PR no CHANGELOG).

## Como ver

- **No Claude Desktop (painel Browser):** o servidor do cockpit web roda em `http://127.0.0.1:4873`.

  ```bash
  ~/.local/share/lista-fixa-cockpit/lista-fixa-cockpit-serve --serve 4873 --web ~/.local/share/lista-fixa-cockpit/web
  ```

  Ele não sobe sozinho depois de reiniciar o Mac.
- **Janela nativa:** no checkout do RavenRS, `cargo run --release --manifest-path examples/lista-fixa-cockpit/Cargo.toml` (`--demo` mostra a sessão de exemplo).
  O build em uso foi feito do master em 29/11 (com o #1169 e o #1130), e o log fica em `serve.log` na mesma pasta.
- **Desenhos:** Claude Design, projeto *lista-fixa · cockpit no RavenRS* (https://claude.ai/artifact/FvQsWnf6YLte8RtiwVu7T3), com as 8 telas reais de antes dos componentes definitivos.

## Próximos passos, em ordem

1. **Revisar e juntar os PRs em espera do RavenRS** na ordem do #1165 (o Alex decide quando).
2. **Trocar o que ainda é provisório no cockpit** pelos componentes desses PRs, a partir do branch `claude/cockpit-componentes-completo`.
3. **Refazer o build web** depois disso e trocar as 8 fotos no Claude Design.
4. **Rodar o [roteiro ao vivo](teste-ao-vivo.md)** da 0.6.0 numa sessão nova (até aqui só foi testado com a cópia de teste).
5. **Subir o servidor do cockpit no login** (LaunchAgent), se o Alex quiser.
6. **Disco:** chegou a 16 GB livres. Depois da limpeza ficou em 50 GB (29/11). Os targets dos slots do RavenRS continuam grandes e ficam por regra.

## Para retomar numa sessão nova

- Leia este arquivo, o [CLAUDE.md](../CLAUDE.md) e as decisões D6 e D7.
- No RavenRS, leia o Epic #1165 e a lista de PRs abertos (`gh pr list --repo alexkads/RavenRS`).
- Teste o mod com a cópia em dev-mods, como diz o CLAUDE.md. Lembre que duas cópias com o mesmo nome carregadas fazem os cliques irem para a errada.
