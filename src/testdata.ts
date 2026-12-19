/** A small answer in the same shape as the real /api/stats, used by the tests. */
export const SAMPLE_STATS = {
  generated_at: '2026-12-19T18:33:06.929Z',
  range: { from: '2026-12-17T00:00:00.000Z', to: '2026-12-19T00:00:00.000Z', interval: 'day' },
  filters: { tooth: null, demo: 'include' },
  totals: { events: 140, students: 9, sessions: 12, tutorials_opened: 12, steps_finished: 30, demo_events: 140 },
  events_over_time: [
    { time: '2026-12-17T00:00:00.000Z', tutorial_open: 5, step_open: 20, step_finish: 15, leave: 5, total: 45 },
    { time: '2026-12-18T00:00:00.000Z', tutorial_open: 7, step_open: 40, step_finish: 30, leave: 18, total: 95 },
  ],
  steps: [
    {
      tooth: 'maxillary-central-incisor',
      step: 1,
      step_id: 'prepare',
      started: 10,
      finished: 9,
      quit: 1,
      left: 2,
      finish_rate: 0.9,
      quit_rate: 0.1,
      avg_minutes: 3.5,
    },
    {
      tooth: 'maxillary-central-incisor',
      step: 2,
      step_id: 'draw',
      started: 9,
      finished: 0,
      quit: 0,
      left: 9,
      finish_rate: 0,
      quit_rate: 0,
      avg_minutes: null,
    },
  ],
  teeth: [
    { tooth: 'maxillary-central-incisor', students: 6, tutorials_opened: 8, steps_finished: 20 },
    { tooth: 'mandibular-first-premolar', students: 3, tutorials_opened: 4, steps_finished: 10 },
  ],
};
