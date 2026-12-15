import React from 'react';
import { View, Text, Pressable, type LayoutChangeEvent } from 'react-native';
import { openExternalUrl } from '../../utils/web/openExternalUrl';
import { space, textStyles } from '../../constants/design-system';
import RowChevron from './RowChevron';
import SourceIcon from '../../assets/icons/source.svg';
import WebFavicon from './WebFavicon';
import { type SourceDocument } from '../../database/chatRepository';
import { hostname } from '../../utils/web/hostname';
import { getDocumentType, isSpreadsheetType } from '../../utils/documentType';
import { type CitationExcerpt } from '../../utils/citationHighlight';
import { type SheetStyles } from './SourcesSheet';
import {
  CAPPED_TEXT_MAX_SCALE,
  EXTENDED_TEXT_MAX_SCALE,
} from '../../constants/font-scale';
import { useCappedFontScale } from '../../hooks/useCappedFontScale';

const renderPassage = (excerpt: CitationExcerpt, styles: SheetStyles) => {
  const { text, span } = excerpt;

  if (
    !span ||
    span.start < 0 ||
    span.end > text.length ||
    span.start >= span.end
  ) {
    return text;
  }

  return (
    <>
      {text.slice(0, span.start)}
      <Text style={styles.sourcePassageCited}>
        {text.slice(span.start, span.end)}
      </Text>
      {text.slice(span.end)}
    </>
  );
};

interface SourceRowProps {
  source: SourceDocument;
  isHighlighted: boolean;
  isExpanded: boolean;
  excerpt: CitationExcerpt | null;
  chevronColor: string;
  styles: SheetStyles;
  onToggle: () => void;
  onLayout: (event: LayoutChangeEvent) => void;
}

const SourceRow = ({
  source,
  isHighlighted,
  isExpanded,
  excerpt,
  chevronColor,
  styles,
  onToggle,
  onLayout,
}: SourceRowProps) => {
  const titleLineHeight =
    textStyles.bodySecondaryMedium.lineHeight *
    useCappedFontScale(EXTENDED_TEXT_MAX_SCALE);
  const isWeb = source.kind === 'web' && !!source.url;
  const docType = isWeb ? hostname(source.url!) : getDocumentType(source.name);
  const hasPassage = !isWeb && !!source.passage && !isSpreadsheetType(docType);

  if (isWeb) {
    return (
      <Pressable
        style={[styles.webRow, isHighlighted && styles.sourceRowHighlighted]}
        onPress={() => openExternalUrl(source.url)}
        onLayout={onLayout}
        accessibilityRole="link"
        accessibilityLabel={source.name}
        testID="source-item"
      >
        <View style={[styles.webRowIconSlot, { height: titleLineHeight }]}>
          <WebFavicon url={source.url!} size={space.four} />
        </View>
        <View style={styles.webRowText}>
          <Text
            style={styles.webRowTitle}
            numberOfLines={3}
            maxFontSizeMultiplier={EXTENDED_TEXT_MAX_SCALE}
          >
            {source.name}
          </Text>
          <Text
            style={styles.webRowHost}
            numberOfLines={1}
            maxFontSizeMultiplier={EXTENDED_TEXT_MAX_SCALE}
          >
            {hostname(source.url!)}
          </Text>
        </View>
      </Pressable>
    );
  }

  return (
    <Pressable
      style={[styles.sourceRow, isHighlighted && styles.sourceRowHighlighted]}
      onPress={hasPassage ? onToggle : undefined}
      onLayout={onLayout}
      disabled={!hasPassage}
      accessibilityRole="button"
      accessibilityState={{ expanded: isExpanded }}
      testID="source-item"
    >
      <View style={styles.sourceRowHeader}>
        <View style={styles.typeBadge}>
          <SourceIcon
            width={space.three}
            height={space.three}
            style={styles.typeBadgeIcon}
          />
          {docType ? (
            <Text
              style={styles.typeBadgeText}
              numberOfLines={1}
              maxFontSizeMultiplier={CAPPED_TEXT_MAX_SCALE}
            >
              {docType}
            </Text>
          ) : null}
        </View>
        <Text
          style={styles.sourceRowName}
          numberOfLines={2}
          maxFontSizeMultiplier={EXTENDED_TEXT_MAX_SCALE}
        >
          {source.name}
        </Text>
        {hasPassage ? (
          <RowChevron expanded={isExpanded} color={chevronColor} />
        ) : null}
      </View>
      {hasPassage && isExpanded && excerpt ? (
        <Text style={styles.sourcePassageText} testID="source-passage">
          {renderPassage(excerpt, styles)}
        </Text>
      ) : null}
    </Pressable>
  );
};

export default SourceRow;
