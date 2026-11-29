import { atom, read, update } from 'claude-code'
import type { ElementTable, EngineInterface, Register } from 'claude-code'

import type { Lista, Modelo, Passo, Saude, Situacao, Trabalho } from '../types'

import {
  SAUDE_VAZIA,
  avisos,
  cartaoAviso,
  detalheSaude,
  discoLivreGB,
  faixaSaude,
  linhaSaude,
  nivelContexto,
  ritmo,
  textoRitmo,
} from './saude.js'
import type { Aviso, Ritmo } from './saude.js'
import { APP_COCKPIT, ARQUIVO_ATUAL, comandoAbrirCockpit, enderecoDaSessao, fotoDoCockpit, pastaDoCockpit, textoAtual, textoSeMudou } from './cockpit.js'

const PAINEL = 'lista-fixa'
const TITULO = 'Atividades'
const PLANO = 'mcp__ccd_turn__update_plan'
const FECHO = 'mcp__ccd_turn__wrap_up'
// A ferramenta do mod que toma o lugar do update_plan no app desktop.
// ⚠️ O motor monta este nome com o "name" de .claude-plugin/plugin.json
// (lista-fixa) e o nome registrado no session.start (lista): renomear um dos
// dois quebra o tool.list, o tool.call e o prompt. Ver CLAUDE.md, invariante 2.
const LISTA = 'mcp__lista-fixa__lista'

// Onde a lista aparece: no painel, com o update_plan fora do alcance do
// Claude (padrão), ou de volta no chat, como o app faz sozinho.
export type Lugar = 'painel' | 'chat'
let lugar: Lugar = 'painel'

// A versão e a cópia que está carregada, para saber se a atualização pegou.
let rotulo = ''

// 🔑 A janela do cockpit (app RavenRS) lê um JSON por sessão; o mod só o
// escreve, e só quando algo mudou (docs/decisoes.md, D7).
let arquivoCockpit: string | undefined
let atualCockpit: string | undefined
let chaveCockpit: string | undefined
async function gravarCockpit($: EngineInterface, encerrada = false) {
  try {
    if (arquivoCockpit === undefined) {
      const home = await $.env.get('HOME')
      if (!home) return
      arquivoCockpit = `${pastaDoCockpit(home)}/${await $.session.id()}.json`
      atualCockpit = `${pastaDoCockpit(home)}/${ARQUIVO_ATUAL}`
    }
    const [l, s, ts, pasta] = await Promise.all([read($, lista), read($, saude), read($, trabalhos), $.session.cwd()])
    if (l.passos.length === 0 && !encerrada) return
    const foto = fotoDoCockpit({
      sessao: arquivoCockpit.split('/').pop()?.replace(/\.json$/, '') ?? '',
      pasta,
      mod: rotulo || undefined,
      lista: l,
      saude: s,
      trabalhos: ts,
      encerrada,
      agora: Date.now(),
    })
    const novo = textoSeMudou(foto, chaveCockpit)
    if (novo === undefined) return
    await $.fs.write(arquivoCockpit, novo.texto)
    chaveCockpit = novo.chave
  } catch {
    // Sem HOME, sem disco ou sem permissão: o cockpit fica sem dados, o painel segue.
  }
}

// 🔑 O atual.json diz qual sessão está na tela, e o cockpit (app e web sem ?sessao) a segue.
// Grava quando a sessão ganha a tela do app desktop (session.start ou session.attach) e no
// clique do botão Cockpit; nunca quando a lista só muda, para uma sessão em segundo plano
// não tomar o cockpit da que está aberta (D8).
async function gravarAtual($: EngineInterface) {
  try {
    if (atualCockpit === undefined) {
      const home = await $.env.get('HOME')
      if (!home) return
      atualCockpit = `${pastaDoCockpit(home)}/${ARQUIVO_ATUAL}`
    }
    await $.fs.write(atualCockpit, textoAtual(await $.session.id()))
  } catch {
    // Sem HOME, sem disco ou sem permissão: o cockpit segue a sessão de antes.
  }
}

// 🔑 O botão Cockpit abre o app nativo (D8). É o único processo além do df, e só roda no
// clique: o mod nunca abre o app sozinho. Sem o app, um aviso aponta o instalador e o navegador.
export async function abrirCockpit($: EngineInterface, sessao: string | undefined) {
  const falhou = () =>
    $.ui.toast(
      `O app ${APP_COCKPIT} não abriu. Instale com o install.cmd de examples/lista-fixa-cockpit no RavenRS, ou use "Cockpit no navegador" no menu ⋯.`,
      { timeoutMs: 10000 },
    )
  // Com o app já aberto, o --sessao não chega; o atual.json faz a janela trocar.
  await gravarAtual($)
  try {
    const r = await $.process.run(comandoAbrirCockpit(sessao), { timeoutMs: 10000 })
    if (r.exitCode !== 0) falhou()
  } catch {
    falhou()
  }
}

// 🔑 "v0.5.0" para a cópia instalada, "· teste" para a da pasta de mods da
// sessão (dev-mods) e "· pasta local" para um --plugin-dir. Com duas cópias
// carregadas, é isto que diz qual delas desenha o painel.
export const rotuloVersao = (versao: string | undefined, raiz: string) => {
  if (!versao) return ''
  const origem = raiz.includes('/dev-mods/') ? ' · teste' : raiz.includes('/plugins/cache/') ? '' : ' · pasta local'
  return `v${versao}${origem}`
}

// ⚠️ Cópia da forma do update_plan do app (items, scope, advance, done, start).
// Se o app mudar o update_plan, mude junto este esquema, a aplicar e a
// DESCRICAO. Ver docs/decisoes.md, D2.
const ESQUEMA = {
  type: 'object',
  properties: {
    items: {
      type: 'array',
      description: 'The whole plan, in order (1-12 steps); replaces the previous list.',
      items: {
        type: 'object',
        properties: {
          content: { type: 'string' },
          status: { type: 'string', enum: ['pending', 'in_progress', 'completed'] },
        },
        required: ['content', 'status'],
      },
    },
    scope: { type: 'string', enum: ['first_task', 'continuation', 'new_task'] },
    advance: { type: 'boolean' },
    done: { type: 'array', items: { type: 'number' } },
    start: { type: 'number' },
  },
}

const DESCRICAO =
  'Keep the task list shown in the fixed panel beside the chat. It takes the place of mcp__ccd_turn__update_plan and works the same way: ' +
  'first call {"items": [...]} with the whole plan (short imperative steps, the current one "in_progress", the rest "pending") and a "scope"; ' +
  'then {"advance": true} alongside the call that starts the next step; out of order, {"done": [2], "start": 4} (1-based); ' +
  'a changed plan, {"items": [...]} again. Never spend a message on this tool alone.'

const INSTRUCAO =
  '# Task list in this session\n' +
  'The tool mcp__ccd_turn__update_plan is not available here: the lista-fixa mod replaced it with mcp__lista-fixa__lista, ' +
  'which takes the same fields (items, scope, advance, done, start) and follows the same rules. ' +
  'Wherever these instructions say to call update_plan, call mcp__lista-fixa__lista in exactly the same way and at the same moments, ' +
  'including advancing alongside wrap_up after the last step. The list is drawn in a fixed panel beside the chat, not under your message.'
const MODELOS: readonly Modelo[] = ['linha', 'foco', 'compacto']
const NOME: Record<Modelo, string> = {
  linha: 'Linha do tempo',
  foco: 'Foco no agora',
  compacto: 'Compacto',
}

