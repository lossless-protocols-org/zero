import React from 'react';
import {Row} from '../../../ui/molecules/Row';
import {useThemeColors} from '../../../ui/hooks/useThemeColors';
import type {IconName} from '../../../ui/atoms/IconRegistry';

interface SettingsRowProps {
  icon: IconName;
  label: string;
  subtitle?: string;
  /** The subtitle wraps in full at every size (Row `subtitleWraps`). */
  subtitleWraps?: boolean;
  value?: string;
  /** A control at the end (a chip, a badge). An on/off setting is a ToggleRow instead. */
  valueNode?: React.ReactNode;
  onPress?: () => void;
  /** A verb that removes data: the label and its glyph in `danger`. */
  destructive?: boolean;
}

/**
 * One row of a Settings section (X13): a Row with an icon, a label, an
 * optional subtitle and value, and a chevron when tappable. Its spoken label
 * is the whole row, value included (ST2).
 */
const SettingsRowView: React.FC<SettingsRowProps> = ({
  icon,
  label,
  subtitle,
  subtitleWraps,
  value,
  valueNode,
  onPress,
  destructive,
}) => {
  const colors = useThemeColors();
  return (
    <Row
      icon={icon}
      tint={destructive ? colors.danger : undefined}
      title={label}
      titleColor={destructive ? colors.danger : undefined}
      subtitle={subtitle}
      subtitleWraps={subtitleWraps}
      value={value}
      trailing={valueNode}
      chevron={Boolean(onPress) && !valueNode}
      onPress={onPress}
    />
  );
};

export const SettingsRow = React.memo(SettingsRowView);
