export interface Release {
  version: string;
  title: string;
  highlights: string[];
  opensOnLaunch: boolean;
}

export const LATEST_RELEASE: Release = {
  version: '1.4.6',
  title: 'Made for iPhone Duo',
  highlights: [
    'Private Mind now fits iPhone Duo: use it folded, or open it up and keep your chat list next to the conversation',
    'Sheets, notices and menus stay clear of the fold and the rounded corners',
    'A roomier layout on iPad and other large screens',
    'The welcome animation starts reliably and runs smoother',
    'No more flash of the wrong background colour when moving between screens',
  ],
  opensOnLaunch: true,
};
