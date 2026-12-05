export const ContactField = {
  FULL_NAME: 'fullName',
  PHONES: 'phones',
  EMAILS: 'emails',
} as const;

export const requestPermissionsAsync = jest.fn(() =>
  Promise.resolve({ granted: false })
);

export const getPermissionsAsync = jest.fn(() =>
  Promise.resolve({ granted: false })
);

export const Contact = {
  getAllDetails: jest.fn(() => Promise.resolve([])),
};
