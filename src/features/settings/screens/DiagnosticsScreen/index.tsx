import {Linking, ScrollView, Share, TouchableOpacity, View} from 'react-native';
import React, {useCallback, useMemo, useState} from 'react';
import {useTranslation} from 'react-i18next';
import {PrimaryView} from '../../../../ui/atoms/PrimaryView';
import {PrimaryText} from '../../../../ui/atoms/PrimaryText';
import {AppBar} from '../../../../ui/molecules/AppBar';
import {HintDisclosure} from '../../../../ui/molecules/HintDisclosure';
import {Icon} from '../../../../ui/atoms/Icons';
import {IconButton} from '../../../../ui/atoms/IconButton';
import {EmptyState} from '../../../../ui/atoms/EmptyState';
import {useThemeColors} from '../../../../ui/hooks/useThemeColors';
import {useDialog} from '../../../../ui/context/DialogContext';
import {
  buildErrorMailto,
  clearErrorLog,
  formatErrorReport,
  getErrorLog,
  type ErrorLogEntry,
  type ReportMeta,
  appendErrorLog,
} from '../../../../platform/errorLog';
import {goBack} from '../../../../platform/navigationUtils';
import {formatDisplayDate} from '../../../../platform/dateFormat';
import {gs} from '../../../../ui/globalStyles';
import {getReportMeta} from '../../../../platform/reportMeta';
import {getFirstSeenVersion} from '../../../../platform/firstSeenVersion';
import {getStoreStatus} from '../../../../pro/entitlementStore';
import {storeDiagnosticLines} from '../../storeDiagnostics';
import {usePositionCheck} from '../../hooks/usePositionCheck';

/**
 * Reads the on-device error log. Nothing here is transmitted anywhere — the
 * log is a local MMKV ring buffer (20 entries) that the app has always
 * written to and, until now, had no way to read back.
 */
