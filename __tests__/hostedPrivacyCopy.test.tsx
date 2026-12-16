import React from 'react';
import { act, render } from '@testing-library/react-native';
import OnDeviceNote, {
  ON_DEVICE_NOTE,
} from '../components/chat-screen/OnDeviceNote';
import { HOSTED_NOTE } from '../constants/hosted-models';
import type { Model } from '../database/modelRepository';
import { useAnsweringModelStore } from '../store/answeringModelStore';
import { hostedModelRecord } from '../utils/hostedModel';

const hosted = {
  ...hostedModelRecord('http://10.0.0.2:8080/v1', 'org/big'),
  id: 1,
} as Model;
const onDevice = { id: 2, modelPath: 'https://hf.co/model.pte' } as Model;

const answerWith = (model: Model) =>
  act(() => useAnsweringModelStore.setState({ model }));

it('never promises an on-device chat while a Mac answers it', () => {
  const { queryByText } = render(<OnDeviceNote />);

  answerWith(hosted);
  expect(queryByText(new RegExp(HOSTED_NOTE))).toBeTruthy();
  expect(queryByText(new RegExp(ON_DEVICE_NOTE))).toBeNull();

  answerWith(onDevice);
  expect(queryByText(new RegExp(ON_DEVICE_NOTE))).toBeTruthy();
});
