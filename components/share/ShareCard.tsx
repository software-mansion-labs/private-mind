import React, { type Ref } from 'react';
import { Platform } from 'react-native';
import Svg, {
  Circle,
  Defs,
  G,
  Line,
  LinearGradient,
  RadialGradient,
  Rect,
  Stop,
  Text,
  type TextProps,
} from 'react-native-svg';
import { useTheme } from '../../context/ThemeContext';
import { fontFamily } from '../../styles/fontStyles';
import { stroke } from '../../constants/design-system';
import {
  CARD_APP_NAME,
  CARD_BADGE,
  CARD_BEST_SPEED_LABEL,
  CARD_MOST_USED_MODEL_LABEL,
  CARD_PRIVACY_DETAIL,
  CARD_PRIVACY_TITLE,
  CARD_TOKENS_LABEL,
  CARD_WORDS_LABEL,
  cardAccessibilityLabel,
} from '../../constants/copy/share';
import {
  APP_NAME_BASELINE,
  APP_NAME_SIZE,
  APP_NAME_X,
  BADGE_BASELINE,
  BADGE_HEIGHT,
  BADGE_TEXT_SIZE,
  BADGE_TOP,
  BADGE_WIDTH,
  CARD_CENTER,
  CARD_HEIGHT_STEP,
  CARD_WIDTH_STEP,
  DARK_BACKGROUND_DEPTH,
  DARK_GLOW_OPACITY,
  DETAIL_VALUE_SIZE,
  DIVIDER_INSET,
  GLOW_BOTTOM_RADIUS,
  GLOW_BOTTOM_X,
  GLOW_BOTTOM_Y,
  GLOW_TOP_RADIUS,
  GLOW_TOP_X,
  GLOW_TOP_Y,
  HALF_COLUMN_WIDTH,
  LIGHT_GLOW_OPACITY,
  LOCK_ICON_WIDTH,
  LOGO_HEIGHT,
  LOGO_TOP,
  LOGO_VIEWBOX_HEIGHT,
  OWNER_BASELINE,
  OWNER_LINE_HEIGHT,
  OWNER_SIZE,
  PADDING,
  PAGES_BASELINE,
  PAGES_SIZE,
  PAGES_UNIT_BASELINE,
  PAGES_UNIT_SIZE,
  PANEL_HEIGHT,
  PANEL_RADIUS,
  PANEL_ROW_HEIGHT,
  PANEL_TOP,
  PANEL_WIDTH,
  PRIVACY_DETAIL_BASELINE,
  PRIVACY_DETAIL_SIZE,
  PRIVACY_GROUP_TOP,
  PRIVACY_TITLE_BASELINE,
  PRIVACY_TITLE_SIZE,
  SHARE_CARD_BLEED,
  SHARE_CARD_HEIGHT,
  SHARE_CARD_WIDTH,
  STAT_LABEL_OFFSET,
  STAT_LABEL_SIZE,
  STAT_VALUE_OFFSET,
  STAT_VALUE_SIZE,
} from '../../constants/share-card';
import { isDarkTheme, mixColors, type Theme } from '../../styles/colors';
import { type ShareCardContent } from '../../utils/shareUsageCard';
import { glyphPath } from '../../utils/svgGlyph';
import LogoIcon from '../../assets/icons/logo.svg';
import LockIcon from '../../assets/icons/lock-solid.svg';

export const shareCardSize = (
  availableWidth: number
): { width: number; height: number } => {
  const steps = Math.floor(availableWidth / CARD_WIDTH_STEP);
  return { width: steps * CARD_WIDTH_STEP, height: steps * CARD_HEIGHT_STEP };
};

const ANDROID_13_API_LEVEL = 33;
const returnsEvenOddGlyphOutlines =
  Platform.OS === 'android' && Platform.Version === ANDROID_13_API_LEVEL;
const GLYPH_OUTLINE_FILL_RULE = returnsEvenOddGlyphOutlines
  ? 'evenodd'
  : 'nonzero';

const GlyphText = (props: TextProps) => (
  <Text fillRule={GLYPH_OUTLINE_FILL_RULE} {...props} />
);

interface CardPalette {
  backgroundTop: string;
  backgroundBottom: string;
  glow: string;
  glowOpacity: number;
  primary: string;
  secondary: string;
  tertiary: string;
  accent: string;
  logo: string;
  badgeFill: string;
  panelFill: string;
  divider: string;
}

