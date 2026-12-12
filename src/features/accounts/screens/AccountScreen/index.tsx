import React, {useCallback, useMemo} from 'react';
import {useTranslation} from 'react-i18next';
import type {TFunction} from 'i18next';
import {useRoute, type RouteProp} from '@react-navigation/native';
import {PrimaryView} from '../../../../ui/atoms/PrimaryView';
import {PrimaryText} from '../../../../ui/atoms/PrimaryText';
import {AppBar} from '../../../../ui/molecules/AppBar';
import {AccountHeadingTitle} from '../../../../ui/molecules/AccountHeadingList';
import {AccountListRow} from '../../../../ui/molecules/AccountListRow';
import {AccountHead} from '../../../../ui/molecules/AccountHead';
import {Pill} from '../../../../ui/atoms/Pill';
import {DataErrorBanner} from '../../../../ui/atoms/DataErrorBanner';
import {AccountDetailList} from '../../../../ui/molecules/AccountDetailList';
import {isSettlementEntry} from '../../../../ui/molecules/AccountEntryRow';
import {useThemeColors} from '../../../../ui/hooks/useThemeColors';
import {useFormatAmount} from '../../../../ui/hooks/useFormatAmount';
import {useDebtDelete} from '../../../../ui/hooks/useDebtDelete';
import {useOpenEntry} from '../../../../ui/hooks/useOpenEntry';
import type {AccountView} from '../../../../ui/hooks/usePersonDetail';
import {formatBalance, signedAmount} from '../../../../ui/accountWords';
import {displayAccountName} from '../../../../i18n/displayNames';
import {formatDisplayDate} from '../../../../platform/dateFormat';
import {goBack, navigate} from '../../../../platform/navigationUtils';
import {logRejection} from '../../../../platform/errorLog';
import type {HomeStackParamList} from '../../../../navigation/types';
import type {AccountEntry} from '../../../../data/services/netWorthService';
import {useAccountDetail} from '../../hooks/useAccountDetail';
import {useUndo} from '../../../../ui/context/UndoContext';
import {withoutPending} from '../../../../ui/pendingView';
import {SWIPE_DELETES, useEntryDelete} from '../../hooks/useEntryDelete';
import {MoveTally} from '../../components/MoveTally';
import {CHECK_LABEL} from '../../accountCopy';
import {classOf} from '../../../../domain/accounts';
import {isFormStartingCount} from '../../../../domain/positions';

/** The account screen reads its own data (no thunk): only its own failure shows the banner. */
const NO_DOMAINS: readonly string[] = [];

/** The line under the balance: the last count and what it found (thesis S7 for a priced account). */
const countLineOf = (view: AccountView, t: TFunction, format: (n: number) => string): string => {
  const last = view.lastCount;
  if (last === null) {
    return t('accounts.neverChecked');
  }
  const date = formatDisplayDate(last.date, 'dayMonth');
  if (view.priced) {
    return view.entriesSinceCount
      ? t('accounts.valueCheckedEntriesSince', {date})
      : t('accounts.valueCheckedNoEntriesSince', {date});
  }
  // A2, ruling D-J: "Last checked", so the line is not read as today's figure; a gap is a "Check gap".
  return last.gap === 0
    ? t('accounts.lastCheckedMatched', {date})
    : t('accounts.lastCheckedGap', {date, amount: signedAmount(format, view.side === 'owed' ? -last.gap : last.gap)});
};

/**
 * One account, or one person read as an account (boards a-account, a-card,
 * a-priced, a-person; the lead's decision: a person's screen is the same
 * screen, and with D7 Free's person screen is built from the same parts).
 * The balance today with its word and the last count (one SummaryFigure),
 * Check balance (Update value on a priced account; not on a person, whose
 * counts zero does not keep), Move and Settle up. Then the month so far as
 * the account of its change (thesis F7, S4), or since the start for a priced
 * account with its Opening, and the entries by day. A lend or a borrow opens
 * on the Move form (D6); a settlement is not edited, only deleted.
 */
