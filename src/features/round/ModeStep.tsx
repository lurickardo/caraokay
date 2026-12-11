import { ArrowLeftRight, Mic, Swords, Users } from 'lucide-react';
import { motion } from 'motion/react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/cn';
import { EASE } from '@/lib/motion';
import { MODE_INFO, MODE_LABEL, type Mode } from '@/lib/performance';

const ICON: Record<Mode, typeof Mic> = {
  solo: Mic,
  duelo: Swords,
  dueto: Users,
  passa: ArrowLeftRight,
};
const MODES = Object.keys(MODE_LABEL) as Mode[];

/** Passo 1: quatro cards grandes; tocar escolhe e já avança (uma decisão, um toque). */
export function ModeStep({ value, onPick }: { value: Mode; onPick: (m: Mode) => void }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {MODES.map((m, i) => {
        const Icon = ICON[m];
        return (
          <motion.div
            key={m}
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.24, ease: EASE.outQuint, delay: i * 0.04 }}
          >
            <Button
              variant="outline"
              aria-pressed={m === value}
              onClick={() => onPick(m)}
              className={cn(
                'h-auto min-h-[8.5rem] w-full flex-col items-start justify-start gap-2 p-5 text-left font-normal',
                m === value && 'border-spot bg-raise',
              )}
            >
              <span className="flex w-full items-center gap-3">
                <Icon
                  className={cn('h-7 w-7', m === value ? 'text-spot' : 'text-fg')}
                  aria-hidden
                />
                <span className="text-[1.75rem] font-extrabold leading-none [font-stretch:85%]">
                  {MODE_LABEL[m]}
                </span>
                <span className="ml-auto text-[13px] font-semibold text-muted">
                  {MODE_INFO[m].people}
                </span>
              </span>
              <span className="text-[15px] text-muted">{MODE_INFO[m].line}</span>
            </Button>
          </motion.div>
        );
      })}
    </div>
  );
}
