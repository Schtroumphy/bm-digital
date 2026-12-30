/**
 * The small « i » beside a title: a real button, reachable with Tab and activated with Enter or Space. `onToggle` receives its position,
 * where the bubble opens.
 */
export function InfoButton({ label, open, onToggle }: { label: string; open: boolean; onToggle: (rect: DOMRect) => void }) {
  return (
    <button
      type="button"
      className="yv-info"
      aria-label={`Détail du calcul · ${label}`}
      aria-expanded={open}
      // The bubble closes on a mouse press outside of it: without this, pressing its own button would close it then open it again.
      onMouseDown={e => e.stopPropagation()}
      onClick={e => onToggle(e.currentTarget.getBoundingClientRect())}
    >
      i
    </button>
  );
}
