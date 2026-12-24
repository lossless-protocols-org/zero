import {useCallback, useMemo, useRef, useState} from 'react';
import {useAppDispatch, useAppSelector} from '../../../store/hooks';
import {selectUserId} from '../../../store/slices/userIdSlice';
import {fetchCategories, selectCategoryData, selectIncomeCategories} from '../../../store/slices/categoryDataSlice';
import {createCategory, unarchiveCategory, updateCategoryById} from '../../../data/services/categoryService';
import type {CategoryChoice, CategoryData, CategoryKind} from '../../../domain/types';
import {useTranslation} from 'react-i18next';
import {categorySchema, type FieldRules} from '../../../i18n/validationSchema';
import {displayCategoryName} from '../../../i18n/displayNames';
import {DEFAULTS} from '../../../domain/sanitize';
import {leaveSaved} from '../../../ui/hooks/useDiscardGuard';
import {useReportFailure, useReportSaveFailure} from '../../../ui/hooks/useReportFailure';
import {useDialog} from '../../../ui/context/DialogContext';
import {CategoryRuleError} from '../../../data/services/categoryService';
import defaultCategories from '../../../../assets/jsons/defaultCategories.json';
import {MORE_SUGGESTIONS} from '../moreSuggestions';

/** The name field's rules while chips are picked: a blank name is fine, a typed one is checked. */
const BLANK_OR_VALID: FieldRules<string> = {
  issues: (value, field) => (value.trim() === '' ? [] : categorySchema.issues(value, field)),
  isValid: value => value.trim() === '' || categorySchema.isValid(value),
};

/** The category being edited, as read from the database (M19). */
export type EditedCategory = CategoryData;

const resolveIconParam = (val?: string): string | null => {
  // 'null' is a legacy sentinel that older rows/params may still carry.
  if (!val || val === 'null' || val === '') {
    return null;
  }
  return val;
};

/**
 * State and save for the add/edit category form; `editing` absent = add.
 * `kind` (3.0): a new money-in category (Pro's Categories screen offers it);
 * the default suggestions are expense categories, so an income one has none.
 */
