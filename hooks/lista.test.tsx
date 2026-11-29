import { expect, test } from 'claude-code/testing'
import type { TestBody } from 'claude-code/testing'

import { destinoDaSaida, ferramentasNoLugar, rotuloVersao } from './register.js'
import { ENDERECO_COCKPIT, enderecoDaSessao, fotoDoCockpit, textoSeMudou } from './cockpit.js'
import { avisos, discoLivreGB, nivelContexto, nivelDisco, nivelLimite, ritmo, textoRitmo } from './saude.js'

const PAINEL = {
  plugin: 'lista-fixa',
  component: 'Pane',
  requestId: 'lista-fixa',
  props: {
    title: 'Atividades',
    isFocused: false,
    bodyColumns: 48,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 30 },
    view: {},
  },
} as const

const PLANO = 'mcp__ccd_turn__update_plan'

// Motor de mentira: abre painel, guarda o store e responde às ferramentas.
const motor = (on: Parameters<TestBody>[1], store: Record<string, unknown> = {}) => {
  const abertos: string[] = []
  on('command.register', () => ({ value: { command: 'lista' } }))
  on('ui.open', (_, e) => {
    abertos.push(e.id)
    return { value: { isPlaced: true } }
  })
  on('store.get', (_, e) => ({ value: store[e.key] }))
  on('store.set', (_, e) => {
    store[e.key] = e.value
    return { value: undefined }
  })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('tool.call', () => ({ result: {} }))
  on('clock.every', () => ({ value: undefined }))
  on('ui.invalidate', () => ({ value: undefined }) as never)
  return { abertos, store }
}

const lista3 = {
  tool: PLANO,
  items: [
    { content: 'Ler', status: 'in_progress' },
    { content: 'Construir', status: 'pending' },
    { content: 'Testar', status: 'pending' },
  ],
} as never

test('acompanha cada update_plan; terminal com símbolos', async ($, on) => {
  motor(on)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.tool.call(lista3)
  await $.tool.call({ tool: PLANO, advance: true } as never)

  const term = await $.ui.mount({ ...PAINEL, surface: 'terminal' })
  expect((await term.find({ type: 'Text', text: /^✓/ }))?.text).toBe('✓ Ler')
  expect((await term.find({ type: 'Text', text: /^◐/ }))?.text).toBe('◐ Construir')
  expect((await term.find({ type: 'Text', text: /^◌/ }))?.text).toBe('◌ Testar')
  await term.unmount()

  const ui = await $.ui.mount({ ...PAINEL, surface: 'desktop' })
  expect((await ui.find({ type: 'Text', text: /^Linha do tempo$/ }))?.text).toBe('Linha do tempo')
  expect((await ui.find({ type: 'Text', text: /^AGORA/ }))?.text).toMatch(/^AGORA · /)
  expect((await ui.find({ type: 'Text', text: /^Próximo:/ }))?.text).toBe('Próximo: Testar')
  await ui.unmount()
})

test('menu flutuante troca o modelo e guarda a escolha', async ($, on) => {
  const { store } = motor(on)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.tool.call(lista3)

  const ui = await $.ui.mount({ ...PAINEL, surface: 'desktop' })
  expect(await ui.find({ key: 'menu-flutuante' })).toBe(undefined)
  await ui.press({ key: 'menu' })
  expect(await ui.find({ key: 'menu-flutuante' })).toBeDefined()

  await ui.press({ key: 'modelo-compacto' })
  expect(await ui.find({ key: 'menu-flutuante' })).toBe(undefined)
  expect((await ui.find({ type: 'Text', text: /^Compacto$/ }))?.text).toBe('Compacto')
  expect(store.modelo).toBe('compacto')

  // Atalho 2: Foco no agora.
  await ui.press({ key: 'atalho-foco' })
  expect((await ui.find({ type: 'Text', text: /^A SEGUIR$/ }))?.text).toBe('A SEGUIR')
  expect(store.modelo).toBe('foco')
  await ui.unmount()
})

test('modelo salvo vale numa sessão nova; /lista troca', async ($, on) => {
  motor(on, { modelo: 'foco' })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.tool.call(lista3)
  let ui = await $.ui.mount({ ...PAINEL, surface: 'desktop' })
  expect((await ui.find({ type: 'Text', text: /^Foco no agora$/ }))?.text).toBe('Foco no agora')
  await ui.unmount()

  const r = await $.command.run({ command: 'lista', args: 'compacto' } as never)
  expect((r as { text?: string }).text).toMatch(/Compacto/)
  ui = await $.ui.mount({ ...PAINEL, surface: 'desktop' })
  expect((await ui.find({ type: 'Text', text: /^Compacto$/ }))?.text).toBe('Compacto')
  await ui.unmount()
})

const fimDoTurno = { turnId: 't1', answer: '', durationMs: 10, isAborted: false, reason: 'end_turn', text: '' } as never

test('turno parado com passo aberto e sem pergunta não pede resposta; wrap_up conclui', async ($, on) => {
  motor(on)
  on('turn.complete', () => ({ text: '' }) as never)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.tool.call(lista3)
  await $.turn.complete(fimDoTurno)

  let ui = await $.ui.mount({ ...PAINEL, surface: 'desktop' })
  expect((await ui.find({ type: 'Text', text: /^TURNO ENCERRADO/ }))?.text).toMatch(/^TURNO ENCERRADO/)
  expect((await ui.find({ type: 'Text', text: 'Sem pergunta pendente' }))?.text).toBe('Sem pergunta pendente')
  expect(await ui.find({ type: 'Text', text: 'Aguardando sua resposta' })).toBeUndefined()
  await ui.unmount()

  await $.tool.call({ tool: 'mcp__ccd_turn__wrap_up', recap: 'ok' } as never)
  ui = await $.ui.mount({ ...PAINEL, surface: 'desktop' })
  expect((await ui.find({ type: 'Text', text: /3 de 3 concluídos/ }))?.text).toBe('3 de 3 concluídos')
  await ui.unmount()
})

