import React from 'react';

const NO_REGIONS: never[] = [];

export const ReservedRegionsProvider = ({
  children,
}: {
  children: React.ReactNode;
}) => <>{children}</>;
export const useReservedRegions = () => NO_REGIONS;
