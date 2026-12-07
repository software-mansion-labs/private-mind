import {
  appsNamed,
  createPhoneTools,
  flashlightStateOf,
  type PhoneControlDeps,
} from '../utils/tools/phoneTools';

const APPS = [
  { label: 'Spotify', packageName: 'com.spotify.music' },
  { label: 'YouTube', packageName: 'com.google.android.youtube' },
  {
    label: 'YouTube Music',
    packageName: 'com.google.android.apps.youtube.music',
  },
  { label: 'Mapy Google', packageName: 'com.google.android.apps.maps' },
];

const toolsWith = (deps: PhoneControlDeps) =>
  Object.fromEntries(
    createPhoneTools(deps).map((tool) => [tool.schema.name, tool])
  );

describe('play_music', () => {
  it('asks before playing and passes the request on as it was written', async () => {
    const playMusic = jest.fn(async () => 'launched' as const);
    const { play_music } = toolsWith({ playMusic });
    expect(play_music.kind).toBe('action');
    expect(
      await play_music.confirmation!({ query: 'Dawid Podsiadło' })
    ).toEqual({
      title: 'Play music?',
      detail: 'Dawid Podsiadło',
      confirmLabel: 'Play',
    });
    expect(await play_music.execute({ query: 'Dawid Podsiadło' })).toMatch(
      /^Done: /
    );
    expect(playMusic).toHaveBeenCalledWith('Dawid Podsiadło');
  });

  it('is still offered without a music app, so the answer can say why nothing plays', async () => {
    const { play_music } = toolsWith({});
    expect(await play_music.confirmation!({ query: 'jazz' })).toEqual({
      error: expect.stringMatching(/no music app/),
    });
  });

  it('reports a request no app accepted as failed', async () => {
    const { play_music } = toolsWith({ playMusic: async () => 'failed' });
    expect(await play_music.execute({ query: 'jazz' })).toMatch(/^Failed: /);
  });

  it('does not claim music is playing while Android asks which app to use', async () => {
    const { play_music } = toolsWith({
      playMusic: async () => 'choosing-app',
    });
    const result = await play_music.execute({ query: 'jazz' });
    expect(result).toMatch(/^Not playing yet: /);
    expect(result).toContain('which app');
  });
});

describe('set_flashlight', () => {
  it.each([
    ['on', true],
    ['ON', true],
    ['true', true],
    ['włącz', true],
    ['off', false],
    ['wyłącz', false],
    ['bright', null],
  ])('reads %p as %p', (raw, expected) => {
    expect(flashlightStateOf(raw)).toBe(expected);
  });

  it('switches the flashlight the way the user asked', async () => {
    const setFlashlight = jest.fn(async () => true);
    const { set_flashlight } = toolsWith({ setFlashlight });
    expect(await set_flashlight.execute({ state: 'off' })).toBe(
      'Done: the flashlight is off.'
    );
    expect(setFlashlight).toHaveBeenCalledWith(false);
  });

  it('is not offered on a phone without a flashlight', () => {
    expect(toolsWith({}).set_flashlight).toBeUndefined();
  });
});

describe('open_app', () => {
  it('finds an app by its exact name before one that only starts with it', () => {
    expect(appsNamed('YouTube', APPS).map((app) => app.label)).toEqual([
      'YouTube',
    ]);
  });

  it('ignores case, spaces and diacritics', () => {
    expect(appsNamed('youtube music', APPS)[0].label).toBe('YouTube Music');
    expect(appsNamed('mapy', APPS)[0].label).toBe('Mapy Google');
  });

  it('opens the one app that matches', async () => {
    const open = jest.fn(async () => true);
    const { open_app } = toolsWith({ apps: { list: () => APPS, open } });
    expect(await open_app.confirmation!({ name: 'spotify' })).toEqual({
      title: 'Open this app?',
      detail: 'Spotify',
      confirmLabel: 'Open',
    });
    expect(await open_app.execute({ name: 'spotify' })).toBe(
      'Done: Spotify is open.'
    );
    expect(open).toHaveBeenCalledWith('com.spotify.music');
  });

  it('says when no app has that name', async () => {
    const { open_app } = toolsWith({
      apps: { list: () => APPS, open: async () => true },
    });
    expect(await open_app.confirmation!({ name: 'Tidal' })).toEqual({
      error: 'Error: no app named "Tidal" is installed.',
    });
  });

  it('asks which one when the name is part of several apps', async () => {
    const { open_app } = toolsWith({
      apps: { list: () => APPS, open: async () => true },
    });
    expect(await open_app.confirmation!({ name: 'You' })).toEqual({
      error: expect.stringMatching(
        /several apps match "You": YouTube, YouTube Music/
      ),
    });
  });
});
