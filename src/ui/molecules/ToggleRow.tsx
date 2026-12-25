import React, {useCallback} from 'react';
import {Toggle} from '../atoms/Toggle';
import {Row} from './Row';
import type {IconName} from '../atoms/IconRegistry';

interface ToggleRowProps {
  title: string;
  subtitle?: string;
  icon?: IconName;
  tint?: string;
  value: boolean;
  onValueChange: (next: boolean) => void;
  disabled?: boolean;
  /** Says what the switch is when the title alone does not ("Has a balance, Account opens with money in it"). */
  accessibilityLabel?: string;
  testID?: string;
}

/**
 * One on/off setting (design audit 2026-12, X8): a Row that is the switch.
 * The whole row is the target and the control (role switch, checked); the
 * drawn Toggle at its end only shows the state. It replaced three native
 * Switches (an off track invisible in light mode, a teal Android thumb) and
 * the Settings rows' own switch.
 */
export const ToggleRow: React.FC<ToggleRowProps> = ({
  title,
  subtitle,
  icon,
  tint,
  value,
  onValueChange,
  disabled,
  accessibilityLabel,
  testID,
}) => {
  const toggle = useCallback(() => onValueChange(!value), [onValueChange, value]);
  return (
    <Row
      title={title}
      subtitle={subtitle}
      icon={icon}
      tint={tint}
      onPress={toggle}
      disabled={disabled}
      trailing={<Toggle on={value} />}
      chevron={false}
      accessibilityRole="switch"
      accessibilityState={{checked: value}}
      accessibilityLabel={accessibilityLabel}
      testID={testID}
    />
  );
};