const VAZIA: Lista = {
  passos: [],
  atualizada: 0,
  comecou: 0,
  encerrada: false,
  rodando: false,
}
// O shape muda quando os campos mudam: um valor da 0.1.x é recusado e o
// painel volta vazio até o próximo update_plan.
const lista = atom({ plugin: 'lista-fixa', key: 'lista' } as const, VAZIA, {
  shape: 'lista-2',
})
const modelo = atom({ plugin: 'lista-fixa', key: 'modelo' } as const, 'linha' as Modelo, {
  shape: 'modelo-1',
})
const menuAberto = atom({ plugin: 'lista-fixa', key: 'menuAberto' } as const, false, {
  shape: 'menu-1',
})
const feitosAbertos = atom({ plugin: 'lista-fixa', key: 'feitosAbertos' } as const, false, {
  shape: 'feitos-1',
})
// Os trabalhos em segundo plano da sessão, do mais novo ao mais velho.
const trabalhos = atom({ plugin: 'lista-fixa', key: 'trabalhos' } as const, [] as Trabalho[], {
  shape: 'trabalhos-1',
})
const MAX_TRABALHOS = 8

// A saúde da sessão (contexto, limites, custo, disco) e se o detalhe está aberto.
const saude = atom({ plugin: 'lista-fixa', key: 'saude' } as const, SAUDE_VAZIA, {
  shape: 'saude-1',
})
const saudeAberta = atom({ plugin: 'lista-fixa', key: 'saudeAberta' } as const, false, {
  shape: 'saude-aberta-1',
})

// 🔑 O disco é a única medida que o motor não entrega: o mod roda `df -k`
// no volume de dados (macOS) ou na raiz. Ver docs/decisoes.md, D6.
async function medirDisco($: EngineInterface) {
  for (const pasta of ['/System/Volumes/Data', '/']) {
    try {
      const r = await $.process.run(['df', '-k', pasta], { timeoutMs: 5000 })
      const gb = r.exitCode === 0 ? discoLivreGB(r.stdout) : undefined
      if (gb !== undefined) {
        await update($, saude, s => ({ ...s, disco: { livreGB: gb, medidoEm: Date.now() } }))
        return
      }
    } catch {
      // Sem df ou sem permissão: tenta a próxima pasta, e no fim fica sem disco.
    }
  }
}

type Pedido = {
  items?: unknown
  advance?: unknown
  done?: unknown
  start?: unknown
}

const situacao = (s: unknown): Situacao =>
  s === 'completed' || s === 'in_progress' ? s : 'pending'

const ehModelo = (s: unknown): s is Modelo =>
  typeof s === 'string' && (MODELOS as readonly string[]).includes(s)

// Reproduz o que o app faz com cada chamada de update_plan, anotando quando
// cada passo começou e terminou.
export const aplicar = (antes: Passo[], p: Pedido, agora = 0): Passo[] => {
  const carimbar = (x: Passo, status: Situacao): Passo => {
    if (x.status === status) return x
    if (status === 'in_progress') return { ...x, status, inicio: agora, fim: undefined }
    if (status === 'completed') return { ...x, status, fim: agora }
    return { ...x, status, inicio: undefined, fim: undefined }
  }
  if (Array.isArray(p.items)) {
    return p.items.map(i => {
      const o = (i ?? {}) as { content?: unknown; status?: unknown }
      const content = String(o.content ?? '')
      const status = situacao(o.status)
      const igual = antes.find(x => x.content === content)
      if (igual) return carimbar(igual, status)
      return status === 'in_progress' ? { content, status, inicio: agora } : { content, status }
    })
  }
  let passos = antes.map(x => ({ ...x }))
  const marcar = (i: number, status: Situacao) => {
    passos = passos.map((x, j) => (j === i ? carimbar(x, status) : x))
  }
  if (p.advance === true) {
    const atual = passos.findIndex(x => x.status === 'in_progress')
    if (atual >= 0) marcar(atual, 'completed')
    const depois = passos.findIndex((x, i) => i > atual && x.status === 'pending')
    const proximo = depois >= 0 ? depois : passos.findIndex(x => x.status === 'pending')
    if (proximo >= 0) marcar(proximo, 'in_progress')
  }
  if (Array.isArray(p.done)) {
    for (const n of p.done) if (typeof n === 'number') marcar(n - 1, 'completed')
  }
  if (typeof p.start === 'number') {
    const alvo = p.start - 1
    passos.forEach((x, j) => {
      if (j !== alvo && x.status === 'in_progress') marcar(j, 'pending')
    })
    marcar(alvo, 'in_progress')
  }
  return passos
}

const ABRIR = { id: PAINEL, title: TITULO }

const hora = (ms: number) => {
  if (!ms) return ''
  const d = new Date(ms)
  const dois = (n: number) => String(n).padStart(2, '0')
  return `${dois(d.getHours())}:${dois(d.getMinutes())}`
}

const duracao = (ms: number) => {
  const min = Math.max(0, Math.floor(ms / 60000))
  if (min < 1) return 'menos de 1 min'
  if (min < 60) return `${min} min`
  const h = Math.floor(min / 60)
  const resto = min % 60
  return resto ? `${h} h ${resto} min` : `${h} h`
}
const ha = (desde: number | undefined, agora: number) =>
  desde ? (agora - desde < 60000 ? 'agora há pouco' : `há ${duracao(agora - desde)}`) : ''

// 🔑 O turno acabou com um passo aberto. **Quem está esperando?** O painel só
// pode dizer "aguardando sua resposta" quando o turno terminou numa pergunta;
// um Monitor ou um Bash em segundo plano significa que a espera é de uma
// máquina, e sem nenhum dos dois o turno simplesmente acabou.
async function marcarEspera($: EngineInterface, campo: 'fundo' | 'pergunta') {
  await update($, lista, l => (l.passos.length ? { ...l, [campo]: true } : l)).catch(() => undefined)
}

// 🔑 O que o painel mostra de um trabalho em segundo plano: descrição, comando
// e o fim da saída. O id e o arquivo de saída vêm do resultado da chamada; o
// texto que o modelo lê diz "Output is being written to: <arquivo>".
export const arquivoDeSaida = (texto: string | undefined, r: { backgroundOutputPath?: unknown } = {}) => {
  if (typeof r.backgroundOutputPath === 'string' && r.backgroundOutputPath) return r.backgroundOutputPath
  const m = /Output is being written to:?\s*(\S+?)\.?(?:\s|$)/.exec(texto ?? '')
  return m ? m[1] : undefined
}

async function guardarTrabalho($: EngineInterface, t: Omit<Trabalho, 'passo'>) {
  const l = await read($, lista).catch(() => VAZIA)
  const passo = l.passos.find(x => x.status === 'in_progress')?.content
  await update($, trabalhos, ts => [{ ...t, passo }, ...ts.filter(x => x.id !== t.id)].slice(0, MAX_TRABALHOS)).catch(
    () => undefined,
  )
}

async function encerrarTrabalho($: EngineInterface, id: string, estado: string) {
  const agora = Date.now()
  await update($, trabalhos, ts =>
    ts.some(x => x.id === id && !x.fim) ? ts.map(x => (x.id === id && !x.fim ? { ...x, fim: agora, estado } : x)) : ts,
  ).catch(() => undefined)
}

