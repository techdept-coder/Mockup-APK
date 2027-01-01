import type { Area, SectionDoc } from '../types';
import { ACCOUNT, SPARK } from './account';
import { BPM, PULSE_BPM } from './bpm';
import { ENTRY, SHELL } from './entry';
import { PULSE } from './pulse';
import { QUESTS } from './quests';
import { STELLA } from './stella';
import { TEAM } from './team';

/** Every section, in the order someone meets them. */
export const SECTIONS: readonly SectionDoc[] = [...ENTRY, ...PULSE, ...PULSE_BPM, ...QUESTS, ...BPM, ...STELLA, ...TEAM, ...ACCOUNT, ...SPARK, ...SHELL];

export const AREAS: readonly Area[] = [...new Set(SECTIONS.map((section) => section.area))];
