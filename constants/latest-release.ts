export interface Release {
  version: string;
  title: string;
  highlights: string[];
  opensOnLaunch: boolean;
}

export const LATEST_RELEASE: Release = {
  version: '1.4.4',
  title: 'Quicker to speak',
  highlights: [
    'Read aloud starts sooner after an answer, and the next message no longer waits for it',
    'Answers stay in the language you write in, and follow it when you ask for a translation',
    'The chat remembers what you said in your first message',
    'Cleaner web search results',
    'Better layout with large font sizes',
  ],
  opensOnLaunch: true,
};