// Uma notificação de tarefa traz <task-id> e <status> de cada tarefa que acabou.
export const tarefasEncerradas = (texto: string) => {
  const fora: { id: string; estado: string }[] = []
  const re = /<task-id>([^<]+)<\/task-id>[\s\S]*?<status>([^<]+)<\/status>/g
  for (let m = re.exec(texto); m; m = re.exec(texto)) fora.push({ id: (m[1] ?? '').trim(), estado: (m[2] ?? '').trim() })
  return fora
}

// Tira cores ANSI e, de cada linha, o que um \r de barra de progresso apagou.
export const ultimasLinhas = (texto: string, n = 3, largura = 90) =>
  texto
    .replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '')
    .split('\n')
    .map(x => x.split('\r').filter(p => p.trim() !== '').pop() ?? '')
    .map(x => x.replace(/\s+$/, ''))
    .filter(x => x.trim() !== '')
    .slice(-n)
    .map(x => (x.length > largura ? `${x.slice(0, largura - 1)}…` : x))

const curto = (s: string, largura = 80) => {
  const uma = s.replace(/\s+/g, ' ').trim()
  return uma.length > largura ? `${uma.slice(0, largura - 1)}…` : uma
}

// 🔑 Para onde vai a saída do comando. O arquivo da tarefa só recebe o que
// chega ao stdout do shell: um `> log` manda tudo para outro arquivo, e um
// `| tail` (ou sort, wc) segura tudo até o comando acabar. Sem saber disso, o
// cartão parece travado durante a rodada inteira.
export type Destino = {
  /** o arquivo para onde o stdout foi redirecionado, quando dá para achá-lo */
  log?: string
  /** quem segura a saída até o fim: `tail`, `sort`, `wc` ou `/dev/null` */
  retida?: string
}

export const destinoDaSaida = (comando: string | undefined): Destino => {
  if (!comando) return {}
  const cd = /^\s*cd\s+(?:"([^"]+)"|'([^']+)'|([^\s;&|]+))\s*(?:&&|;)/.exec(comando)
  const base = cd ? (cd[1] ?? cd[2] ?? cd[3]) : undefined
  const absoluto = (alvo: string) => {
    const semPwd = base ? alvo.replace(/^\$\{?PWD\}?(?=\/)/, base) : alvo
    if (semPwd.startsWith('/')) return semPwd
    return base?.startsWith('/') ? `${base.replace(/\/$/, '')}/${semPwd.replace(/^\.\//, '')}` : undefined
  }
  const destino: Destino = {}
  // stdout para arquivo: `> x`, `>> x`, `1> x`, `&> x`; não `2> x`, `>&2` nem `2>&1`.
  const re = /(?:^|[^0-9>&|<])(?:1|&)?>>?\s*(?!&)(?:"([^"]+)"|'([^']+)'|([^\s;&|<>()]+))/g
  for (let m = re.exec(comando); m; m = re.exec(comando)) {
    const alvo = m[1] ?? m[2] ?? m[3] ?? ''
    if (alvo === '/dev/null') {
      destino.retida ??= '/dev/null'
      continue
    }
    const log = absoluto(alvo)
    if (log) {
      destino.log = log
      break
    }
  }
  const pipe = /\|\s*(tail|sort|wc)\b([^|;&]*)/g
  for (let m = pipe.exec(comando); m; m = pipe.exec(comando)) {
    // `tail -f` repassa na hora; os outros só escrevem no fim.
    if (m[1] === 'tail' && /(?:^|\s)-[a-zA-Z]*[fF]/.test(m[2] ?? '')) continue
    destino.retida = m[1]
  }
  return destino
}

type Saida = { linhas: string[]; mexida?: number; log?: string; retida?: string }

async function lerArquivo($: EngineInterface, caminho: string) {
  const { size, mtimeMs } = await $.fs.stat(caminho)
  const offset = Math.max(0, size - 4096)
  const texto = size ? await $.fs.read(caminho, { offset, length: size - offset }) : ''
  return { linhas: ultimasLinhas(String(texto)), mexida: mtimeMs }
}

// Lê o log redirecionado quando ele existe; senão, o arquivo da tarefa.
async function lerSaida($: EngineInterface, t: Trabalho): Promise<Saida> {
  const { log, retida } = t.tipo === 'comando' ? destinoDaSaida(t.comando) : {}
  if (log) {
    try {
      return { ...(await lerArquivo($, log)), log }
    } catch {
      // O log ainda não existe ou não é legível: fica o arquivo da tarefa.
    }
  }
  // Com a saída retida, o que está no arquivo é de comandos anteriores da
  // cadeia (um `git diff --stat`, um `echo`), não do que está rodando.
  if (!t.saida || retida) return { linhas: [], retida }
  try {
    return { ...(await lerArquivo($, t.saida)), retida }
  } catch {
    return { linhas: [], retida }
  }
}

async function trocar($: EngineInterface, m: Modelo) {
  await update($, modelo, () => m)
  await update($, menuAberto, () => false)
  try {
    await $.store.set('modelo', m)
  } catch {
    // Sem store, a escolha vale só nesta sessão.
  }
}

// Aplica um update_plan (ou a ferramenta do mod) na lista do painel.
async function registrarPlano($: EngineInterface, pedido: Pedido): Promise<Lista> {
  try {
    const agora = Date.now()
    const l = await update($, lista, l => ({
      passos: aplicar(l.encerrada && Array.isArray(pedido.items) ? [] : l.passos, pedido, agora),
      atualizada: agora,
      comecou: Array.isArray(pedido.items) && (l.encerrada || !l.comecou) ? agora : l.comecou || agora,
      encerrada: false,
      rodando: true,
      paradaEm: undefined,
      // Os sinais de espera valem pelo turno inteiro: um update_plan depois
      // do Monitor não pode apagá-los.
      fundo: l.fundo,
      pergunta: l.pergunta,
    }))
    void $.ui.open(ABRIR)
    void gravarCockpit($)
    return l
  } catch {
    // O painel nunca derruba o update_plan.
    return read($, lista).catch(() => VAZIA)
  }
}

// Quem fica na lista de ferramentas: no app, com a lista no painel, sai o
// update_plan; sem update_plan (terminal, VS Code) ou com a lista de volta ao
// chat, sai a ferramenta do mod e nada muda.
export const ferramentasNoLugar = <T extends { name: string }>(ferramentas: readonly T[], onde: Lugar): T[] => {
  const temPlano = ferramentas.some(t => t.name === PLANO)
  const fora = !temPlano || onde !== 'painel' ? LISTA : PLANO
  return ferramentas.filter(t => t.name !== fora)
}

// O que o Claude lê de volta, no mesmo tom do update_plan do app.
export const respostaDaLista = (pedido: Pedido, l: Lista) => {
  const total = l.passos.length
  if (Array.isArray(pedido.items)) return `Plan shown (${total} steps) in the fixed panel beside the chat.`
  const i = l.passos.findIndex(x => x.status === 'in_progress')
  if (i >= 0) return `Plan updated: step ${i + 1} of ${total} is in progress.`
  return total && l.passos.every(x => x.status === 'completed') ? 'Plan updated: all steps completed.' : 'Plan updated.'
}

