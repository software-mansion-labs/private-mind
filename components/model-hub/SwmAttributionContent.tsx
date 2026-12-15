import React, { Fragment, type Ref } from 'react';
import { StyleSheet, Text, View, type HostInstance } from 'react-native';
import { ScrollView } from 'react-native-gesture-handler';
import { useThemedStyles } from '../../hooks/useThemedStyles';
import { Theme } from '../../styles/colors';
import {
  radius,
  space,
  stroke,
  textStyles,
} from '../../constants/design-system';
import { EXTENDED_TEXT_MAX_SCALE } from '../../constants/font-scale';
import { type SwmModelRole } from '../../constants/family-descriptions';
import {
  ABOUT_SWM_LABEL,
  ABOUT_SWM_URL,
  ATTRIBUTION_ROWS,
  ATTRIBUTION_SHEET_TITLE,
  OPENS_IN_BROWSER_HINT,
  SWM_AI_LABS_NAME,
  SWM_ROLE_DETAILS,
  SWM_ROLE_PREFIXES,
  VIEW_MODEL_DETAILS_LABEL,
} from '../../constants/model-attribution';
import { scrollIndicatorProps } from '../../constants/scroll-indicator';
import { openExternalUrl } from '../../utils/web/openExternalUrl';
import { SvgComponent } from '../../utils/SvgComponent';
import PrimaryButton from '../PrimaryButton';
import SecondaryButton from '../SecondaryButton';
import SwmLogo from '../../assets/icons/swm-ai-labs-mark.svg';
import BuildingIcon from '../../assets/icons/building.svg';
import CubeIcon from '../../assets/icons/cube.svg';
import BenchmarkIcon from '../../assets/icons/benchmark.svg';
import LockIcon from '../../assets/icons/lock-solid.svg';

export interface SwmAttributionData {
  family: string;
  provider: string;
  role: SwmModelRole;
  modelUrl?: string;
}

interface Props {
  data: SwmAttributionData;
  topInset: number;
  titleRef?: Ref<HostInstance>;
}

const LOGO_WIDTH = 37;
const LOGO_HEIGHT = 30;
const ICON_TILE_SIZE = 32;
const ICON_TILE_RADIUS = 10;
const ICON_SIZE = 16;
const ROW_PADDING = space.four;
const ROW_TEXT_INSET = ROW_PADDING + ICON_TILE_SIZE + space.three;

interface Row {
  key: string;
  icon: SvgComponent;
  prefix?: string;
  title: string;
  detail: string;
}

const attributionRows = ({
  family,
  provider,
  role,
}: SwmAttributionData): Row[] => [
  {
    key: 'original',
    icon: BuildingIcon,
    title: ATTRIBUTION_ROWS.original,
    detail: `${family} by ${provider}`,
  },
  ...(role === 'original'
    ? []
    : [
        {
          key: 'swm',
          icon: CubeIcon,
          prefix: SWM_ROLE_PREFIXES[role],
          title: SWM_AI_LABS_NAME,
          detail: SWM_ROLE_DETAILS[role],
        },
      ]),
  { key: 'benchmarked', icon: BenchmarkIcon, ...ATTRIBUTION_ROWS.benchmarked },
  { key: 'private', icon: LockIcon, ...ATTRIBUTION_ROWS.private },
];

const AttributionRow = ({ row }: { row: Row }) => {
  const { styles, theme } = useThemedStyles(createStyles);
  const Icon = row.icon;
  const spokenTitle = row.prefix ? `${row.prefix} ${row.title}` : row.title;

  return (
    <View
      style={styles.row}
      accessible
      accessibilityLabel={`${spokenTitle}: ${row.detail}`}
      testID={`swm-attribution-row-${row.key}`}
    >
      <View style={styles.iconTile}>
        <Icon
          width={ICON_SIZE}
          height={ICON_SIZE}
          style={{ color: theme.text.primary }}
        />
      </View>
      <View style={styles.rowText}>
        {row.prefix && (
          <Text
            style={styles.rowPrefix}
            maxFontSizeMultiplier={EXTENDED_TEXT_MAX_SCALE}
          >
            {row.prefix}
          </Text>
        )}
        <Text
          style={styles.rowTitle}
          maxFontSizeMultiplier={EXTENDED_TEXT_MAX_SCALE}
        >
          {row.title}
        </Text>
        <Text
          style={styles.rowDetail}
          maxFontSizeMultiplier={EXTENDED_TEXT_MAX_SCALE}
        >
          {row.detail}
        </Text>
      </View>
    </View>
  );
};

