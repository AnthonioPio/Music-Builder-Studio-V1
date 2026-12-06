import type { ExportableSongJson } from '../types/music';
import { CHRONO_TRIGGER_SAMPLE } from './chronoTriggerSample';

export interface SampleProjectEntry {
  id: string;
  name: string;
  subtitle: string;
  data: ExportableSongJson;
}

export const SAMPLE_PROJECTS: SampleProjectEntry[] = [
  {
    id: CHRONO_TRIGGER_SAMPLE.id,
    name: CHRONO_TRIGGER_SAMPLE.name,
    subtitle: `${CHRONO_TRIGGER_SAMPLE.bars} bars · ${CHRONO_TRIGGER_SAMPLE.bpm} BPM · ${CHRONO_TRIGGER_SAMPLE.layers?.length ?? 1} layers`,
    data: CHRONO_TRIGGER_SAMPLE,
  },
];

export { CHRONO_TRIGGER_SAMPLE };
