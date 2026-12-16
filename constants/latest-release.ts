export interface Release {
  version: string;
  title: string;
  highlights: string[];
  opensOnLaunch: boolean;
}

export const LATEST_RELEASE: Release = {
  version: '1.4.5',
  title: 'Tools and milestones',
  highlights: [
    'Experimental tools for LFM 3: date, calculator, calendar, contacts and more, each group switchable in Settings → Tools',
    'Read aloud starts sooner after an answer, and the next message no longer waits for it',
    'Answers stay in the language you write in, and the chat remembers your first message',
    'A small celebration at 10, 100 and 1,000 pages written on your phone',
    'Cleaner web search results and a better layout with large font sizes',
  ],
  opensOnLaunch: true,
};
