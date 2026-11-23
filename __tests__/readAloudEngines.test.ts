import { models } from 'react-native-executorch';
import {
  autoPrimaryBackend,
  libraryDefaultBackend,
} from '../utils/readAloudEngines';

const reverb = models.textToSpeech.REVERB as Record<string, any>;
const original = { ...reverb };

const variant = (backbone: string) => ({
  ...reverb.DEFAULT,
  modelPaths: { ...reverb.DEFAULT.modelPaths, backbone },
});

afterEach(() => {
  delete reverb.VULKAN_INT4;
  delete reverb.XNNPACK_8DA8W;
  Object.assign(reverb, original);
});

describe('libraryDefaultBackend', () => {
  it('is the gpu engine when the default shares its backbone', () => {
    reverb.VULKAN_INT4 = variant(reverb.DEFAULT.modelPaths.backbone);
    reverb.XNNPACK_8DA8W = variant('other.pte');
    expect(libraryDefaultBackend()).toBe('gpu');
  });

  it('is the cpu engine when the default shares its backbone', () => {
    reverb.VULKAN_INT4 = variant('other.pte');
    reverb.XNNPACK_8DA8W = variant(reverb.DEFAULT.modelPaths.backbone);
    expect(libraryDefaultBackend()).toBe('cpu');
  });

  it('is neither when the default matches no engine', () => {
    reverb.VULKAN_INT4 = variant('a.pte');
    reverb.XNNPACK_8DA8W = variant('b.pte');
    expect(libraryDefaultBackend()).toBeNull();
    delete reverb.VULKAN_INT4;
    delete reverb.XNNPACK_8DA8W;
    expect(libraryDefaultBackend()).toBeNull();
  });
});

describe('autoPrimaryBackend', () => {
  it('starts on the cpu engine when both engines exist, whatever the library default is', () => {
    reverb.VULKAN_INT4 = variant(reverb.DEFAULT.modelPaths.backbone);
    reverb.XNNPACK_8DA8W = variant('other.pte');
    expect(autoPrimaryBackend()).toBe('cpu');
  });

  it('follows the library default when an engine is missing', () => {
    reverb.VULKAN_INT4 = variant(reverb.DEFAULT.modelPaths.backbone);
    delete reverb.XNNPACK_8DA8W;
    expect(autoPrimaryBackend()).toBe('gpu');
  });
});
