import { setEnvelopeEmoji } from '../../application/envelopes';
import type { Envelope } from '../../domain/types';
import { useStore } from '../state/store';
import { EmojiPicker } from './EmojiPicker';

/** The emoji picker of an envelope (spec 0056). */
export function EnvelopeEmojiPicker({ envelope }: { envelope: Pick<Envelope, 'id' | 'name' | 'emoji'> }) {
  const { update } = useStore();
  return <EmojiPicker name={envelope.name} emoji={envelope.emoji} onPick={emoji => update(d => void setEnvelopeEmoji(d, envelope.id, emoji))} />;
}
