import React from 'react';
import { act, render } from '@testing-library/react-native';
import OnDeviceNote, {
  ON_DEVICE_NOTE,
} from '../components/chat-screen/OnDeviceNote';
import type { Model } from '../database/modelRepository';
import { useAnsweringModelStore } from '../store/answeringModelStore';
import { hostedModelRecord } from '../utils/hostedModel';

const modelAt = (baseUrl: string) =>
  ({ ...hostedModelRecord(baseUrl, 'org/big'), id: 1 }) as Model;
const onDevice = { id: 2, modelPath: 'https://hf.co/model.pte' } as Model;

const answerWith = (model: Model) =>
  act(() => useAnsweringModelStore.setState({ model }));

it('never promises an on-device chat while another computer answers it', () => {
  const { queryByText } = render(<OnDeviceNote />);

  answerWith(modelAt('http://10.0.0.2:8080/v1'));
  expect(queryByText(/computer on your network/)).toBeTruthy();
  expect(queryByText(new RegExp(ON_DEVICE_NOTE))).toBeNull();

  answerWith(onDevice);
  expect(queryByText(new RegExp(ON_DEVICE_NOTE))).toBeTruthy();
});

it('names the outside service a chat is sent to over the internet', () => {
  const { queryByText } = render(<OnDeviceNote />);

  answerWith(modelAt('https://openrouter.ai/api/v1'));

  expect(queryByText(/over the internet to openrouter\.ai/)).toBeTruthy();
  expect(queryByText(/your network/)).toBeNull();
});
