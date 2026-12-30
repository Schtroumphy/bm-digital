import type { Envelope } from './types';

/** Name of an envelope preceded by its emoji and a space (spec 0056, RG7); the name alone when it has none. Bank accounts and savings sources read the same way (spec 0062, RG16). */
export const envelopeLabel = (e: Pick<Envelope, 'name' | 'emoji'>): string => (e.emoji ? `${e.emoji} ${e.name}` : e.name);
