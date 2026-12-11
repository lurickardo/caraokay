import { MotionConfig } from 'motion/react';
import { type ReactNode, useEffect } from 'react';
import { sfxConfig } from '@/lib/sfx';
import { useSession } from '@/stores/sessionStore';

/** Preferências de jogo valendo no app todo: menos movimento e volume dos efeitos. */
export function GamePrefs({ children }: { children: ReactNode }) {
  const { lessMotion, sfxVolume, sfxMuted } = useSession();
  useEffect(() => sfxConfig({ volume: sfxVolume, muted: sfxMuted }), [sfxVolume, sfxMuted]);
  return <MotionConfig reducedMotion={lessMotion ? 'always' : 'user'}>{children}</MotionConfig>;
}
