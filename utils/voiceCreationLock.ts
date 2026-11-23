let creating = false;

export const isCreatingVoice = (): boolean => creating;

export const setCreatingVoice = (value: boolean): void => {
  creating = value;
};
