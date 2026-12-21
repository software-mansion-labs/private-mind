export interface Release {
  version: string;
  title: string;
  highlights: string[];
  opensOnLaunch: boolean;
}

export const LATEST_RELEASE: Release = {
  version: '1.4.3',
  title: 'Smoother listening',
  highlights: [
    'The read-aloud bar now shows the voice download and moves with the speech',
    'The read-aloud bar no longer turns see-through on iPhone',
    'The voice keeps downloading when you send a message meanwhile',
    'A smaller, faster app on Android, with steadier model downloads and fewer crashes',
    'Steadier attachment menu, sheets and keyboard in chat',
  ],
  opensOnLaunch: true,
};
