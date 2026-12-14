/**
 * Whether this build has a store to buy Pro from: Play or the App Store. False
 * in the foss flavour (and in jest), where nothing can be bought. Its own
 * module so a screen can ask without importing the billing module whole.
 */
export {storeInBuild} from './billing';
