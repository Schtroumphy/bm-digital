import { useState } from 'react';
import { EMOJI_CHOICES } from '../../domain/categories';

/**
 * Button showing the emoji of something (envelope, savings account) and the menu to change it. Same look and choices as the categories.
 * `onPick` receives an empty string for « Réinitialiser ». The clicks stop here: a card holding the button may react to clicks, the picker must not.
 */
export function EmojiPicker({ name, emoji, onPick }: { name: string; emoji?: string; onPick: (emoji: string) => void }) {
  const [open, setOpen] = useState(false);
  const choose = (value: string) => {
    onPick(value);
    setOpen(false);
  };
  return (
    <span className="acc-picker" onClick={e => e.stopPropagation()}>
      <button type="button" className="btn-outline emoji-btn" aria-label={`Choisir l’emoji de ${name}`} title="Choisir un emoji" onClick={() => setOpen(o => !o)}>
        {emoji || '＋'}
      </button>
      {open && (
        <>
          <div className="backdrop" onClick={() => setOpen(false)} />
          <div className="popmenu emoji-menu">
            {EMOJI_CHOICES.map(e => (
              <button key={e} type="button" className={`emoji-choice${emoji === e ? ' is-on' : ''}`} onClick={() => choose(e)}>
                {e}
              </button>
            ))}
            <button type="button" className="emoji-reset" onClick={() => choose('')}>
              Réinitialiser
            </button>
          </div>
        </>
      )}
    </span>
  );
}
