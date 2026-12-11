import { X } from 'lucide-react';
import { type ReactNode, useEffect, useRef } from 'react';
import { Button } from './button';

/**
 * Painel para desvio curto (editar pessoa, mais opções). `<dialog>` nativo: foco preso, Esc fecha,
 * fundo inerte. No celular encosta embaixo; no desktop fica centrado. Nunca empilhar dois.
 */
export function Sheet({
  open,
  title,
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      aria-label={title}
      className="m-0 mt-auto w-full max-w-none bg-surface p-0 text-fg backdrop:bg-bg/70 md:m-auto md:max-w-lg md:rounded-media"
    >
      <div className="flex items-center gap-2 border-b border-line px-4 py-2">
        <h2 className="flex-1 text-xl font-extrabold [font-stretch:85%]">{title}</h2>
        <Button
          variant="ghost"
          size="icon"
          title="Fechar (Esc)"
          aria-label="Fechar"
          onClick={onClose}
        >
          <X className="h-5 w-5" />
        </Button>
      </div>
      <div className="max-h-[70vh] overflow-y-auto p-4">{children}</div>
    </dialog>
  );
}
