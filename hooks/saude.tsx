import type { ElementTable } from 'claude-code'

import type { Nivel, Passo, Saude } from '../types'

// 🔑 Saúde da sessão: contexto, limites de uso, custo, disco e ritmo.
// Contexto, limites e custo chegam prontos no evento session.measure depois
// de cada turno; o disco é medido com `df`; o ritmo sai dos horários que a
// lista já guarda. Desenho aprovado no Claude Design (docs/decisoes.md, D6).

export const SAUDE_VAZIA: Saude = { limites: [] }

// ---------------------------------------------------------------- faixas

/** Contexto: até 59% calmo · 60–79% atenção · 80%+ crítico (compacta perto de 90%). */
export const nivelContexto = (p: number | undefined): Nivel =>
  p === undefined ? 'calmo' : p >= 80 ? 'critico' : p >= 60 ? 'atencao' : 'calmo'

/** Limites de 5h e 7 dias: 80%+ atenção · 95%+ crítico. */
export const nivelLimite = (p: number): Nivel => (p >= 95 ? 'critico' : p >= 80 ? 'atencao' : 'calmo')

/** Disco: menos de 60 GB atenção · menos de 30 GB crítico (a regra de limpeza do Alex). */
export const nivelDisco = (gb: number | undefined): Nivel =>
  gb === undefined ? 'calmo' : gb < 30 ? 'critico' : gb < 60 ? 'atencao' : 'calmo'

const PESO: Record<Nivel, number> = { calmo: 0, atencao: 1, critico: 2 }

export const NOME_LIMITE: Record<string, string> = { five_hour: '5h', seven_day: '7 dias', spend_limit: 'gasto' }
const nomeLimite = (kind: string) => NOME_LIMITE[kind] ?? kind

// ---------------------------------------------------------------- avisos

export type Aviso = {
  id: string
  nivel: Exclude<Nivel, 'calmo'>
  titulo: string
  detalhe: string
  /** o que fazer, pronto para copiar */
  acao?: string
}

const horaCurta = (iso: string | undefined, agora: number) => {
  if (!iso) return undefined
  const t = Date.parse(iso)
  if (Number.isNaN(t)) return undefined
  const d = new Date(t)
  const hh = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
  if (t - agora < 20 * 3600_000) return `às ${hh}`
  const dias = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado']
  return `${dias[d.getDay()]}, ${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}, às ${hh}`
}

export const mil = (n: number) => (n >= 1000 ? `${Math.round(n / 1000)} mil` : String(n))

/** Os avisos de agora, do pior para o mais leve. Só o primeiro ganha cartão. */
export const avisos = (s: Saude, agora: number, passoAtual?: string): Aviso[] => {
  const fora: Aviso[] = []
  const p = s.contexto?.percent
  const nc = nivelContexto(p)
  if (p !== undefined && nc !== 'calmo') {
    fora.push({
      id: 'contexto',
      nivel: nc,
      titulo: `Contexto em ${p}%`,
      detalhe:
        nc === 'critico'
          ? 'A compactação automática pode começar a qualquer momento e resumir o que está no meio do passo.'
          : 'A compactação automática começa perto de 90%. Feche o passo atual antes de começar outro grande.',
      acao: nc === 'critico' ? (passoAtual ? `/compact foco no passo "${passoAtual}"` : '/compact') : undefined,
    })
  }
  for (const l of s.limites) {
    const n = nivelLimite(l.percentUsed)
    if (n === 'calmo') continue
    const quando = horaCurta(l.resetsAt, agora)
    fora.push({
      id: `limite-${l.kind}`,
      nivel: n,
      titulo: `Limite de ${nomeLimite(l.kind)} em ${Math.round(l.percentUsed)}%`,
      detalhe: quando ? `reinicia ${quando}` : 'perto do fim da janela',
    })
  }
  const nd = nivelDisco(s.disco?.livreGB)
  if (s.disco && nd !== 'calmo') {
    fora.push({
      id: 'disco',
      nivel: nd,
      titulo: `Disco com ${Math.round(s.disco.livreGB)} GB livres`,
      detalhe: nd === 'critico' ? 'abaixo de 30 GB: compilações podem falhar' : 'abaixo do limite de 60 GB',
    })
  }
  return fora.sort((a, b) => PESO[b.nivel] - PESO[a.nivel])
}

// ---------------------------------------------------------------- ritmo

