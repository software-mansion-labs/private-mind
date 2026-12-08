import { toolResultForPeople } from '../utils/tools/toolResultForPeople';

describe('toolResultForPeople', () => {
  it('shows data a tool returned as it is', () => {
    expect(
      toolResultForPeople(
        'Tuesday, 8 December 2026:\n- 09:00–09:15: Standup',
        'ok'
      )
    ).toBe('Tuesday, 8 December 2026:\n- 09:00–09:15: Standup');
  });

  it('drops the status word the row already shows', () => {
    expect(toolResultForPeople('Done: the flashlight is off.', 'ok')).toBe(
      'the flashlight is off.'
    );
  });

  it('leaves out the sentences that only instruct the model, and speaks to the reader', () => {
    expect(
      toolResultForPeople(
        'Not playing yet: Android asked the user which app should play "jazz". Tell them to pick one; choosing Always makes it the default.',
        'ok'
      )
    ).toBe('Not playing yet: Android asked you which app should play "jazz".');
    expect(
      toolResultForPeople(
        'Not saved yet: the calendar app opened "Call". Only the user can save it there; do not say it was added.',
        'ok'
      )
    ).toBe(
      'Not saved yet: the calendar app opened "Call". Only you can save it there.'
    );
  });

  it('says plainly that a cancelled action did nothing', () => {
    expect(
      toolResultForPeople(
        'Cancelled: the user tapped Cancel. call_phone did not run and nothing was done. Tell the user it was not done, and do not try it again.',
        'cancelled'
      )
    ).toBe('You tapped Cancel, so nothing was done.');
  });

  it('keeps a long result short', () => {
    const detail = toolResultForPeople('x'.repeat(2000), 'ok')!;
    expect(detail.length).toBeLessThanOrEqual(601);
    expect(detail.endsWith('…')).toBe(true);
  });
});

describe('toolResultForPeople on a list the model must ask from', () => {
  it('drops the instruction line under the list and keeps the list', () => {
    expect(
      toolResultForPeople(
        'Error: 2 events match on Wednesday, 9 December 2026:\n- 09:00–09:15: Standup\n- 16:00–17:00: Dentysta\nAsk the user which one they mean; change nothing yet.',
        'error'
      )
    ).toBe(
      '2 events match on Wednesday, 9 December 2026:\n- 09:00–09:15: Standup\n- 16:00–17:00: Dentysta'
    );
  });
});
