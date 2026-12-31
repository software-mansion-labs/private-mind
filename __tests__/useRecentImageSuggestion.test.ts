import { act, renderHook, waitFor } from '@testing-library/react-native';
import * as Clipboard from 'expo-clipboard';
import * as MediaLibrary from 'expo-media-library/legacy';
import { useRecentImageSuggestion } from '../hooks/useRecentImageSuggestion';
import {
  forgetTurnedDownRecentImages,
  RECENT_IMAGE_WINDOW_MS,
} from '../utils/recentImage';

jest.mock('expo-media-library/legacy', () => ({
  getPermissionsAsync: jest.fn(),
  getAssetsAsync: jest.fn(),
  MediaType: { photo: 'photo' },
  SortBy: { creationTime: 'creationTime' },
}));

const mockPermissions = MediaLibrary.getPermissionsAsync as jest.Mock;
const mockAssets = MediaLibrary.getAssetsAsync as jest.Mock;
const mockHasImage = Clipboard.hasImageAsync as jest.Mock;

const libraryHolds = (asset: object | null) =>
  mockAssets.mockResolvedValue({ assets: asset ? [asset] : [] });

const freshScreenshot = () => ({
  id: 'asset-1',
  uri: 'ph://asset-1',
  creationTime: Date.now() - 15_000,
  mediaSubtypes: ['screenshot'],
});

describe('useRecentImageSuggestion', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    forgetTurnedDownRecentImages();
    mockPermissions.mockResolvedValue({ granted: true });
    mockHasImage.mockResolvedValue(false);
    libraryHolds(null);
  });

  it('offers a screenshot taken moments ago, asking the library for one photo', async () => {
    libraryHolds(freshScreenshot());
    const { result } = renderHook(() => useRecentImageSuggestion(true));
    await waitFor(() =>
      expect(result.current.suggestion).toMatchObject({
        kind: 'screenshot',
        id: 'asset-1',
      })
    );
    expect(mockAssets).toHaveBeenCalledWith(
      expect.objectContaining({ first: 1 })
    );
  });

  it('never reads the library when photo access was not already granted', async () => {
    mockPermissions.mockResolvedValue({
      granted: false,
      accessPrivileges: 'none',
    });
    libraryHolds(freshScreenshot());
    const { result } = renderHook(() => useRecentImageSuggestion(true));
    await waitFor(() => expect(mockHasImage).toHaveBeenCalled());
    expect(mockAssets).not.toHaveBeenCalled();
    expect(mockPermissions).toHaveBeenCalledWith(false, ['photo']);
    expect(result.current.suggestion).toBeNull();
  });

  it('ignores a photo older than the window', async () => {
    libraryHolds({
      ...freshScreenshot(),
      creationTime: Date.now() - RECENT_IMAGE_WINDOW_MS - 1000,
    });
    const { result } = renderHook(() => useRecentImageSuggestion(true));
    await waitFor(() => expect(mockHasImage).toHaveBeenCalled());
    expect(result.current.suggestion).toBeNull();
  });

  it('falls back to a copied image when the library has nothing fresh', async () => {
    mockHasImage.mockResolvedValue(true);
    const { result } = renderHook(() => useRecentImageSuggestion(true));
    await waitFor(() =>
      expect(result.current.suggestion).toMatchObject({ kind: 'clipboard' })
    );
  });

  it('does not offer the same screenshot again after it was turned down', async () => {
    libraryHolds(freshScreenshot());
    const first = renderHook(() => useRecentImageSuggestion(true));
    await waitFor(() => expect(first.result.current.suggestion).not.toBeNull());
    act(() => first.result.current.turnDown());
    expect(first.result.current.suggestion).toBeNull();
    first.unmount();

    const second = renderHook(() => useRecentImageSuggestion(true));
    await waitFor(() => expect(mockAssets).toHaveBeenCalledTimes(2));
    expect(second.result.current.suggestion).toBeNull();
  });

  it('looks for nothing while the composer cannot take an image', async () => {
    libraryHolds(freshScreenshot());
    const { result } = renderHook(() => useRecentImageSuggestion(false));
    await act(async () => {});
    expect(mockPermissions).not.toHaveBeenCalled();
    expect(result.current.suggestion).toBeNull();
  });
});
