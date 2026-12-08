export const TIERS = ['krillion', 'deepcut', 'rare', 'schooler', 'tooclever', 'plankton'] as const

export type Tier = (typeof TIERS)[number]

export type PromptMeta = {
  id: string
  date: string
  dive: number
  slot: string
  text: string
  count: number
  gems: string[]
  /**
   * Set while the source's official tiers are pending. 'estimated': every
   * accepted answer, tiers estimated from how often players picked it.
   * 'gems': only the 100-point answer is known.
   */
  provisional?: Provisional
}

export type Provisional = 'estimated' | 'gems' | 'party'

export type BankIndex = {
  builtAt: string
  source: string
  through: string
  /** Last day with official tiers; later days are provisional. */
  officialThrough?: string
  promptCount: number
  answerCount: number
  prompts: PromptMeta[]
}

export type Shard = {
  id: string
  date: string
  dive: number
  text: string
  tiers: Partial<Record<Tier, string[]>>
  provisional?: Provisional
}

export type Attempt = {
  raw: string
  answer: string | null
  tier: Tier | 'noecho'
  score: number
  counted: number
  corrected: boolean
  duplicate: boolean
}

export type QuestionRecord = {
  id: string
  date: string
  dive: number
  text: string
  attempts: Attempt[]
  total: number
  best: number
  /** Best score divided by 100. A gem is 1. */
  accuracy: number
  at: number
}
