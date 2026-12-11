import type { HostComponent, ViewProps } from 'react-native';

declare const OverKeyboardViewNativeComponent: HostComponent<
  ViewProps & { visible?: boolean }
>;
export default OverKeyboardViewNativeComponent;