export const AccountScreen = () => {
  const params = useRoute<RouteProp<HomeStackParamList, 'AccountScreen'>>().params;
  const {t} = useTranslation();
  const colors = useThemeColors();
  const formatAmount = useFormatAmount();
  const {
    view: readView,
    missing,
    failed,
    accountId,
    debtorId,
    removeCheckpoint,
    canShowOlder,
    showOlder,
  } = useAccountDetail(params);
  // A6: a row waiting on the undo strip is out of the head, the table and the list at once (ui/pendingView).
  const {hidden} = useUndo();
  const view = useMemo(() => (readView ? withoutPending(readView, hidden) : readView), [readView, hidden]);
  const deleteEntry = useEntryDelete();
  const deleteDebt = useDebtDelete();
  // F136: an entry a rule made asks "just this one, or the recurring entry?" here as on Home.
  const {openExpenseById, openIncomeById} = useOpenEntry();

  const openEntry = useCallback(
    (entry: AccountEntry) => {
      switch (entry.kind) {
        case 'expense':
          logRejection(openExpenseById(entry.id));
          return;
        case 'refund':
          if (entry.expenseId) {
            navigate('RefundScreen', {expenseId: entry.expenseId, refundId: entry.id});
          }
          return;
        case 'income':
          logRejection(openIncomeById(entry.id));
          return;
        case 'transferIn':
        case 'transferOut':
          navigate('TransferScreen', {transferId: entry.id});
          return;
        case 'lent':
        case 'borrowed':
        case 'personIn':
        case 'personOut':
          // D6: a settlement opens no form (a let-go one's expense or money in would not follow): it offers its delete.
          if (isSettlementEntry(entry)) {
            logRejection(deleteDebt({id: entry.id, amount: entry.amount, settlement: true}));
            return;
          }
          navigate('TransferScreen', {debtId: entry.id});
          return;
        case 'checkpoint':
          // The starting count is the account form's own field: it is changed there, not deleted.
          if (isFormStartingCount(entry.id)) {
            if (accountId) {
              navigate('AccountFormScreen', {accountId});
            }
            return;
          }
          // A1: a check opens on Check balance to edit, with "Remove this check" at its foot.
          if (accountId) {
            navigate('ReconcileScreen', {accountId, checkpointId: entry.id});
          }
      }
    },
    [accountId, deleteDebt, openExpenseById, openIncomeById],
  );

  /** Swipe left: a check is removed, a debt row deleted, each after asking; a spent, money in or move with Undo (A1). */
  const onDeleteOf = useCallback(
    (entry: AccountEntry): (() => void) | undefined => {
      if (entry.kind === 'checkpoint') {
        return isFormStartingCount(entry.id) ? undefined : () => logRejection(removeCheckpoint(entry.id));
      }
      if (
        entry.kind === 'lent' ||
        entry.kind === 'borrowed' ||
        entry.kind === 'personIn' ||
        entry.kind === 'personOut'
      ) {
        return () =>
          logRejection(deleteDebt({id: entry.id, amount: entry.amount, settlement: isSettlementEntry(entry)}));
      }
      return SWIPE_DELETES.has(entry.kind) ? () => logRejection(deleteEntry(entry)) : undefined;
    },
    [removeCheckpoint, deleteEntry, deleteDebt],
  );

  if (missing) {
    return (
      <PrimaryView colors={colors}>
        <AppBar variant="pushed" title="" onBack={goBack} />
        <PrimaryText token="body" color={colors.secondaryText}>
          {t('common.recordMissing')}
        </PrimaryText>
      </PrimaryView>
    );
  }
  if (!view) {
    // X26: the bar alone while the account is read, so there is always a way back; NEW-4: a read
    // that failed says so with the data-error state (never "no longer exists").
    return (
      <PrimaryView colors={colors}>
        <AppBar variant="pushed" title="" onBack={goBack} />
        <DataErrorBanner domains={NO_DOMAINS} failed={failed} />
      </PrimaryView>
    );
  }

  const check = () => {
    if (accountId) {
      navigate('ReconcileScreen', {accountId});
    }
  };
  // Move: from a held account; to an owed one (paying a card's bill, board a-paybill); to a person (lending, a-lend).
  const move = () => {
    if (debtorId) {
      navigate('TransferScreen', {toDebtorId: debtorId});
    } else if (accountId) {
      navigate('TransferScreen', view.side === 'held' ? {fromAccountId: accountId} : {toAccountId: accountId});
    }
  };
  const checkLabel = view.type ? t(CHECK_LABEL[classOf(view.type)]) : '';
  // Settle up: a person only (board a-settle), and the person's main action. A card or a loan is paid with Move.
  const settleTarget = debtorId ? {debtorId} : undefined;
  const opening = view.priced && view.period.opening !== 0;

  return (
    <PrimaryView colors={colors}>
      <AppBar variant="pushed" title={displayAccountName(view.name, t)} onBack={goBack} />
      <DataErrorBanner domains={NO_DOMAINS} failed={failed} />
      <AccountDetailList
        view={view}
        head={
          <AccountHead
            view={view}
            companion={debtorId ? undefined : countLineOf(view, t, formatAmount)}
            note={view.nextMove}
            noteTag={view.nextMoveOverdue ? t('debtsTab.needsYouTag') : undefined}>
            {accountId ? <Pill label={checkLabel} icon="check" onPress={check} tone="primary" /> : null}
            {/* D17: a person's main action is Settle up, filled and first; Move stays quiet. */}
            {settleTarget && view.balance !== 0 ? (
              <Pill
                label={t('debtsTab.settleUp')}
                // A8: its own glyph; "check" is Check balance's.
                icon="handshake"
                onPress={() => navigate('SettleScreen', settleTarget)}
                tone="primary"
              />
            ) : null}
            {view.active ? <Pill label={t('money.move')} icon="arrow-left-right" onPress={move} tone="quiet" /> : null}
          </AccountHead>
        }
        // A card or loan tally of the free app: Pro offers to make it a full card or loan (approved A2).
        aboveTable={debtorId ? <MoveTally debtorId={debtorId} /> : null}
        footer={
          opening ? (
            <>
              <AccountHeadingTitle
                label={t('accounts.atTheStart')}
                figure={signedAmount(formatAmount, view.period.opening)}
              />
              <AccountListRow
                icon="flag"
                iconColor={colors.secondaryText}
                title={t('accounts.opening')}
                subtitle={t('accounts.openingWhy')}
                amount={formatBalance(formatAmount, view.period.opening)}
                onPress={() => {
                  if (accountId) {
                    navigate('AccountFormScreen', {accountId});
                  }
                }}
              />
            </>
          ) : null
        }
        canShowOlder={canShowOlder}
        showOlder={showOlder}
        onOpen={openEntry}
        onDeleteOf={onDeleteOf}
      />
    </PrimaryView>
  );
};