test('Monitor ou Bash em segundo plano: a espera é da máquina, não do usuário', async ($, on) => {
  motor(on)
  on('turn.complete', () => ({ text: '' }) as never)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.tool.call(lista3)
  await $.tool.call({ tool: 'Bash', command: 'make', run_in_background: true } as never)
  // um update_plan depois do comando em segundo plano não apaga o sinal
  await $.tool.call(lista3)
  await $.turn.complete(fimDoTurno)

  const ui = await $.ui.mount({ ...PAINEL, surface: 'desktop' })
  expect((await ui.find({ type: 'Text', text: /^EM SEGUNDO PLANO/ }))?.text).toMatch(/^EM SEGUNDO PLANO/)
  expect((await ui.find({ type: 'Text', text: /segundo plano; não é preciso responder/ }))?.text).toMatch(/não é preciso responder/)
  expect(await ui.find({ type: 'Text', text: 'Aguardando sua resposta' })).toBeUndefined()
  await ui.unmount()
})

test('Bash comum não conta como segundo plano', async ($, on) => {
  motor(on)
  on('turn.complete', () => ({ text: '' }) as never)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.tool.call(lista3)
  await $.tool.call({ tool: 'Bash', command: 'ls' })
  await $.turn.complete(fimDoTurno)

  const ui = await $.ui.mount({ ...PAINEL, surface: 'desktop' })
  expect((await ui.find({ type: 'Text', text: 'Sem pergunta pendente' }))?.text).toBe('Sem pergunta pendente')
  await ui.unmount()
})

test('AskUserQuestion: aí sim aguarda a resposta do usuário', async ($, on) => {
  motor(on)
  on('turn.complete', () => ({ text: '' }) as never)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.tool.call(lista3)
  await $.tool.call({ tool: 'AskUserQuestion', questions: [] } as never)
  await $.turn.complete(fimDoTurno)

  const ui = await $.ui.mount({ ...PAINEL, surface: 'desktop' })
  expect((await ui.find({ type: 'Text', text: /^PARADA/ }))?.text).toMatch(/^PARADA/)
  expect((await ui.find({ type: 'Text', text: 'Aguardando sua resposta' }))?.text).toBe('Aguardando sua resposta')
  await ui.unmount()
})

test('um turno novo zera os sinais de espera', async ($, on) => {
  motor(on)
  on('turn.complete', () => ({ text: '' }) as never)
  on('turn.start', () => ({ turnId: 't2' }) as never)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.tool.call(lista3)
  await $.tool.call({ tool: 'AskUserQuestion', questions: [] } as never)
  await $.turn.complete(fimDoTurno)
  await $.turn.start({ turnId: 't2' } as never)
  await $.turn.complete({ ...(fimDoTurno as object), turnId: 't2' } as never)

  const ui = await $.ui.mount({ ...PAINEL, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: 'Aguardando sua resposta' })).toBeUndefined()
  await ui.unmount()
})

test('sem update_plan o painel não abre (terminal, VS Code)', async ($, on) => {
  const { abertos } = motor(on)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await $.tool.call({ tool: 'Bash', command: 'ls' })
  expect(abertos).toEqual([])
  await $.tool.call(lista3)
  expect(abertos).toEqual(['lista-fixa'])
})

test('estado da 0.1.x é recusado sem erro', async ($, on) => {
  motor(on)
  on('state.get', () => ({ value: { value: { passos: [{ content: 'velho' }] }, version: 1 } }))
  const ui = await $.ui.mount({ ...PAINEL, surface: 'desktop' })
  expect((await ui.find({ type: 'Text' }))?.text).toBe('A lista aparece aqui quando o Claude começar uma tarefa.')
  await ui.unmount()
})

const SAIDA = '/tmp/tarefas/b7.output'
const LOG = 'Compiling ravenrs-core v27.1.0\n\x1b[32m   Compiling\x1b[0m ravenrs-app v27.1.0\n   Building [=>     ] 10/1204\r   Building [====>  ] 812/1204\n'

// Motor que responde ao Bash em segundo plano como o de verdade e serve o arquivo de saída.
const motorComFundo = (on: Parameters<TestBody>[1]) => {
  // Antes do motor: o primeiro a responder é o que vale.
  on('tool.call', { tool: 'Bash' }, () =>
    ({
      result: { stdout: '', stderr: '', interrupted: false, backgroundTaskId: 'b7' },
      text: `Command running in background with ID: b7. Output is being written to: ${SAIDA}`,
    }) as never,
  )
  motor(on)
  on('turn.complete', () => ({ text: '' }) as never)
  on('fs.stat', (_, e) =>
    e.path === SAIDA ? ({ value: { kind: 'file', size: LOG.length, mtimeMs: Date.now(), isLink: false } } as never) : ({ throw: new Error('ENOENT') } as never),
  )
  on('fs.read', () => ({ value: LOG }) as never)
}

const bashFundo = {
  tool: 'Bash',
  command: 'cargo xtask pr --pacotes ravenrs-app ravenrs-core ravenrs-widgets',
  description: '7ª rodada do cargo xtask pr',
  run_in_background: true,
} as never

