import { Contact, requestPermissionsAsync } from 'expo-contacts';
import { deviceContacts } from '../utils/tools/devicePersonal';

const MAMA = { fullName: 'Mama', phones: [{ number: '+48 602 500 600' }] };
const TOMASZ = {
  fullName: 'Tomasz Nowak',
  phones: [{ number: '+48 601 300 400' }],
};

describe('deviceContacts', () => {
  beforeEach(() => {
    (requestPermissionsAsync as jest.Mock).mockResolvedValue({ granted: true });
  });

  it('keeps the contacts whose name starts with what was asked, not those that only contain it', async () => {
    (Contact.getAllDetails as jest.Mock).mockResolvedValueOnce([MAMA, TOMASZ]);
    const found = await deviceContacts().findContacts('ma');
    expect(found).toEqual([
      { name: 'Mama', phones: [{ number: '+48 602 500 600' }], emails: [] },
    ]);
  });

  it('finds a declined name by its first letters when the address book has no direct match', async () => {
    (Contact.getAllDetails as jest.Mock)
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([MAMA, TOMASZ]);
    const found = await deviceContacts().findContacts('Tomka');
    expect(found).toEqual([expect.objectContaining({ name: 'Tomasz Nowak' })]);
  });

  it('finds the contact saved as Mama when asked for mom', async () => {
    (Contact.getAllDetails as jest.Mock)
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([MAMA, TOMASZ]);
    const found = await deviceContacts().findContacts('mom');
    expect(found).toEqual([expect.objectContaining({ name: 'Mama' })]);
  });
});
