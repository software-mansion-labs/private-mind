import { Platform } from 'react-native';
import { ResourceFetcher } from 'react-native-executorch/legacy';
import {
  localVoiceTranscriberModel,
  voiceTranscriberFiles,
  voiceTranscriberModel,
} from '../utils/read-aloud/custom-voice/voiceTranscriberFiles';

const mockFetch = ResourceFetcher.fetch as jest.Mock;
const originalOS = Platform.OS;

afterEach(() => {
  Platform.OS = originalOS;
});

describe('the voice checker model', () => {
  it('uses multilingual Whisper small on MLX on iOS', () => {
    Platform.OS = 'ios';
    expect(voiceTranscriberModel().modelPath).toContain('whisper-small/mlx/');
  });

  it('uses multilingual Whisper small on XNNPACK on Android', () => {
    Platform.OS = 'android';
    expect(voiceTranscriberModel().modelPath).toContain(
      'whisper-small/xnnpack/'
    );
  });

  it('knows how much each file weighs', () => {
    Platform.OS = 'android';
    expect(voiceTranscriberFiles().map(({ bytes }) => bytes)).toEqual([
      534_980_224, 2_480_466, 1_827_808,
    ]);
  });

  it('points the model config at the local files', async () => {
    mockFetch.mockResolvedValueOnce([
      'file:///d/whisper.pte',
      'file:///d/tokenizer.json',
      'file:///d/vad.pte',
    ]);
    const model = await localVoiceTranscriberModel();
    expect(model.modelPath).toBe('/d/whisper.pte');
    expect(model.tokenizerPath).toBe('/d/tokenizer.json');
    expect(model.vadModel.modelPath).toBe('/d/vad.pte');
    expect(model.supportedLanguages).toContain('pl');
  });

  it('fails when the files did not arrive', async () => {
    mockFetch.mockResolvedValueOnce(null);
    await expect(localVoiceTranscriberModel()).rejects.toThrow(
      'did not finish'
    );
  });
});