test('segundo plano mostra descrição, comando e o fim da saída', async ($, on) => {
  motorComFundo(on)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.tool.call(lista3)
  await $.tool.call(bashFundo)
  await $.turn.complete(fimDoTurno)

  const ui = await $.ui.mount({ ...PAINEL, surface: 'desktop' })
  expect((await ui.find({ type: 'Text', text: /^▶ 7ª rodada do cargo xtask pr · rodando/ }))?.text).toMatch(/rodando agora há pouco$/)
  expect((await ui.find({ type: 'Text', text: /^\$ cargo xtask pr/ }))?.text).toMatch(/^\$ cargo xtask pr --pacotes/)
  // cores ANSI saem e o \r da barra deixa só o último pedaço
  expect((await ui.find({ type: 'Text', text: /Compiling ravenrs-app/ }))?.text).toBe('   Compiling ravenrs-app v27.1.0')
  expect((await ui.find({ type: 'Text', text: /^ +Building/ }))?.text).toBe('   Building [====>  ] 812/1204')
  expect((await ui.find({ type: 'Text', text: /^saída atualizada/ }))?.text).toBe('saída atualizada agora há pouco')
  await ui.unmount()

  const term = await $.ui.mount({ ...PAINEL, surface: 'terminal' })
  expect((await term.find({ type: 'Text', text: /7ª rodada/ }))?.text).toMatch(/· +Building \[====>  \] 812\/1204$/)
  await term.unmount()
})

test('a notificação de fim marca o trabalho como terminado', async ($, on) => {
  motorComFundo(on)
  on('prompt.submit', (_, e) => ({ text: (e as { text: string }).text }) as never)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.tool.call(lista3)
  await $.tool.call(bashFundo)
  await $.prompt.submit({
    text: '<task-notification><task-id>b7</task-id><status>failed</status><summary>saiu com 101</summary></task-notification>',
  } as never)

  const ui = await $.ui.mount({ ...PAINEL, surface: 'desktop' })
  expect((await ui.find({ type: 'Text', text: /^■ 7ª rodada/ }))?.text).toMatch(/· falhou agora há pouco$/)
  expect(await ui.find({ type: 'Text', text: /^saída atualizada/ })).toBeUndefined()
  await ui.unmount()
})

test('Monitor mostra a descrição e o comando vigiado', async ($, on) => {
  on('tool.call', { tool: 'Monitor' }, () => ({ result: { taskId: 'm1', timeoutMs: 0 } }) as never)
  motor(on)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.tool.call(lista3)
  await $.tool.call({ tool: 'Monitor', description: 'espera o PR ficar verde', command: 'gh pr checks 9 --watch', timeout_ms: 1000 } as never)

  const ui = await $.ui.mount({ ...PAINEL, surface: 'desktop' })
  expect((await ui.find({ type: 'Text', text: /^▶ espera o PR/ }))?.text).toMatch(/rodando/)
  expect((await ui.find({ type: 'Text', text: /^\$ gh pr checks/ }))?.text).toBe('$ gh pr checks 9 --watch')
  await ui.unmount()
})

test('destino da saída: log redirecionado, | tail e /dev/null', async () => {
  // o caso da 2ª rodada do RavenRS: tudo vai para um log, e o tail só lê no fim
  expect(
    destinoDaSaida('CARGO_TARGET_DIR=/w/target cargo xtask pr > /tmp/s/xtask-pr.log 2>&1; echo "exit $?"; tail -45 /tmp/s/xtask-pr.log'),
  ).toEqual({ log: '/tmp/s/xtask-pr.log' })
  // o caso da #1074: o | tail segura a saída do cargo até ele acabar
  expect(
    destinoDaSaida('cd /w/slot-a && rustfmt a.rs && git diff --stat | tail -1 && CARGO_TARGET_DIR=$PWD/target cargo xtask pr 2>&1 | tail -40'),
  ).toEqual({ retida: 'tail' })
  // caminho relativo depois de um cd absoluto, e $PWD
  expect(destinoDaSaida('cd /w && make >> build.log 2>&1')).toEqual({ log: '/w/build.log' })
  expect(destinoDaSaida('cd /w && cargo build &> $PWD/b.log')).toEqual({ log: '/w/b.log' })
  // relativo sem cd: não dá para saber onde está
  expect(destinoDaSaida('cargo build > b.log')).toEqual({})
  // só stderr não muda o stdout; tail -f repassa na hora
  expect(destinoDaSaida('cargo build 2> /tmp/err.log')).toEqual({})
  expect(destinoDaSaida('cargo build 2>&1 | tail -f -n 5')).toEqual({})
  expect(destinoDaSaida('cargo test 2>&1 | sort')).toEqual({ retida: 'sort' })
  expect(destinoDaSaida('cargo build > /dev/null 2>&1')).toEqual({ retida: '/dev/null' })
  expect(destinoDaSaida('cargo build 2>&1 | tee /tmp/b.log')).toEqual({})
})

// Motor do Bash em segundo plano com um comando e arquivos à escolha.
const motorComArquivos = (on: Parameters<TestBody>[1], arquivos: Record<string, string>) => {
  on('tool.call', { tool: 'Bash' }, () =>
    ({
      result: { stdout: '', stderr: '', interrupted: false, backgroundTaskId: 'b8' },
      text: `Command running in background with ID: b8. Output is being written to: ${SAIDA}`,
    }) as never,
  )
  motor(on)
  on('turn.complete', () => ({ text: '' }) as never)
  on('fs.stat', (_, e) =>
    e.path in arquivos
      ? ({ value: { kind: 'file', size: arquivos[e.path]!.length, mtimeMs: Date.now(), isLink: false } } as never)
      : ({ throw: new Error('ENOENT') } as never),
  )
  on('fs.read', (_, e) => ({ value: arquivos[e.path] ?? '' }) as never)
}

