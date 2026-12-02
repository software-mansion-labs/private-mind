export const FEEDBACK_ROW_LABEL = 'Send feedback';

export const FEEDBACK_ISSUE_TITLE = 'Feedback: ';

export interface FeedbackBodyParams {
  appVersion: string;
  platform: string;
  osVersion: string;
  deviceModel: string;
}

export const feedbackIssueBody = ({
  appVersion,
  platform,
  osVersion,
  deviceModel,
}: FeedbackBodyParams): string =>
  [
    'What happened, or what would you like to see?',
    '',
    '',
    '---',
    `App: ${appVersion}`,
    `Device: ${deviceModel} (${platform} ${osVersion})`,
  ].join('\n');