export const register: Register = on => {

  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'lista',
      description: 'Abre o painel de atividades; linha, foco ou compacto troca o modelo; chat ou painel diz onde a lista fica',
      argumentHint: '[linha|foco|compacto|chat|painel]',
    })
    try {
      const salvo = await $.store.get('lugar')
      if (salvo === 'chat' || salvo === 'painel') lugar = salvo
    } catch {
      // Sem store: a lista fica no painel.
    }
    try {
      const manifesto = JSON.parse(String(await $.fs.read(`${$.plugin.root}/.claude-plugin/plugin.json`))) as { version?: unknown }
      rotulo = rotuloVersao(typeof manifesto.version === 'string' ? manifesto.version : undefined, $.plugin.root)
    } catch {
      // Sem leitura do manifesto: o painel fica sem a versão.
    }
    // Registrada sempre; o hook de tool.list a tira onde o update_plan não existe.
    await $.tool.register({ name: 'lista', description: DESCRICAO, inputSchema: ESQUEMA, isDeferred: false }).catch(() => undefined)
    const r = await next(e)
    try {
      const salvo = await $.store.get('modelo')
      if (ehModelo(salvo)) await update($, modelo, () => salvo)
    } catch {
      // Sem store: fica o modelo padrão.
    }
    // Redesenha a cada 30 s para o "há N min" andar; com trabalho em segundo
    // plano rodando, a cada 10 s, para a saída acompanhar.
    let tique = 0
    void medirDisco($)
    $.clock.every(10000, () => {
      tique++
      if (tique % 30 === 0) void medirDisco($)
      void gravarCockpit($)
      void Promise.all([read($, lista), read($, trabalhos)]).then(([l, ts]) => {
        if (!l.passos.some(x => x.status === 'in_progress')) return
        if (ts.some(x => !x.fim) || tique % 3 === 0) $.ui.invalidate('ui.render')
      })
    })
    // Só abre de cara quando a sessão já tem lista (retomada ou recarga).
    // Onde não existe update_plan (terminal, VS Code) o painel nunca aparece.
    const l = await read($, lista)
    if (l.passos.length > 0) void $.ui.open(ABRIR)
    if (e.surface === 'desktop') void gravarAtual($)
    return r
  })

  // Trocar de sessão no app desktop solta esta sessão (detach) e prende a outra (attach): a
  // que ganha a tela passa a ser a do cockpit.
  on('session.attach', { surface: 'desktop' }, async ($, e, next) => {
    const r = await next(e)
    await gravarAtual($)
    return r
  }).catch(($, e, next) => next(e))

  on('command.run', { command: 'lista' }, async ($, e) => {
    const pedido = (e.args ?? '').trim().toLowerCase()
    if (pedido === 'chat' || pedido === 'painel') {
      lugar = pedido
      await $.store.set('lugar', pedido).catch(() => undefined)
      // A lista de ferramentas só é pedida de novo quando invalidada.
      $.ui.invalidate('tool.list')
      return {
        text:
          pedido === 'chat'
            ? 'A lista volta ao chat: o Claude usa o update_plan do app a partir do próximo turno.'
            : 'A lista fica só no painel: o Claude usa a ferramenta do mod a partir do próximo turno.',
      }
    }
    if (ehModelo(pedido)) await trocar($, pedido)
    await $.ui.open(ABRIR)
    return {
      text: ehModelo(pedido)
        ? `Painel de atividades no modelo ${NOME[pedido]}.${rotulo ? ` lista-fixa ${rotulo}.` : ''}`
        : `Painel de atividades aberto à direita.${rotulo ? ` lista-fixa ${rotulo}.` : ''}`,
    }
  })

  // A sessão acabou: o cockpit marca o arquivo, e o app deixa de mostrá-la.
  on('session.end', async ($, e, next) => {
    await gravarCockpit($, true)
    return next(e)
  }).catch(($, e, next) => next(e))

  on('turn.start', async ($, e, next) => {
    if (e.agentId === undefined) {
      await update($, lista, l => (l.passos.length ? { ...l, rodando: true, paradaEm: undefined, fundo: false, pergunta: false } : l)).catch(
        () => undefined,
      )
      void gravarCockpit($)
    }
    return next(e)
  })

  on('turn.complete', async ($, e, next) => {
    const r = await next(e)
    if (e.agentId === undefined) {
      await update($, lista, l =>
        l.passos.length ? { ...l, rodando: false, paradaEm: Date.now() } : l,
      ).catch(() => undefined)
      void gravarCockpit($)
    }
    return r
  })

  // ⚠️ Não apague: com /lista chat o Claude volta a usar o update_plan, e
  // conversas antigas ainda o chamam. O painel espelha a lista a partir daqui.
  on('tool.call', { tool: PLANO }, async ($, e, next) => {
    const ran = await next(e)
    if (e.agentId === undefined && ran.deny === undefined && (ran as { isError?: boolean }).isError !== true) {
      await registrarPlano($, e as unknown as Pedido)
    }
    return ran
  }).catch(($, e, next) => (next.called ? { result: {} } : next(e)))

  // 🔑 A ferramenta do mod no lugar do update_plan. O app desenha o cartão da
  // lista a partir da própria chamada do update_plan (barrar a resposta não
  // adianta); só some do chat se o Claude não chamar o update_plan.
  on('tool.call', { tool: LISTA }, async ($, e) => {
    if (e.agentId !== undefined) return { deny: 'A lista de atividades é da sessão principal.' }
    const l = await registrarPlano($, e as unknown as Pedido)
    return { result: respostaDaLista(e as unknown as Pedido, l) }
    // Um erro do painel nunca vira erro da ferramenta para o Claude.
  }).catch(() => ({ result: 'Plan updated.' }))

  // ⚠️ É isto que tira o cartão do chat (docs/decisoes.md, D1). Não troque por
  // esconder a linha (ui.render ToolUse) nem por responder ao update_plan sem
  // next(e): as duas coisas foram testadas ao vivo e o cartão continua.
  on('tool.list', async ($, e, next) => {
    const r = await next(e)
    if (r.deny !== undefined) return r
    return { value: ferramentasNoLugar(r.value, lugar) }
    // Se algo falhar aqui, a sessão fica com as ferramentas de sempre.
  }).catch(($, e, next) => next(e))

  // Contexto, limites e custo chegam prontos depois de cada turno. Ao passar
  // de 80% de contexto, um aviso flutuante uma vez só (zera abaixo de 60%).
  on('session.measure', async ($, e, next) => {
    const r = await next(e)
    {
      let avisar: number | undefined
      await update($, saude, s => {
        const p = e.context.percent
        const nivel = nivelContexto(p)
        if (nivel === 'critico' && !s.avisouContexto) avisar = p
        return {
          ...s,
          contexto: { percent: p, tokens: e.context.tokens, window: e.context.window },
          limites: e.rateLimits.map(l => ({ kind: l.kind, percentUsed: l.percentUsed, resetsAt: l.resetsAt })),
          custo: e.cost?.usd ?? s.custo,
          medidoEm: Date.now(),
          avisouContexto: nivel === 'critico' ? true : nivel === 'calmo' ? false : s.avisouContexto,
        }
      }).catch(() => undefined)
      void gravarCockpit($)
      if (avisar !== undefined) $.ui.toast(`Contexto em ${avisar}%: a compactação automática está perto. Veja o painel de atividades.`, { timeoutMs: 8000 })
    }
    return r
  })

  on('prompt.compose', async ($, e, next) => {
    const r = await next(e)
    if (!e.tools.includes(LISTA) || e.tools.includes(PLANO)) return r
    return { sections: [...r.sections, { id: 'lista-fixa:lista', text: INSTRUCAO, scope: 'session' as const }] }
  })

  // O wrap_up dá baixa na lista: tudo feito.
  on('tool.call', { tool: 'Monitor' }, async ($, e, next) => {
    const ran = await next(e)
    if (e.agentId === undefined && ran.deny === undefined) {
      await marcarEspera($, 'fundo')
      const r = (ran.result ?? {}) as { taskId?: unknown }
      const id = typeof r.taskId === 'string' && r.taskId ? r.taskId : `monitor-${Date.now()}`
      await guardarTrabalho($, {
        id,
        tipo: 'monitor',
        descricao: String(e.description ?? ''),
        comando: typeof e.command === 'string' ? e.command : e.ws?.url,
        inicio: Date.now(),
      })
    }
    return ran
  }).catch(($, e, next) => (next.called ? { result: {} } : next(e)))

  on('tool.call', { tool: 'Bash' }, async ($, e, next) => {
    const ran = await next(e)
    const r = (ran.result ?? {}) as { backgroundTaskId?: unknown; backgroundOutputPath?: unknown }
    const id = typeof r.backgroundTaskId === 'string' && r.backgroundTaskId ? r.backgroundTaskId : undefined
    // Também conta o comando que estourou o tempo e foi para o fundo sozinho.
    const emFundo = (e as unknown as { run_in_background?: unknown }).run_in_background === true || id !== undefined
    if (emFundo && e.agentId === undefined && ran.deny === undefined) {
      await marcarEspera($, 'fundo')
      await guardarTrabalho($, {
        id: id ?? `bash-${Date.now()}`,
        tipo: 'comando',
        descricao: String(e.description ?? ''),
        comando: String(e.command ?? ''),
        saida: arquivoDeSaida(ran.text, r),
        inicio: Date.now(),
      })
    }
    return ran
  }).catch(($, e, next) => (next.called ? { result: {} } : next(e)))

  on('tool.call', { tool: 'TaskStop' }, async ($, e, next) => {
    const ran = await next(e)
    const id = e.task_id ?? e.shell_id
    if (ran.deny === undefined && typeof id === 'string') await encerrarTrabalho($, id, 'stopped')
    return ran
  }).catch(($, e, next) => (next.called ? { result: {} } : next(e)))

  // A notificação de fim de tarefa chega como um prompt de origem própria.
  on('prompt.submit', async ($, e, next) => {
    try {
      const texto = String((e as { text?: unknown }).text ?? '')
      if (texto.includes('<task-id>')) for (const t of tarefasEncerradas(texto)) await encerrarTrabalho($, t.id, t.estado)
    } catch {
      // O painel nunca derruba um prompt.
    }
    return next(e)
  })

  on('tool.call', { tool: 'AskUserQuestion' }, async ($, e, next) => {
    const ran = await next(e)
    if (e.agentId === undefined && ran.deny === undefined) await marcarEspera($, 'pergunta')
    return ran
  }).catch(($, e, next) => (next.called ? { result: {} } : next(e)))

  on('tool.call', { tool: FECHO }, async ($, e, next) => {
    const ran = await next(e)
    if (e.agentId === undefined && ran.deny === undefined) {
      const agora = Date.now()
      await update($, lista, l =>
        l.passos.length === 0
          ? l
          : {
              ...l,
              passos: l.passos.map(x =>
                x.status === 'completed' ? x : { ...x, status: 'completed' as const, fim: agora },
              ),
              atualizada: agora,
              encerrada: true,
            },
      ).catch(() => undefined)
      void gravarCockpit($)
    }
    return ran
  }).catch(($, e, next) => (next.called ? { result: {} } : next(e)))

  on('ui.render', { component: 'Pane', requestId: PAINEL }, async ($, e) => {
    const ui = $.ui.resolve(e) as unknown as Elementos
    const { Box, Text } = ui
    const l = await read($, lista)
    const m = await read($, modelo)
    const aberto = await read($, menuAberto)
    const verFeitos = await read($, feitosAbertos)
    const s = await read($, saude).catch(() => SAUDE_VAZIA)
    const verSaude = await read($, saudeAberta).catch(() => false)
    const agora = Date.now()
    const total = l.passos.length
    const feitos = l.passos.filter(x => x.status === 'completed').length
    const atual = l.passos.find(x => x.status === 'in_progress')
    const parada = !l.rodando && !l.encerrada && atual !== undefined
    const ts = await read($, trabalhos).catch(() => [] as Trabalho[])
    // Os do passo atual; sem nenhum, os que ainda rodam (o passo pode ter mudado).
    const doPasso = atual ? ts.filter(x => x.passo === atual.content) : []
    const escolhidos = (doPasso.length ? doPasso : atual ? ts.filter(x => !x.fim) : []).slice(0, 2)
    const fundos: Fundo[] = await Promise.all(
      escolhidos.map(async t => ({ ...t, ...(t.fim ? { linhas: [] } : await lerSaida($, t)) })),
    )

    if (total === 0) {
      return (
        <Box flexDirection="column" alignItems="center" paddingY={2} gap={1}>
          {e.surface !== 'terminal' && <ui.Svg source={svgVazio()} alt="Lista vazia" width={40} height={40} isInteractive />}
          <Text dimColor>A lista aparece aqui quando o Claude começar uma tarefa.</Text>
        </Box>
      )
    }

    // Terminal: sem Svg nem menu, ficam os símbolos de texto.
    if (e.surface === 'terminal') {
      return (
        <Box flexDirection="column">
          <Text dimColor>
            {feitos} de {total} · {l.encerrada ? 'concluída' : parada ? 'parada' : 'atualizada'} às {hora(l.atualizada)}
            {rotulo ? ` · ${rotulo}` : ''}
          </Text>
          {(() => {
            const a = avisos(s, agora, atual?.content)[0]
            const t = linhaSaude(s, a)
            return t ? <Text color={a ? (a.nivel === 'critico' ? 'error' : 'warning') : 'subtle'}>{t}</Text> : undefined
          })()}
          <Text> </Text>
          {l.passos.map(x =>
            x.status === 'completed' ? (
              <Text color="success">✓ <Text dimColor>{x.content}</Text></Text>
            ) : x.status === 'in_progress' ? (
              <Box flexDirection="column">
                <Text color="claude" bold>◐ {x.content}</Text>
                {fundos.map(t => (
                  <Text dimColor>  {rotuloTrabalho(t, agora)}{t.linhas.length ? ` · ${t.linhas[t.linhas.length - 1]}` : ''}</Text>
                ))}
              </Box>
            ) : (
              <Text color="subtle">◌ {x.content}</Text>
            ),
          )}
        </Box>
      )
    }

    const espera = l.pergunta ? 'pergunta' : l.fundo ? 'fundo' : 'encerrado'
    const d: Dados = {
      l,
      total,
      feitos,
      atual,
      parada,
      espera,
      agora,
      verFeitos,
      fundos,
      saude: s,
      avisos: avisos(s, agora, atual?.content),
      ritmo: l.encerrada ? undefined : ritmo(l.passos, agora),
      abrirSaude: () => update($, saudeAberta, () => true),
    }

    if (e.props.placement === 'widget') return widget(ui, d)

    const corpo = verSaude
      ? detalheSaude(ui, s, d.ritmo, agora, () => update($, saudeAberta, () => false))
      : m === 'foco'
          ? foco(ui, d, $)
          : m === 'compacto'
            ? compacto(ui, d)
            : linha(ui, d, $)

    const { Button, Link } = ui
    const idSessao = await $.session.id().catch(() => undefined)
    return (
      <Box flexDirection="column">
        <Box flexDirection="row" justifyContent="space-between" alignItems="center" paddingX={1}>
          <Text size="caption" dimColor>
            {NOME[m]}
            {rotulo ? ` · ${rotulo}` : ''}
          </Text>
          <Box flexDirection="row" alignItems="center" gap={1}>
            <Button key="cockpit" hotkey="c" plain label="Cockpit ↗" onPress={() => abrirCockpit($, idSessao)} />
            <Button key="menu" hotkey="m" plain dimColor label="⋯" onPress={() => update($, menuAberto, x => !x)} />
          </Box>
        </Box>
        {MODELOS.map((x, i) => (
          <Box display="none">
            <Button key={`atalho-${x}`} hotkey={String(i + 1)} plain label={NOME[x]} onPress={() => trocar($, x)} />
          </Box>
        ))}
        {corpo}
        {aberto && (
          <Box
            key="menu-flutuante"
            position="absolute"
            top={2}
            right={1}
            flexDirection="column"
            gap={0}
            paddingX={1}
            paddingY={1}
            borderStyle="round"
            borderColor="subtle"
            backgroundColor="inverseText"
          >
            <Text size="caption" dimColor>Modelo do painel</Text>
            {MODELOS.map((x, i) => (
              <Button
                key={`modelo-${x}`}
                plain
                dimColor={x !== m}
                label={`${x === m ? '● ' : '○ '}${NOME[x]}  ${i + 1}`}
                onPress={() => trocar($, x)}
              />
            ))}
            <Text> </Text>
            <Button
              key="feitos"
              plain
              dimColor
              label={verFeitos ? 'Esconder passos feitos' : 'Mostrar passos feitos'}
              onPress={async () => {
                await update($, feitosAbertos, x => !x)
                await update($, menuAberto, () => false)
              }}
            />
            <Text size="caption">
              <Link href={enderecoDaSessao(idSessao)} label="Cockpit no navegador ↗" />
            </Text>
            <Button key="fechar" plain dimColor label="Fechar" onPress={() => update($, menuAberto, () => false)} />
            {rotulo && (
              <Text size="caption" dimColor>
                lista-fixa {rotulo}
              </Text>
            )}
          </Box>
        )}
      </Box>
    )
  })
}

