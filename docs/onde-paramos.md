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

### Estado dos PRs no RavenRS (todos em espera, sem merge sem ok do Alex)

| PR | O quê | Fecha |
|---|---|---|
| #1126 | O app do cockpit (8 layouts) | já está no master |
| #1130 | Cockpit web no navegador do Claude Desktop (`--serve`) | — |
| #1131 | Timeline: minutos e horas, caber na largura, previsto | #1117 |
| #1132 | ParticleField (estilo remix.run) | #1115 |
| #1134 | TrackMap: circuito, 3D, zoom, câmera no carro, recursos de corrida | #1120 |
| #1135 | LedBar: luzes de troca | #1114 |
| #1136 | Speedometer: velocímetro | #1133 |
| #1138 | WindowOptions: janela companheira, sempre por cima | #1116 |
| #1139 | `background` e `grow` | #1125 |
| #1141 | SegmentedControl só com ícones | #1119 |

O registro completo de dependências entre PRs, ordem de merge e estado de cada issue (#1114–#1127 e as abertas depois) fica no RavenRS, mantido pela sessão "Componentes do cockpit no RavenRS". Procure pelo Epic ou pela entrada em `docs/PROXIMAS-ETAPAS.md` de lá que cita o lista-fixa.

Ainda sem PR: #1118 (RadialBar empilhado), #1121 (ListItem), #1122 (densidade compacta), #1123 (tokens), #1124 (tokens na pintura) e #1127 (tempo no `ZoomPanView`). Confira no registro do RavenRS se alguma já entrou.

## Como ver

- **No Claude Desktop (painel Browser):** o servidor do cockpit web roda em `http://127.0.0.1:4873`.

  ```bash
  ~/.local/share/lista-fixa-cockpit/lista-fixa-cockpit-serve --serve 4873 --web ~/.local/share/lista-fixa-cockpit/web
  ```

  Ele não sobe sozinho depois de reiniciar o Mac.
- **Janela nativa:** no checkout do RavenRS, `cargo run --release --manifest-path examples/lista-fixa-cockpit/Cargo.toml` (`--demo` mostra a sessão de exemplo).
- **Desenhos:** Claude Design, projeto *lista-fixa · cockpit no RavenRS* (https://claude.ai/artifact/FvQsWnf6YLte8RtiwVu7T3), com as 8 telas reais de antes dos componentes definitivos.

## Próximos passos, em ordem

1. **Revisar e juntar os PRs do RavenRS** na ordem do registro de lá (o Alex decide quando).
2. **Juntar o PR que troca o provisório do cockpit** (`pista.rs`, `provisorio.rs`) pelos componentes definitivos, depois dos componentes.
3. **Republicar o cockpit web** com a versão nova e trocar as 8 fotos no Claude Design.
4. **Rodar o [roteiro ao vivo](teste-ao-vivo.md)** da 0.6.0 numa sessão nova (até aqui só foi testado com a cópia de teste).
5. **Subir o servidor do cockpit no login** (LaunchAgent), se o Alex quiser.
6. **Disco:** estava no limite crítico (16–21 GB livres). O `ravenrs-xcache` foi reduzido a 1 GB, e o `debug/incremental` dos slots do RavenRS foi marcado para sair quando eles pararem de compilar. Os targets dos slots continuam grandes e ficam por regra.

## Para retomar numa sessão nova

- Leia este arquivo, o [CLAUDE.md](../CLAUDE.md) e as decisões D6 e D7.
- No RavenRS, leia o registro do cockpit e a lista de PRs abertos (`gh pr list --repo alexkads/RavenRS`).
- Teste o mod com a cópia em dev-mods, como diz o CLAUDE.md. Lembre que duas cópias com o mesmo nome carregadas fazem os cliques irem para a errada.