const paletteFor = (theme: Theme): CardPalette => {
  const dark = isDarkTheme(theme);
  return {
    backgroundTop: dark
      ? mixColors(theme.bg.main, theme.bg.softPrimary, DARK_BACKGROUND_DEPTH)
      : theme.bg.toast,
    backgroundBottom: theme.bg.softPrimary,
    glow: theme.bg.main,
    glowOpacity: dark ? DARK_GLOW_OPACITY : LIGHT_GLOW_OPACITY,
    primary: theme.text.primary,
    secondary: theme.text.defaultSecondary,
    tertiary: theme.text.defaultTertiary,
    accent: theme.text.accent,
    logo: dark ? theme.text.accent : theme.bg.main,
    badgeFill: theme.bg.accentSoft,
    panelFill: theme.bg.chatBarBadge,
    divider: theme.border.popover,
  };
};

interface Props {
  ref?: Ref<Svg>;
  content: ShareCardContent;
  width: number;
}

interface StatProps {
  centerX: number;
  top: number;
  value: string;
  valueSize: number;
  label: string;
  palette: CardPalette;
}

const Stat = ({
  centerX,
  top,
  value,
  valueSize,
  label,
  palette,
}: StatProps) => (
  <G>
    <GlyphText
      x={centerX}
      y={top + STAT_VALUE_OFFSET}
      textAnchor="middle"
      fontFamily={fontFamily.bold}
      fontSize={valueSize}
      fill={palette.primary}
    >
      {value}
    </GlyphText>
    <GlyphText
      x={centerX}
      y={top + STAT_LABEL_OFFSET}
      textAnchor="middle"
      fontFamily={fontFamily.medium}
      fontSize={STAT_LABEL_SIZE}
      fill={palette.tertiary}
    >
      {label}
    </GlyphText>
  </G>
);