const SwmAttributionContent = ({ data, topInset, titleRef }: Props) => {
  const { styles, theme } = useThemedStyles(createStyles, topInset);
  const { modelUrl } = data;
  const handleViewModel = () => openExternalUrl(modelUrl);
  const handleAboutSwm = () => openExternalUrl(ABOUT_SWM_URL);

  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={styles.content}
      {...scrollIndicatorProps(topInset)}
    >
      <View style={styles.header}>
        <SwmLogo
          width={LOGO_WIDTH}
          height={LOGO_HEIGHT}
          style={{ color: theme.text.primary }}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        />
        <Text
          ref={titleRef}
          style={styles.title}
          accessibilityRole="header"
          maxFontSizeMultiplier={EXTENDED_TEXT_MAX_SCALE}
        >
          {ATTRIBUTION_SHEET_TITLE}
        </Text>
      </View>
      <View style={styles.group}>
        {attributionRows(data).map((row, index) => (
          <Fragment key={row.key}>
            {index > 0 && <View style={styles.separator} />}
            <AttributionRow row={row} />
          </Fragment>
        ))}
      </View>
      <View style={styles.buttons}>
        {modelUrl && (
          <PrimaryButton
            text={VIEW_MODEL_DETAILS_LABEL}
            onPress={handleViewModel}
            accessibilityRole="link"
            accessibilityHint={OPENS_IN_BROWSER_HINT}
          />
        )}
        <SecondaryButton
          text={ABOUT_SWM_LABEL}
          onPress={handleAboutSwm}
          style={styles.textButton}
          textStyle={styles.textButtonLabel}
          accessibilityRole="link"
          accessibilityHint={OPENS_IN_BROWSER_HINT}
        />
      </View>
    </ScrollView>
  );
};

export default SwmAttributionContent;

const createStyles = (theme: Theme, topInset = 0) =>
  StyleSheet.create({
    scroll: {
      flex: 1,
    },
    content: {
      paddingTop: topInset + space.six,
      paddingHorizontal: space.four,
      paddingBottom: theme.insets.bottom + space.four,
      gap: space.six,
    },
    header: {
      alignItems: 'center',
      gap: space.two,
    },
    title: {
      ...textStyles.titleSheet,
      marginTop: space.two,
      textAlign: 'center',
      color: theme.text.primary,
    },
    group: {
      borderRadius: radius.eighteen,
      backgroundColor: theme.bg.softTertiary,
      overflow: 'hidden',
    },
    separator: {
      height: stroke.soft,
      marginLeft: ROW_TEXT_INSET,
      backgroundColor: theme.border.popover,
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.three,
      paddingVertical: space.three,
      paddingHorizontal: ROW_PADDING,
    },
    iconTile: {
      width: ICON_TILE_SIZE,
      height: ICON_TILE_SIZE,
      borderRadius: ICON_TILE_RADIUS,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: theme.bg.softPrimary,
    },
    rowText: {
      flex: 1,
      gap: space.half,
    },
    rowPrefix: {
      ...textStyles.bodySecondaryRegular,
      color: theme.text.defaultTertiary,
    },
    rowTitle: {
      ...textStyles.bodyPrimaryMedium,
      color: theme.text.primary,
    },
    rowDetail: {
      ...textStyles.bodySecondaryRegular,
      color: theme.text.defaultTertiary,
    },
    buttons: {
      gap: space.one,
    },
    textButton: {
      borderWidth: 0,
    },
    textButtonLabel: {
      fontSize: textStyles.bodyPrimaryMedium.fontSize,
      color: theme.text.accent,
    },
  });
