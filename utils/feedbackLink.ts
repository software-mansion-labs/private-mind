import { Linking, Platform } from 'react-native';
import * as Application from 'expo-application';
import * as Device from 'expo-device';
import {
  FEEDBACK_ISSUE_TITLE,
  feedbackIssueBody,
} from '../constants/copy/feedback';

export const FEEDBACK_ISSUES_URL =
  'https://github.com/software-mansion-labs/private-mind/issues/new';

export interface FeedbackContext {
  appVersion: string;
  platform: string;
  osVersion: string;
  deviceModel: string;
}

export const buildFeedbackUrl = (context: FeedbackContext): string => {
  const body = feedbackIssueBody(context);
  const query = `title=${encodeURIComponent(FEEDBACK_ISSUE_TITLE)}&body=${encodeURIComponent(body)}`;
  return `${FEEDBACK_ISSUES_URL}?${query}`;
};

export const currentFeedbackContext = (): FeedbackContext => ({
  appVersion: Application.nativeApplicationVersion ?? 'unknown',
  platform: Platform.OS,
  osVersion: String(Platform.Version),
  deviceModel: Device.modelName ?? 'unknown device',
});

export const openFeedback = async (): Promise<void> => {
  try {
    await Linking.openURL(buildFeedbackUrl(currentFeedbackContext()));
  } catch (error) {
    console.warn('Opening the feedback page failed', error);
  }
};
