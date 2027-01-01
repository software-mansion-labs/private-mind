import {
  biggerModelOfferedTo,
  documentReaderOfferedTo,
} from '../components/chat-screen/biggerModelOfferedTo';
import type { Model } from '../database/modelRepository';
import { useModelStore } from '../store/modelStore';
import { useSettingsStore } from '../store/settingsStore';

const onPhone = { id: 1, modelPath: 'file:///models/small.pte' } as Model;
const onComputer = {
  id: 2,
  modelPath: 'hosted:http://192.168.1.20:11434/v1',
} as Model;
const atService = {
  id: 3,
  modelPath: 'hosted:https://openrouter.ai/api/v1',
} as Model;

beforeEach(() => {
  useSettingsStore.setState(useSettingsStore.getInitialState());
  useModelStore.setState({ models: [onPhone, onComputer, atService] });
});

describe('who reads the documents of a chat', () => {
  it('is the model on the own computer unless the person turned that off', () => {
    expect(documentReaderOfferedTo(onPhone)).toBe(onComputer);

    useSettingsStore.getState().setSendsDocumentsToOwnComputer(false);

    expect(documentReaderOfferedTo(onPhone)).toBeNull();
  });

  it('is never a service on the internet, even the one chosen as the bigger model', () => {
    useSettingsStore.getState().setChosenBiggerModelId(atService.id);

    expect(documentReaderOfferedTo(onPhone)).toBe(onComputer);

    useModelStore.setState({ models: [onPhone, atService] });

    expect(documentReaderOfferedTo(onPhone)).toBeNull();
  });

  it('is nobody else when the chat already runs on a connected model', () => {
    expect(documentReaderOfferedTo(onComputer)).toBeNull();
  });
});

describe('who gets the hard questions', () => {
  it('is nobody until the person switches that on', () => {
    expect(biggerModelOfferedTo(onPhone)).toBeNull();

    useSettingsStore.getState().setSendsHardQuestionsToBiggerModel(true);

    expect(biggerModelOfferedTo(onPhone)).toBe(atService);
  });
});
