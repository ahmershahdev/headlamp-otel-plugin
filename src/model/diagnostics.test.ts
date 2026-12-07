import { expect, it } from 'vitest';
import { operatorEvents, unreadyPods } from './diagnostics';

it('includes pending and unready pods but excludes ready pods', () => {
  const ready = { status: { conditions: [{ type: 'Ready', status: 'True' }] } };
  const pending = { status: {} };
  const unready = { status: { conditions: [{ type: 'Ready', status: 'False' }] } };
  expect(unreadyPods([ready, pending, unready])).toEqual([pending, unready]);
});

it('matches operator events by resource UID and reporter', () => {
  const event = {
    involvedObject: { uid: 'collector' },
    source: { component: 'opentelemetrycollector-controller' },
  };
  expect(
    operatorEvents(
      [
        event,
        { ...event, involvedObject: { uid: 'other' } },
        { ...event, source: { component: 'scheduler' } },
      ],
      'collector'
    )
  ).toEqual([event]);
});
