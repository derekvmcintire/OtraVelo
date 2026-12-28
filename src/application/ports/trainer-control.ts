export type TrainerTarget =
  | { readonly mode: 'erg'; readonly powerW: number }
  | { readonly mode: 'terrain'; readonly gradeRatio: number }
  | { readonly mode: 'manual'; readonly resistancePct: number }
  | { readonly mode: 'uncontrolled' };

/** The adapter receives one correlated mode/target request or explicit release. */
export interface TrainerControlPort {
  sendCommand(commandId: string, target: TrainerTarget): void;
}

export interface TrainerLimits {
  readonly powerW?: readonly [number, number];
  readonly gradeRatio?: readonly [number, number];
  readonly resistancePct?: readonly [number, number];
}

export type TrainerReply = {
  readonly type: 'command-reply';
  readonly atMs: number;
  readonly commandId: string;
} & ({ readonly outcome: 'acknowledged' }
  | { readonly outcome: 'rejected'; readonly error: { readonly code: 'command-rejected' } });