export type Ritmo = { mediaMs: number; faltaMs: number; feitosMedidos: number }

/** Média dos passos feitos com início e fim, e quanto falta pelos pendentes e o atual. */
export const ritmo = (passos: Passo[], agora: number): Ritmo | undefined => {
  const medidos = passos.filter(
    x => x.status === 'completed' && x.inicio !== undefined && x.fim !== undefined && x.fim > x.inicio,
  )
  if (medidos.length === 0) return undefined
  const mediaMs = medidos.reduce((s, x) => s + (x.fim! - x.inicio!), 0) / medidos.length
  const pendentes = passos.filter(x => x.status === 'pending').length
  const atual = passos.find(x => x.status === 'in_progress')
  const restoAtual = atual?.inicio !== undefined ? Math.max(0, mediaMs - (agora - atual.inicio)) : atual ? mediaMs : 0
  return { mediaMs, faltaMs: pendentes * mediaMs + restoAtual, feitosMedidos: medidos.length }
}

export const minutos = (ms: number) => {
  const m = Math.max(1, Math.round(ms / 60000))
  return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60 ? `${m % 60} min` : ''}`.trim() : `${m} min`
}

export const textoRitmo = (r: Ritmo | undefined) =>
  r ? `~${minutos(r.mediaMs)} por passo${r.faltaMs > 0 ? ` · faltam ~${minutos(r.faltaMs)}` : ''}` : undefined

// ---------------------------------------------------------------- disco

/** Lê o espaço livre da saída de `df -k <pasta>` (macOS e Linux), em GB (GiB, como `df -h`). */
export const discoLivreGB = (saidaDf: string): number | undefined => {
  const linhas = saidaDf.trim().split('\n')
  const dados = linhas[linhas.length - 1]?.trim().split(/\s+/)
  // Filesystem, blocos, usados, disponíveis, … (a 4ª coluna nos dois sistemas)
  const kb = Number(dados?.[3])
  return Number.isFinite(kb) && kb > 0 ? kb / 1024 / 1024 : undefined
}

// ---------------------------------------------------------------- desenho

type Elementos = ElementTable<'desktop'>

const COR: Record<Nivel, 'subtle' | 'warning' | 'error'> = { calmo: 'subtle', atencao: 'warning', critico: 'error' }
const PONTO: Record<Nivel, string> = { calmo: '', atencao: '● ', critico: '● ' }

/** A faixa discreta embaixo do placar: um botão que abre o detalhe. */
export const faixaSaude = (ui: Elementos, s: Saude, onPress: () => unknown) => {
  const partes: { texto: string; nivel: Nivel }[] = []
  if (s.contexto?.percent !== undefined) partes.push({ texto: `Contexto ${s.contexto.percent}%`, nivel: nivelContexto(s.contexto.percent) })
  const cinco = s.limites.find(l => l.kind === 'five_hour') ?? s.limites[0]
  if (cinco) partes.push({ texto: `${nomeLimite(cinco.kind)} ${Math.round(cinco.percentUsed)}%`, nivel: nivelLimite(cinco.percentUsed) })
  const outro = s.limites.filter(l => l !== cinco).find(l => nivelLimite(l.percentUsed) !== 'calmo')
  if (outro) partes.push({ texto: `${nomeLimite(outro.kind)} ${Math.round(outro.percentUsed)}%`, nivel: nivelLimite(outro.percentUsed) })
  if (s.custo !== undefined) partes.push({ texto: `US$ ${s.custo.toFixed(2).replace('.', ',')}`, nivel: 'calmo' })
  if (s.disco) partes.push({ texto: `Disco ${Math.round(s.disco.livreGB)} GB`, nivel: nivelDisco(s.disco.livreGB) })
  if (partes.length === 0) return undefined
  const { Box, Text, Button } = ui
  return (
    <Box flexDirection="column" gap={0}>
      <Box flexDirection="row" gap={2} flexWrap="wrap">
        {partes.map(x => (
          <Text size="caption" color={COR[x.nivel]} tabular>
            {PONTO[x.nivel]}
            {x.texto}
          </Text>
        ))}
      </Box>
      <Button key="saude-abrir" plain dimColor label="Saúde da sessão ▸" onPress={onPress} />
    </Box>
  )
}

/** O cartão do pior aviso. */
export const cartaoAviso = (ui: Elementos, a: Aviso | undefined) => {
  if (!a) return undefined
  const { Box, Text } = ui
  return (
    <Box flexDirection="column" gap={0} paddingX={1} paddingY={1} borderStyle="round" borderColor={COR[a.nivel]}>
      <Text size="footnote" weight="semibold" color={COR[a.nivel]}>
        {a.nivel === 'critico' ? '⚠ ' : '△ '}
        {a.titulo}
      </Text>
      <Text size="caption">{a.detalhe}</Text>
      {a.acao && (
        <Text size="caption" mono dimColor>
          Sugestão: {a.acao}
        </Text>
      )}
    </Box>
  )
}

/** A faixa aberta, com todas as medidas. */
export const detalheSaude = (ui: Elementos, s: Saude, r: Ritmo | undefined, agora: number, onVoltar: () => unknown) => {
  const { Box, Text, Button } = ui
  const ctx = s.contexto
  return (
    <Box flexDirection="column" gap={1} paddingX={1}>
      <Button key="saude-voltar" plain dimColor label="◂ Voltar à lista" onPress={onVoltar} />
      <Text size="heading" weight="semibold">
        Saúde da sessão
      </Text>
      {ctx?.percent !== undefined ? (
        <Box flexDirection="column">
          <ui.Progress
            label="Contexto"
            value={ctx.percent}
            max={100}
            valueText={`${ctx.percent}%`}
            color={COR[nivelContexto(ctx.percent)] === 'subtle' ? 'claude' : COR[nivelContexto(ctx.percent)]}
          />
          <Text size="caption" dimColor>
            {ctx.tokens !== undefined ? `${mil(ctx.tokens)} de ${mil(ctx.window)} tokens · ` : ''}compacta perto de 90%
          </Text>
        </Box>
      ) : (
        <Text size="caption" dimColor>
          Contexto: medido depois do primeiro turno.
        </Text>
      )}
      {s.limites.length > 0 && (
        <Box flexDirection="column" gap={1}>
          <Text size="caption" weight="semibold" dimColor>
            LIMITES DE USO
          </Text>
          {s.limites.map(l => (
            <Box flexDirection="column">
              <ui.Progress
                label={`Janela de ${nomeLimite(l.kind)}`}
                value={Math.min(100, l.percentUsed)}
                max={100}
                valueText={`${Math.round(l.percentUsed)}%`}
                color={COR[nivelLimite(l.percentUsed)] === 'subtle' ? 'claude' : COR[nivelLimite(l.percentUsed)]}
              />
              {horaCurta(l.resetsAt, agora) && (
                <Text size="caption" dimColor>
                  reinicia {horaCurta(l.resetsAt, agora)}
                </Text>
              )}
            </Box>
          ))}
        </Box>
      )}
      <Box flexDirection="column">
        {s.custo !== undefined && <Text size="footnote">Custo da sessão: US$ {s.custo.toFixed(2).replace('.', ',')} (estimativa, como o /cost)</Text>}
        {s.disco && (
          <Text size="footnote" color={COR[nivelDisco(s.disco.livreGB)] === 'subtle' ? undefined : COR[nivelDisco(s.disco.livreGB)]}>
            Disco livre: {Math.round(s.disco.livreGB)} GB (limite da regra: 60 GB)
          </Text>
        )}
        {r && <Text size="footnote">Ritmo: {textoRitmo(r)} (média de {r.feitosMedidos} passo{r.feitosMedidos > 1 ? 's' : ''})</Text>}
      </Box>
      <Text size="caption" dimColor>
        Contexto, limites e custo vêm do motor depois de cada turno. O disco é medido a cada 5 min.
      </Text>
    </Box>
  )
}

/** Uma linha só, para o terminal e o painel minimizado. */
export const linhaSaude = (s: Saude, a: Aviso | undefined) => {
  if (a) return `${a.nivel === 'critico' ? '⚠' : '△'} ${a.titulo}`
  const partes = [
    s.contexto?.percent !== undefined ? `contexto ${s.contexto.percent}%` : undefined,
    ...s.limites.slice(0, 1).map(l => `${nomeLimite(l.kind)} ${Math.round(l.percentUsed)}%`),
    s.disco ? `disco ${Math.round(s.disco.livreGB)} GB` : undefined,
  ].filter(Boolean)
  return partes.length ? partes.join(' · ') : undefined
}