test('saída num log redirecionado: o cartão lê o log, não o arquivo da tarefa', async ($, on) => {
  motorComArquivos(on, { [SAIDA]: '', '/tmp/s/xtask-pr.log': LOG })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.tool.call(lista3)
  await $.tool.call({
    tool: 'Bash',
    command: 'cargo xtask pr > /tmp/s/xtask-pr.log 2>&1; echo "exit $?"',
    description: '2ª rodada do cargo xtask pr',
    run_in_background: true,
  } as never)
  await $.turn.complete(fimDoTurno)

  const ui = await $.ui.mount({ ...PAINEL, surface: 'desktop' })
  expect((await ui.find({ type: 'Text', text: /^ +Building/ }))?.text).toBe('   Building [====>  ] 812/1204')
  expect((await ui.find({ type: 'Text', text: /^log / }))?.text).toBe('log xtask-pr.log atualizado agora há pouco')
  await ui.unmount()
})

test('saída retida por | tail: o cartão avisa em vez de parecer travado', async ($, on) => {
  motorComArquivos(on, { [SAIDA]: ' 12 files changed, 332 insertions(+), 67 deletions(-)\n' })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.tool.call(lista3)
  await $.tool.call({
    tool: 'Bash',
    command: 'cd /w && git diff --stat | tail -1 && cargo xtask pr 2>&1 | tail -40',
    description: 'Roda o cargo xtask pr',
    run_in_background: true,
  } as never)
  await $.turn.complete(fimDoTurno)

  const ui = await $.ui.mount({ ...PAINEL, surface: 'desktop' })
  expect((await ui.find({ type: 'Text', text: /^saída retida/ }))?.text).toBe('saída retida pelo | tail até o comando acabar')
  // a linha do git diff não se passa por saída do cargo
  expect(await ui.find({ type: 'Text', text: /files changed/ })).toBeUndefined()
  expect(await ui.find({ type: 'Text', text: /^saída atualizada/ })).toBeUndefined()
  await ui.unmount()

  const term = await $.ui.mount({ ...PAINEL, surface: 'terminal' })
  expect((await term.find({ type: 'Text', text: /Roda o cargo xtask pr/ }))?.text).not.toMatch(/files changed/)
  await term.unmount()
})

const LISTA = 'mcp__lista-fixa__lista'
const ferramenta = (name: string) => ({ name, description: name, mcp: name.startsWith('mcp__') })
const nomes = (r: unknown) => ((r as { value: { name: string }[] }).value ?? []).map(t => t.name).sort()

test('no app, a ferramenta do mod toma o lugar do update_plan; no terminal nada muda', () => {
  const app = [ferramenta('Bash'), ferramenta(PLANO), ferramenta(LISTA)]
  expect(nomes({ value: ferramentasNoLugar(app, 'painel') })).toEqual(['Bash', LISTA])
  expect(nomes({ value: ferramentasNoLugar(app, 'chat') })).toEqual(['Bash', PLANO])
  // terminal e VS Code: sem update_plan, a ferramenta do mod também sai
  expect(nomes({ value: ferramentasNoLugar([ferramenta('Bash'), ferramenta(LISTA)], 'painel') })).toEqual(['Bash'])
})

test('/lista chat devolve a lista ao app e a escolha fica guardada', async ($, on) => {
  const { store } = motor(on)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const r = (await $.command.run({ command: 'lista', args: 'chat' } as never)) as { text: string }
  expect(r.text).toMatch(/volta ao chat/)
  expect(store.lugar).toBe('chat')
  const r2 = (await $.command.run({ command: 'lista', args: 'painel' } as never)) as { text: string }
  expect(r2.text).toMatch(/só no painel/)
  expect(store.lugar).toBe('painel')
})

test('a ferramenta do mod enche o painel e responde como o update_plan', async ($, on) => {
  motor(on)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const r1 = await $.tool.call({ ...(lista3 as object), tool: LISTA } as never)
  expect((r1 as { result: unknown }).result).toBe('Plan shown (3 steps) in the fixed panel beside the chat.')
  const r2 = await $.tool.call({ tool: LISTA, advance: true } as never)
  expect((r2 as { result: unknown }).result).toBe('Plan updated: step 2 of 3 is in progress.')

  const ui = await $.ui.mount({ ...PAINEL, surface: 'desktop' })
  expect((await ui.find({ type: 'Text', text: /^Construir$/ }))?.text).toBe('Construir')
  await ui.unmount()
})

test('o prompt ganha a instrução só quando o update_plan saiu', async ($, on) => {
  motor(on)
  on('prompt.compose', () => ({ sections: [{ id: 'intro', text: 'oi', scope: 'shared' }] }) as never)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const compor = (tools: string[]) =>
    $.prompt.compose({ model: 'm', promptModel: 'm', surfaces: ['desktop'], tools, outputStyle: null, traits: [] } as never) as Promise<{
      sections: { id: string; text: string }[]
    }>

  const com = await compor(['Bash', LISTA])
  expect(com.sections.map(x => x.id)).toEqual(['intro', 'lista-fixa:lista'])
  expect(com.sections[1]!.text).toMatch(/mcp__lista-fixa__lista/)
  expect((await compor(['Bash', PLANO])).sections.map(x => x.id)).toEqual(['intro'])
})

