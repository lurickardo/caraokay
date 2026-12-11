import type { NightPlayer } from './api';

// Prêmios da noite, tirados dos agregados por pessoa. Prêmio sem candidato não aparece.

export interface Award {
  key: string;
  title: string;
  player: string;
  detail: string;
}

const top = (ps: NightPlayer[], by: (p: NightPlayer) => number) =>
  ps.reduce<NightPlayer | null>((a, p) => (!a || by(p) > by(a) ? p : a), null);

export function awards(players: NightPlayer[]): Award[] {
  const out: Award[] = [];
  const add = (key: string, title: string, p: NightPlayer | null, detail: string, ok: boolean) => {
    if (p && ok) out.push({ key, title, player: p.player, detail });
  };
  const king = top(players, (p) => p.best);
  add('rei', 'Dono da noite', king, `nota ${king?.best.toLocaleString('pt-BR')}`, true);
  const tuned = top(players, (p) => p.accuracy ?? -1);
  add(
    'afinado',
    'Mais afinado',
    tuned,
    `${Math.round((tuned?.accuracy ?? 0) * 100)}% de acerto médio`,
    (tuned?.accuracy ?? 0) > 0,
  );
  const gold = top(players, (p) => p.goldens);
  add(
    'douradas',
    'Caçador de douradas',
    gold,
    `${gold?.goldens} notas douradas`,
    (gold?.goldens ?? 0) > 0,
  );
  const marathon = top(players, (p) => p.songs);
  add(
    'maratona',
    'Não larga o mic',
    marathon,
    `${marathon?.songs} músicas`,
    (marathon?.songs ?? 0) > 1,
  );
  const streak = top(players, (p) => p.streak);
  add(
    'sequencia',
    'Sequência perfeita',
    streak,
    `${streak?.streak} linhas seguidas acima de 90%`,
    (streak?.streak ?? 0) >= 3,
  );
  const combo = top(players, (p) => p.maxCombo ?? 0);
  add(
    'combo',
    'Maior combo',
    combo,
    `${combo?.maxCombo} notas seguidas`,
    (combo?.maxCombo ?? 0) >= 10,
  );
  const brave = top(players, (p) => -p.worst);
  add(
    'coragem',
    'Coragem',
    brave,
    'cantou mesmo assim',
    players.length > 2 && brave?.player !== king?.player,
  );
  return out;
}