// ---------------------------------------------------------------- desenho

type Elementos = ElementTable<'desktop'>
type Engine = EngineInterface

type Dados = {
  l: Lista
  total: number
  feitos: number
  atual: Passo | undefined
  parada: boolean
  /** quem o painel espera quando parada: o usuário, uma máquina ou ninguém */
  espera: 'pergunta' | 'fundo' | 'encerrado'
  agora: number
  verFeitos: boolean
  /** trabalhos em segundo plano do passo atual, com o fim da saída */
  fundos: Fundo[]
  /** contexto, limites, custo e disco */
  saude: Saude
  /** do pior para o mais leve; só o primeiro ganha cartão */
  avisos: Aviso[]
  ritmo: Ritmo | undefined
  abrirSaude: () => unknown
}

type Fundo = Trabalho & Saida

const ESTADO: Record<string, string> = {
  completed: 'terminou',
  failed: 'falhou',
  killed: 'foi interrompido',
  stopped: 'foi parado',
}

const rotuloTrabalho = (t: Trabalho, agora: number) => {
  const nome = t.descricao || (t.tipo === 'monitor' ? 'Monitor' : 'Comando')
  if (t.fim) return `${nome} · ${ESTADO[t.estado ?? ''] ?? t.estado ?? 'terminou'} ${ha(t.fim, agora)}`
  return `${nome} · rodando ${ha(t.inicio, agora)}`
}

