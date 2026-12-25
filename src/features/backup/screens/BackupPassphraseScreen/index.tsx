import React, {useState} from 'react';
import {View} from 'react-native';
import {useTranslation} from 'react-i18next';
import {PrimaryView} from '../../../../ui/atoms/PrimaryView';
import {AppBar} from '../../../../ui/molecules/AppBar';
import {HintDisclosure} from '../../../../ui/molecules/HintDisclosure';
import {PrimaryText} from '../../../../ui/atoms/PrimaryText';
import {PrimaryButton} from '../../../../ui/atoms/PrimaryButton';
import {FormScroll} from '../../../../ui/atoms/FormScroll';
import {useThemeColors} from '../../../../ui/hooks/useThemeColors';
import {goBack} from '../../../../platform/navigationUtils';
import {logRejection} from '../../../../platform/errorLog';
import {gs} from '../../../../ui/globalStyles';
import {useAutoBackup} from '../../hooks/useAutoBackup';
import {PassphraseFields} from '../../components/PassphraseFields';
import {passphraseProblem} from '../../lib/passphrase';

/** A new passphrase for the automatic backup (3.0, plan P10); today's backup is written again with it. */
export const BackupPassphraseScreen = () => {
  const {t} = useTranslation();
  const colors = useThemeColors();
  const backup = useAutoBackup();
  const [first, setFirst] = useState('');
  const [second, setSecond] = useState('');
  return (
    <PrimaryView colors={colors}>
      <AppBar variant="form" title={t('autoBackup.changePassphraseTitle')} leading="back" onLeading={goBack} />
      {/* F24: the keyboard-aware form scroll, with Save pinned above the keyboard. */}
      <FormScroll
        footer={
          <PrimaryButton
            onPress={() => logRejection(backup.changePassphrase(first))}
            colors={colors}
            buttonTitle={t('autoBackup.save')}
            loading={backup.busy === 'passphrase'}
            disabled={passphraseProblem(first, second) !== null || backup.busy !== 'none'}
          />
        }>
        <View style={gs.mb10}>
          <HintDisclosure id="autoBackup.changePassphraseHint" text={t('autoBackup.changePassphraseHint')} />
        </View>
        <PrimaryText token="meta" color={colors.secondaryText} style={gs.mb20}>
          {t('autoBackup.passphraseHint')}
        </PrimaryText>
        <PassphraseFields
          first={first}
          setFirst={setFirst}
          second={second}
          setSecond={setSecond}
          disabled={backup.busy !== 'none'}
        />
      </FormScroll>
    </PrimaryView>
  );
};
