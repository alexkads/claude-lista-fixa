import { expect, test } from 'claude-code/testing'
import type { TestBody } from 'claude-code/testing'

import { destinoDaSaida, ferramentasNoLugar } from './register.js'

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