const nomeDoArquivo = (caminho: string) => caminho.split('/').pop() || caminho

// A linha embaixo da saída diz de onde ela vem e se dá para confiar no "há N min".
export const rodapeSaida = (t: Saida, agora: number) => {
  if (t.log) return `log ${nomeDoArquivo(t.log)} atualizado ${ha(t.mexida, agora)}`
  if (t.retida === '/dev/null') return 'saída descartada em /dev/null'
  if (t.retida) return `saída retida pelo | ${t.retida} até o comando acabar`
  return t.linhas.length ? `saída atualizada ${ha(t.mexida, agora)}` : 'sem saída ainda'
}

// 🔑 O detalhe do que roda em segundo plano: o comando e as últimas linhas da
// saída, com quanto tempo faz que ela mexeu pela última vez.
const detalheFundo = (ui: Elementos, t: Fundo, agora: number) => {
  const { Box, Text } = ui
  const cor = t.fim ? (t.estado === 'completed' ? 'success' : 'warning') : 'claude'
  return (
    <Box key={`fundo-${t.id}`} flexDirection="column" paddingTop={1}>
      <Text size="caption" weight="semibold" color={cor}>
        {t.fim ? (t.estado === 'completed' ? '✓ ' : '■ ') : '▶ '}
        {rotuloTrabalho(t, agora)}
      </Text>
      {t.comando && (
        <Text size="caption" mono dimColor>
          $ {curto(t.comando)}
        </Text>
      )}
      {t.linhas.map(x => (
        <Text size="caption" mono color="subtle">
          {x}
        </Text>
      ))}
      {!t.fim && (t.saida || t.log) && (
        <Text size="caption" dimColor>
          {rodapeSaida(t, agora)}
        </Text>
      )}
    </Box>
  )
}

const VERDE = '#3FA66A'
const LARANJA = '#D97757'
const AMBAR = '#C9A24A'
const CINZA = '#8A8580'

const svgFeito = (linha: boolean) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 ${linha ? 40 : 24}">
<style>.v{stroke-dasharray:14;animation:r .45s ease-out both}@keyframes r{from{stroke-dashoffset:14}to{stroke-dashoffset:0}}</style>
<circle cx="12" cy="12" r="9" fill="${VERDE}"/>
<path class="v" d="M8 12.3l2.6 2.5 5.4-5.4" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
${linha ? `<path d="M12 23v17" stroke="${VERDE}" stroke-opacity=".55" stroke-width="2"/>` : ''}
</svg>`

const svgAgora = (linha: boolean, cor = LARANJA) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 ${linha ? 40 : 24}">
<style>
.g{animation:g .9s linear infinite;transform-origin:12px 12px}@keyframes g{to{transform:rotate(360deg)}}
.h{animation:h 1.6s ease-out infinite;transform-origin:12px 12px}@keyframes h{0%{transform:scale(.55);opacity:.5}100%{transform:scale(1);opacity:0}}
</style>
<circle class="h" cx="12" cy="12" r="11" fill="${cor}"/>
<circle cx="12" cy="12" r="7.5" fill="none" stroke="${cor}" stroke-opacity=".3" stroke-width="2.4"/>
<path class="g" d="M12 4.5A7.5 7.5 0 0 1 19.5 12" fill="none" stroke="${cor}" stroke-width="2.4" stroke-linecap="round"/>
${linha ? `<path d="M12 23v17" stroke="${CINZA}" stroke-opacity=".35" stroke-width="2"/>` : ''}
</svg>`