// Invariante 2 e 3 do CLAUDE.md: o nome e a forma da ferramenta do mod.
test('a ferramenta do mod é registrada como lista, com os campos do update_plan', async ($, on) => {
  const registradas: { name: string; inputSchema?: { properties?: Record<string, unknown> } }[] = []
  on('tool.register', (_, e) => {
    registradas.push(e as never)
    return { value: { tool: `mcp__lista-fixa__${(e as { name: string }).name}` } } as never
  })
  motor(on)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  expect(registradas.map(x => x.name)).toEqual(['lista'])
  expect(Object.keys(registradas[0]!.inputSchema?.properties ?? {}).sort()).toEqual(['advance', 'done', 'items', 'scope', 'start'])
  // o nome completo que o motor monta é o que o tool.list, o tool.call e o prompt usam
  expect(`mcp__lista-fixa__${registradas[0]!.name}`).toBe(LISTA)
})

test('um subagente não mexe na lista do painel', async ($, on) => {
  motor(on)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const r = await $.tool.call({ ...(lista3 as object), tool: LISTA, agentId: 'a1' } as never)
  expect((r as { deny?: string; isError?: boolean; text?: string }).deny ?? (r as { text?: string }).text).toMatch(/sessão principal/)
  const ui = await $.ui.mount({ ...PAINEL, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /^Construir$/ })).toBeUndefined()
  await ui.unmount()
})

test('lista feita pela ferramenta do mod: todos feitos e wrap_up concluem o painel', async ($, on) => {
  motor(on)
  on('turn.complete', () => ({ text: '' }) as never)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.tool.call({ ...(lista3 as object), tool: LISTA } as never)
  const r = await $.tool.call({ tool: LISTA, done: [1, 2, 3] } as never)
  expect((r as { result: unknown }).result).toBe('Plan updated: all steps completed.')
  await $.tool.call({ tool: 'mcp__ccd_turn__wrap_up', recap: 'ok' } as never)
  await $.turn.complete(fimDoTurno)

  const ui = await $.ui.mount({ ...PAINEL, surface: 'desktop' })
  expect((await ui.find({ type: 'Text', text: /3 de 3 concluídos/ }))?.text).toBe('3 de 3 concluídos')
  await ui.unmount()
})

// ---------------------------------------------------------------- saúde da sessão (D6)

test('faixas: contexto, limites e disco mudam de nível nos limites combinados', () => {
  expect([undefined, 59, 60, 79, 80, 93].map(nivelContexto)).toEqual(['calmo', 'calmo', 'atencao', 'atencao', 'critico', 'critico'])
  expect([79.9, 80, 94.9, 95].map(nivelLimite)).toEqual(['calmo', 'atencao', 'atencao', 'critico'])
  expect([undefined, 60, 59.9, 30, 29.9].map(nivelDisco)).toEqual(['calmo', 'calmo', 'atencao', 'atencao', 'critico'])
})

test('avisos vêm do pior para o mais leve; o crítico de contexto sugere /compact com o passo', () => {
  const agora = Date.parse('2026-11-29T08:00:00')
  const a = avisos(
    {
      contexto: { percent: 93, tokens: 186000, window: 200000 },
      limites: [{ kind: 'five_hour', percentUsed: 91, resetsAt: '2026-11-29T10:00:00' }],
      disco: { livreGB: 57, medidoEm: agora },
    },
    agora,
    'Avaliar #859',
  )
  expect(a.map(x => x.id)).toEqual(['contexto', 'limite-five_hour', 'disco'])
  expect(a[0]!.titulo).toBe('Contexto em 93%')
  expect(a[0]!.acao).toBe('/compact foco no passo "Avaliar #859"')
  expect(a[1]!.titulo).toBe('Limite de 5h em 91%')
  expect(a[1]!.detalhe).toBe('reinicia às 10:00')
  expect(a[2]!.titulo).toBe('Disco com 57 GB livres')
  // tudo calmo: nenhum aviso
  expect(avisos({ contexto: { percent: 40, window: 200000 }, limites: [], disco: { livreGB: 85, medidoEm: 0 } }, agora)).toEqual([])
})

test('ritmo: média dos passos medidos e quanto falta', () => {
  const m = 60000
  const r = ritmo(
    [
      { content: 'a', status: 'completed', inicio: 0, fim: 6 * m },
      { content: 'b', status: 'completed', inicio: 6 * m, fim: 14 * m },
      { content: 'c', status: 'in_progress', inicio: 14 * m },
      { content: 'd', status: 'pending' },
    ],
    17 * m,
  )
  expect(r?.mediaMs).toBe(7 * m)
  // d inteiro (7) + o resto de c (7 - 3 = 4)
  expect(r?.faltaMs).toBe(11 * m)
  expect(textoRitmo(r)).toBe('~7 min por passo · faltam ~11 min')
  expect(ritmo([{ content: 'a', status: 'in_progress', inicio: 0 }], m)).toBeUndefined()
})

test('df -k: macOS e Linux, em GB', () => {
  const mac =
    'Filesystem     1024-blocks      Used Available Capacity iused ifree %iused  Mounted on\n/dev/disk3s5    482009520 392000000  59768832    87% 6.7M 643M 1% /System/Volumes/Data\n'
  const linux = 'Filesystem     1K-blocks     Used Available Use% Mounted on\n/dev/nvme0n1p2 491134216 98765432 367318016  22% /\n'
  expect(Math.round(discoLivreGB(mac)!)).toBe(57)
  expect(Math.round(discoLivreGB(linux)!)).toBe(350)
  expect(discoLivreGB('df: /nao: No such file or directory')).toBeUndefined()
})

