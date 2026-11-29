export type Situacao = 'completed' | 'in_progress' | 'pending'
export type Passo = {
  content: string
  status: Situacao
  /** ms em que o passo ficou em andamento */
  inicio?: number
  /** ms em que o passo foi feito */
  fim?: number
}
export type Lista = {
  passos: Passo[]
  /** ms da última mudança */
  atualizada: number
  /** ms do primeiro `items` desta lista */
  comecou: number
  /** o wrap_up deu baixa */
  encerrada: boolean
  /** turno da conversa principal em curso */
  rodando: boolean
  /** ms do fim do último turno */
  paradaEm?: number
  /** o turno abriu Monitor ou Bash em segundo plano: a espera é de uma máquina */
  fundo?: boolean
  /** o turno terminou numa pergunta (AskUserQuestion): a espera é do usuário */
  pergunta?: boolean
}
export type Modelo = 'linha' | 'foco' | 'compacto'
/** Um Bash em segundo plano ou um Monitor que o turno deixou rodando. */
export type Trabalho = {
  /** id da tarefa (backgroundTaskId ou taskId do Monitor) */
  id: string
  tipo: 'comando' | 'monitor'
  /** o `description` da chamada */
  descricao: string
  comando?: string
  /** arquivo onde a saída do comando vai sendo escrita */
  saida?: string
  /** ms em que começou */
  inicio: number
  /** o passo que estava em andamento quando começou */
  passo?: string
  /** ms em que terminou, quando a notificação chegou */
  fim?: number
  /** completed, failed, killed ou stopped */
  estado?: string
}

/** calmo, atenção ou crítico: a cor da faixa e do cartão de aviso */
export type Nivel = 'calmo' | 'atencao' | 'critico'

/** A saúde da sessão que o painel mostra (docs/decisoes.md, D6). */
export type Saude = {
  /** o contexto do último session.measure */
  contexto?: { percent?: number; tokens?: number; window: number }
  /** as janelas de uso (five_hour, seven_day, spend_limit) */
  limites: { kind: string; percentUsed: number; resetsAt?: string }[]
  /** US$ estimados da sessão, como o /cost */
  custo?: number
  /** espaço livre no volume de dados, medido com df */
  disco?: { livreGB: number; medidoEm: number }
  /** ms da última medida do motor */
  medidoEm?: number
  /** já avisou (toast) que o contexto passou de 80%; zera abaixo de 60% */
  avisouContexto?: boolean
}

declare module 'claude-code' {
  interface PluginState {
    'lista-fixa': {
      lista: Shaped<Lista>
      modelo: Shaped<Modelo>
      menuAberto: Shaped<boolean>
      feitosAbertos: Shaped<boolean>
      trabalhos: Shaped<Trabalho[]>
      saude: Shaped<Saude>
      saudeAberta: Shaped<boolean>
    }
  }
}