const svgParada = () => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">
<circle cx="12" cy="12" r="8" fill="none" stroke="${AMBAR}" stroke-width="2"/>
<path d="M10 9v6M14 9v6" stroke="${AMBAR}" stroke-width="2" stroke-linecap="round"/>
</svg>`

const svgPendente = (linha: boolean) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 ${linha ? 40 : 24}">
<style>.d{animation:l 12s linear infinite;transform-origin:12px 12px}@keyframes l{to{transform:rotate(360deg)}}</style>
<circle class="d" cx="12" cy="12" r="8" fill="none" stroke="${CINZA}" stroke-opacity=".75" stroke-width="1.8" stroke-dasharray="3 3"/>
${linha ? `<path d="M12 22v18" stroke="${CINZA}" stroke-opacity=".35" stroke-width="2"/>` : ''}
</svg>`

const svgVazio = () => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40">
<style>.d{animation:l 14s linear infinite;transform-origin:20px 20px}@keyframes l{to{transform:rotate(360deg)}}</style>
<circle class="d" cx="20" cy="20" r="15" fill="none" stroke="${CINZA}" stroke-opacity=".6" stroke-width="2" stroke-dasharray="4 4"/>
</svg>`

const svgAnel = (feitos: number, total: number, t: number, parada: boolean) => {
  const r = t / 2 - 5
  const c = 2 * Math.PI * r
  const fim = total ? feitos / total : 0
  const cor = fim >= 1 ? VERDE : parada ? AMBAR : LARANJA
  const off = (c * (1 - fim)).toFixed(2)
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${t} ${t}">
<style>.f{animation:e 1s cubic-bezier(.2,.8,.2,1) both}@keyframes e{from{stroke-dashoffset:${c.toFixed(2)}}to{stroke-dashoffset:${off}}}
.n{font:600 ${Math.round(t * 0.22)}px -apple-system,system-ui,sans-serif;fill:${cor}}</style>
<circle cx="${t / 2}" cy="${t / 2}" r="${r}" fill="none" stroke="${CINZA}" stroke-opacity=".25" stroke-width="5"/>
<circle class="f" cx="${t / 2}" cy="${t / 2}" r="${r}" fill="none" stroke="${cor}" stroke-width="5" stroke-linecap="round"
 stroke-dasharray="${c.toFixed(2)}" stroke-dashoffset="${off}" transform="rotate(-90 ${t / 2} ${t / 2})"/>
<text class="n" x="50%" y="50%" text-anchor="middle" dominant-baseline="central">${feitos}/${total}</text>
</svg>`
}

