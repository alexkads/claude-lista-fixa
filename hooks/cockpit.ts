// O retrato da sessão que a janela do cockpit (app RavenRS, fora do Claude Code)
// lê. O mod só escreve um arquivo JSON por sessão; nunca abre nem roda o app.
// Decisão D7 em docs/decisoes.md. Mudou a forma? Suba VERSAO_COCKPIT e o app junto.

import type { Lista, Saude, Trabalho } from '../types'

export const VERSAO_COCKPIT = 1

/**
 * Onde o servidor do cockpit web (`lista-fixa-cockpit --serve 4873`) responde. `localhost` e não
 * 127.0.0.1: no app desktop só `https:` ou `http://localhost` viram link. O painel só
 * mostra o link: quem abre é o app, e o mod não sobe nem consulta o servidor (invariante 11).
 */
export const ENDERECO_COCKPIT = 'http://localhost:4873'

/**
 * O cockpit web é estático: um servidor de arquivos qualquer serve a página e, em `/cockpit/`,
 * esta pasta. O WASM lê `/cockpit/<sessão>.json`; sem `?sessao`, lê antes o `atual.json`, que
 * aponta a última sessão que mudou.
 */
export const ARQUIVO_ATUAL = 'atual.json'

/** O conteúdo do `atual.json`: só a versão e o id da sessão. */
export const textoAtual = (sessao: string) => JSON.stringify({ versao: VERSAO_COCKPIT, sessao })

/** O app nativo do cockpit (RavenRS), instalado pelo `install.cmd` de `examples/lista-fixa-cockpit`. */
export const APP_COCKPIT = 'Lista Fixa Cockpit'

/**
 * O único comando que o botão Cockpit roda, e só quando clicado (D8): o `open` do macOS abre o
 * app, ou o traz para a frente se já estiver aberto, na sessão dada.
 */
export const comandoAbrirCockpit = (sessao: string | undefined) => [
  'open',
  '-a',
  APP_COCKPIT,
  ...(sessao ? ['--args', '--sessao', sessao] : []),
]

/** O link do painel, que abre o cockpit desta sessão e não o da última que mudou. */
export const enderecoDaSessao = (sessao: string | undefined) =>
  sessao ? `${ENDERECO_COCKPIT}/?sessao=${encodeURIComponent(sessao)}` : ENDERECO_COCKPIT

export type FotoPasso = {
  titulo: string
  situacao: 'feito' | 'agora' | 'pendente'
  inicio?: number
  fim?: number
}

export type FotoCockpit = {
  versao: number
  mod?: string
  sessao: string
  pasta: string
  /** ms em que o mod escreveu o arquivo */
  escrito: number
  /** a sessão acabou (session.end): o app pode deixar de mostrá-la */
  encerrada: boolean
  lista: {
    passos: FotoPasso[]
    comecou: number
    rodando: boolean
    concluida: boolean
    /** quem a sessão espera quando parada: uma máquina, o usuário ou nada */
    espera: 'fundo' | 'pergunta' | null
    paradaEm?: number
  }
  saude: {
    contexto: number | null
    tokens: number | null
    janela: number | null
    custo: number | null
    discoGB: number | null
    limites: { tipo: string; usado: number; renova?: string }[]
  }
  /** comandos em segundo plano e monitores; `passo` é o passo em andamento quando começaram */
  trabalhos: { descricao: string; comando?: string; passo?: string; inicio: number; fim?: number; estado?: string }[]
}

const SITUACAO = { completed: 'feito', in_progress: 'agora', pending: 'pendente' } as const

export const pastaDoCockpit = (home: string) => `${home.replace(/\/+$/, '')}/.claude/lista-fixa/cockpit`

export const fotoDoCockpit = (args: {
  sessao: string
  pasta: string
  mod?: string
  lista: Lista
  saude: Saude
  trabalhos: Trabalho[]
  encerrada?: boolean
  agora: number
}): FotoCockpit => {
  const { lista: l, saude: s } = args
  const passos = l.passos.map(p => ({
    titulo: p.content,
    situacao: SITUACAO[p.status],
    ...(p.inicio !== undefined ? { inicio: p.inicio } : {}),
    ...(p.fim !== undefined ? { fim: p.fim } : {}),
  }))
  return {
    versao: VERSAO_COCKPIT,
    ...(args.mod ? { mod: args.mod } : {}),
    sessao: args.sessao,
    pasta: args.pasta.split('/').filter(Boolean).pop() ?? args.pasta,
    escrito: args.agora,
    encerrada: args.encerrada === true,
    lista: {
      passos,
      comecou: l.comecou,
      rodando: l.rodando,
      concluida: l.encerrada || (passos.length > 0 && passos.every(p => p.situacao === 'feito')),
      espera: l.rodando ? null : l.fundo ? 'fundo' : l.pergunta ? 'pergunta' : null,
      ...(l.paradaEm !== undefined ? { paradaEm: l.paradaEm } : {}),
    },
    saude: {
      contexto: s.contexto?.percent ?? null,
      tokens: s.contexto?.tokens ?? null,
      janela: s.contexto?.window ?? null,
      custo: s.custo ?? null,
      discoGB: s.disco?.livreGB ?? null,
      limites: s.limites.map(x => ({ tipo: x.kind, usado: x.percentUsed, ...(x.resetsAt ? { renova: x.resetsAt } : {}) })),
    },
    trabalhos: args.trabalhos.slice(0, 8).map(t => ({
      descricao: t.descricao,
      ...(t.comando ? { comando: t.comando } : {}),
      ...(t.passo ? { passo: t.passo } : {}),
      inicio: t.inicio,
      ...(t.fim !== undefined ? { fim: t.fim } : {}),
      ...(t.estado ? { estado: t.estado } : {}),
    })),
  }
}

/** O texto a gravar, ou undefined quando nada mudou além do horário da escrita. */
export const textoSeMudou = (foto: FotoCockpit, anterior: string | undefined) => {
  const semHora = JSON.stringify({ ...foto, escrito: 0 })
  if (semHora === anterior) return undefined
  return { chave: semHora, texto: JSON.stringify(foto, null, 2) }
}
