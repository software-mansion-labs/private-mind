export interface Release {
  version: string;
  title: string;
  highlights: string[];
  opensOnLaunch: boolean;
}

export const LATEST_RELEASE: Release = {
  version: '1.4.2',
  title: 'Listen to answers',
  highlights: [
    'Tap the speaker under an answer to hear it read aloud, on your phone',
    'Make your own voice from a few seconds of your speech',
    'Share your Private Mind card, rate the app or send feedback from Settings',
    'A damaged model file is caught before it loads, so you can download it again',
    'Smoother chat with new working animations and fixes for missing messages',
  ],
  opensOnLaunch: true,
};