export const DiagnosticsScreen = () => {
  const colors = useThemeColors();
  const {t} = useTranslation();
  const {showDialog, showAlert} = useDialog();
  const [entries, setEntries] = useState(() => getErrorLog());

  // What zero decided about Pro and what the store last said (3.0), as it stood when this
  // screen opened. Shown here and added to a shared report: nothing else can say why a tier is wrong.
  const storeLines = useMemo(() => storeDiagnosticLines(getStoreStatus(), getFirstSeenVersion()), []);
  // R16 and the balance timing (3.0 P8), worked out when the screen opens.
  const positionLines = usePositionCheck();

  // Same facts the post-crash prompt attaches, so reports look alike whoever sends them.
  const meta = useMemo<ReportMeta>(() => ({...getReportMeta(), notes: storeLines}), [storeLines]);

  // Nothing is sent automatically: this hands the text to the OS share sheet
  // only when the user taps, and only they choose where it goes.
  const handleShare = useCallback(async () => {
    const payload = formatErrorReport(entries, meta);
    try {
      await Share.share({message: payload, title: t('diagnostics.title')});
    } catch (error) {
      appendErrorLog(error, false);
    }
  }, [entries, meta, t]);

  // A mailto: hand-off to whatever mail app the user has. If there is none,
  // say so instead of failing silently — the user came here to get a report out.
  const openMail = useCallback(
    async (forEntries: ErrorLogEntry[]) => {
      try {
        await Linking.openURL(buildErrorMailto(forEntries, meta));
      } catch {
        await showAlert({type: 'error', message: t('diagnostics.noMailApp')});
      }
    },
    [meta, showAlert, t],
  );

  const handleEmailAll = useCallback(() => openMail(entries), [entries, openMail]);

  const handleClear = useCallback(async () => {
    const confirmed = await showDialog({
      type: 'warning',
      tone: 'danger',
      message: t('diagnostics.clearConfirm'),
      okLabel: t('diagnostics.clearOk'),
    });
    if (!confirmed) {
      return;
    }
    if (!clearErrorLog()) {
      await showAlert({type: 'error', message: t('diagnostics.clearFailed')});
      return;
    }
    setEntries([]);
  }, [showDialog, showAlert, t]);

  return (
    <PrimaryView colors={colors}>
      <AppBar variant="pushed" title={t('diagnostics.title')} onBack={() => goBack()} />

      {/* F26 (I-056): the whole page scrolls. Only the entries did, so at the largest text the store and
          Accounts blocks ran past the screen with no way to reach them. */}
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={gs.pb80}>
        {/* P4-H11: the explainer teaches on the first views, then waits behind (i). */}
        <View style={gs.mb10}>
          <HintDisclosure id="diagnostics.subtitle" text={t('diagnostics.subtitle')} />
        </View>

        <View
          accessible
          accessibilityLabel={[t('diagnostics.store'), ...storeLines].join('. ')}
          style={[gs.rounded12, gs.px14, gs.py12, gs.mb10, {backgroundColor: colors.containerColor}]}>
          <PrimaryText token="meta" weight="semibold" color={colors.secondaryText} style={gs.mb5}>
            {t('diagnostics.store')}
          </PrimaryText>
          {storeLines.map(line => (
            <PrimaryText key={line} token="meta" selectable>
              {line}
            </PrimaryText>
          ))}
        </View>

        {positionLines.length > 0 ? (
          <View
            accessible
            accessibilityLabel={[t('diagnostics.positions'), ...positionLines].join('. ')}
            style={[gs.rounded12, gs.px14, gs.py12, gs.mb10, {backgroundColor: colors.containerColor}]}>
            <PrimaryText token="meta" weight="semibold" color={colors.secondaryText} style={gs.mb5}>
              {t('diagnostics.positions')}
            </PrimaryText>
            {positionLines.map(line => (
              <PrimaryText key={line} token="meta" selectable>
                {line}
              </PrimaryText>
            ))}
          </View>
        ) : null}

        {entries.length === 0 ? (
          // BK5: no errors is good news, so a shield, not a chart.
          <EmptyState type="AllClear" colors={colors} message={t('diagnostics.empty')} />
        ) : (
          <>
            <View style={[gs.rowCenter, gs.gap10, gs.mb10, gs.wrap]}>
              <TouchableOpacity
                onPress={handleShare}
                accessibilityRole="button"
                accessibilityLabel={t('diagnostics.share')}
                style={[
                  gs.rowCenter,
                  gs.gap6,
                  gs.px14,
                  gs.minTouch,
                  gs.rounded8,
                  {backgroundColor: colors.containerColor},
                ]}>
                <Icon name="share-2" size={14} color={colors.primaryText} />
                <PrimaryText token="meta" weight="medium">
                  {t('diagnostics.share')}
                </PrimaryText>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={handleEmailAll}
                accessibilityRole="button"
                accessibilityLabel={t('diagnostics.email')}
                style={[
                  gs.rowCenter,
                  gs.gap6,
                  gs.px14,
                  gs.minTouch,
                  gs.rounded8,
                  {backgroundColor: colors.containerColor},
                ]}>
                <Icon name="at-sign" size={14} color={colors.primaryText} />
                <PrimaryText token="meta" weight="medium">
                  {t('diagnostics.email')}
                </PrimaryText>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={handleClear}
                accessibilityRole="button"
                accessibilityLabel={t('diagnostics.clear')}
                style={[
                  gs.rowCenter,
                  gs.gap6,
                  gs.px14,
                  gs.minTouch,
                  gs.rounded8,
                  {backgroundColor: colors.containerColor},
                ]}>
                <Icon name="trash-2" size={14} color={colors.danger} />
                <PrimaryText token="meta" weight="medium" color={colors.danger}>
                  {t('diagnostics.clear')}
                </PrimaryText>
              </TouchableOpacity>
            </View>

            <View>
              {entries
                .slice()
                .reverse()
                .map((entry, index) => (
                  <View
                    // Timestamp alone can repeat (two fatals in one second); the
                    // position in the reversed list is what makes the key unique.
                    key={`${index}-${entry.timestamp}`}
                    style={[gs.rounded12, gs.px14, gs.py12, gs.mb8, {backgroundColor: colors.containerColor}]}>
                    <View style={[gs.rowBetweenCenter, gs.mb5]}>
                      <PrimaryText
                        token="meta"
                        weight="semibold"
                        color={entry.fatal ? colors.error : colors.secondaryText}>
                        {entry.fatal ? t('diagnostics.fatal') : t('diagnostics.error')}
                      </PrimaryText>
                      <View style={[gs.rowCenter, gs.gap10]}>
                        <PrimaryText token="meta" color={colors.secondaryText} variant="number">
                          {formatDisplayDate(entry.timestamp, 'dateTime')}
                        </PrimaryText>
                        {/* F25 (A-043): a 48 box, not a 14 glyph with a slop. */}
                        <IconButton
                          icon="at-sign"
                          onPress={() => {
                            void openMail([entry]);
                          }}
                          accessibilityLabel={t('diagnostics.emailEntry')}
                          color={colors.secondaryText}
                        />
                      </View>
                    </View>
                    <PrimaryText token="meta" selectable>
                      {entry.repeats ? `${entry.message} (×${entry.repeats + 1})` : entry.message}
                    </PrimaryText>
                  </View>
                ))}
            </View>
          </>
        )}
      </ScrollView>
    </PrimaryView>
  );
};
