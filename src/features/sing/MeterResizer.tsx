import { useRef } from 'react';
import { METER_VH_DEFAULT, METER_VH_MAX, METER_VH_MIN, useSession } from '@/stores/sessionStore';

const clamp = (v: number) => Math.round(Math.min(METER_VH_MAX, Math.max(METER_VH_MIN, v)));

/**
 * Alça embaixo do medidor: arrastar muda a altura (fica salva). Teclado: ↑/↓ de 2 em 2,
 * Home/End nos limites. Duplo clique ou Enter voltam ao padrão.
 */
export function MeterResizer() {
  const { meterVh, set } = useSession();
  const drag = useRef<{ y: number; vh: number } | null>(null);

  return (
    // biome-ignore lint/a11y/useSemanticElements: separador redimensionável é padrão ARIA (focável, com valor); <hr> não aceita foco nem teclado.
    <div
      role="separator"
      aria-orientation="horizontal"
      aria-label="Altura do medidor de afinação"
      aria-valuemin={METER_VH_MIN}
      aria-valuemax={METER_VH_MAX}
      aria-valuenow={meterVh}
      aria-valuetext={`${meterVh}% da tela`}
      tabIndex={0}
      title="Arraste para mudar a altura do medidor. Duplo clique volta ao padrão."
      // Faixa visível de 12 px, área de toque de 44 px (pseudo-elemento por cima e por baixo).
      className="group relative flex h-3 cursor-row-resize touch-none items-center justify-center border-b border-line before:absolute before:inset-x-0 before:-inset-y-4 before:content-[''] focus-visible:ring-inset"
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = { y: e.clientY, vh: meterVh };
      }}
      onPointerMove={(e) => {
        if (!drag.current) return;
        const dy = ((e.clientY - drag.current.y) / window.innerHeight) * 100;
        set({ meterVh: clamp(drag.current.vh + dy) });
      }}
      onPointerUp={() => {
        drag.current = null;
      }}
      onDoubleClick={() => set({ meterVh: METER_VH_DEFAULT })}
      onKeyDown={(e) => {
        const next =
          e.key === 'ArrowUp'
            ? meterVh - 2
            : e.key === 'ArrowDown'
              ? meterVh + 2
              : e.key === 'Home'
                ? METER_VH_MIN
                : e.key === 'End'
                  ? METER_VH_MAX
                  : e.key === 'Enter'
                    ? METER_VH_DEFAULT
                    : null;
        if (next === null) return;
        e.preventDefault();
        e.stopPropagation();
        set({ meterVh: clamp(next) });
      }}
    >
      <span
        aria-hidden
        className="h-[3px] w-10 rounded-ctl bg-fg/35 transition-colors duration-150 group-focus-visible:bg-spot group-active:bg-spot [@media(hover:hover)]:group-hover:bg-fg/70"
      />
    </div>
  );
}