export const useCategoryForm = (editing?: EditedCategory, kind: CategoryKind = 'expense') => {
  const effectiveKind: CategoryKind = editing?.kind === 'income' ? 'income' : kind;
  const dispatch = useAppDispatch();
  const {t} = useTranslation();
  const [categoryName, setCategoryName] = useState(editing?.name ?? '');

  const [selectedIcon, setSelectedIcon] = useState<string | null>(editing ? resolveIconParam(editing.icon) : null);
  const [selectedColor, setSelectedColor] = useState<string | null>(
    editing ? resolveIconParam(editing.color) : DEFAULTS.color,
  );
  const [selectedCategories, setSelectedCategories] = useState<Array<CategoryChoice>>([]);

  const selectedCategoryNames = useMemo(() => new Set(selectedCategories.map(c => c.name)), [selectedCategories]);

  // Names are unique per kind (R5): an income category is checked against income categories.
  const allCategories = useAppSelector(effectiveKind === 'income' ? selectIncomeCategories : selectCategoryData);
  // Stored and shown names both count (M32): a seeded "Food" shows translated,
  // and the user can type that translation as a name of their own. Only names
  // the user still has: a removed (archived) one is free again (CAT-1).
  const existingCategoryNamesSet = useMemo(
    () =>
      new Set(
        (allCategories ?? [])
          .filter(category => category.categoryStatus)
          .flatMap((category: CategoryChoice) => [category.name, displayCategoryName(category.name, t)]),
      ),
    [allCategories, t],
  );
  // A-05: a name an archived category holds cannot be made again (the service refuses it). It is
  // still suggested (CAT-1), and picking that chip brings the archived one back.
  const archivedIdByNameLower = useMemo(
    () =>
      new Map(
        (allCategories ?? [])
          .filter(category => !category.categoryStatus)
          .flatMap(category =>
            [category.name, displayCategoryName(category.name, t)].map(
              name => [name.trim().toLowerCase(), category.id] as const,
            ),
          ),
      ),
    [allCategories, t],
  );
  const filteredCategories = useMemo(
    () =>
      (effectiveKind === 'income' ? [] : [...defaultCategories, ...MORE_SUGGESTIONS]).filter(
        category =>
          !existingCategoryNamesSet.has(category.name) &&
          !existingCategoryNamesSet.has(displayCategoryName(category.name, t)),
      ),
    [existingCategoryNamesSet, t, effectiveKind],
  );

  // Categories are referenced by NAME in backups and the Reports donut, so two
  // active categories called "Fuel" and "fuel" merge on import and in the
  // chart. Refuse the second one at the door rather than untangle it later (B2).
  // Soft-deleted categories are not in the way: the user cannot see them.
  const activeNamesLower = useMemo(
    () =>
      new Set(
        (allCategories ?? [])
          .filter(category => category.categoryStatus && category.id !== editing?.id)
          .flatMap(category => [category.name, displayCategoryName(category.name, t)])
          .map(name => name.trim().toLowerCase()),
      ),
    [allCategories, editing?.id, t],
  );
  const trimmedName = categoryName.trim();
  const isDuplicate = trimmedName.length > 0 && activeNamesLower.has(trimmedName.toLowerCase());

  const userId = useAppSelector(selectUserId);
  const isValid = categorySchema.isValid(categoryName) && !isDuplicate;

  // B186: picked chips may go with a blank name, never with a typed one that cannot be saved: the
  // chips were added, the form closed and the typed name was lost without a word.
  const canSave = !isDuplicate && (isValid || (!editing && selectedCategories.length > 0 && trimmedName.length === 0));

  const reportFailure = useReportSaveFailure('category.saveFailed');
  // The service refuses a name already taken (a category added on another screen since this one opened).
  const reportDuplicate = useReportFailure('validation.duplicateCategory');
  const {showDialog} = useDialog();
  /** True when the failure was put right here, so the form can close as saved. */
  const reportSaveFailure = useCallback(
    async (error: unknown): Promise<boolean> => {
      // Some may have been created before the failure; refetch so the screen
      // reflects what actually landed.
      void dispatch(fetchCategories());
      // A-05: an archived category holds the name. Two of a name would merge in backups, so the
      // archived one is offered back in place of a second one.
      if (error instanceof CategoryRuleError && error.rule === 'nameArchived' && error.archivedCategoryId) {
        const confirmed = await showDialog({
          type: 'info',
          message: t('validation.archivedCategoryName'),
          okLabel: t('categories.unarchiveOk'),
          cancelLabel: t('common.cancel'),
        });
        if (!confirmed) {
          return false;
        }
        try {
          await unarchiveCategory(error.archivedCategoryId);
        } catch (unarchiveError) {
          await reportFailure(unarchiveError);
          return false;
        }
        void dispatch(fetchCategories());
        return true;
      }
      await (error instanceof CategoryRuleError && error.rule === 'duplicateName'
        ? reportDuplicate(error)
        : reportFailure(error));
      return false;
    },
    [dispatch, reportDuplicate, reportFailure, showDialog, t],
  );

  const handleAddCategory = useCallback(async () => {
    try {
      await createCategory(trimmedName, userId, selectedIcon, selectedColor, effectiveKind);
    } catch (error) {
      if (!(await reportSaveFailure(error))) {
        return;
      }
    }
    leaveSaved(); // the new or changed category shows through the session follower
  }, [trimmedName, userId, selectedIcon, selectedColor, effectiveKind, reportSaveFailure]);

  /**
   * Adds one picked default chip and takes it out of the selection; a name an archived category
   * holds brings that one back (A-05).
   */
  const addPickedChip = useCallback(
    async (category: (typeof selectedCategories)[number]) => {
      const archivedId =
        archivedIdByNameLower.get(category.name.trim().toLowerCase()) ??
        archivedIdByNameLower.get(displayCategoryName(category.name, t).trim().toLowerCase());
      if (archivedId) {
        await unarchiveCategory(archivedId);
      } else {
        await createCategory(category.name, userId, category.icon ?? null, category.color ?? null, 'expense');
      }
      // B119: it is in the list now and off the suggestions. Left chosen (after a later chip or the typed
      // name failed, or Cancel on an archived name) it was made again by every later Add, out of sight,
      // and each one failed with "already exists".
      setSelectedCategories(chosen => chosen.filter(item => item.name !== category.name));
    },
    [archivedIdByNameLower, t, userId],
  );

  const handleAddFromDefaultCategory = useCallback(async () => {
    // Was the one handler here with no try/catch: a rejected createCategory
    // skipped both the refetch and goBack, leaving the user on a screen that
    // looked like the tap did nothing at all.
    try {
      for (const category of selectedCategories) {
        await addPickedChip(category);
      }
    } catch (error) {
      await reportSaveFailure(error);
      return;
    }
    leaveSaved(); // the new or changed category shows through the session follower
  }, [selectedCategories, addPickedChip, reportSaveFailure]);

  const handleUpdateCategory = useCallback(async () => {
    if (!editing) {
      return;
    }
    try {
      await updateCategoryById(editing.id, trimmedName, selectedIcon ?? undefined, selectedColor ?? undefined);
    } catch (error) {
      // A "Bring back" that worked put it right: the form closes as saved (review of Wave 2, finding 4).
      if (!(await reportSaveFailure(error))) {
        return;
      }
    }
    leaveSaved(); // the new or changed category shows through the session follower
  }, [editing, trimmedName, selectedIcon, selectedColor, reportSaveFailure]);

  /** Creates the picked default chips AND the typed name, in one pass. */
  const handleAddBothDefaultsAndTyped = useCallback(async () => {
    try {
      for (const category of selectedCategories) {
        await addPickedChip(category);
      }
      await createCategory(trimmedName, userId, selectedIcon, selectedColor, 'expense');
    } catch (error) {
      // A "Bring back" that worked put it right: the form closes as saved (review of Wave 2, finding 4).
      if (!(await reportSaveFailure(error))) {
        return;
      }
    }
    leaveSaved(); // the new or changed category shows through the session follower
  }, [selectedCategories, addPickedChip, trimmedName, userId, selectedIcon, selectedColor, reportSaveFailure]);

  /**
   * A typed name and picked default chips are two different intents, and this
   * used to resolve the ambiguity by silently preferring the chips — the user
   * typed a category name, tapped Add, and got something else with no
   * explanation. Now both are honoured: the chips are created AND the typed
   * name is created alongside them.
   */
  const saveOnce = useCallback(async () => {
    // The name is checked as it is saved (B04): only picked chips may go without one.
    if (!canSave) {
      return;
    }
    if (editing) {
      await handleUpdateCategory();
      return;
    }

    if (selectedCategories.length === 0) {
      await handleAddCategory();
      return;
    }

    if (trimmedName.length > 0 && !selectedCategoryNames.has(trimmedName)) {
      await handleAddBothDefaultsAndTyped();
      return;
    }

    await handleAddFromDefaultCategory();
  }, [
    editing,
    canSave,
    trimmedName,
    selectedCategories.length,
    selectedCategoryNames,
    handleAddBothDefaultsAndTyped,
    handleAddFromDefaultCategory,
    handleAddCategory,
    handleUpdateCategory,
  ]);

  // B187: one save at a time. A second tap before the first had landed made the category again
  // and showed "already exists" over a save that worked.
  const saving = useRef(false);
  const save = useCallback(async () => {
    if (saving.current) {
      return;
    }
    saving.current = true;
    try {
      await saveOnce();
    } finally {
      saving.current = false;
    }
  }, [saveOnce]);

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

  // C19: picked default chips are added on their own, so a blank name beside them is no error.
  const nameSchema = selectedCategories.length > 0 ? BLANK_OR_VALID : categorySchema;

  return {
    kind: effectiveKind,
    nameSchema,
    categoryName,
    setCategoryName,
    selectedIcon,
    setSelectedIcon,
    selectedColor,
    setSelectedColor,
    selectedCategories,
    selectedCategoryNames,
    toggleCategorySelection,
    filteredCategories,
    isDuplicate,
    isValid,
    canSave,
    save,
  };
};