const medida = (percent: number, rate: { kind: string; percentUsed: number; resetsAt?: string }[] = []) =>
  ({ context: { percent, tokens: percent * 2000, window: 200000 }, rateLimits: rate, cost: { usd: 6.8 }, changed: ['context'] }) as never

test('session.measure enche a faixa; contexto crítico ganha cartão e um aviso flutuante só', async ($, on) => {
  const toasts: string[] = []
  motor(on)
  on('ui.toast', (_, e) => {
    toasts.push((e as { text: string }).text)
    return { value: undefined } as never
  })
  on('session.measure', () => ({ changed: ['context'] }) as never)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.tool.call({ ...(lista3 as object), tool: LISTA } as never)

  await $.session.measure(medida(42, [{ kind: 'five_hour', percentUsed: 31 }]))
  let ui = await $.ui.mount({ ...PAINEL, surface: 'desktop' })
  expect((await ui.find({ type: 'Text', text: /^Contexto 42%$/ }))?.text).toBe('Contexto 42%')
  expect((await ui.find({ type: 'Text', text: /^5h 31%$/ }))?.text).toBe('5h 31%')
  expect(await ui.find({ type: 'Text', text: /^⚠ / })).toBeUndefined()
  await ui.unmount()
  expect(toasts).toEqual([])

  await $.session.measure(medida(93))
  await $.session.measure(medida(95))
  ui = await $.ui.mount({ ...PAINEL, surface: 'desktop' })
  expect((await ui.find({ type: 'Text', text: /^⚠ Contexto em 95%/ }))?.text).toBe('⚠ Contexto em 95%')
  expect((await ui.find({ type: 'Text', text: /^Sugestão:/ }))?.text).toBe('Sugestão: /compact foco no passo "Ler"')
  await ui.unmount()
  // um aviso flutuante só, mesmo com duas medidas acima de 80%
  expect(toasts.length).toBe(1)
  expect(toasts[0]).toMatch(/^Contexto em 93%/)

  // abaixo de 60% zera; passar de 80% de novo avisa de novo
  await $.session.measure(medida(30))
  await $.session.measure(medida(85))
  expect(toasts.length).toBe(2)
})

test('a faixa abre o detalhe e o detalhe volta à lista', async ($, on) => {
  motor(on)
  on('session.measure', () => ({ changed: ['context'] }) as never)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.tool.call({ ...(lista3 as object), tool: LISTA } as never)
  await $.session.measure(medida(78, [{ kind: 'seven_day', percentUsed: 62 }]))

  const ui = await $.ui.mount({ ...PAINEL, surface: 'desktop' })
  await ui.press({ key: 'saude-abrir' })
  expect((await ui.find({ type: 'Text', text: 'Saúde da sessão' }))?.text).toBe('Saúde da sessão')
  expect((await ui.find({ type: 'Text', text: /Custo da sessão/ }))?.text).toBe('Custo da sessão: US$ 6,80 (estimativa, como o /cost)')
  await ui.press({ key: 'saude-voltar' })
  expect(await ui.find({ type: 'Text', text: 'Saúde da sessão' })).toBeUndefined()
  expect((await ui.find({ type: 'Text', text: /^△ Contexto em 78%/ }))?.text).toBe('△ Contexto em 78%')
  await ui.unmount()
})

test('terminal: a saúde vira uma linha com o pior aviso', async ($, on) => {
  motor(on)
  on('session.measure', () => ({ changed: ['context'] }) as never)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.tool.call(lista3)
  await $.session.measure(medida(82))
  const term = await $.ui.mount({ ...PAINEL, surface: 'terminal' })
  expect((await term.find({ type: 'Text', text: /Contexto em 82%/ }))?.text).toBe('⚠ Contexto em 82%')
  await term.unmount()
})