const svgSegmentos = (passos: Passo[]) => {
  const n = Math.max(1, passos.length)
  const gap = 3
  const w = 360
  const s = (w - gap * (n - 1)) / n
  const barras = passos
    .map((x, i) => {
      const cor = x.status === 'completed' ? VERDE : x.status === 'in_progress' ? LARANJA : CINZA
      const op = x.status === 'pending' ? '.3' : '1'
      const pulsa = x.status === 'in_progress' ? ' class="p"' : ''
      return `<rect${pulsa} x="${(i * (s + gap)).toFixed(1)}" y="0" width="${s.toFixed(1)}" height="6" rx="3" fill="${cor}" fill-opacity="${op}"/>`
    })
    .join('')
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} 6">
<style>.p{animation:p 1.4s ease-in-out infinite}@keyframes p{0%,100%{opacity:1}50%{opacity:.4}}</style>${barras}</svg>`
}

const icone = (ui: Elementos, x: Passo, linha: boolean, parada: boolean) =>
  x.status === 'completed' ? (
    <ui.Svg source={svgFeito(linha)} alt="Feito" width={20} height={linha ? 34 : 20} isInteractive />
  ) : x.status === 'in_progress' ? (
    <ui.Svg
      source={parada ? svgParada() : svgAgora(linha)}
      alt={parada ? 'Parado' : 'Em andamento'}
      width={20}
      height={linha && !parada ? 34 : 20}
      isInteractive
    />
  ) : (
    <ui.Svg source={svgPendente(linha)} alt="Pendente" width={20} height={linha ? 34 : 20} isInteractive />
  )

const ROTULO_ESPERA: Record<Dados['espera'], string> = {
  pergunta: 'Parada',
  fundo: 'Em segundo plano',
  encerrado: 'Turno encerrado',
}
const TEXTO_ESPERA: Record<Dados['espera'], string> = {
  pergunta: 'Aguardando sua resposta',
  fundo: 'Trabalho rodando em segundo plano; não é preciso responder',
  encerrado: 'Sem pergunta pendente',
}

const rotuloAgora = (d: Dados) =>
  d.parada ? `${ROTULO_ESPERA[d.espera]} ${ha(d.l.paradaEm, d.agora)}` : `Agora · ${ha(d.atual?.inicio, d.agora) || 'agora há pouco'}`

const cartaoAgora = (ui: Elementos, d: Dados, x: Passo) => {
  const { Box, Text } = ui
  return (
    <Box
      flexDirection="row"
      alignItems="flex-start"
      gap={1}
      paddingX={1}
      paddingY={1}
      borderStyle="round"
      borderColor={d.parada ? 'warning' : 'claude'}
    >
      {icone(ui, x, false, d.parada)}
      <Box flexDirection="column" flexShrink={1}>
        <Text size="caption" weight="semibold" color={d.parada ? 'warning' : 'claude'}>
          {rotuloAgora(d).toUpperCase()}
        </Text>
        <Text weight="semibold">{x.content}</Text>
        {d.parada && (
          <Text size="caption" dimColor>
            {TEXTO_ESPERA[d.espera]}
          </Text>
        )}
        {d.fundos.map(t => detalheFundo(ui, t, d.agora))}
      </Box>
    </Box>
  )
}

const linhaSimples = (ui: Elementos, x: Passo, linha: boolean) => {
  const { Box, Text } = ui
  return (
    <Box flexDirection="row" alignItems="flex-start" gap={1}>
      {icone(ui, x, linha, false)}
      <Box flexShrink={1} paddingTop={0}>
        {x.status === 'completed' ? <Text dimColor>{x.content}</Text> : <Text color="subtle">{x.content}</Text>}
      </Box>
    </Box>
  )
}

// Ritmo, o cartão do pior aviso e a faixa da saúde da sessão (D6).
const blocoSaude = (ui: Elementos, d: Dados) => {
  const r = textoRitmo(d.ritmo)
  return (
    <ui.Box flexDirection="column" gap={1}>
      {r && (
        <ui.Text size="caption" dimColor>
          {r}
        </ui.Text>
      )}
      {cartaoAviso(ui, d.avisos[0])}
      {faixaSaude(ui, d.saude, d.abrirSaude)}
    </ui.Box>
  )
}

const progresso = (ui: Elementos, d: Dados) => (
  <ui.Progress
    label={`${d.feitos} de ${d.total} passos`}
    value={d.feitos}
    max={d.total}
    valueText={hora(d.l.atualizada)}
    color={d.parada ? 'warning' : 'claude'}
  />
)

// A · Linha do tempo
const linha = (ui: Elementos, d: Dados, $: Engine) => {
  const { Box, Text, Button } = ui
  const feitos = d.l.passos.filter(x => x.status === 'completed')
  // Concluída, a Linha do tempo mostra todos os passos.
  const recolher = !d.l.encerrada && feitos.length > 3 && !d.verFeitos
  const visiveis = d.l.passos.filter(x => !(recolher && x.status === 'completed'))
  const proximo = d.l.passos.find(x => x.status === 'pending')
  return (
    <Box flexDirection="column" gap={1} paddingX={1}>
      {d.l.encerrada ? resumoConcluida(ui, d) : progresso(ui, d)}
      {blocoSaude(ui, d)}
      <Box flexDirection="column">
        {recolher && (
          <Button
            key="ver-feitos"
            plain
            dimColor
            label={`✓ ${feitos.length} passos feitos · mostrar`}
            onPress={() => update($, feitosAbertos, () => true)}
          />
        )}
        {visiveis.map((x, i) =>
          x.status === 'in_progress' ? (
            <Box paddingY={0}>{cartaoAgora(ui, d, x)}</Box>
          ) : (
            linhaSimples(ui, x, i < visiveis.length - 1)
          ),
        )}
      </Box>
      {proximo && (
        <Text size="caption" dimColor>
          Próximo: {proximo.content}
        </Text>
      )}
    </Box>
  )
}

// B · Foco no agora
const foco = (ui: Elementos, d: Dados, $: Engine) => {
  const { Box, Text, Button } = ui
  const pendentes = d.l.passos.filter(x => x.status === 'pending')
  const feitos = d.l.passos.filter(x => x.status === 'completed')
  return (
    <Box flexDirection="column" gap={1} paddingX={1}>
      {d.l.encerrada ? resumoConcluida(ui, d) : (
      <Box flexDirection="row" alignItems="center" gap={2} paddingX={1} paddingY={1} borderStyle="round" borderColor="subtle">
        <ui.Svg source={svgAnel(d.feitos, d.total, 64, d.parada)} alt={`${d.feitos} de ${d.total} passos feitos`} width={64} height={64} isInteractive />
        <Box flexDirection="column" flexShrink={1}>
          <Text size="caption" weight="semibold" color={d.parada ? 'warning' : 'claude'}>
            {d.atual ? rotuloAgora(d).toUpperCase() : 'SEM PASSO EM ANDAMENTO'}
          </Text>
          <Text size="heading" weight="semibold">
            {d.atual ? d.atual.content : `${d.feitos} de ${d.total} feitos`}
          </Text>
          {d.parada && (
            <Text size="caption" dimColor>
              {TEXTO_ESPERA[d.espera]}
            </Text>
          )}
          {d.fundos.map(t => detalheFundo(ui, t, d.agora))}
        </Box>
      </Box>
      )}
      {blocoSaude(ui, d)}
      {pendentes.length > 0 && (
        <Box flexDirection="column">
          <Text size="caption" weight="semibold" dimColor>
            A SEGUIR
          </Text>
          {pendentes.map(x => linhaSimples(ui, x, false))}
        </Box>
      )}
      {feitos.length > 0 && (
        <Box flexDirection="column">
          <Button
            key="foco-feitos"
            plain
            dimColor
            label={`FEITOS · ${feitos.length}  ${d.verFeitos ? '▴' : '▾'}`}
            onPress={() => update($, feitosAbertos, x => !x)}
          />
          {d.verFeitos && feitos.map(x => linhaSimples(ui, x, false))}
        </Box>
      )}
    </Box>
  )
}

// C · Compacto
const compacto = (ui: Elementos, d: Dados) => {
  const { Box, Text } = ui
  const pct = d.total ? Math.round((d.feitos / d.total) * 100) : 0
  return (
    <Box flexDirection="column" gap={1} paddingX={1}>
      <Box flexDirection="row" justifyContent="space-between">
        <Text size="caption" dimColor={!d.l.encerrada} color={d.l.encerrada ? 'success' : undefined} tabular>
          {d.feitos} de {d.total}
          {d.l.encerrada ? ' · concluída' : ''}
        </Text>
        <Text size="caption" dimColor tabular>
          {pct}% · {hora(d.l.atualizada)}
        </Text>
      </Box>
      <ui.Svg source={svgSegmentos(d.l.passos)} alt={`${d.feitos} de ${d.total} passos feitos`} width={360} height={6} isInteractive />
      {blocoSaude(ui, d)}
      <Box flexDirection="column">
        {d.l.passos.map((x, i) => {
          const n = String(i + 1).padStart(2, '0')
          if (x.status === 'completed')
            return (
              <Box flexDirection="row" gap={1}>
                <Text mono color="success">✓ </Text>
                <Text dimColor>{x.content}</Text>
              </Box>
            )
          if (x.status === 'in_progress')
            return (
              <Box flexDirection="column" backgroundColor={d.parada ? 'rgba(201,162,74,.16)' : 'rgba(217,119,87,.16)'} paddingX={1}>
                <Box flexDirection="row" gap={1}>
                  <Text mono weight="bold" color={d.parada ? 'warning' : 'claude'}>{n}</Text>
                  <Text weight="semibold">{x.content}</Text>
                </Box>
                {d.fundos.map(t => (
                  <Text size="caption" dimColor>
                    {rotuloTrabalho(t, d.agora)}
                    {t.linhas.length ? ` · ${t.linhas[t.linhas.length - 1]}` : ''}
                  </Text>
                ))}
              </Box>
            )
          return (
            <Box flexDirection="row" gap={1}>
              <Text mono color="subtle">{n}</Text>
              <Text color="subtle">{x.content}</Text>
            </Box>
          )
        })}
      </Box>
    </Box>
  )
}

// Estado concluída (todos os modelos)
// 🔑 Lista concluída: o cartão de resumo. Cada modelo continua com o próprio
// desenho embaixo dele; antes um desenho único tomava o lugar de todos, e
// trocar de modelo com a lista concluída parecia não fazer nada.
const resumoConcluida = (ui: Elementos, d: Dados) => {
  const { Box, Text } = ui
  const fim = Math.max(...d.l.passos.map(x => x.fim ?? 0), d.l.atualizada)
  return (
    <Box flexDirection="row" alignItems="center" gap={2} paddingX={1} paddingY={1} borderStyle="round" borderColor="success">
      <ui.Svg source={svgAnel(d.total, d.total, 48, false)} alt="Concluída" width={48} height={48} isInteractive />
      <Box flexDirection="column">
        <Text size="heading" weight="semibold">
          {d.total} de {d.total} concluídos
        </Text>
        <Text size="caption" dimColor tabular>
          {d.l.comecou ? `em ${duracao(fim - d.l.comecou)} · ` : ''}
          {hora(fim)}
        </Text>
      </Box>
    </Box>
  )
}

// Minimizado (widget do app)
const widget = (ui: Elementos, d: Dados) => {
  const { Box, Text } = ui
  return (
    <Box flexDirection="column" gap={1} padding={1}>
      {progresso(ui, d)}
      <Text size="footnote" weight="semibold">
        {d.l.encerrada ? 'Concluída' : d.atual ? d.atual.content : `${d.feitos} de ${d.total} feitos`}
      </Text>
      {d.parada && (
        <Text size="caption" color="warning">
          {rotuloAgora(d)}
        </Text>
      )}
      {!d.l.encerrada && d.fundos[0] && (
        <Text size="caption" dimColor>
          {rotuloTrabalho(d.fundos[0], d.agora)}
        </Text>
      )}
      {d.avisos[0] && (
        <Text size="caption" color={d.avisos[0].nivel === 'critico' ? 'error' : 'warning'}>
          {linhaSaude(d.saude, d.avisos[0])}
        </Text>
      )}
    </Box>
  )
}
