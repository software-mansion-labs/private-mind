export enum Social {
  Twitter = 'twitter',
  Linkedin = 'linkedin',
}

const RNShare = {
  Social,
  open: jest.fn(async () => ({ success: true, message: '' })),
  shareSingle: jest.fn(async () => ({ success: true, message: '' })),
  isPackageInstalled: jest.fn(async () => ({
    isInstalled: false,
    message: '',
  })),
};

export default RNShare;
