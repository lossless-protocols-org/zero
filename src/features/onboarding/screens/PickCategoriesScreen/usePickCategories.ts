import {useAppSelector} from '../../../../store/hooks';
import {useThemeColors} from '../../../../ui/hooks/useThemeColors';
import {useCallback, useMemo, useRef, useState} from 'react';
import {selectUserId} from '../../../../store/slices/userIdSlice';
import {navigate} from '../../../../platform/navigationUtils';
import {
  CategoryRuleError,
  createCategory,
  deleteUnusedCategoryById,
  getAllCategoriesByUserId,
} from '../../../../data/services/categoryService';
import {useTranslation} from 'react-i18next';
import {useDialog} from '../../../../ui/context/DialogContext';
import {appendErrorLog} from '../../../../platform/errorLog';
import type {CategoryChoice} from '../../../../domain/types';
import defaultCategories from '../../../../../assets/jsons/defaultCategories.json';

/**
 * Kept when the user leaves this step with no expense category (Skip, or
 * Continue with none picked): every expense names a category (thesis §4), so
 * without one Add could save nothing (ONB-1).
 */
const FALLBACK_CATEGORY: CategoryChoice = defaultCategories.find(c => c.name === 'Other') ?? {name: 'Other'};

export const usePickCategories = () => {
  const colors = useThemeColors();
  const {t} = useTranslation();
  const {showAlert} = useDialog();
  const [selectedCategories, setSelectedCategories] = useState<Array<CategoryChoice>>([]);

  const selectedCategoryNames = useMemo(() => new Set(selectedCategories.map(c => c.name)), [selectedCategories]);

  const userId = useAppSelector(selectUserId);

  // Guards a double-tap while the categories are being written. Released when
  // the step ends either way: the user can come back from the currency step
  // and continue again (it used to stay set after success, leaving Continue
  // dead on return).
  const isSubmittingRef = useRef(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  /**
   * Makes the user's expense categories the picks (at least one, see FALLBACK_CATEGORY), then goes on.
   *
   * The step can be passed more than once: back from the currency step, or back to the name step
   * and on again, which opens it with no picks. Each pass used to add only, so a category unpicked
   * in between was still there at the end (S-015). Every category here was made by this step:
   * Welcome lets the user on only with an empty or just-emptied database (useWelcome), also after
   * the app was closed half way. One that an entry or plan names is kept all the same.
   */
  const finish = useCallback(
    async (picks: ReadonlyArray<CategoryChoice>) => {
      if (isSubmittingRef.current) {
        return;
      }
      isSubmittingRef.current = true;
      setIsSubmitting(true);
      try {
        const nameKey = (name: string) => name.trim().toLowerCase();
        const wanted = picks.length === 0 ? [FALLBACK_CATEGORY] : picks;
        const wantedNames = new Set(wanted.map(c => nameKey(c.name)));
        const active = (await getAllCategoriesByUserId(userId, 'expense')).filter(c => c.categoryStatus !== false);
        // Only the picks this user does not have yet: coming back and continuing
        // again must not try to create "Food" twice (the service refuses a name
        // an active category already has).
        const existing = new Set<string>();
        for (const category of active) {
          if (wantedNames.has(nameKey(category.name))) {
            existing.add(nameKey(category.name));
            continue;
          }
          try {
            await deleteUnusedCategoryById(category.id);
          } catch (error) {
            // Something names it: it stays.
            if (!(error instanceof CategoryRuleError)) {
              throw error;
            }
            existing.add(nameKey(category.name));
          }
        }
        // With no pick, a category that had to stay already is the one every expense needs.
        const toCreate = picks.length === 0 && existing.size > 0 ? [] : wanted;
        for (const category of toCreate) {
          if (!existing.has(nameKey(category.name))) {
            await createCategory(category.name, userId, category.icon ?? null, category.color ?? null, 'expense');
          }
        }
        navigate('ChooseCurrencyScreen');
      } catch (error) {
        appendErrorLog(error, false);
        await showAlert({type: 'error', message: t('onboarding.saveFailed')});
      } finally {
        isSubmittingRef.current = false;
        setIsSubmitting(false);
      }
    },
    [userId, showAlert, t],
  );

  const handleSubmit = useCallback(() => finish(selectedCategories), [finish, selectedCategories]);
  const handleSkip = useCallback(() => finish([]), [finish]);

  const toggleCategorySelection = useCallback(
    (category: CategoryChoice) => {
      if (selectedCategoryNames.has(category.name)) {
        setSelectedCategories(prev => prev.filter(item => item.name !== category.name));
      } else {
        setSelectedCategories(prev => [...prev, category]);
      }
    },
    [selectedCategoryNames],
  );

  const isCategorySelected = useCallback(
    (categoryName: string): boolean => {
      return selectedCategoryNames.has(categoryName);
    },
    [selectedCategoryNames],
  );

  return {
    colors,
    selectedCategories,
    setSelectedCategories,
    userId,
    handleSkip,
    handleSubmit,
    isSubmitting,
    toggleCategorySelection,
    isCategorySelected,
  };
};
