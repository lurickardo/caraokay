import type { ShapeId } from '@/lib/performance';
import { cn } from '@/lib/cn';

// Formas que identificam cada pessoa junto com o nome (WCAG 1.4.1: nunca só cor). Geometria
// simples, preenchida com `currentColor` para herdar a cor do cantor.
const PATH: Record<ShapeId, string> = {
  circle: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18Z',
  triangle: 'M12 3 22 20H2Z',
  square: 'M4 4h16v16H4Z',
  diamond: 'M12 2 22 12 12 22 2 12Z',
  star: 'M12 2.5l2.8 6.2 6.7.6-5 4.5 1.5 6.7L12 17l-6 3.5 1.5-6.7-5-4.5 6.7-.6Z',
  hexagon: 'M7 3h10l5 9-5 9H7l-5-9Z',
  plus: 'M9 3h6v6h6v6h-6v6H9v-6H3V9h6Z',
  pentagon: 'M12 2.5 21.5 9.5 18 21H6L2.5 9.5Z',
};

export const SHAPE_LABEL: Record<ShapeId, string> = {
  circle: 'círculo',
  triangle: 'triângulo',
  square: 'quadrado',
  diamond: 'losango',
  star: 'estrela',
  hexagon: 'hexágono',
  plus: 'cruz',
  pentagon: 'pentágono',
};

export function Shape({ id, className }: { id: ShapeId; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className={cn('h-5 w-5 shrink-0 fill-current', className)}>
      <path d={PATH[id]} />
    </svg>
  );
}
