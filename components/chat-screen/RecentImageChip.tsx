import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { Theme } from '../../styles/colors';
import { fontFamily, fontSizes } from '../../styles/fontStyles';
import { pressedOpacity } from '../../styles/pressable';
import { radius, space, stroke } from '../../constants/design-system';
import CloseIcon from '../../assets/icons/close.svg';
import ImageIcon from '../../assets/icons/image.svg';
import { recentImageLabel, type RecentImage } from '../../utils/recentImage';

const THUMB_SIZE = 28;
const THUMB_RADIUS = 7;
const ICON_SIZE = 16;
const DISMISS_ICON_SIZE = 12;
const DISMISS_HIT_SLOP = 10;

interface Props {
  image: RecentImage;
  onAttach: () => void;
  onDismiss: () => void;
}

const RecentImageChip = ({ image, onAttach, onDismiss }: Props) => {
  const { styles, theme } = useThemedStyles(createStyles);
  const label = recentImageLabel(image.kind);

  return (
    <View style={styles.chip} testID="recent-image-chip">
      <Pressable
        style={({ pressed }) => [styles.attach, pressed && pressedOpacity]}
        onPress={onAttach}
        accessibilityRole="button"
        accessibilityLabel={label}
        testID="recent-image-attach"
      >
        {image.uri ? (
          <Image
            source={image.uri}
            recyclingKey={image.id}
            contentFit="cover"
            style={styles.thumb}
            testID="recent-image-thumb"
          />
        ) : (
          <View style={[styles.thumb, styles.thumbPlaceholder]}>
            <ImageIcon
              width={ICON_SIZE}
              height={ICON_SIZE}
              style={{ color: theme.text.onChatBar }}
            />
          </View>
        )}
        <Text style={styles.label} numberOfLines={1}>
          {label}
        </Text>
      </Pressable>
      <Pressable
        style={({ pressed }) => [styles.dismiss, pressed && pressedOpacity]}
        onPress={onDismiss}
        hitSlop={DISMISS_HIT_SLOP}
        accessibilityRole="button"
        accessibilityLabel="Dismiss suggestion"
        testID="recent-image-dismiss"
      >
        <CloseIcon
          width={DISMISS_ICON_SIZE}
          height={DISMISS_ICON_SIZE}
          style={{ color: theme.text.onChatBarMuted }}
        />
      </Pressable>
    </View>
  );
};

export default RecentImageChip;

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    chip: {
      flexDirection: 'row',
      alignItems: 'center',
      alignSelf: 'flex-start',
      gap: space.two,
      paddingVertical: space.one,
      paddingLeft: space.one,
      paddingRight: space.twoHalf,
      borderRadius: radius.full,
      borderWidth: stroke.soft,
      borderColor: theme.text.onChatBar,
      marginBottom: space.two,
      maxWidth: '100%',
    },
    attach: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.two,
      flexShrink: 1,
    },
    thumb: {
      width: THUMB_SIZE,
      height: THUMB_SIZE,
      borderRadius: THUMB_RADIUS,
    },
    thumbPlaceholder: {
      alignItems: 'center',
      justifyContent: 'center',
    },
    label: {
      color: theme.text.onChatBar,
      fontSize: fontSizes.sm,
      fontFamily: fontFamily.regular,
      flexShrink: 1,
    },
    dismiss: {
      alignItems: 'center',
      justifyContent: 'center',
    },
  });