export const ShareCard = ({ ref, content, width }: Props) => {
  const { theme } = useTheme();
  const palette = paletteFor(theme);
  const size = shareCardSize(width);
  const logoScale = LOGO_HEIGHT / LOGO_VIEWBOX_HEIGHT;
  const panelLeft = PADDING;
  const halfCenter = (column: number) =>
    panelLeft + HALF_COLUMN_WIDTH * (column + 0.5);
  const secondRowTop = PANEL_TOP + PANEL_ROW_HEIGHT;
  const badgeLeft = SHARE_CARD_WIDTH - PADDING - BADGE_WIDTH;

  return (
    <Svg
      ref={ref}
      width={size.width}
      height={size.height}
      viewBox={`0 0 ${SHARE_CARD_WIDTH} ${SHARE_CARD_HEIGHT}`}
      accessible
      accessibilityLabel={cardAccessibilityLabel(content)}
    >
      <Defs>
        <LinearGradient id="cardBackground" x1="0" y1="0" x2="0.4" y2="1">
          <Stop offset="0" stopColor={palette.backgroundTop} />
          <Stop offset="1" stopColor={palette.backgroundBottom} />
        </LinearGradient>
        <RadialGradient id="glowTop" cx="50%" cy="50%" r="50%">
          <Stop
            offset="0"
            stopColor={palette.glow}
            stopOpacity={palette.glowOpacity}
          />
          <Stop offset="1" stopColor={palette.glow} stopOpacity={0} />
        </RadialGradient>
        <RadialGradient id="glowBottom" cx="50%" cy="50%" r="50%">
          <Stop
            offset="0"
            stopColor={palette.glow}
            stopOpacity={palette.glowOpacity / 2}
          />
          <Stop offset="1" stopColor={palette.glow} stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Rect
        x={-SHARE_CARD_BLEED}
        y={-SHARE_CARD_BLEED}
        width={SHARE_CARD_WIDTH + SHARE_CARD_BLEED * 2}
        height={SHARE_CARD_HEIGHT + SHARE_CARD_BLEED * 2}
        fill={palette.backgroundBottom}
        testID="share-card-base"
      />
      <Rect
        x={-SHARE_CARD_BLEED}
        y={-SHARE_CARD_BLEED}
        width={SHARE_CARD_WIDTH + SHARE_CARD_BLEED * 2}
        height={SHARE_CARD_HEIGHT + SHARE_CARD_BLEED * 2}
        fill="url(#cardBackground)"
      />
      <Circle
        cx={GLOW_TOP_X}
        cy={GLOW_TOP_Y}
        r={GLOW_TOP_RADIUS}
        fill="url(#glowTop)"
      />
      <Circle
        cx={GLOW_BOTTOM_X}
        cy={GLOW_BOTTOM_Y}
        r={GLOW_BOTTOM_RADIUS}
        fill="url(#glowBottom)"
      />
      <G transform={`translate(${PADDING} ${LOGO_TOP}) scale(${logoScale})`}>
        {glyphPath(LogoIcon, palette.logo)}
      </G>
      <GlyphText
        x={APP_NAME_X}
        y={APP_NAME_BASELINE}
        fontFamily={fontFamily.bold}
        fontSize={APP_NAME_SIZE}
        fill={palette.primary}
      >
        {CARD_APP_NAME}
      </GlyphText>
      <Rect
        x={badgeLeft}
        y={BADGE_TOP}
        width={BADGE_WIDTH}
        height={BADGE_HEIGHT}
        rx={BADGE_HEIGHT / 2}
        fill={palette.badgeFill}
      />
      <GlyphText
        x={badgeLeft + BADGE_WIDTH / 2}
        y={BADGE_BASELINE}
        textAnchor="middle"
        fontFamily={fontFamily.medium}
        fontSize={BADGE_TEXT_SIZE}
        fill={palette.accent}
      >
        {CARD_BADGE}
      </GlyphText>
      {content.ownerLines.map((line, index) => (
        <GlyphText
          key={line}
          x={CARD_CENTER}
          y={
            OWNER_BASELINE -
            (content.ownerLines.length - 1 - index) * OWNER_LINE_HEIGHT
          }
          textAnchor="middle"
          fontFamily={fontFamily.medium}
          fontSize={OWNER_SIZE}
          fill={palette.secondary}
        >
          {line}
        </GlyphText>
      ))}
      <GlyphText
        x={CARD_CENTER}
        y={PAGES_BASELINE}
        textAnchor="middle"
        fontFamily={fontFamily.bold}
        fontSize={PAGES_SIZE}
        fill={palette.accent}
      >
        {content.pages}
      </GlyphText>
      <GlyphText
        x={CARD_CENTER}
        y={PAGES_UNIT_BASELINE}
        textAnchor="middle"
        fontFamily={fontFamily.medium}
        fontSize={PAGES_UNIT_SIZE}
        fill={palette.primary}
      >
        {content.pagesUnit}
      </GlyphText>
      <Rect
        x={panelLeft}
        y={PANEL_TOP}
        width={PANEL_WIDTH}
        height={PANEL_HEIGHT}
        rx={PANEL_RADIUS}
        fill={palette.panelFill}
      />
      <Line
        x1={panelLeft + DIVIDER_INSET}
        x2={panelLeft + PANEL_WIDTH - DIVIDER_INSET}
        y1={secondRowTop}
        y2={secondRowTop}
        stroke={palette.divider}
        strokeWidth={stroke.soft}
      />
      <Stat
        centerX={halfCenter(0)}
        top={PANEL_TOP}
        value={content.tokens}
        valueSize={STAT_VALUE_SIZE}
        label={CARD_TOKENS_LABEL}
        palette={palette}
      />
      <Stat
        centerX={halfCenter(1)}
        top={PANEL_TOP}
        value={content.words}
        valueSize={STAT_VALUE_SIZE}
        label={CARD_WORDS_LABEL}
        palette={palette}
      />
      <Stat
        centerX={halfCenter(0)}
        top={secondRowTop}
        value={content.mostUsedModel}
        valueSize={DETAIL_VALUE_SIZE}
        label={CARD_MOST_USED_MODEL_LABEL}
        palette={palette}
      />
      <Stat
        centerX={halfCenter(1)}
        top={secondRowTop}
        value={content.bestSpeed}
        valueSize={DETAIL_VALUE_SIZE}
        label={CARD_BEST_SPEED_LABEL}
        palette={palette}
      />
      <G
        transform={`translate(${
          CARD_CENTER - LOCK_ICON_WIDTH / 2
        } ${PRIVACY_GROUP_TOP})`}
      >
        {glyphPath(LockIcon, palette.accent)}
      </G>
      <GlyphText
        x={CARD_CENTER}
        y={PRIVACY_TITLE_BASELINE}
        textAnchor="middle"
        fontFamily={fontFamily.bold}
        fontSize={PRIVACY_TITLE_SIZE}
        fill={palette.primary}
      >
        {CARD_PRIVACY_TITLE}
      </GlyphText>
      <GlyphText
        x={CARD_CENTER}
        y={PRIVACY_DETAIL_BASELINE}
        textAnchor="middle"
        fontFamily={fontFamily.regular}
        fontSize={PRIVACY_DETAIL_SIZE}
        fill={palette.secondary}
      >
        {CARD_PRIVACY_DETAIL}
      </GlyphText>
    </Svg>
  );
};