test('o disco é medido com df no volume de dados e vira aviso abaixo de 60 GB', async ($, on) => {
  const pedidos: string[][] = []
  motor(on)
  on('process.run', (_, e) => {
    const argv = (e as { argv: string[] }).argv
    pedidos.push(argv)
    return {
      value: {
        exitCode: 0,
        stdout: 'Filesystem 1024-blocks Used Available Capacity Mounted on\n/dev/disk3s5 482009520 392000000 59768832 87% /System/Volumes/Data\n',
        stderr: '',
      },
    } as never
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.tool.call({ ...(lista3 as object), tool: LISTA } as never)
  expect(pedidos[0]).toEqual(['df', '-k', '/System/Volumes/Data'])

  const ui = await $.ui.mount({ ...PAINEL, surface: 'desktop' })
  expect((await ui.find({ type: 'Text', text: /^● Disco 57 GB$/ }))?.text).toBe('● Disco 57 GB')
  expect((await ui.find({ type: 'Text', text: /^△ Disco com 57 GB livres/ }))?.text).toBe('△ Disco com 57 GB livres')
  await ui.unmount()
})

// ---------------------------------------------------------------- versão à vista

test('rótulo da versão diz qual cópia está carregada', () => {
  expect(rotuloVersao('0.5.0', '/Users/a/.claude/plugins/cache/claude-lista-fixa/lista-fixa/0.5.0')).toBe('v0.5.0')
  expect(rotuloVersao('0.5.0', '/Users/a/.claude/dev-mods/b7cb/lista-fixa')).toBe('v0.5.0 · teste')
  expect(rotuloVersao('0.5.0', '/Users/a/Projects/claude-lista-fixa')).toBe('v0.5.0 · pasta local')
  expect(rotuloVersao(undefined, '/x')).toBe('')
})

test('a versão do plugin.json aparece no cabeçalho do painel e no /lista', async ($, on) => {
  motor(on)
  on('fs.read', (_, e) =>
    (e as { path: string }).path.endsWith('/.claude-plugin/plugin.json')
      ? ({ value: '{"name":"lista-fixa","version":"9.9.9"}' } as never)
      : ({ throw: new Error('ENOENT') } as never),
  )
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.tool.call({ ...(lista3 as object), tool: LISTA } as never)
  const ui = await $.ui.mount({ ...PAINEL, surface: 'desktop' })
  expect((await ui.find({ type: 'Text', text: /^Linha do tempo · v9\.9\.9/ }))?.text).toMatch(/^Linha do tempo · v9\.9\.9/)
  await ui.unmount()
  const r = (await $.command.run({ command: 'lista', args: '' } as never)) as { text: string }
  expect(r.text).toMatch(/lista-fixa v9\.9\.9/)
})

test('o botão Cockpit abre o app nativo desta sessão; sem o app, avisa e aponta o navegador', async ($, on) => {
  const pedidos: string[][] = []
  const avisos: string[] = []
  let codigo = 0
  motor(on)
  on('session.id', () => ({ value: 'sessão 1' }) as never)
  on('process.run', (_, e) => {
    const argv = (e as { argv: string[] }).argv
    pedidos.push(argv)
    return { value: { exitCode: argv[0] === 'open' ? codigo : 0, stdout: '', stderr: '' } } as never
  })
  on('ui.toast', (_, e) => {
    avisos.push((e as { text: string }).text)
    return { value: undefined } as never
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.tool.call({ ...(lista3 as object), tool: LISTA } as never)
  const ui = await $.ui.mount({ ...PAINEL, surface: 'desktop' })
  await ui.press({ key: 'cockpit' } as never)
  expect(pedidos.filter(p => p[0] === 'open')).toEqual([['open', '-a', 'Lista Fixa Cockpit', '--args', '--sessao', 'sessão 1']])
  expect(avisos).toEqual([])
  codigo = 1
  await ui.press({ key: 'cockpit' } as never)
  expect(avisos.length).toBe(1)
  expect(avisos[0]).toMatch(/Lista Fixa Cockpit não abriu.*install\.cmd.*Cockpit no navegador/)
  await ui.unmount()
})

test('o menu ⋯ guarda o link do cockpit no navegador, com a sessão', async ($, on) => {
  motor(on)
  on('session.id', () => ({ value: 'sessão 1' }) as never)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.tool.call({ ...(lista3 as object), tool: LISTA } as never)
  const ui = await $.ui.mount({ ...PAINEL, surface: 'desktop' })
  await ui.press({ key: 'menu' } as never)
  const link = (await ui.find({ type: 'Link' })) as { props?: { href?: string; label?: string } } | undefined
  expect(link?.props?.href).toBe(`${ENDERECO_COCKPIT}/?sessao=sess%C3%A3o%201`)
  expect(link?.props?.label).toBe('Cockpit no navegador ↗')
  await ui.unmount()
})

// Regressão: com a lista concluída, um desenho único tomava o lugar dos três
// modelos e trocar de modelo parecia não fazer nada.
test('lista concluída: cada modelo continua com o próprio desenho', async ($, on) => {
  motor(on)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.tool.call({ ...(lista3 as object), tool: LISTA } as never)
  await $.tool.call({ tool: LISTA, done: [1, 2, 3] } as never)
  await $.tool.call({ tool: 'mcp__ccd_turn__wrap_up', recap: 'ok' } as never)

  const ui = await $.ui.mount({ ...PAINEL, surface: 'desktop' })
  // Linha do tempo: resumo e todos os passos
  expect((await ui.find({ type: 'Text', text: /3 de 3 concluídos/ }))?.text).toBe('3 de 3 concluídos')
  expect((await ui.find({ type: 'Text', text: /^Construir$/ }))?.text).toBe('Construir')
  // Foco no agora: resumo e os feitos recolhidos atrás do botão
  await ui.press({ key: 'atalho-foco' })
  expect((await ui.find({ type: 'Text', text: /^Foco no agora/ }))?.text).toMatch(/^Foco no agora/)
  expect((await ui.find({ type: 'Text', text: /3 de 3 concluídos/ }))?.text).toBe('3 de 3 concluídos')
  expect(await ui.find({ type: 'Text', text: /^Construir$/ })).toBeUndefined()
  // Compacto: a lista numerada, com "concluída" no cabeçalho
  await ui.press({ key: 'atalho-compacto' })
  expect((await ui.find({ type: 'Text', text: /^3 de 3 · concluída$/ }))?.text).toBe('3 de 3 · concluída')
  expect(await ui.find({ type: 'Text', text: /3 de 3 concluídos/ })).toBeUndefined()
  await ui.unmount()
})

// ---------------------------------------------------------------- cockpit (D7)

test('cockpit: o retrato da sessão traduz passos, saúde e espera', () => {
  const foto = fotoDoCockpit({
    sessao: 'abc',
    pasta: '/Users/x/Projects/RavenRS',
    mod: 'v0.6.0',
    lista: {
      passos: [
        { content: 'Ler', status: 'completed', inicio: 1, fim: 5 },
        { content: 'Construir', status: 'in_progress', inicio: 5 },
        { content: 'Testar', status: 'pending' },
      ],
      atualizada: 9,
      comecou: 1,
      encerrada: false,
      rodando: false,
      fundo: true,
    },
    saude: { limites: [], contexto: { percent: 72, tokens: 144000, window: 200000 }, custo: 3.5, disco: { livreGB: 58, medidoEm: 2 } },
    trabalhos: [{ id: 't1', tipo: 'comando', descricao: 'Gate', comando: 'cargo xtask pr', inicio: 6, fim: 8, estado: 'failed', passo: 'Construir' }],
    agora: 10,
  })
  expect(foto.trabalhos[0]).toEqual({ descricao: 'Gate', comando: 'cargo xtask pr', passo: 'Construir', inicio: 6, fim: 8, estado: 'failed' })
  expect(foto.pasta).toBe('RavenRS')
  expect(foto.lista.passos.map(p => p.situacao)).toEqual(['feito', 'agora', 'pendente'])
  expect(foto.lista.espera).toBe('fundo')
  expect(foto.lista.concluida).toBe(false)
  expect(foto.saude.contexto).toBe(72)
  expect(foto.saude.discoGB).toBe(58)
  // Só o horário mudou: não regrava.
  const primeiro = textoSeMudou(foto, undefined)
  expect(primeiro).toBeDefined()
  expect(textoSeMudou({ ...foto, escrito: 99 }, primeiro?.chave)).toBeUndefined()
  expect(textoSeMudou({ ...foto, saude: { ...foto.saude, contexto: 80 } }, primeiro?.chave)).toBeDefined()
})

test('cockpit: cada mudança da lista grava o JSON da sessão em ~/.claude/lista-fixa/cockpit', async ($, on) => {
  const gravados: { path: string; text: string }[] = []
  motor(on)
  on('env.get', () => ({ value: '/Users/teste' }) as never)
  on('session.id', () => ({ value: 'sessao-1' }) as never)
  on('session.cwd', () => ({ value: '/Users/teste/Projects/app' }) as never)
  on('fs.write', (_, e) => {
    gravados.push(e as { path: string; text: string })
    return { value: undefined } as never
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await $.tool.call({ ...(lista3 as object), tool: LISTA } as never)
  await $.tool.call({ tool: LISTA, advance: true } as never)
  await new Promise(r => setTimeout(r, 0))
  expect(gravados.length).toBeGreaterThan(0)
  const ultimo = gravados.filter(g => g.path.endsWith('/sessao-1.json')).pop()
  expect(ultimo?.path).toBe('/Users/teste/.claude/lista-fixa/cockpit/sessao-1.json')
  const foto = JSON.parse(ultimo?.text ?? '{}') as { versao: number; pasta: string; lista: { passos: { situacao: string }[] } }
  expect(foto.versao).toBe(1)
  expect(foto.pasta).toBe('app')
  expect(foto.lista.passos.map(p => p.situacao)).toEqual(['feito', 'agora', 'pendente'])
})

test('cockpit: o atual.json segue a sessão que ganha a tela, e não a que só mudou a lista', async ($, on) => {
  const gravados: { path: string; text: string }[] = []
  motor(on)
  on('env.get', () => ({ value: '/Users/teste' }) as never)
  on('session.id', () => ({ value: 'sessao-1' }) as never)
  on('session.cwd', () => ({ value: '/Users/teste/Projects/app' }) as never)
  on('fs.write', (_, e) => {
    gravados.push(e as { path: string; text: string })
    return { value: undefined } as never
  })
  on('process.run', () => ({ value: { exitCode: 0, stdout: '', stderr: '' } }) as never)
  on('session.attach', (_, e) => ({ clientId: (e as { clientId: string }).clientId }) as never)
  const atuais = () => gravados.filter(g => g.path === '/Users/teste/.claude/lista-fixa/cockpit/atual.json')
  // Num terminal, abrir a sessão não a põe na tela do app: nada de atual.json.
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await $.tool.call({ ...(lista3 as object), tool: LISTA } as never)
  await $.tool.call({ tool: LISTA, advance: true } as never)
  await new Promise(r => setTimeout(r, 0))
  expect(atuais()).toEqual([])
  // Voltar a esta sessão no app desktop (attach) aponta o cockpit para ela.
  await $.session.attach({ surface: 'desktop', clientId: 'desktop-2' } as never)
  await new Promise(r => setTimeout(r, 0))
  expect(atuais().length).toBe(1)
  expect(JSON.parse(atuais()[0]?.text ?? '{}')).toEqual({ versao: 1, sessao: 'sessao-1' })
  // Um celular que se conecta não é a tela do app desktop.
  await $.session.attach({ surface: 'mobile', clientId: 'celular' } as never)
  await new Promise(r => setTimeout(r, 0))
  expect(atuais().length).toBe(1)
  // O clique no botão Cockpit também aponta, antes de abrir o app.
  const ui = await $.ui.mount({ ...PAINEL, surface: 'desktop' })
  await ui.press({ key: 'cockpit' } as never)
  expect(atuais().length).toBe(2)
  await ui.unmount()
})

test('cockpit: sem id da sessão, o link abre o cockpit sem ?sessao', () => {
  expect(enderecoDaSessao(undefined)).toBe(ENDERECO_COCKPIT)
  expect(enderecoDaSessao('abc')).toBe(`${ENDERECO_COCKPIT}/?sessao=abc`)
})
