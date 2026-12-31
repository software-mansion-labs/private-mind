import React, { createContext, useContext, type ReactNode } from 'react';
import { DEFAULT_FOLD_SIDE, type FoldSide } from '../../constants/fold';

const FoldSideContext = createContext<FoldSide>(DEFAULT_FOLD_SIDE);

export const useOwnFoldSide = () => useContext(FoldSideContext);

interface Props {
  side: FoldSide;
  children: ReactNode;
}

export const OnFoldSide = ({ side, children }: Props) => (
  <FoldSideContext.Provider value={side}>{children}</FoldSideContext.Provider>
);
