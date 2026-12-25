/**
 * Whether this build has a billing module: true on Play and the App Store, and also in the
 * foss flavour, whose module answers "noStore" (see src/pro/billing.ts). False in jest. Its
 * own module so a screen can ask without importing the billing module whole.
 */
export {storeInBuild} from './billing';
