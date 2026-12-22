import { requireOptionalNativeModule } from 'expo';

export interface CornerRadii {
  topLeft: number;
  topRight: number;
  bottomLeft: number;
  bottomRight: number;
}

interface NativeDisplayCorners {
  getCornerRadius: () => Promise<number>;
  getCornerRadii?: () => Promise<CornerRadii>;
}

const nativeModule =
  requireOptionalNativeModule<NativeDisplayCorners>('DisplayCorners');

const STRAIGHT_CORNER_RADIUS = 0;

export const uniformCornerRadii = (radius: number): CornerRadii => ({
  topLeft: radius,
  topRight: radius,
  bottomLeft: radius,
  bottomRight: radius,
});

export const STRAIGHT_CORNERS = uniformCornerRadii(STRAIGHT_CORNER_RADIUS);

export const getDisplayCornerRadius = async (): Promise<number> => {
  if (!nativeModule) return STRAIGHT_CORNER_RADIUS;
  try {
    return await nativeModule.getCornerRadius();
  } catch (error) {
    console.warn('Unable to read display corner radius:', error);
    return STRAIGHT_CORNER_RADIUS;
  }
};

export const getDisplayCornerRadii = async (): Promise<CornerRadii> => {
  if (!nativeModule) return STRAIGHT_CORNERS;
  if (!nativeModule.getCornerRadii) {
    return uniformCornerRadii(await getDisplayCornerRadius());
  }
  try {
    return await nativeModule.getCornerRadii();
  } catch (error) {
    console.warn('Unable to read display corner radii:', error);
    return STRAIGHT_CORNERS;
  }
};

export const cornerRadiusStyle = (radii: CornerRadii, inset = 0) => ({
  borderTopLeftRadius: Math.max(radii.topLeft - inset, 0),
  borderTopRightRadius: Math.max(radii.topRight - inset, 0),
  borderBottomLeftRadius: Math.max(radii.bottomLeft - inset, 0),
  borderBottomRightRadius: Math.max(radii.bottomRight - inset, 0),
});
