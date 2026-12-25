import {useState, useCallback} from 'react';
import {useThemeColors} from '../../../../ui/hooks/useThemeColors';
import {createUser, getAllUsers, updateUserById} from '../../../../data/services/userService';
import {navigate} from '../../../../platform/navigationUtils';
import {nameSchema} from '../../../../i18n/validationSchema';
import {DEFAULT_USER_NAME} from '../../../../i18n/displayNames';
import {useReportFailure} from '../../../../ui/hooks/useReportFailure';
import {useAppDispatch, useAppSelector} from '../../../../store/hooks';
import {selectUserId} from '../../../../store/slices/userIdSlice';
import {bootstrapSession} from '../../../../store/bootstrapSession';

export const usePersonalize = () => {
  const colors = useThemeColors();
  const [name, setName] = useState('');

  // Onboarding writes used to fail silently (a __DEV__ console only): the
  // Continue tap did nothing and the user was stuck with no explanation (B5).
  const reportSaveFailure = useReportFailure('onboarding.saveFailed');

  const dispatch = useAppDispatch();
  // Set once this step has made the user: back here from a later step (O9), Continue renames it.
  const userId = useAppSelector(selectUserId);

  // The user exists from here on: the session starts now, so the next steps
  // (categories, currency) have the id without loading it themselves.
  const start = useCallback(
    async (userName: string) => {
      try {
        // Rename only a user that is still there: a session id outliving its row (B01) left every
        // Continue and Skip on "couldn't be saved". One row at most, so the check is cheap.
        const stillThere = userId !== '' && (await getAllUsers()).some(user => user.id === userId);
        if (stillThere) {
          await updateUserById(userId, {username: userName});
        } else {
          await createUser(userName, '');
        }
      } catch (error) {
        await reportSaveFailure(error);
        return;
      }
      await dispatch(bootstrapSession());
      navigate('PickCategoriesScreen');
    },
    [dispatch, reportSaveFailure, userId],
  );

  const handleSubmit = useCallback(async () => {
    if (!nameSchema.isValid(name)) {
      return; // the input already shows the validation message
    }
    // Saved as checked: without outer spaces (B04).
    await start(name.trim());
  }, [name, start]);

  const handleSkip = useCallback(() => start(DEFAULT_USER_NAME), [start]);

  return {
    colors,
    setName,
    name,
    handleSubmit,
    handleSkip,
    nameSchema,
  };
};
