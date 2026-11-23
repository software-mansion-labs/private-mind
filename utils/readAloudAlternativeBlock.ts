let alternativeBlocked = false;

export const blockAlternativeEngine = () => {
  alternativeBlocked = true;
};

export const resetAlternativeEngineBlock = () => {
  alternativeBlocked = false;
};

export const isAlternativeEngineBlocked = (): boolean => alternativeBlocked;
